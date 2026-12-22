const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { db, admin, firebaseMode } = require('../config/firebaseAdmin');
const { COLLECTIONS, DEFAULT_ROLE_PERMISSIONS } = require('../config/constants');

/**
 * Verifies either a Firebase Auth ID token (in live Firebase mode) or a signed
 * CENTRAL RESERVE institutional JWT token, then attaches the user's fresh
 * Firestore profile, role, permissions, institutionId, and department to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required. Please supply a valid Bearer token.',
      });
    }

    const token = authHeader.slice(7).trim();
    let decoded = null;

    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      });
    } catch (jwtErr) {
      if (firebaseMode !== 'LOCAL_FIRESTORE_COMPATIBLE') {
        try {
          if (admin && admin.apps && admin.apps.length && typeof admin.auth === 'function') {
            decoded = await admin.auth().verifyIdToken(token);
          } else {
            const { getApps } = require('firebase-admin/app');
            const { getAuth } = require('firebase-admin/auth');
            if (getApps().length) {
              decoded = await getAuth().verifyIdToken(token);
            } else {
              throw jwtErr;
            }
          }
        } catch (firebaseAuthErr) {
          if (firebaseAuthErr.code === 'app/no-app') throw jwtErr;
          throw firebaseAuthErr;
        }
      } else {
        throw jwtErr;
      }
    }

    const userId = decoded.uid || decoded.id || decoded.sub;
    if (typeof userId !== 'string' || !/^[a-zA-Z0-9_-]{3,128}$/.test(userId)) {
      return res.status(401).json({
        success: false,
        error: 'INVALID_TOKEN',
        message: 'Invalid token subject.',
      });
    }

    const userDoc = await db.collection(COLLECTIONS.USERS).doc(userId).get();

    if (!userDoc.exists) {
      return res.status(401).json({
        success: false,
        error: 'USER_NOT_FOUND',
        message: 'Authenticated user record does not exist in CENTRAL RESERVE directory.',
      });
    }

    const userData = userDoc.data();
    if (userData.status === 'SUSPENDED' || userData.status === 'DISABLED') {
      return res.status(403).json({
        success: false,
        error: 'ACCOUNT_SUSPENDED',
        message: 'This user profile is currently suspended by Central Reserve Security.',
      });
    }

    // Revocation check via server-side tokenVersion
    if (
      decoded.tokenVersion !== undefined &&
      Number(userData.tokenVersion || 1) !== Number(decoded.tokenVersion)
    ) {
      return res.status(401).json({
        success: false,
        error: 'TOKEN_REVOKED',
        message: 'Session has been signed out or revoked. Please sign in again.',
      });
    }

    const rolePermissions =
      userData.permissions && userData.permissions.length > 0
        ? userData.permissions
        : DEFAULT_ROLE_PERMISSIONS[userData.role] || [];

    req.user = {
      id: userDoc.id,
      uid: userDoc.id,
      email: userData.email,
      displayName: userData.displayName,
      role: userData.role,
      portalType: userData.portalType,
      institutionId: userData.institutionId || null,
      institutionName: userData.institutionName || null,
      department: userData.department || null,
      permissions: rolePermissions,
      mfaEnabled: Boolean(userData.mfaEnabled),
    };

    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'INVALID_TOKEN',
      message: 'Session token is expired or invalid. Please sign in again.',
    });
  }
}

function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

module.exports = {
  authenticate,
  optionalAuthenticate,
};
