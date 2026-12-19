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

loadEnv();

const seedAdmin = async () => {
  const username = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_FULL_NAME || 'System Owner').trim();

  if (!username || username.length < 3) {
    console.error('ADMIN_USERNAME is required (min 3 characters).');
    process.exit(1);
  }

  if (!password || password.length < 8) {
    console.error('ADMIN_PASSWORD is required (min 8 characters).');
    process.exit(1);
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.warn(
      'Warning: JWT_SECRET is missing or shorter than 32 characters. Set it in backend/.env before running the API.'
    );
  }

  try {
    const sequelize = await connectDB();
    const { User } = initModels(sequelize);
    await sequelize.sync();

    const existingAdmin = await User.findOne({ where: { role: 'admin' } });
    if (existingAdmin) {
      console.log(
        `An administrator already exists (username: ${existingAdmin.username}).`
      );
      console.log(
        'Seed aborted — existing admin password was not changed. Create additional users via the Users page after login.'
      );
      process.exit(0);
    }

    const existingUsername = await User.findOne({ where: { username } });
    if (existingUsername) {
      console.error(
        `Username "${username}" is already taken by a non-admin account. Choose a different ADMIN_USERNAME.`
      );
      process.exit(1);
    }

    const admin = await User.create({
      fullName,
      username,
      password,
      role: 'admin',
      isActive: true,
    });

    console.log('Initial administrator created successfully.');
    console.log(`  Username: ${admin.username}`);
    console.log(`  Full name: ${admin.fullName}`);
    console.log(`  Role: ${admin.role}`);
    console.log('You can now log in at the frontend /login page.');
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed administrator:', error.message);
    process.exit(1);
  }
};

seedAdmin();
