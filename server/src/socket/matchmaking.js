/**
 * Matchmaking Queue & Lobby System (FR-03)
 * Manages player matchmaking pool and pairs players into duel rooms.
 */

const { MATCHMAKING_TIMEOUT_SECONDS } = require('../config/constants');

class MatchmakingQueue {
  constructor() {
    // Map of category -> Array<{ userId, username, socketId, category, joinedAt }>
    this.queues = new Map();
    // Map of socketId -> timeout timer
    this.timeouts = new Map();
  }

  /**
   * Add a player to the queue
   * @param {Object} player - { userId, username, socketId, category }
   * @param {Function} onMatchFound - Callback when two players are paired
   * @param {Function} onTimeout - Callback when player in queue exceeds 20s timeout
   */
  enqueue(player, onMatchFound, onTimeout) {
    const category = player.category || 'technical';

    if (!this.queues.has(category)) {
      this.queues.set(category, []);
    }

    const queue = this.queues.get(category);

    // Prevent duplicate entry for same user or same socket
    const existingIndex = queue.findIndex(
      (p) => p.userId === player.userId || p.socketId === player.socketId
    );
    if (existingIndex !== -1) {
      queue.splice(existingIndex, 1);
    }

    // Clear any existing timeout for this socket
    if (this.timeouts.has(player.socketId)) {
      clearTimeout(this.timeouts.get(player.socketId));
      this.timeouts.delete(player.socketId);
    }

    // Check if another player is already waiting
    if (queue.length > 0) {
      const opponent = queue.shift();

      // Clear opponent's matchmaking timeout timer
      if (this.timeouts.has(opponent.socketId)) {
        clearTimeout(this.timeouts.get(opponent.socketId));
        this.timeouts.delete(opponent.socketId);
      }

      console.log(
        `[Matchmaking] Paired ${player.username} with ${opponent.username} for category '${category}'`
      );
      return onMatchFound(opponent, player, category);
    }

    // Otherwise, place player in queue
    queue.push({
      ...player,
      category,
      joinedAt: Date.now(),
    });

    // Schedule 20-second matchmaking timeout
    const timeoutDuration = (MATCHMAKING_TIMEOUT_SECONDS || 20) * 1000;
    const timeoutTimer = setTimeout(() => {
      this.dequeue(player.socketId);
      console.log(`[Matchmaking] Timeout: No opponent found for ${player.username} in '${category}' after ${MATCHMAKING_TIMEOUT_SECONDS || 20}s`);
      if (typeof onTimeout === 'function') {
        onTimeout(player, category);
      }
    }, timeoutDuration);

    this.timeouts.set(player.socketId, timeoutTimer);

    console.log(`[Matchmaking] ${player.username} joined queue for category '${category}' (Queue size: ${queue.length})`);
    return null;
  }

  /**
   * Check if a player is currently in any queue
   * @param {string} socketIdOrUserId
   * @returns {boolean}
   */
  isQueued(socketIdOrUserId) {
    for (const queue of this.queues.values()) {
      if (queue.some((p) => p.socketId === socketIdOrUserId || p.userId === socketIdOrUserId)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Remove a player from all queues (e.g. On disconnect or cancel)
   * @param {string} socketIdOrUserId
   */
  dequeue(socketIdOrUserId) {
    let removed = false;

    // Clear timeout if socketId matched
    if (this.timeouts.has(socketIdOrUserId)) {
      clearTimeout(this.timeouts.get(socketIdOrUserId));
      this.timeouts.delete(socketIdOrUserId);
    }

    for (const [category, queue] of this.queues.entries()) {
      const idx = queue.findIndex(
        (p) => p.socketId === socketIdOrUserId || p.userId === socketIdOrUserId
      );
      if (idx !== -1) {
        const [player] = queue.splice(idx, 1);
        if (this.timeouts.has(player.socketId)) {
          clearTimeout(this.timeouts.get(player.socketId));
          this.timeouts.delete(player.socketId);
        }
        console.log(`[Matchmaking] ${player.username} removed from queue '${category}'`);
        removed = true;
      }
    }
    return removed;
  }

  /**
   * Get queue length for a category
   */
  getQueueSize(category = 'technical') {
    return this.queues.get(category)?.length || 0;
  }

  /**
   * Get total number of players waiting across all queues
   */
  getTotalQueued() {
    let total = 0;
    for (const queue of this.queues.values()) {
      total += queue.length;
    }
    return total;
  }

  /**
   * Get detailed queue status for category and global
   */
  getQueueStatus(category = 'technical') {
    return {
      totalQueued: this.getTotalQueued(),
      categoryQueued: this.getQueueSize(category),
      category,
    };
  }
}

module.exports = new MatchmakingQueue();
