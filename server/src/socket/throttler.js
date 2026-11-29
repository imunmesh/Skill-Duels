/**
 * Per-socket rate throttling helper (NFR-03)
 * Prevents rapid-fire socket events from overwhelming the game server.
 *
 * @param {object} socket - Socket.IO socket instance
 * @param {string} event - Name of the event to throttle
 * @param {number} intervalMs - Minimum interval between calls in ms
 * @returns {boolean} True if throttled (should ignore/reject), false if allowed
 */
const isThrottled = (socket, event, intervalMs = 500) => {
  if (!socket) return false;
  if (!socket._throttles) {
    socket._throttles = new Map();
  }
  const now = Date.now();
  const lastTime = socket._throttles.get(event) || 0;
  if (now - lastTime < intervalMs) {
    return true;
  }
  socket._throttles.set(event, now);
  return false;
};

module.exports = {
  isThrottled,
};
