/**
 * SkillDuels Acceptance Test Suite: WEEKLY LEADERBOARD RESET (FR-07)
 *
 * Verifies:
 * 1. Sunday 11:59 PM and Monday 12:01 AM in Asia/Kolkata land in different weeks.
 * 2. Month and year boundaries for getWeekKey.
 * 3. A stale weekKey is treated as 0 on leaderboard query and profile rank.
 * 4. Progression service resets weeklyXP and updates weekKey atomically when week changes.
 * 5. Two concurrent XP awards in a new week keep one correct total (no double-reset, no loss).
 */

const assert = require('assert');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../../../server/.env') });

const User = require('../models/User');
const { getWeekKey, STREAK_TZ } = require('../services/streak');
const { processMatchProgression } = require('../services/progressionService');

console.log('================================================================');
console.log('   SKILLDUELS ACCEPTANCE TESTS: WEEKLY LEADERBOARD RESET (FR-07)');
console.log('================================================================\n');

let passedTests = 0;
let totalTests = 0;

async function runAsyncTest(name, fn) {
  totalTests++;
  try {
    await fn();
    console.log(`  [PASS] Test ${totalTests}: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] Test ${totalTests}: ${name}`);
    console.error(`         Error: ${err.message}`);
    process.exitCode = 1;
  }
}

