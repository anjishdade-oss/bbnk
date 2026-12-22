const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

// Require a strong secret in production; in local dev fall back to a process-scoped
// ephemeral secret if JWT_SECRET is omitted from .env (never a hardcoded repo string).
let jwtSecret = process.env.JWT_SECRET || '';
if (isProduction && jwtSecret.length < 32) {
  throw new Error(
    'FATAL: JWT_SECRET must be set to a cryptographically strong value (>= 32 chars) in production.'
  );
}
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn(
    '[CENTRAL RESERVE SECURITY] JWT_SECRET not set in environment; generated ephemeral development secret.'
  );
}

const env = {
  PORT: parseInt(process.env.PORT || '4001', 10),
  NODE_ENV,
  IS_PRODUCTION: isProduction,
  JWT_SECRET: jwtSecret,
  JWT_ISSUER: process.env.JWT_ISSUER || 'central-reserve-api',
  JWT_AUDIENCE: process.env.JWT_AUDIENCE || 'central-reserve-web',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:4001',
  TRUST_PROXY: process.env.TRUST_PROXY === 'true' || !isProduction,
  ALLOW_AUTO_SEED: process.env.ALLOW_AUTO_SEED !== 'false' && !isProduction,
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || 'central-reserve-platform',
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL || '',
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    : '',
  FIREBASE_STORAGE_BUCKET:
    process.env.FIREBASE_STORAGE_BUCKET || 'central-reserve-platform.appspot.com',
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST || '',
  ENFORCE_APP_CHECK: process.env.ENFORCE_APP_CHECK === 'true',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM:
    process.env.EMAIL_FROM || 'CENTRAL RESERVE <no-reply@centralreserve.org>',
};

module.exports = env;
