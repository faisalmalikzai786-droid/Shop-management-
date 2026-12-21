/**
 * One-time initial administrator setup.
 *
 * Usage (from backend/):
 *   npm run seed:admin
 *
 * Safety:
 * - Credentials come from environment variables only (never hardcoded).
 * - Password is hashed by the User model before save.
 * - Exits without changes if any admin account already exists.
 */
const loadEnv = require('../src/config/env');
const connectDB = require('../src/config/db');
const { initModels } = require('../src/models');
const { ensureInitialAdmin } = require('../src/services/initialAdmin');

loadEnv();

const seedAdmin = async () => {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.warn(
      'Warning: JWT_SECRET is missing or shorter than 32 characters. Set it in backend/.env before running the API.'
    );
  }

  try {
    const sequelize = await connectDB();
    initModels(sequelize);
    await sequelize.sync();

    const result = await ensureInitialAdmin();
    if (result.reason === 'not-configured') {
      console.error('ADMIN_USERNAME and ADMIN_PASSWORD are required.');
      process.exit(1);
    }
    if (!result.created) {
      console.log(`An administrator already exists (username: ${result.username}).`);
      console.log(
        'Seed aborted — existing admin password was not changed. Create additional users via the Users page after login.'
      );
      process.exit(0);
    }

    console.log('Initial administrator created successfully.');
    console.log(`  Username: ${result.username}`);
    console.log('You can now log in at the frontend /login page.');
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed administrator:', error.message);
    process.exit(1);
  }
};

seedAdmin();
