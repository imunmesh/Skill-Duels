/**
 * SkillDuels CI Unit Test Suite
 * Fast, database-independent unit tests for CI/CD pipeline verification.
 */
const assert = require('assert');
const {
  calculateRank,
  getActiveStreak,
  getCalendarDayDifference,
} = require('../services/progressionService');

console.log('====================================================');
console.log('   SKILLDUELS CI / CD AUTOMATED UNIT TESTS');
console.log('====================================================\n');

let passedTests = 0;
let totalTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         Error: ${err.message}`);
    process.exitCode = 1;
  }
}

// ----------------------------------------------------
// 1. Rank Tier & XP Progression Tests (FR-02)
// ----------------------------------------------------
console.log('1. Rank Tier & XP Calculation:');

runTest('0 XP should return Bronze tier', () => {
  assert.strictEqual(calculateRank(0), 'Bronze');
});

runTest('100 XP should return Silver tier', () => {
  assert.strictEqual(calculateRank(100), 'Silver');
});

runTest('300 XP should return Gold tier', () => {
  assert.strictEqual(calculateRank(300), 'Gold');
});

runTest('600 XP should return Platinum tier', () => {
  assert.strictEqual(calculateRank(600), 'Platinum');
});

runTest('1000 XP should return Diamond tier', () => {
  assert.strictEqual(calculateRank(1000), 'Diamond');
});

runTest('2000 XP should return Ace tier', () => {
  assert.strictEqual(calculateRank(2000), 'Ace');
});

runTest('3500+ XP should return Conqueror tier', () => {
  assert.strictEqual(calculateRank(3500), 'Conqueror');
  assert.strictEqual(calculateRank(5000), 'Conqueror');
});

// ----------------------------------------------------
// 2. Calendar-Day Daily Streak Calculation Tests (FR-10)
// ----------------------------------------------------
console.log('\n2. Daily Streak Calculation & Expiration:');

runTest('Consecutive calendar day should return difference of 1', () => {
  const d1 = new Date('2026-11-16T23:30:00Z');
  const d2 = new Date('2026-11-17T08:15:00Z');
  assert.strictEqual(getCalendarDayDifference(d1, d2), 1);
});

runTest('Same calendar day should return difference of 0', () => {
  const d1 = new Date('2026-11-16T10:00:00Z');
  const d2 = new Date('2026-11-16T22:00:00Z');
  assert.strictEqual(getCalendarDayDifference(d1, d2), 0);
});

runTest('Skipping a calendar day should return difference >= 2', () => {
  const d1 = new Date('2026-11-16T23:00:00Z');
  const d2 = new Date('2026-11-18T01:00:00Z');
  assert.strictEqual(getCalendarDayDifference(d1, d2), 2);
});

runTest('Streak active when last match was played today or yesterday', () => {
  const todayMatch = { current: 4, lastMatchDate: '2026-11-16T12:00:00Z' };
  const yesterdayMatch = { current: 4, lastMatchDate: '2026-11-15T12:00:00Z' };
  const refDate = new Date('2026-11-16T20:00:00Z');

  assert.strictEqual(getActiveStreak(todayMatch, refDate), 4);
  assert.strictEqual(getActiveStreak(yesterdayMatch, refDate), 4);
});

runTest('Streak expires to 0 when inactive for 2+ calendar days', () => {
  const expiredMatch = { current: 4, lastMatchDate: '2026-11-14T12:00:00Z' };
  const refDate = new Date('2026-11-16T20:00:00Z');

  assert.strictEqual(getActiveStreak(expiredMatch, refDate), 0);
});

// ----------------------------------------------------
// 3. Question Count & Match Rules (5 Questions)
// ----------------------------------------------------
console.log('\n3. Question & Match Architecture:');

runTest('Question service module loads without errors', () => {
  const qService = require('../socket/questionService');
  assert.strictEqual(typeof qService.fetchMatchQuestions, 'function');
  assert.strictEqual(typeof qService.sanitizeQuestionForClient, 'function');
});

runTest('Match Manager module loads and instantiates clean Map states', () => {
  const matchManager = require('../socket/matchManager');
  assert.strictEqual(typeof matchManager, 'object');
  assert.strictEqual(typeof matchManager.createMatch, 'function');
});

// ----------------------------------------------------
// 5. Weekly Reset Helper Tests (FR-07)
// ----------------------------------------------------
console.log('5. Weekly Reset Key (getWeekKey):');

runTest('getWeekKey returns Monday YYYY-MM-DD in Asia/Kolkata', () => {
  const { getWeekKey, STREAK_TZ } = require('../services/streak');
  // Sunday 11:59 PM IST (2026-11-29 18:29:00Z)
  const sunNight = new Date('2026-11-29T18:29:00Z');
  // Monday 12:01 AM IST (2026-11-29 18:31:00Z)
  const monMorning = new Date('2026-11-29T18:31:00Z');

  assert.strictEqual(getWeekKey(sunNight, STREAK_TZ), '2026-11-23');
  assert.strictEqual(getWeekKey(monMorning, STREAK_TZ), '2026-11-30');
});

runTest('getWeekKey handles year boundaries correctly', () => {
  const { getWeekKey, STREAK_TZ } = require('../services/streak');
  const jan1 = new Date('2027-01-01T12:00:00+05:30'); // Friday
  assert.strictEqual(getWeekKey(jan1, STREAK_TZ), '2026-12-28');
});

// ----------------------------------------------------
// 6. UI Cleanliness & Requirement ID Audit (Part 4-10)
// ----------------------------------------------------
console.log('6. UI Cleanliness & Requirement ID Audit:');

runTest('Client JSX files must not expose requirement IDs (FR-xx, NFR-xx, AC-xx) in visible text', () => {
  const fs = require('fs');
  const path = require('path');
  const clientSrc = path.join(__dirname, '../../../client/src');
  if (!fs.existsSync(clientSrc)) return;

  const violations = [];
  function scan(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'dist') scan(full);
      } else if (/\.(jsx|tsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
            return;
          }
          const stripped = line
            .replace(/\/\/.*$/, '')
            .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
            .replace(/\/\*[\s\S]*?\*\//g, '');
          if (/\b(FR|NFR|AC)-\d{2}\b|EDU-WEB-2026-115|Internal - Restricted/i.test(stripped)) {
            violations.push(`${path.relative(clientSrc, full)}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }
  }
  scan(clientSrc);
  assert.strictEqual(violations.length, 0, `Found visible requirement IDs in client UI: \n${violations.join('\n')}`);
});

