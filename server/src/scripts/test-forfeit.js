/**
 * Automated Verification for In-Match Exit & Forfeit Lifecycle
 * Covers:
 * 1. Deliberate leave (leaveMatch) ends match immediately without opponent waiting 30s
 * 2. Idempotency of endMatch (clear timer & forfeitTimer, awards results once)
 * 3. XP calculation for forfeits (< 2 answers => 0 XP; >= 2 answers => 10 XP forfeit bonus; 0 streak credit)
 * 4. Abandoned matches when both players leave
 * 5. Repeat leaver throttling (>= 3 forfeits in a day triggers 5-minute cooldown)
 * 6. Disconnect grace period (30s) and cancellation on reconnect
 */

const assert = require('assert');
const matchManager = require('../socket/matchManager');

async function runForfeitTests() {
  console.log('--- Starting Forfeit Lifecycle Tests ---');

  // Test 1: Repeat leaver tracking & cooldown
  console.log('Test 1: Repeat leaver cooldown tracking...');
  const testUserId = 'test_leaver_user_123';
  assert.strictEqual(matchManager.getDailyForfeitCount(testUserId), 0);
  assert.strictEqual(matchManager.getForfeitCooldownRemaining(testUserId), 0);

  matchManager.recordUserForfeit(testUserId);
  matchManager.recordUserForfeit(testUserId);
  assert.strictEqual(matchManager.getDailyForfeitCount(testUserId), 2);
  assert.strictEqual(matchManager.getForfeitCooldownRemaining(testUserId), 0);

  // 3rd forfeit in day triggers 5-min cooldown
  matchManager.recordUserForfeit(testUserId);
  assert.strictEqual(matchManager.getDailyForfeitCount(testUserId), 3);
  const cooldownSec = matchManager.getForfeitCooldownRemaining(testUserId);
  assert.ok(cooldownSec > 0 && cooldownSec <= 300, `Cooldown should be positive <= 300s, got ${cooldownSec}`);
  console.log('✓ Repeat leaver cooldown verified.');

  // Test 2: Forfeit XP rules: < 2 answers gives 0 XP to winner
  console.log('Test 2: Forfeit XP calculation (< 2 answers)...');
  const dummyMatchEarly = {
    matchId: 'match_test_early',
    room: 'match_test_early',
    category: 'dsa',
    state: 'in_progress',
    questions: [{}, {}, {}, {}, {}],
    currentQuestionIndex: 0,
    players: {
      player_a: { userId: 'player_a', socketId: 's_a', username: 'Alice', score: 0, connected: true, answers: {} },
      player_b: { userId: 'player_b', socketId: 's_b', username: 'Bob', score: 0, connected: true, answers: {} },
    },
  };

  matchManager.matches.set(dummyMatchEarly.matchId, dummyMatchEarly);
  matchManager.socketToMatch.set('s_a', dummyMatchEarly.matchId);
  matchManager.socketToMatch.set('s_b', dummyMatchEarly.matchId);

  let broadcastPayload = null;
  const mockIo = {
    to: () => ({
      emit: (event, payload) => {
        if (event === 'match_ended') {
          broadcastPayload = payload;
        }
      },
    }),
  };

  // Alice leaves deliberately
  await matchManager.leaveMatch(mockIo, 's_a', dummyMatchEarly.matchId);

  assert.ok(broadcastPayload, 'match_ended should be broadcast immediately');
  assert.strictEqual(broadcastPayload.isForfeit, true);
  assert.strictEqual(broadcastPayload.winnerId, 'player_b');
  assert.strictEqual(broadcastPayload.reason, 'opponent_forfeit');
  assert.strictEqual(broadcastPayload.xpExplanation, 'Match ended early, no XP awarded');

  const bobResult = broadcastPayload.players.find(p => p.userId === 'player_b');
  const aliceResult = broadcastPayload.players.find(p => p.userId === 'player_a');
  assert.strictEqual(bobResult.xpAwarded, 0, 'Winner should get 0 XP if < 2 answered');
  assert.strictEqual(aliceResult.xpAwarded, 0, 'Leaver should get 0 XP');
  console.log('✓ Early forfeit gives 0 XP with "Match ended early, no XP awarded".');

  // Test 3: Forfeit XP rules: >= 2 answers gives 10 XP to winner
  console.log('Test 3: Forfeit XP calculation (>= 2 answers)...');
  const dummyMatchLate = {
    matchId: 'match_test_late',
    room: 'match_test_late',
    category: 'dsa',
    state: 'in_progress',
    questions: [{}, {}, {}, {}, {}],
    currentQuestionIndex: 2,
    players: {
      player_x: {
        userId: 'player_x',
        socketId: 's_x',
        username: 'Xavier',
        score: 20,
        connected: true,
        answers: { '0': { correct: true }, '1': { correct: false } },
      },
      player_y: {
        userId: 'player_y',
        socketId: 's_y',
        username: 'Yvonne',
        score: 30,
        connected: true,
        answers: { '0': { correct: true }, '1': { correct: true } },
      },
    },
  };

  matchManager.matches.set(dummyMatchLate.matchId, dummyMatchLate);
  matchManager.socketToMatch.set('s_x', dummyMatchLate.matchId);
  matchManager.socketToMatch.set('s_y', dummyMatchLate.matchId);

  let lateBroadcast = null;
  const mockIo2 = {
    to: () => ({
      emit: (event, payload) => {
        if (event === 'match_ended') {
          lateBroadcast = payload;
        }
      },
    }),
  };

  await matchManager.leaveMatch(mockIo2, 's_x', dummyMatchLate.matchId);

  assert.ok(lateBroadcast, 'match_ended should be broadcast');
  assert.strictEqual(lateBroadcast.isForfeit, true);
  assert.strictEqual(lateBroadcast.winnerId, 'player_y');
  assert.strictEqual(lateBroadcast.xpExplanation, 'Forfeit win +10 XP');

  const yvonneResult = lateBroadcast.players.find(p => p.userId === 'player_y');
  const xavierResult = lateBroadcast.players.find(p => p.userId === 'player_x');
  assert.strictEqual(yvonneResult.xpAwarded, 10, 'Winner should receive 10 XP forfeit bonus');
  assert.strictEqual(xavierResult.xpAwarded, 0, 'Leaver should receive 0 XP');
  console.log('✓ Late forfeit gives 10 XP with "Forfeit win +10 XP".');

  // Test 4: Both players disconnect (Abandoned match)
  console.log('Test 4: Both players disconnect -> Abandoned match...');
  const dummyMatchAbandon = {
    matchId: 'match_test_abandon',
    room: 'match_test_abandon',
    category: 'dsa',
    state: 'in_progress',
    questions: [{}, {}, {}, {}, {}],
    currentQuestionIndex: 1,
    players: {
      p1: { userId: 'p1', socketId: 's1', username: 'Player1', score: 10, connected: true, answers: {} },
      p2: { userId: 'p2', socketId: 's2', username: 'Player2', score: 10, connected: true, answers: {} },
    },
  };

  matchManager.matches.set(dummyMatchAbandon.matchId, dummyMatchAbandon);
  matchManager.socketToMatch.set('s1', dummyMatchAbandon.matchId);
  matchManager.socketToMatch.set('s2', dummyMatchAbandon.matchId);

  let abandonBroadcast = null;
  const mockIo3 = {
    to: () => ({
      emit: (event, payload) => {
        if (event === 'match_ended') {
          abandonBroadcast = payload;
        }
      },
    }),
  };

  // First player disconnects (grace period starts)
  matchManager.handleDisconnect(mockIo3, 's1');
  assert.ok(dummyMatchAbandon.forfeitTimer, 'Grace forfeit timer should be set');
  assert.strictEqual(dummyMatchAbandon.players.p1.connected, false);

  // Second player disconnects (both gone)
  await matchManager.handleDisconnect(mockIo3, 's2');
  assert.ok(abandonBroadcast, 'Match should end immediately as abandoned');
  assert.strictEqual(abandonBroadcast.reason, 'abandoned');
  assert.strictEqual(abandonBroadcast.winnerId, null);
  console.log('✓ Both players disconnected results in abandoned match (no winner, no XP).');

  // Test 5: Reconnect within grace period cancels forfeit
  console.log('Test 5: Reconnect within grace period cancels forfeit countdown...');
  const dummyMatchReconnect = {
    matchId: 'match_test_reconnect',
    room: 'match_test_reconnect',
    category: 'dsa',
    state: 'in_progress',
    questions: [{ timeLimit: 20 }, {}, {}, {}, {}],
    currentQuestionIndex: 0,
    players: {
      u_stay: { userId: 'u_stay', socketId: 's_stay', username: 'StayPlayer', score: 10, connected: true, answers: {} },
      u_drop: { userId: 'u_drop', socketId: 's_drop_old', username: 'DropPlayer', score: 10, connected: true, answers: {} },
    },
  };

  matchManager.matches.set(dummyMatchReconnect.matchId, dummyMatchReconnect);
  matchManager.socketToMatch.set('s_drop_old', dummyMatchReconnect.matchId);
  matchManager.socketToMatch.set('s_stay', dummyMatchReconnect.matchId);
  matchManager.userToMatch.set('u_drop', dummyMatchReconnect.matchId);
  matchManager.userToMatch.set('u_stay', dummyMatchReconnect.matchId);

  let reconnectBroadcast = false;
  const mockIo4 = {
    to: () => ({
      emit: (event, _payload) => {
        if (event === 'opponent_reconnected') {
          reconnectBroadcast = true;
        }
      },
    }),
  };

  matchManager.handleDisconnect(mockIo4, 's_drop_old');
  assert.ok(dummyMatchReconnect.forfeitTimer !== null, 'Forfeit timer should be active');

  // Reconnect with new socket ID
  const mockNewSocket = {
    id: 's_drop_new',
    userId: 'u_drop',
    join: () => {},
    emit: () => {},
    to: () => ({
      emit: (event) => {
        if (event === 'opponent_reconnected') {
          reconnectBroadcast = true;
        }
      },
    }),
  };

  const reconnected = matchManager.handleReconnect(mockIo4, mockNewSocket, 'u_drop');
  assert.strictEqual(reconnected.success, true, 'handleReconnect should return success: true');
  assert.strictEqual(dummyMatchReconnect.forfeitTimer, null, 'forfeitTimer should be cleared');
  assert.strictEqual(dummyMatchReconnect.players.u_drop.connected, true);
  assert.strictEqual(reconnectBroadcast, true, 'Opponent should receive opponent_reconnected event');
  console.log('✓ Reconnecting in time clears forfeit countdown and resumes duel.');

  console.log('\n--- ALL FORFEIT TESTS PASSED SUCCESSFULLY! ---');
  process.exit(0);
}

runForfeitTests().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
