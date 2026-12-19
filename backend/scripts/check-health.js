/**
 * Simple health check script for local verification.
 * Usage: npm run test:health  (server must already be running)
 */
const http = require('http');

const port = process.env.PORT || 5000;
const url = `http://127.0.0.1:${port}/api/health`;

http
  .get(url, (res) => {
    let body = '';
    res.on('data', (chunk) => {
      body += chunk;
    });
    res.on('end', () => {
      console.log(`Status: ${res.statusCode}`);
      try {
        console.log(JSON.stringify(JSON.parse(body), null, 2));
      } catch {
        console.log(body);
      }
      process.exit(res.statusCode === 200 ? 0 : 1);
    });
  })
  .on('error', (err) => {
    console.error(`Health check failed: ${err.message}`);
    console.error('Make sure the backend is running (npm run dev).');
    process.exit(1);
  });
