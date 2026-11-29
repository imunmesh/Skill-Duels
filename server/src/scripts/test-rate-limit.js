/**
 * SkillDuels Test Suite: RATE LIMITING (NFR-03)
 *
 * Verifies:
 * 1. General API requests within limit succeed.
 * 2. 10th login attempt within 1 minute succeeds/fails normally.
 * 3. 11th login attempt within 1 minute returns HTTP 429 Too Many Requests.
 * 4. 429 error response does not leak whether account exists.
 * 5. Socket throttling prevents spam without crashing.
 */

const assert = require('assert');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../../../server/.env') });

const app = require('../app');
const { isThrottled } = require('../socket/throttler');

console.log('================================================================');
console.log('   SKILLDUELS ACCEPTANCE TESTS: RATE LIMITING (NFR-03)');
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
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/skillduels';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
  } catch (_localErr) {
    await mongoose.connect(process.env.MONGODB_URI || uri);
  }

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // -------------------------------------------------------------------------
    // Test 1: Health check and stats endpoints respond normally under limits
    // -------------------------------------------------------------------------
    await runAsyncTest('Normal API endpoint returns 200 under limits', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.status, 'UP');
    });

    // -------------------------------------------------------------------------
    // Test 2: Auth rate limiting on POST /api/auth/login
    // -------------------------------------------------------------------------
    await runAsyncTest('11th login attempt within 1 minute returns HTTP 429', async () => {
      const statuses = [];
      let eleventhResponseData = null;

      for (let i = 1; i <= 11; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: `ratelimit_${i}@example.com`, password: 'WrongPassword123!' }),
        });
        statuses.push(res.status);
        if (i === 11) {
          eleventhResponseData = await res.json();
        }
      }

      // First 10 attempts should not be 429 (they will be 401/400 for bad credentials)
      for (let i = 0; i < 10; i++) {
        assert.notStrictEqual(statuses[i], 429, `Attempt ${i + 1} should not be rate-limited`);
      }

      // 11th attempt must be 429
      assert.strictEqual(statuses[10], 429, '11th attempt must be HTTP 429');
      assert.strictEqual(eleventhResponseData.success, false);
      assert.strictEqual(
        eleventhResponseData.message,
        'Too many authentication attempts. Please try again after a minute.'
      );
    });

    // -------------------------------------------------------------------------
    // Test 3: Per-socket throttler rejects rapid events without crashing
    // -------------------------------------------------------------------------
    await runAsyncTest('Per-socket throttler rejects rapid invocations within interval', () => {
      const mockSocket = { id: 'test_socket_123' };
      const eventName = 'submit_answer';

      // First call allowed
      const allowed1 = !isThrottled(mockSocket, eventName, 200);
      assert.strictEqual(allowed1, true, 'First event invocation must be allowed');

      // Immediate second call throttled
      const throttled2 = isThrottled(mockSocket, eventName, 200);
      assert.strictEqual(throttled2, true, 'Immediate second invocation must be throttled');

      // Different event allowed
      const allowedDifferent = !isThrottled(mockSocket, 'findOpponent', 800);
      assert.strictEqual(allowedDifferent, true, 'Different event should have independent throttle');
    });

  } finally {
    server.close();
    await mongoose.disconnect();
  }

  console.log('\n----------------------------------------------------------------');
  console.log(`Results: ${passedTests} / ${totalTests} acceptance tests passed (${Math.round((passedTests / totalTests) * 100)}%)`);
  console.log('----------------------------------------------------------------\n');
  process.exit(passedTests === totalTests ? 0 : 1);
}

runAllTests().catch((err) => {
  console.error('Fatal rate limit test error:', err);
  process.exit(1);
});