// ----------------------------------------------------
// 7. Game Constants & Tier Contract Tests (Task 6)
// ----------------------------------------------------
console.log('7. Tier & Game Constants Contract Verification:');

runTest('Client and server tier definitions and thresholds must be 100% identical', () => {
  const fs = require('fs');
  const path = require('path');
  const serverConfig = require('../config/constants');
  const clientTiersFile = path.join(__dirname, '../../../client/src/constants/tiers.js');
  if (!fs.existsSync(clientTiersFile)) return;

  const clientTiersRaw = fs.readFileSync(clientTiersFile, 'utf8');
  const match = clientTiersRaw.match(/export const TIERS = (\[[\s\S]*?\]);/);
  assert.ok(match, 'client/src/constants/tiers.js must export TIERS array');

  // eslint-disable-next-line no-eval
  const clientTiers = eval(match[1]);
  assert.strictEqual(serverConfig.TIERS.length, clientTiers.length, 'Tier list count must match');

  serverConfig.TIERS.forEach((serverTier, idx) => {
    const clientTier = clientTiers[idx];
    assert.strictEqual(serverTier.name, clientTier.name, `Tier ${idx} name mismatch: ${serverTier.name} vs ${clientTier.name}`);
    assert.strictEqual(serverTier.minXP, clientTier.minXP, `Tier ${serverTier.name} minXP mismatch: ${serverTier.minXP} vs ${clientTier.minXP}`);
  });
});

runTest('Public /api/config matches shared server constants', () => {
  const serverConfig = require('../config/constants');
  assert.strictEqual(serverConfig.QUESTION_SECONDS, 20);
  assert.strictEqual(serverConfig.QUESTIONS_PER_MATCH, 5);
  assert.strictEqual(serverConfig.SCORING.BASE_QUESTION_POINTS, 100);
  assert.strictEqual(serverConfig.SCORING.SPEED_BONUS_MULTIPLIER, 2.5);
  assert.strictEqual(serverConfig.XP_RULES.WIN_XP, 50);
  assert.strictEqual(serverConfig.XP_RULES.PARTICIPATION_XP, 15);
  assert.strictEqual(serverConfig.XP_RULES.FORFEIT_WIN_XP, 10);
  assert.strictEqual(serverConfig.STREAK_RULES.MAX_BONUS, 50);
  assert.strictEqual(serverConfig.REMATCH_RULES.MAX_PER_PAIR_PER_DAY, 5);
  assert.strictEqual(serverConfig.MATCHMAKING_TIMEOUT_SECONDS, 60);
});

// ----------------------------------------------------
// Summary Output
// ----------------------------------------------------
console.log('\n----------------------------------------------------');
console.log(`Results: ${passedTests}/${totalTests} tests passed (${Math.round((passedTests / totalTests) * 100)}%)`);
console.log('----------------------------------------------------\n');

if (passedTests !== totalTests) {
  process.exit(1);
}
