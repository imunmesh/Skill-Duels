const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const authRoutes = require('./routes/auth.routes');
const testRoutes = require('./routes/test.routes');
const categoryRoutes = require('./routes/category.routes');
const questionRoutes = require('./routes/question.routes');
const leaderboardRoutes = require('./routes/leaderboard.routes');
const profileRoutes = require('./routes/profile.routes');
const { notFound, errorHandler } = require('./middleware/error.middleware');
const { apiLimiter } = require('./middleware/rateLimiter');

const app = express();

// Trust reverse proxy in production so rate limiter identifies real client IPs (NFR-03)
if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
}

// Security headers with Helmet (NFR-03)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// General API rate limiter (NFR-03)
app.use('/api', apiLimiter);

// Enable Cross-Origin Resource Sharing (configurable for frontend client)
const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);

// Body Parsing Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve Uploaded Files Statically (e.g. /uploads/avatars/...)
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Server Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'UP',
    timestamp: new Date().toISOString(),
    service: 'SkillDuels Backend API',
  });
});

// Public Platform Statistics Endpoint (real counts of registered players & matches)
app.get('/api/stats', async (req, res) => {
  try {
    const User = require('./models/User');
    const Match = require('./models/Match');
    const [totalUsers, totalMatches] = await Promise.all([
      User.countDocuments(),
      Match.countDocuments(),
    ]);
    res.status(200).json({
      success: true,
      totalUsers,
      totalMatches,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve platform statistics',
      error: err.message,
    });
  }
});

// Public Game Configuration Endpoint (Task 6)
app.get('/api/config', (req, res) => {
  const gameConfig = require('./config/constants');
  res.status(200).json({
    success: true,
    config: {
      questionSeconds: gameConfig.QUESTION_SECONDS,
      questionsPerMatch: gameConfig.QUESTIONS_PER_MATCH,
      scoring: gameConfig.SCORING,
      xp: gameConfig.XP_RULES,
      streak: gameConfig.STREAK_RULES,
      rematch: gameConfig.REMATCH_RULES,
      tiers: gameConfig.TIERS,
    },
  });
});

// Mount Feature API Routes
app.use('/api/auth', authRoutes);
if (process.env.NODE_ENV !== 'production') {
  app.use('/api/test', testRoutes);
}
app.use('/api/categories', categoryRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api', profileRoutes);

// Fallback 404 handler for unknown routes
app.use(notFound);

// Centralized error handler
app.use(errorHandler);

module.exports = app;
