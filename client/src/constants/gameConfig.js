/**
 * SkillDuels Client Game Configuration (Task 6)
 * Kept in sync with server/src/config/constants.js
 */

export const GAME_CONFIG = {
  questionSeconds: 20,
  questionsPerMatch: 5,
  scoring: {
    baseQuestionPoints: 100,
    speedBonusMultiplier: 2.5,
    maxSpeedBonus: 50,
  },
  xp: {
    win: 50,
    participation: 15,
    draw: 25,
    forfeitWin: 10,
    forfeitLoss: 0,
    maxForfeitWinsPerDay: 3,
  },
  streak: {
    bonusPerDay: 10,
    maxBonus: 50,
    timezone: 'Asia/Kolkata',
  },
  rematch: {
    ttlSeconds: 15,
    maxPerPairPerDay: 5,
  },
};

export default GAME_CONFIG;
