/**
 * SkillDuels Acceptance Test Suite: QUESTION VALIDATION (Task 5)
 *
 * Verifies:
 * 1. Duplicate options (case-folded and trimmed) rejected with 400.
 * 2. Whitespace-only option rejected with 400.
 * 3. correctIndex out of bounds (e.g. 4) rejected with 400.
 * 4. Missing category rejected with 400.
 * 5. Inactive category rejected with 400.
 * 6. Valid question passes validation and creates document.
 * 7. Bulk import validates each row and returns clear report for bad rows.
 */

const assert = require('assert');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '../../../server/.env') });

const app = require('../app');
const Category = require('../models/Category');
const Question = require('../models/Question');
const User = require('../models/User');

console.log('================================================================');
console.log('   SKILLDUELS ACCEPTANCE TESTS: QUESTION VALIDATION (Task 5)');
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

  // Create active and inactive test categories
  const activeCat = await Category.findOneAndUpdate(
    { slug: 'val_test_active' },
    { name: 'Validation Active', slug: 'val_test_active', isActive: true },
    { upsert: true, new: true }
  );

  const inactiveCat = await Category.findOneAndUpdate(
    { slug: 'val_test_inactive' },
    { name: 'Validation Inactive', slug: 'val_test_inactive', isActive: false },
    { upsert: true, new: true }
  );

  // Generate mock admin token
  const adminUser = await User.findOneAndUpdate(
    { username: 'val_admin' },
    { username: 'val_admin', email: 'val_admin@test.com', role: 'admin' },
    { upsert: true, new: true }
  );

  const token = jwt.sign(
    { id: adminUser._id.toString(), userId: adminUser._id.toString(), username: adminUser.username, role: 'admin' },
    process.env.JWT_SECRET || 'fallback_secret_for_tests',
    { expiresIn: '1h' }
  );

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  try {
    // -------------------------------------------------------------------------
    // Test 1: Duplicate options rejected
    // -------------------------------------------------------------------------
    await runAsyncTest('Duplicate options (case-folded/trimmed) return 400', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: activeCat.slug,
          text: 'What is the speed of light?',
          options: ['300,000 km/s', ' 300,000 KM/S ', '150,000 km/s', 'Zero'],
          correctIndex: 0,
        }),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('unique') || (data.errors && data.errors.options));
    });

    // -------------------------------------------------------------------------
    // Test 2: Whitespace-only option rejected
    // -------------------------------------------------------------------------
    await runAsyncTest('Whitespace-only option returns 400', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: activeCat.slug,
          text: 'Which planet is known as the Red Planet?',
          options: ['Mars', '   ', 'Jupiter', 'Venus'],
          correctIndex: 0,
        }),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    // -------------------------------------------------------------------------
    // Test 3: Correct index 4 (out of bounds) rejected
    // -------------------------------------------------------------------------
    await runAsyncTest('correctIndex 4 returns 400', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: activeCat.slug,
          text: 'What is the capital of France?',
          options: ['Paris', 'London', 'Berlin', 'Madrid'],
          correctIndex: 4,
        }),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    // -------------------------------------------------------------------------
    // Test 4: Missing category rejected
    // -------------------------------------------------------------------------
    await runAsyncTest('Missing category returns 400', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: 'What is 2 + 2?',
          options: ['1', '2', '3', '4'],
          correctIndex: 3,
        }),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    // -------------------------------------------------------------------------
    // Test 5: Inactive category rejected
    // -------------------------------------------------------------------------
    await runAsyncTest('Inactive category returns 400', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: inactiveCat.slug,
          text: 'Is this inactive?',
          options: ['Yes', 'No', 'Maybe', 'Never'],
          correctIndex: 0,
        }),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('not active') || (data.errors && data.errors.category));
    });

    // -------------------------------------------------------------------------
    // Test 6: Valid question creation succeeds
    // -------------------------------------------------------------------------
    let createdQuestionId = null;
    await runAsyncTest('Valid question creation returns 201', async () => {
      const res = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category: activeCat.slug,
          text: 'What is the time complexity of binary search?',
          options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
          correctIndex: 1,
          difficulty: 'easy',
          explanation: 'Binary search halves the search space each step.',
        }),
      });

      assert.strictEqual(res.status, 201);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(data.question._id);
      createdQuestionId = data.question._id;
    });

    // -------------------------------------------------------------------------
    // Test 7: Bulk import with invalid row reports errors and rejects
    // -------------------------------------------------------------------------
    await runAsyncTest('Bulk import with invalid row returns 400 with detailed report', async () => {
      const res = await fetch(`${baseUrl}/api/questions/bulk`, {
        method: 'POST',
        headers,
        body: JSON.stringify([
          {
            category: activeCat.slug,
            text: 'Valid Question 1?',
            options: ['A', 'B', 'C', 'D'],
            correctIndex: 0,
          },
          {
            category: activeCat.slug,
            text: 'Invalid Question (duplicate options)',
            options: ['Same', 'same', 'C', 'D'],
            correctIndex: 0,
          },
        ]),
      });

      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.rejectedCount, 1);
      assert.ok(Array.isArray(data.report));
      assert.strictEqual(data.report[0].row, 2);
    });

    // Cleanup created test question
    if (createdQuestionId) {
      await Question.findByIdAndDelete(createdQuestionId);
    }
  } finally {
    server.close();
    await Category.deleteMany({ slug: { $in: ['val_test_active', 'val_test_inactive'] } });
    await User.findByIdAndDelete(adminUser._id);
    await mongoose.disconnect();
  }

  console.log('\n----------------------------------------------------------------');
  console.log(`Results: ${passedTests} / ${totalTests} acceptance tests passed (${Math.round((passedTests / totalTests) * 100)}%)`);
  console.log('----------------------------------------------------------------\n');
  process.exit(passedTests === totalTests ? 0 : 1);
}

runAllTests().catch((err) => {
  console.error('Fatal question validation test error:', err);
  process.exit(1);
});
