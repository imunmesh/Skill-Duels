const mongoose = require('mongoose');
const User = require('../models/User');
const {
  getPlayableQuestions,
  sanitizeQuestionForClient,
  QUESTIONS_PER_MATCH,
  DEFAULT_QUESTION_TIME_LIMIT,
  ERROR_CODES,
} = require('./questionService');
const { SCORING } = require('../config/constants');
const { awardMatchXP } = require('./xpService');
const matchmaking = require('./matchmaking');

/**
 * Match Manager
 * Handles real-time duel state machine, server timers, scoring, and reconnects.
 */
class MatchManager {
  constructor() {
    // Map of matchId -> MatchState
    this.matches = new Map();
    // Map of userId -> matchId (for reconnection)
    this.userToMatch = new Map();
    // Map of socketId -> matchId
    this.socketToMatch = new Map();
    // Map of userId -> Array<timestamp> (for repeat leaver cooldown tracking)
    this.userForfeits = new Map();
  }

  /**
   * Track user forfeit timestamps for daily rate and cooldown
   */
  recordUserForfeit(userId) {
    if (!userId) return;
    const idStr = userId.toString();
    const now = Date.now();
    const list = this.userForfeits.get(idStr) || [];
    const cutoff = now - 24 * 60 * 60 * 1000;
    const recent = list.filter((ts) => ts > cutoff);
    recent.push(now);
    this.userForfeits.set(idStr, recent);
  }

