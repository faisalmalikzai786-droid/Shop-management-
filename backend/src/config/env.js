const path = require('path');
const dotenv = require('dotenv');

/**
 * Load environment variables from backend/.env once at startup.
 * Keeps secrets out of source code.
 */
const loadEnv = () => {
  const envPath = path.join(__dirname, '..', '..', '.env');
  const result = dotenv.config({ path: envPath });

  if (result.error && process.env.NODE_ENV !== 'test') {
    console.warn(
      'Warning: backend/.env was not found. Using process environment variables only.'
    );
  }
};

module.exports = loadEnv;
