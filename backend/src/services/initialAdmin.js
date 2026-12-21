const { getModels } = require('../models');

/**
 * Create the first administrator from ADMIN_USERNAME / ADMIN_PASSWORD.
 * Does nothing when an admin already exists, or when those variables are unset.
 */
const ensureInitialAdmin = async () => {
  const username = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_FULL_NAME || 'System Owner').trim();

  if (!username && !password) {
    return { created: false, reason: 'not-configured' };
  }

  if (!username || username.length < 3) {
    throw new Error('ADMIN_USERNAME is required (min 3 characters).');
  }

  if (!password || password.length < 8) {
    throw new Error('ADMIN_PASSWORD is required (min 8 characters).');
  }

  const { User } = getModels();
  const existingAdmin = await User.findOne({ where: { role: 'admin' } });
  if (existingAdmin) {
    return { created: false, reason: 'exists', username: existingAdmin.username };
  }

  const existingUsername = await User.findOne({ where: { username } });
  if (existingUsername) {
    throw new Error(
      `Username "${username}" is already taken by a non-admin account.`
    );
  }

  const admin = await User.create({
    fullName,
    username,
    password,
    role: 'admin',
    isActive: true,
  });

  return { created: true, username: admin.username };
};

module.exports = { ensureInitialAdmin };
