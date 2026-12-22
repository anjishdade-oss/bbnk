const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { admin, firebaseMode } = require('../config/firebaseAdmin');

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests to CENTRAL RESERVE API. Please wait a moment.',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'AUTH_RATE_LIMIT_EXCEEDED',
    message: 'Too many failed authentication attempts. Please try again later.',
  },
});

const financialMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: {
    success: false,
    error: 'FINANCIAL_RATE_LIMIT_EXCEEDED',
    message: 'Too many financial operations submitted in a short period. Please slow down.',
  },
});

const publicWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'PUBLIC_RATE_LIMIT_EXCEEDED',
    message: 'Too many public submissions. Please try again later.',
  },
});

async function appCheckVerify(req, res, next) {
  const appCheckToken = req.header('X-Firebase-AppCheck');
  if (!env.ENFORCE_APP_CHECK || firebaseMode === 'LOCAL_FIRESTORE_COMPATIBLE') {
    req.appCheckVerified = Boolean(appCheckToken) || true;
    return next();
  }

  if (!appCheckToken) {
    return res.status(401).json({
      success: false,
      error: 'APP_CHECK_MISSING',
      message: 'Missing X-Firebase-AppCheck security header.',
    });
  }

  try {
    if (admin && typeof admin.appCheck === 'function') {
      await admin.appCheck().verifyToken(appCheckToken);
    } else {
      const { getAppCheck } = require('firebase-admin/app-check');
      await getAppCheck().verifyToken(appCheckToken);
    }
    req.appCheckVerified = true;
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'APP_CHECK_INVALID',
      message: 'Invalid Firebase App Check token.',
    });
  }
}

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        issues: parsed.error.issues,
      });
    }
    req.validatedBody = parsed.data;
    req.body = parsed.data;
    next();
  };
}

function getClientIdempotencyKey(req, scopePrefix, fallbackKey) {
  const hdr = req.header('Idempotency-Key') || req.body?.idempotencyKey;
  if (typeof hdr === 'string' && /^[a-zA-Z0-9._:-]{6,128}$/.test(hdr.trim())) {
    return `${scopePrefix}_${req.user?.id || 'anon'}_${hdr.trim()}`;
  }
  return fallbackKey;
}

function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  console.error(`[CENTRAL RESERVE ERROR] ${req.method} ${req.originalUrl}:`, err.message);
  const isClientError = statusCode >= 400 && statusCode < 500;
  res.status(statusCode).json({
    success: false,
    error: isClientError ? err.code || 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR',
    message:
      isClientError || !env.IS_PRODUCTION
        ? err.message || 'An unexpected error occurred.'
        : 'An unexpected internal error occurred. Please contact support.',
    simulatedEnvironment: true,
  });
}

module.exports = {
  apiLimiter,
  authLimiter,
  financialMutationLimiter,
  publicWriteLimiter,
  appCheckVerify,
  validateBody,
  getClientIdempotencyKey,
  errorHandler,
};
