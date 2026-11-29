/**
 * SkillDuels Canonical Game Constants (Single Source of Truth - Task 6)
 */

const QUESTION_SECONDS = 20;
const QUESTIONS_PER_MATCH = 5;
const MATCHMAKING_TIMEOUT_SECONDS = 20;

const SCORING = {
  BASE_QUESTION_POINTS: 100,
  SPEED_BONUS_MULTIPLIER: 2.5,
  MAX_SPEED_BONUS: 50,
};

const XP_RULES = {
  WIN_XP: 50,
  PARTICIPATION_XP: 15,
  DRAW_XP: 25,
  FORFEIT_WIN_XP: 10,
  FORFEIT_LOSS_XP: 0,
  MAX_FORFEIT_WINS_PER_DAY: 3,
};

const STREAK_RULES = {
  BONUS_PER_DAY: 10,
  MAX_BONUS: 50,
  TIMEZONE: 'Asia/Kolkata',
};

const REMATCH_RULES = {
  TTL_MS: 15000,
  MAX_PER_PAIR_PER_DAY: 5,
};

const TIERS = [
  { name: 'Bronze', minXP: 0, color: '#cd7f32', icon: 'Medal' },
  { name: 'Silver', minXP: 100, color: '#94a3b8', icon: 'Medal' },
  { name: 'Gold', minXP: 300, color: '#f59e0b', icon: 'Trophy' },
  { name: 'Platinum', minXP: 600, color: '#22d3ee', icon: 'Shield' },
  { name: 'Diamond', minXP: 1000, color: '#818cf8', icon: 'Gem' },
  { name: 'Ace', minXP: 2000, color: '#ec4899', icon: 'Award' },
  { name: 'Conqueror', minXP: 3500, color: '#ef4444', icon: 'Crown' },
];

const ERROR_CODES = {
  CATEGORY_HAS_NO_QUESTIONS: 'CATEGORY_HAS_NO_QUESTIONS',
  CATEGORY_NOT_ENOUGH_QUESTIONS: 'CATEGORY_NOT_ENOUGH_QUESTIONS',
};

module.exports = {
  QUESTION_SECONDS,
  DEFAULT_QUESTION_TIME_LIMIT: QUESTION_SECONDS,
  QUESTIONS_PER_MATCH,
  MATCHMAKING_TIMEOUT_SECONDS,
  SCORING,
  XP_RULES,
  STREAK_RULES,
  REMATCH_RULES,
  TIERS,
  RANK_TIERS: [...TIERS].reverse(), // High to low for rank calculation
  ERROR_CODES,
  // Backwards compatibility aliases
  REMATCH_TTL_MS: REMATCH_RULES.TTL_MS,
  MAX_REMATCHES_PER_PAIR_PER_DAY: REMATCH_RULES.MAX_PER_PAIR_PER_DAY,
  STREAK_TZ: STREAK_RULES.TIMEZONE,
};
