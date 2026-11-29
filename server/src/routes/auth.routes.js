const express = require('express');
const router = express.Router();
const { register, login, getMe } = require('../controllers/auth.controller');
const { authenticateToken } = require('../middleware/auth.middleware');
const { authLimiter } = require('../middleware/rateLimiter');

/**
 * Public routes (Rate limited to 10 req/min - NFR-03)
 */
router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);

/**
 * Protected routes
 */
router.get('/me', authenticateToken, getMe);

module.exports = router;