  getDailyForfeitCount(userId) {
    if (!userId) return 0;
    const list = this.userForfeits.get(userId.toString()) || [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return list.filter((ts) => ts > cutoff).length;
  }

  getForfeitCooldownRemaining(userId) {
    if (!userId) return 0;
    const count = this.getDailyForfeitCount(userId);
    if (count < 3) return 0;
    const list = this.userForfeits.get(userId.toString()) || [];
    const last = list[list.length - 1] || 0;
    const cooldownMs = 5 * 60 * 1000; // 5 minute cooldown
    const remainingMs = last + cooldownMs - Date.now();
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  }

  /**
   * Handle deliberate match exit by player
   */
  async leaveMatch(io, socketId, matchId) {
    const targetMatchId = matchId || this.socketToMatch.get(socketId);
    if (!targetMatchId) {
      return { success: false, message: 'No match found for this socket' };
    }

    const match = this.matches.get(targetMatchId);
    if (!match || match.state === 'finished') {
      return { success: false, message: 'Match not found or already finished' };
    }

    const leaver = Object.values(match.players).find((p) => p.socketId === socketId);
    if (!leaver) {
      return { success: false, message: 'Player not recognized in this match' };
    }

    const opponent = Object.values(match.players).find((p) => p.userId !== leaver.userId);
    console.log(`[Match Engine] Player ${leaver.username} deliberately left match ${targetMatchId}. Ending immediately.`);

    this.recordUserForfeit(leaver.userId);

    // Deliberate leave: opponent does not wait; match ends immediately with forfeit win
    await this.endMatch(io, targetMatchId, 'opponent_forfeit', opponent ? opponent.userId : null, leaver.userId);
    return { success: true };
  }

  /**
   * Initialize a new 1v1 duel match (FR-03, AC-01)
   */
  async createMatch(io, player1, player2, category = 'technical') {
    // Check Point c): Validate and fetch questions strictly from selected category.
    // An admin may have deleted or deactivated questions while players waited.
    let questions;
    try {
      questions = await getPlayableQuestions(category);
    } catch (err) {
      console.warn(`[Match Engine] Cannot create match for category '${category}': ${err.message}`);

      // Clean up queue entries for both players
      matchmaking.dequeue(player1.socketId);
      matchmaking.dequeue(player2.socketId);

      const errorPayload = {
        code: err.code || ERROR_CODES.CATEGORY_NOT_ENOUGH_QUESTIONS,
        message: err.message,
        category: err.category || category,
        available: err.available !== undefined ? err.available : 0,
        required: err.required !== undefined ? err.required : QUESTIONS_PER_MATCH,
      };

      // Notify both players of the match cancellation and create NO match document
      io.to(player1.socketId).emit('matchError', errorPayload);
      io.to(player2.socketId).emit('matchError', errorPayload);
      io.to(player1.socketId).emit('queue_error', errorPayload);
      io.to(player2.socketId).emit('queue_error', errorPayload);

      return null;
    }

    // Fetch fresh profile fields (avatarUrl, displayName, xp, rank) so post-login profile edits reflect immediately in battle
    const freshProfiles = new Map();
    if (mongoose.connection.readyState === 1) {
      try {
        const ids = [player1.userId, player2.userId].filter((id) => mongoose.Types.ObjectId.isValid(id));
        if (ids.length > 0) {
          const users = await User.find({ _id: { $in: ids } })
            .select('username displayName avatarUrl xp rank')
            .lean();
          for (const u of users) {
            freshProfiles.set(u._id.toString(), u);
          }
        }
      } catch (err) {
        console.warn('[Match Engine] Could not fetch fresh player profiles:', err.message);
      }
    }

    const p1Profile = freshProfiles.get(player1.userId?.toString()) || {};
    const p2Profile = freshProfiles.get(player2.userId?.toString()) || {};

    const p1Meta = {
      userId: player1.userId,
      username: p1Profile.username || player1.username,
      displayName: p1Profile.displayName || player1.displayName || player1.username,
      avatarUrl: p1Profile.avatarUrl ?? player1.avatarUrl ?? '',
      xp: p1Profile.xp ?? player1.xp ?? 0,
      rank: p1Profile.rank || player1.rank || 'Bronze',
    };

    const p2Meta = {
      userId: player2.userId,
      username: p2Profile.username || player2.username,
      displayName: p2Profile.displayName || player2.displayName || player2.username,
      avatarUrl: p2Profile.avatarUrl ?? player2.avatarUrl ?? '',
      xp: p2Profile.xp ?? player2.xp ?? 0,
      rank: p2Profile.rank || player2.rank || 'Bronze',
    };

    const matchId = `match_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const matchState = {
      id: matchId,
      category,
      room: matchId,
      questions,
      questionIds: questions.map((q) => q.id),
      currentQuestionIndex: 0,
      state: 'starting', // 'starting' | 'in_progress' | 'intermission' | 'finished'
      timer: null,
      remainingSeconds: 0,
      forfeitTimer: null,
      players: {
        [player1.userId]: {
          ...p1Meta,
          socketId: player1.socketId,
          score: 0,
          tabWarnings: 0,
          connected: true,
          answers: {}, // questionIndex -> { optionIndex, correct, points, responseTime }
        },
        [player2.userId]: {
          ...p2Meta,
          socketId: player2.socketId,
          score: 0,
          tabWarnings: 0,
          connected: true,
          answers: {},
        },
      },
    };

    this.matches.set(matchId, matchState);
    this.userToMatch.set(player1.userId, matchId);
    this.userToMatch.set(player2.userId, matchId);
    this.socketToMatch.set(player1.socketId, matchId);
    this.socketToMatch.set(player2.socketId, matchId);

    // Join both player sockets to room
    const s1 = io.sockets.sockets.get(player1.socketId);
    const s2 = io.sockets.sockets.get(player2.socketId);

    if (s1) s1.join(matchId);
    if (s2) s2.join(matchId);

    console.log(`[Match Engine] Match created: ${matchId} (${p1Meta.username} vs ${p2Meta.username})`);

    // Prepare client-safe question set: secret answers stripped, identical order for both players (AC-01)
    const clientQuestions = questions.map((q, idx) => sanitizeQuestionForClient(q, idx, questions.length));

    const p1StartPayload = {
      matchId,
      category,
      opponent: p2Meta,
      totalQuestions: questions.length,
      questions: clientQuestions,
    };

    const p2StartPayload = {
      matchId,
      category,
      opponent: p1Meta,
      totalQuestions: questions.length,
      questions: clientQuestions,
    };

    // Emit matchFound and match_start to both players
    io.to(player1.socketId).emit('matchFound', p1StartPayload);
    io.to(player2.socketId).emit('matchFound', p2StartPayload);
    io.to(player1.socketId).emit('match_start', p1StartPayload);
    io.to(player2.socketId).emit('match_start', p2StartPayload);

    // Start 3-second countdown before first question
    setTimeout(() => {
      this.startQuestion(io, matchId);
    }, 2500);

    return matchState;
  }

  /**
   * Broadcast next question and start server-authoritative countdown (FR-04, AC-03)
   */
  startQuestion(io, matchId) {
    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') return;

    if (match.timer) {
      clearInterval(match.timer);
      match.timer = null;
    }

    const currentQuestion = match.questions[match.currentQuestionIndex];
    if (!currentQuestion) {
      return this.endMatch(io, matchId, 'normal');
    }

    match.state = 'in_progress';
    match.remainingSeconds = currentQuestion.timeLimit || DEFAULT_QUESTION_TIME_LIMIT;

    const sanitized = sanitizeQuestionForClient(
      currentQuestion,
      match.currentQuestionIndex,
      match.questions.length
    );

    // Emit same question set to both players (AC-01)
    io.to(match.room).emit('new_question', {
      ...sanitized,
      remainingSeconds: match.remainingSeconds,
    });

    // Start 1-second server countdown timer (FR-04)
    match.timer = setInterval(() => {
      match.remainingSeconds -= 1;

      io.to(match.room).emit('timer_tick', {
        questionIndex: match.currentQuestionIndex,
        remainingSeconds: match.remainingSeconds,
      });

      // Countdown reached zero -> Close question and advance (AC-03)
      if (match.remainingSeconds <= 0) {
        clearInterval(match.timer);
        match.timer = null;
        this.handleQuestionTimeout(io, matchId);
      }
    }, 1000);
  }

  /**
   * Process a player's answer submission (FR-05, AC-02)
   */
  submitAnswer(io, socketId, { matchId, questionIndex, selectedOptionIndex }) {
    const match = this.matches.get(matchId);
    if (!match || match.state !== 'in_progress') {
      return { success: false, message: 'Match is not in active question phase.' };
    }

    if (match.currentQuestionIndex !== questionIndex) {
      return { success: false, message: 'Question expired or index mismatch.' };
    }

    const playerEntry = Object.values(match.players).find((p) => p.socketId === socketId);
    if (!playerEntry) {
      return { success: false, message: 'Player not recognized in this match.' };
    }

    // Prevent answering twice for the same question
    if (playerEntry.answers[questionIndex] !== undefined) {
      return { success: false, message: 'Answer already submitted for this question.' };
    }

    const currentQuestion = match.questions[questionIndex];
    const isCorrect = selectedOptionIndex === currentQuestion.correctOptionIndex;

    // Scoring formula: Base points + speed bonus based on remaining seconds
    let pointsEarned = 0;
    if (isCorrect) {
      const speedBonus = Math.min(
        SCORING.MAX_SPEED_BONUS,
        Math.max(0, Math.round(match.remainingSeconds * SCORING.SPEED_BONUS_MULTIPLIER))
      );
      pointsEarned = (currentQuestion.points || SCORING.BASE_QUESTION_POINTS) + speedBonus;
      playerEntry.score += pointsEarned;
    }

    playerEntry.answers[questionIndex] = {
      selectedOptionIndex,
      isCorrect,
      pointsEarned,
      answeredAtSecondsRemaining: match.remainingSeconds,
    };

    console.log(
      `[Match Engine] ${playerEntry.username} answered Q${questionIndex + 1}: ${
        isCorrect ? 'CORRECT' : 'WRONG'
      } (+${pointsEarned} pts, Total: ${playerEntry.score})`
    );

    // Broadcast live score update immediately to both players (FR-05, AC-02)
    io.to(match.room).emit('score_update', {
      matchId,
      scores: this.getScores(match),
      lastAnsweredBy: {
        userId: playerEntry.userId,
        username: playerEntry.username,
        hasAnswered: true,
      },
    });

    // Check if both players have submitted answers
    const bothAnswered = Object.values(match.players).every(
      (p) => p.answers[questionIndex] !== undefined
    );

    if (bothAnswered) {
      if (match.timer) {
        clearInterval(match.timer);
        match.timer = null;
      }
      // Brief 1-second pause then close question
      setTimeout(() => {
        this.closeQuestionAndAdvance(io, matchId);
      }, 500);
    }

    return { success: true, isCorrect, pointsEarned, totalScore: playerEntry.score };
  }

  /**
   * Handle timer hitting zero (FR-04, AC-03)
   */
  handleQuestionTimeout(io, matchId) {
    this.closeQuestionAndAdvance(io, matchId);
  }

  /**
   * Conclude current question, reveal correct answer, and advance
   */
  closeQuestionAndAdvance(io, matchId) {
    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') return;

    match.state = 'intermission';
    const qIndex = match.currentQuestionIndex;
    const currentQuestion = match.questions[qIndex];

    // For any player who didn't submit an answer in time, record missed answer
    for (const player of Object.values(match.players)) {
      if (player.answers[qIndex] === undefined) {
        player.answers[qIndex] = {
          selectedOptionIndex: -1,
          isCorrect: false,
          pointsEarned: 0,
          answeredAtSecondsRemaining: 0,
        };
      }
    }

    // Broadcast question conclusion with revealed answer and round recap
    io.to(match.room).emit('question_ended', {
      questionIndex: qIndex,
      correctOptionIndex: currentQuestion.correctOptionIndex,
      correctOptionText: currentQuestion.options[currentQuestion.correctOptionIndex],
      scores: this.getScores(match),
      playerResults: Object.values(match.players).map((p) => ({
        userId: p.userId,
        username: p.username,
        selectedOption: p.answers[qIndex].selectedOptionIndex,
        isCorrect: p.answers[qIndex].isCorrect,
        pointsEarned: p.answers[qIndex].pointsEarned,
      })),
      nextInSeconds: 3,
    });

    // Advance to next question or complete match after intermission
    setTimeout(() => {
      match.currentQuestionIndex += 1;
      if (match.currentQuestionIndex < match.questions.length) {
        this.startQuestion(io, matchId);
      } else {
        this.endMatch(io, matchId, 'normal');
      }
    }, 3000);
  }

  /**
   * Fair Play / Anti-Cheat: Record tab switch warning for player
   * Warning on strikes 1 and 2; disqualification + forfeit win on strike 3
   */
  recordTabWarning(io, socketId, matchId) {
    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') return;

    const player = Object.values(match.players).find((p) => p.socketId === socketId);
    if (!player) return;

    player.tabWarnings = (player.tabWarnings || 0) + 1;
    const opponent = Object.values(match.players).find((p) => p.userId !== player.userId);

    console.warn(
      `[Anti-Cheat] Player ${player.username} switched tab (${player.tabWarnings}/3) in match ${matchId}`
    );

    if (player.tabWarnings >= 3) {
      // 3 strikes -> Disqualify player immediately and award win to opponent
      io.to(player.socketId).emit('tab_warning', {
        strikeCount: player.tabWarnings,
        maxStrikes: 3,
        kicked: true,
        message: 'Disqualified! You exceeded the maximum allowed tab switches (3/3 strikes).',
      });

      if (opponent) {
        io.to(opponent.socketId).emit('opponent_tab_warning', {
          strikeCount: player.tabWarnings,
          maxStrikes: 3,
          opponentUsername: player.username,
          opponentKicked: true,
          message: `${player.username} was disqualified for repeated tab switching. You win by default!`,
        });
      }

      return this.endMatch(io, matchId, 'tab_switch_forfeit', opponent ? opponent.userId : null);
    } else {
      // Strikes 1 or 2 -> Warn user and notify opponent
      const remaining = 3 - player.tabWarnings;
      io.to(player.socketId).emit('tab_warning', {
        strikeCount: player.tabWarnings,
        maxStrikes: 3,
        remaining,
        kicked: false,
        message: `Fair Play Warning (${player.tabWarnings}/3 strikes): Do not switch tabs during a duel! ${remaining} more strike(s) will result in immediate disqualification.`,
      });

      if (opponent) {
        io.to(opponent.socketId).emit('opponent_tab_warning', {
          strikeCount: player.tabWarnings,
          maxStrikes: 3,
          opponentUsername: player.username,
          opponentKicked: false,
          message: `Fair play notice: ${player.username} switched away from the quiz window (Strike ${player.tabWarnings}/3).`,
        });
      }
    }
  }

  /**
   * Conclude the match and calculate final results (FR-02, Student 5 hook)
   * Idempotent: checks state first and clears timers.
   */
  async endMatch(io, matchId, reason = 'normal', forfeitWinnerId = null, leaverUserId = null) {
    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') return;

    match.state = 'finished';
    if (match.timer) {
      clearInterval(match.timer);
      match.timer = null;
    }
    if (match.forfeitTimer) {
      clearTimeout(match.forfeitTimer);
      match.forfeitTimer = null;
    }

    const playersList = Object.values(match.players);
    const p1 = playersList[0];
    const p2 = playersList[1];

    let winnerId = forfeitWinnerId;
    if (reason === 'normal') {
      if (p1.score > p2.score) winnerId = p1.userId;
      else if (p2.score > p1.score) winnerId = p2.userId;
      else winnerId = null; // Draw
    } else if (reason === 'abandoned') {
      winnerId = null; // Both players gone
    }

    // Resolve leaver if forfeit
    let resolvedLeaverId = leaverUserId;
    if (!resolvedLeaverId && (reason === 'opponent_forfeit' || reason === 'tab_switch_forfeit') && winnerId) {
      const loser = playersList.find((p) => p.userId !== winnerId);
      if (loser) resolvedLeaverId = loser.userId;
    }

    const isForfeit = reason === 'opponent_forfeit' || reason === 'tab_switch_forfeit';
    const p1AnswersCount = p1.answers ? Object.keys(p1.answers).length : 0;
    const p2AnswersCount = p2.answers ? Object.keys(p2.answers).length : 0;
    const answeredCount = Math.max(p1AnswersCount, p2AnswersCount);

    // Call XP Hook for Student 5
    const xpAwards = await awardMatchXP({
      matchId,
      category: match.category,
      player1: p1,
      player2: p2,
      winnerId,
      reason,
      totalQuestions: match.questions.length,
      questionIds: match.questionIds || [],
    });

    const finalPayload = {
      matchId,
      reason,
      winnerId,
      isDraw: winnerId === null && !isForfeit,
      isForfeit,
      leaverUserId: resolvedLeaverId,
      answeredCount,
      xpExplanation: isForfeit ? (answeredCount < 2 ? 'Match ended early, no XP awarded' : 'Forfeit win +10 XP') : '',
      finalScores: this.getScores(match),
      players: playersList.map((p) => {
        const uId = p.userId?.toString();
        const award = xpAwards[p.userId] || (uId && xpAwards[uId]) || {};
        const isWinner = p.userId === winnerId;
        const isLeaver = resolvedLeaverId && p.userId === resolvedLeaverId;

        let xpExplanation = '';
        if (isForfeit) {
          if (isWinner) {
            xpExplanation = answeredCount < 2 ? 'Match ended early, no XP awarded' : 'Forfeit win +10 XP';
          } else {
            xpExplanation = 'Match forfeited (0 XP)';
          }
        }

        return {
          userId: p.userId,
          username: p.username,
          score: p.score,
          isWinner,
          isLeaver,
          xpExplanation,
          xpAwarded: award.totalXpGain || award.xpAwarded || 0,
          streakBonus: award.streakBonus || 0,
          streakExtended: Boolean(award.streakExtended),
          currentStreak: award.currentStreak || 0,
          longestStreak: award.longestStreak || 0,
          newTotalXP: award.newTotalXP,
          oldRank: award.oldRank,
          newRank: award.rank,
          isRankUp: Boolean(award.isRankUp),
          newBadges: award.newBadges || [],
        };
      }),
    };

    io.to(match.room).emit('match_ended', finalPayload);
    console.log(`[Match Engine] Match ${matchId} concluded. Reason: ${reason}, Winner: ${winnerId || 'Draw'}`);

    // Immediately free connected players to queue a new match without waiting 30s,
    // while keeping match metadata briefly for late reconnect messages & rematch lookup.
    for (const p of playersList) {
      if (this.socketToMatch.get(p.socketId) === matchId) {
        this.socketToMatch.delete(p.socketId);
      }
      if (p.connected && this.userToMatch.get(p.userId) === matchId) {
        this.userToMatch.delete(p.userId);
      }
    }

    // Cleanup remaining match metadata after a 30s retention window
    setTimeout(() => {
      this.cleanupMatch(matchId);
    }, 30000);
  }

  /**
   * Handle unexpected player disconnection (NFR-04)
   * 30-second grace period with visible countdown
   */
  async handleDisconnect(io, socketId) {
    const matchId = this.socketToMatch.get(socketId);
    if (!matchId) return;

    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') return;

    const disconnectedPlayer = Object.values(match.players).find(
      (p) => p.socketId === socketId
    );
    if (!disconnectedPlayer) return;

    disconnectedPlayer.connected = false;
    const opponent = Object.values(match.players).find(
      (p) => p.userId !== disconnectedPlayer.userId
    );

    // If both players are disconnected -> abandon match immediately (no winner, no XP)
    if (opponent && !opponent.connected) {
      console.log(`[Match Engine] Both players disconnected from ${matchId}. Match abandoned.`);
      if (match.forfeitTimer) {
        clearTimeout(match.forfeitTimer);
        match.forfeitTimer = null;
      }
      return await this.endMatch(io, matchId, 'abandoned', null);
    }

    console.log(
      `[Match Engine] Player ${disconnectedPlayer.username} disconnected from ${matchId}. Starting 30s reconnect grace period.`
    );

    // Notify opponent of disconnect and 30s grace timer
    io.to(match.room).emit('opponent_disconnected', {
      disconnectedUserId: disconnectedPlayer.userId,
      disconnectedUsername: disconnectedPlayer.username,
      gracePeriodSeconds: 30,
      message: 'Opponent disconnected. Waiting up to 30s.',
    });

    // Start 30-second forfeit countdown (NFR-04)
    match.forfeitTimer = setTimeout(() => {
      if (!disconnectedPlayer.connected && match.state !== 'finished') {
        console.log(
          `[Match Engine] 30s grace period expired. Forfeiting match in favor of ${opponent ? opponent.username : 'Opponent'}.`
        );
        this.recordUserForfeit(disconnectedPlayer.userId);
        this.endMatch(io, matchId, 'opponent_forfeit', opponent ? opponent.userId : null, disconnectedPlayer.userId);
      }
    }, 30000);
  }

  /**
   * Handle player reconnection and state synchronization (NFR-04)
   */
  handleReconnect(io, socket, userId) {
    const matchId = this.userToMatch.get(userId);
    if (!matchId) {
      return { success: false, message: 'No active match found for this user.' };
    }

    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') {
      return {
        success: false,
        matchEnded: true,
        message: 'You were away too long, so the match was forfeited.',
      };
    }

    const player = match.players[userId];
    if (!player) {
      return { success: false, message: 'User does not belong to this match.' };
    }

    // Cancel forfeit timer immediately
    if (match.forfeitTimer) {
      clearTimeout(match.forfeitTimer);
      match.forfeitTimer = null;
    }

    // Two tabs with same account: session takeover without forfeit
    const oldSocketId = player.socketId;
    if (oldSocketId && oldSocketId !== socket.id) {
      io.to(oldSocketId).emit('session_replaced', {
        message: 'Session moved to another device or tab.',
      });
      this.socketToMatch.delete(oldSocketId);
    }

    // Update socket mapping
    player.socketId = socket.id;
    player.connected = true;
    this.socketToMatch.set(socket.id, matchId);

    socket.join(match.room);

    // Notify opponent of reconnection: clears banner immediately
    socket.to(match.room).emit('opponent_reconnected', {
      userId: player.userId,
      username: player.username,
      message: 'Opponent reconnected.',
    });

    const currentQuestion = match.questions[match.currentQuestionIndex];
    const sanitizedQuestion = currentQuestion
      ? sanitizeQuestionForClient(
          currentQuestion,
          match.currentQuestionIndex,
          match.questions.length
        )
      : null;

    const opponentPlayer = Object.values(match.players).find((p) => p.userId !== userId);

    // Send complete match synchronization snapshot
    const syncPayload = {
      matchId: match.id,
      state: match.state,
      currentQuestionIndex: match.currentQuestionIndex,
      totalQuestions: match.questions.length,
      currentQuestion: sanitizedQuestion,
      remainingSeconds: match.remainingSeconds,
      scores: this.getScores(match),
      hasAnsweredCurrent: player.answers[match.currentQuestionIndex] !== undefined,
      opponent: opponentPlayer
        ? {
            userId: opponentPlayer.userId,
            username: opponentPlayer.username,
            displayName: opponentPlayer.displayName || opponentPlayer.username,
            avatarUrl: opponentPlayer.avatarUrl || '',
            xp: opponentPlayer.xp || 0,
            rank: opponentPlayer.rank || 'Bronze',
          }
        : null,
    };

    socket.emit('match_sync', syncPayload);
    console.log(`[Match Engine] Player ${player.username} reconnected to ${matchId}`);

    return { success: true, matchId };
  }

  /**
   * Returns matchId only if the user is in a non-finished (active) match.
   */
  getActiveMatchIdForUser(userId) {
    if (!userId) return null;
    const matchId = this.userToMatch.get(userId.toString()) || this.userToMatch.get(userId);
    if (!matchId) return null;
    const match = this.matches.get(matchId);
    if (!match || match.state === 'finished') {
      return null;
    }
    return matchId;
  }

  getScores(match) {
    const scores = {};
    for (const p of Object.values(match.players)) {
      scores[p.userId] = p.score;
    }
    return scores;
  }

  cleanupMatch(matchId) {
    const match = this.matches.get(matchId);
    if (!match) return;

    for (const p of Object.values(match.players)) {
      if (this.userToMatch.get(p.userId) === matchId) {
        this.userToMatch.delete(p.userId);
      }
      if (this.socketToMatch.get(p.socketId) === matchId) {
        this.socketToMatch.delete(p.socketId);
      }
    }
    this.matches.delete(matchId);
  }
}

module.exports = new MatchManager();