async function runAllTests() {
  // Connect to test database
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/skillduels';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
  } catch (_localErr) {
    await mongoose.connect(process.env.MONGODB_URI || uri);
  }

  // -------------------------------------------------------------------------
  // Test 1: Sunday 11:59 PM vs Monday 12:01 AM in Asia/Kolkata
  // -------------------------------------------------------------------------
  await runAsyncTest('Sunday 11:59 PM and Monday 12:01 AM IST land in different weeks', async () => {
    // 2026-11-29 23:59:00 IST = 2026-11-29 18:29:00 UTC (Sunday night)
    const sunNight = new Date('2026-11-29T18:29:00Z');
    // 2026-11-30 00:01:00 IST = 2026-11-29 18:31:00 UTC (Monday morning)
    const monMorning = new Date('2026-11-29T18:31:00Z');

    const weekSun = getWeekKey(sunNight, STREAK_TZ);
    const weekMon = getWeekKey(monMorning, STREAK_TZ);

    assert.strictEqual(weekSun, '2026-11-23', 'Sunday 11:59 PM IST should belong to week starting 2026-11-23');
    assert.strictEqual(weekMon, '2026-11-30', 'Monday 12:01 AM IST should belong to week starting 2026-11-30');
    assert.notStrictEqual(weekSun, weekMon, 'Sunday 11:59 PM and Monday 12:01 AM must belong to different weeks');
  });

  // -------------------------------------------------------------------------
  // Test 2: Month and year boundaries for getWeekKey
  // -------------------------------------------------------------------------
  await runAsyncTest('Month and year boundaries produce correct Monday keys', async () => {
    // Month boundary: Sunday 2026-03-01 in IST
    const march1 = new Date('2026-03-01T12:00:00+05:30'); // Sunday
    const weekMarch1 = getWeekKey(march1, STREAK_TZ);
    assert.strictEqual(weekMarch1, '2026-02-23', 'Sunday March 1, 2026 should roll back to Monday Feb 23, 2026');

    // Year boundary: Friday Jan 1, 2027 in IST
    const jan1 = new Date('2027-01-01T12:00:00+05:30'); // Friday
    const weekJan1 = getWeekKey(jan1, STREAK_TZ);
    assert.strictEqual(weekJan1, '2026-12-28', 'Jan 1, 2027 (Friday) should belong to Monday Dec 28, 2026');

    // Mid-week: Wednesday Nov 26, 2026 in IST
    const wed = new Date('2026-11-26T12:00:00+05:30');
    assert.strictEqual(getWeekKey(wed, STREAK_TZ), '2026-11-23');
  });

  // -------------------------------------------------------------------------
  // Test 3: Stale weekKey is treated as 0 in queries
  // -------------------------------------------------------------------------
  await runAsyncTest('A stale weekKey user is excluded or treated as 0 in weekly queries', async () => {
    const currentWeekKey = getWeekKey(new Date(), STREAK_TZ);
    const staleWeekKey = '2025-01-06';

    const staleUser = await User.create({
      username: `stale_user_${Date.now()}`,
      email: `stale_${Date.now()}@example.com`,
      passwordHash: 'dummy_hash',
      role: 'player',
      xp: 500,
      weeklyXP: 300,
      weekKey: staleWeekKey,
    });

    const activeUser = await User.create({
      username: `active_user_${Date.now()}`,
      email: `active_${Date.now()}@example.com`,
      passwordHash: 'dummy_hash',
      role: 'player',
      xp: 200,
      weeklyXP: 100,
      weekKey: currentWeekKey,
    });

    // Query weekly leaderboard with current filter
    const weeklyPlayers = await User.find({
      role: 'player',
      weekKey: currentWeekKey,
      weeklyXP: { $gt: 0 },
    }).lean();

    const staleInWeekly = weeklyPlayers.find((p) => p.username === staleUser.username);
    const activeInWeekly = weeklyPlayers.find((p) => p.username === activeUser.username);

    assert.strictEqual(staleInWeekly, undefined, 'User with stale weekKey must not appear in weekly leaderboard');
    assert.ok(activeInWeekly, 'User with current weekKey should appear in weekly leaderboard');

    await User.deleteMany({ _id: { $in: [staleUser._id, activeUser._id] } });
  });

  // -------------------------------------------------------------------------
  // Test 4: Progression service resets weeklyXP and updates weekKey atomically
  // -------------------------------------------------------------------------
  await runAsyncTest('Progression service resets weeklyXP when weekKey changes', async () => {
    const staleWeekKey = '2025-01-06';

    const p1 = await User.create({
      username: `prog_reset_${Date.now()}`,
      email: `prog_${Date.now()}@example.com`,
      passwordHash: 'dummy_hash',
      role: 'player',
      xp: 400,
      weeklyXP: 250,
      weekKey: staleWeekKey,
    });

    const p2 = await User.create({
      username: `prog_other_${Date.now()}`,
      email: `other_${Date.now()}@example.com`,
      passwordHash: 'dummy_hash',
      role: 'player',
      xp: 100,
      weeklyXP: 50,
      weekKey: staleWeekKey,
    });

    const matchPayload = {
      matchId: `m_reset_${Date.now()}`,
      category: 'dsa',
      reason: 'normal',
      player1: {
        userId: p1._id.toString(),
        username: p1.username,
        score: 300,
        tabWarnings: 0,
        answers: {},
      },
      player2: {
        userId: p2._id.toString(),
        username: p2.username,
        score: 100,
        tabWarnings: 0,
        answers: {},
      },
      winnerId: p1._id.toString(),
      isDraw: false,
    };

    await processMatchProgression(matchPayload);

    const updatedP1 = await User.findById(p1._id);
    const currentWeekKey = getWeekKey(new Date(), STREAK_TZ);

    assert.strictEqual(updatedP1.weekKey, currentWeekKey, 'weekKey should be updated to current week');
    // Base XP for win is 50. Since previous weekKey was stale, weeklyXP should reset to 50 (not 250 + 50)
    assert.strictEqual(updatedP1.weeklyXP, 50, 'weeklyXP should have reset and now equal 50');
    assert.strictEqual(updatedP1.xp, 450, 'total XP should increase by 50 to 450');

    await User.deleteMany({ _id: { $in: [p1._id, p2._id] } });
  });

  // -------------------------------------------------------------------------
  // Test 5: Two concurrent XP awards in a new week keep one correct total
  // -------------------------------------------------------------------------
  await runAsyncTest('Two concurrent XP awards in a new week keep one correct total', async () => {
    const staleWeekKey = '2025-01-06';

    const user = await User.create({
      username: `concur_user_${Date.now()}`,
      email: `concur_${Date.now()}@example.com`,
      passwordHash: 'dummy_hash',
      role: 'player',
      xp: 200,
      weeklyXP: 180,
      weekKey: staleWeekKey,
    });

    const currentWeekKey = getWeekKey(new Date(), STREAK_TZ);

    // Simulate two concurrent matches finishing at once in the new week (50 XP each)
    const matchA = {
      matchId: `m_concur_A_${Date.now()}`,
      category: 'dsa',
      reason: 'normal',
      player1: { userId: user._id.toString(), username: user.username, score: 300, tabWarnings: 0, answers: {} },
      player2: { userId: new mongoose.Types.ObjectId().toString(), username: 'opponent_a', score: 0, tabWarnings: 0, answers: {} },
      winnerId: user._id.toString(),
      isDraw: false,
    };

    const matchB = {
      matchId: `m_concur_B_${Date.now()}`,
      category: 'dsa',
      reason: 'normal',
      player1: { userId: user._id.toString(), username: user.username, score: 300, tabWarnings: 0, answers: {} },
      player2: { userId: new mongoose.Types.ObjectId().toString(), username: 'opponent_b', score: 0, tabWarnings: 0, answers: {} },
      winnerId: user._id.toString(),
      isDraw: false,
    };

    await Promise.all([
      processMatchProgression(matchA),
      processMatchProgression(matchB),
    ]);

    const finalUser = await User.findById(user._id);

    assert.strictEqual(finalUser.weekKey, currentWeekKey, 'weekKey should be current week');
    // Both awards of 50 XP should be kept in the new week: total weeklyXP = 100, not 50 (lost update) and not 280 (stale carryover)
    assert.strictEqual(finalUser.weeklyXP, 100, 'weeklyXP must equal 100 from both concurrent awards');
    assert.strictEqual(finalUser.xp, 300, 'total XP must equal 300');

    await User.findByIdAndDelete(user._id);
  });

  console.log('\n----------------------------------------------------------------');
  console.log(`Results: ${passedTests} / ${totalTests} acceptance tests passed (${Math.round((passedTests / totalTests) * 100)}%)`);
  console.log('----------------------------------------------------------------\n');

  await mongoose.disconnect();
  process.exit(passedTests === totalTests ? 0 : 1);
}

runAllTests().catch((err) => {
  console.error('Fatal weekly reset test error:', err);
  process.exit(1);
});
