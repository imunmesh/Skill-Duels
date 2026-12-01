const { Server } = require('socket.io');
const { authenticateSocket } = require('../middleware/auth.middleware');
const matchmaking = require('./matchmaking');
const matchManager = require('./matchManager');
const { checkCategoryPlayable, QUESTIONS_PER_MATCH, ERROR_CODES } = require('./questionService');
const {
  registerRematchHandlers,
  handleSocketDisconnectRematch,
  cancelPendingRematchesForUser,
} = require('./rematch');
const { isThrottled } = require('./throttler');
const { MATCHMAKING_TIMEOUT_SECONDS } = require('../config/constants');

/**
 * Configure and initialize Socket.IO server (FR-03, FR-04, FR-05)
 * @param {import('http').Server} httpServer
 * @returns {Server}
 */
const initSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  // Enforce JWT authentication on connection handshake (NFR-03)
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const userId = socket.user._id ? socket.user._id.toString() : socket.user.id;
    const username = socket.user.username;

    console.log(`[Socket.IO] Client connected: ${username} (Socket: ${socket.id}, User: ${userId})`);

    // Each socket joins a room named after its userId on connect (so targeted events can be emitted to user)
    socket.join(userId);

    // Register Rematch event handlers (rematchRequest, rematchDecline)
    registerRematchHandlers(io, socket);

    // Check if user has an ongoing match they can reconnect to
    const activeMatchId = matchManager.getActiveMatchIdForUser(userId);
    if (activeMatchId) {
      socket.emit('reconnect_available', {
        matchId: activeMatchId,
        message: 'You have an active match in progress. Send reconnect_match to rejoin.',
      });
    }

    /**
     * Event: Join Matchmaking Queue / Find Opponent (FR-03, NFR-03)
     * Payload: { category?: 'technical' | 'aptitude' | 'logical' | 'dsa' | 'ml' | 'web-dev' }
     */
    const handleFindOpponent = async ({ category = 'technical' } = {}) => {
      try {
        if (isThrottled(socket, 'findOpponent', 800)) {
          return;
        }

        // Cancel any pending rematch involving this user since they are queueing for another battle
        cancelPendingRematchesForUser(io, userId, 'left');

        // 1. Double-click prevention: do not enqueue if already queued or actively matching
        if (matchmaking.isQueued(socket.id) || matchmaking.isQueued(userId)) {
          console.warn(`[Matchmaking] Duplicate queue attempt prevented for ${username}`);
          return;
        }

        // 2. Repeat leaver cooldown check: 3+ forfeits in a day incurs a temporary cooldown
        const cooldownSec = matchManager.getForfeitCooldownRemaining(userId);
        if (cooldownSec > 0) {
          const count = matchManager.getDailyForfeitCount(userId);
          socket.emit('matchError', {
            code: 'FORFEIT_COOLDOWN',
            message: `Matchmaking paused: You have forfeited ${count} times today. Please wait ${cooldownSec}s before queueing again.`,
            category,
          });
          return;
        }

        // 2. Prevent queueing if already in an active match
        const activeOngoingMatch = matchManager.getActiveMatchIdForUser(userId);
        if (activeOngoingMatch) {
          socket.emit('matchError', {
            code: 'ACTIVE_MATCH_EXISTS',
            message: 'You already have a battle in progress. Please rejoin or finish it.',
            category,
          });
          return;
        }

        // 3. Check Point b): Verify that category has at least QUESTIONS_PER_MATCH (5) active questions
        const checkResult = await checkCategoryPlayable(category);
        if (!checkResult.playable) {
          console.warn(`[Matchmaking] Blocked queue join: ${checkResult.error?.message}`);
          const errorPayload = {
            code:
              checkResult.error?.code ||
              (checkResult.questionCount === 0
                ? ERROR_CODES.CATEGORY_HAS_NO_QUESTIONS
                : ERROR_CODES.CATEGORY_NOT_ENOUGH_QUESTIONS),
            message:
              checkResult.error?.message ||
              `Category ${category} does not have enough active questions.`,
            category: checkResult.categoryName || category,
            available: checkResult.questionCount,
            required: QUESTIONS_PER_MATCH,
          };

          // Emit matchError and queue_error ONLY to this player socket
          socket.emit('matchError', errorPayload);
          socket.emit('queue_error', errorPayload);
          return;
        }

        // 4. Edge Case: Check if player disconnected during the async validation
        if (!socket.connected) {
          matchmaking.dequeue(socket.id);
          matchmaking.dequeue(userId);
          return;
        }

        // 5. Add to queue and pair when opponent is found
        matchmaking.enqueue(
          {
            userId,
            username,
            displayName: socket.user.displayName || username,
            avatarUrl: socket.user.avatarUrl || '',
            xp: socket.user.xp || 0,
            rank: socket.user.rank || 'Bronze',
            socketId: socket.id,
            category,
          },
          (player1, player2, matchedCategory) => {
            // Pair players into room and start match (Check Point c runs inside createMatch)
            matchManager.createMatch(io, player1, player2, matchedCategory);
          },
          (timedOutPlayer, timedOutCategory) => {
            const playerSocket = io.sockets.sockets.get(timedOutPlayer.socketId);
            if (playerSocket) {
              const timeoutPayload = {
                code: 'QUEUE_TIMEOUT',
                message: 'Oops! No opponent found within 20 seconds. Please try again.',
                category: timedOutCategory,
                timeoutSeconds: MATCHMAKING_TIMEOUT_SECONDS || 20,
              };
              playerSocket.emit('queue_timeout', timeoutPayload);
              playerSocket.emit('matchmaking_timeout', timeoutPayload);
            }
          }
        );

        socket.emit('queue_joined', {
          category,
          categoryName: checkResult.categoryName,
          inCategory: matchmaking.getQueueSize(category),
          totalQueued: matchmaking.getTotalQueued(),
          timeoutSeconds: MATCHMAKING_TIMEOUT_SECONDS,
          message: `Searching for an opponent in '${checkResult.categoryName}'...`,
        });
      } catch (err) {
        console.error('[Socket] Error in handleFindOpponent:', err.message);
      }
    };

    socket.on('findOpponent', handleFindOpponent);
    socket.on('join_queue', handleFindOpponent);

    /**
     * Event: Request current queue status for category
     */
    socket.on('get_queue_status', ({ category } = {}) => {
      try {
        socket.emit('queue_status', matchmaking.getQueueStatus(category));
      } catch (err) {
        console.error('[Socket] Error in get_queue_status:', err.message);
      }
    });

    /**
     * Event: Leave Matchmaking Queue
     */
    socket.on('leave_queue', () => {
      try {
        const removed = matchmaking.dequeue(socket.id);
        socket.emit('queue_left', { success: removed });
      } catch (err) {
        console.error('[Socket] Error in leave_queue:', err.message);
      }
    });

    /**
     * Event: Submit Question Answer (FR-05, AC-02, NFR-03)
     * Payload: { matchId: string, questionIndex: number, selectedOptionIndex: number }
     */
    socket.on('submit_answer', (data, callback) => {
      try {
        if (!data || typeof data !== 'object') {
          if (typeof callback === 'function') callback({ success: false, error: 'Invalid payload' });
          return;
        }
        if (typeof data.matchId !== 'string' || !Number.isInteger(data.questionIndex) || !Number.isInteger(data.selectedOptionIndex)) {
          if (typeof callback === 'function') callback({ success: false, error: 'Invalid payload types' });
          return;
        }
        if (isThrottled(socket, 'submit_answer', 200)) {
          if (typeof callback === 'function') {
            callback({ success: false, error: 'Throttled' });
          }
          return;
        }
        const result = matchManager.submitAnswer(io, socket.id, data);
        if (typeof callback === 'function') {
          callback(result);
        }
      } catch (err) {
        console.error('[Socket] Error in submit_answer:', err.message);
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error' });
        }
      }
    });

    /**
     * Event: Tab switch / Fair Play violation detected
     * Payload: { matchId: string }
     */
    socket.on('tab_switch_detected', ({ matchId } = {}) => {
      try {
        if (matchId) {
          matchManager.recordTabWarning(io, socket.id, matchId);
        }
      } catch (err) {
        console.error('[Socket] Error in tab_switch_detected:', err.message);
      }
    });

    /**
     * Event: Deliberate Leave Match by player (Immediate forfeit without waiting)
     */
    const handleLeaveMatch = ({ matchId } = {}, callback) => {
      try {
        const result = matchManager.leaveMatch(io, socket.id, matchId);
        if (typeof callback === 'function') {
          callback(result);
        }
      } catch (err) {
        console.error('[Socket] Error in leaveMatch:', err.message);
        if (typeof callback === 'function') {
          callback({ success: false, error: err.message });
        }
      }
    };

    socket.on('leaveMatch', handleLeaveMatch);
    socket.on('leave_match', handleLeaveMatch);

    /**
     * Event: Reconnect to active match (NFR-04)
     */
    socket.on('reconnect_match', (_data, callback) => {
      try {
        const result = matchManager.handleReconnect(io, socket, userId);
        if (typeof callback === 'function') {
          callback(result);
        }
      } catch (err) {
        console.error('[Socket] Error in reconnect_match:', err.message);
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Reconnect failed' });
        }
      }
    });

    /**
     * Event: Disconnect handler (NFR-04)
     */
    socket.on('disconnect', (reason) => {
      console.log(`[Socket.IO] Client disconnected: ${username} (${socket.id}) - Reason: ${reason}`);
      matchmaking.dequeue(socket.id);
      matchManager.handleDisconnect(io, socket.id);
      handleSocketDisconnectRematch(io, socket, userId);
    });
  });

  return io;
};

module.exports = initSocketServer;
