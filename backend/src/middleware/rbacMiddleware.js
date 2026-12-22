const { ROLES, PERMISSIONS, COLLECTIONS } = require('../config/constants');
const { db } = require('../config/firebaseAdmin');
const { recordSecurityEvent } = require('../services/auditService');

/**
 * Requires user to possess at least one of the allowed roles (ADMIN or CUSTOMER).
 */
function requireRoles(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    if (req.user.role === ROLES.ADMIN || allowedRoles.includes(req.user.role)) {
      return next();
    }

    await recordSecurityEvent({
      eventType: 'RBAC_DENIED',
      severity: 'WARNING',
      userId: req.user.id,
      email: req.user.email,
      ipAddress: req.ip,
      details: `Role ${req.user.role} denied access to ${req.method} ${req.originalUrl}. Allowed roles: ${allowedRoles.join(', ')}`,
    });

    return res.status(403).json({
      success: false,
      error: 'FORBIDDEN_ROLE',
      message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
    });
  };
}

/**
 * Requires user to have at least one of the specified granular permissions.
 */
function requirePermissions(...requiredPermissions) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    const userPerms = req.user.permissions || [];
    if (
      req.user.role === ROLES.ADMIN ||
      userPerms.includes(PERMISSIONS.ALL_ACCESS) ||
      requiredPermissions.some((p) => userPerms.includes(p))
    ) {
      return next();
    }

    await recordSecurityEvent({
      eventType: 'RBAC_DENIED',
      severity: 'WARNING',
      userId: req.user.id,
      email: req.user.email,
      ipAddress: req.ip,
      details: `Missing required permission(s): ${requiredPermissions.join(', ')} on ${req.method} ${req.originalUrl}`,
    });

    return res.status(403).json({
      success: false,
      error: 'FORBIDDEN_PERMISSION',
      message: `Insufficient permissions. Required: ${requiredPermissions.join(' or ')}.`,
    });
  };
}

/**
 * Ensures a Customer user can only access or act on records belonging to their
 * own institutionId. Admin users can access all institutions.
 */
function assertInstitutionScope(req, targetInstitutionId) {
  if (!req.user) return false;
  if (req.user.role === ROLES.ADMIN || req.user.portalType === 'ADMIN') {
    return true;
  }
  return Boolean(req.user.institutionId && req.user.institutionId === targetInstitutionId);
}

function isSafeDocId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{2,128}$/.test(id);
}

/**
 * Loads a reserve account by ID and enforces strict ownership / institution scope.
 * Throws 400 (invalid ID), 404 (not found), or 403 (cross-tenant access denied).
 */
async function requireOwnedAccount(req, accountId, label = 'account') {
  if (!isSafeDocId(accountId)) {
    const err = new Error(`Invalid ${label} identifier.`);
    err.statusCode = 400;
    err.code = 'INVALID_ACCOUNT_ID';
    throw err;
  }
  const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(accountId).get();
  if (!accDoc.exists) {
    const err = new Error(`Reserve ${label} not found.`);
    err.statusCode = 404;
    err.code = 'ACCOUNT_NOT_FOUND';
    throw err;
  }
  const acc = accDoc.data();
  if (!assertInstitutionScope(req, acc.institutionId)) {
    await recordSecurityEvent({
      eventType: 'IDOR_BLOCKED',
      severity: 'HIGH',
      userId: req.user?.id,
      email: req.user?.email,
      ipAddress: req.ip,
      details: `Blocked cross-institution access attempt to ${label} ${accountId} (${acc.institutionId}) on ${req.method} ${req.originalUrl}`,
    });
    const err = new Error('You are not authorized to access or transact on this account.');
    err.statusCode = 403;
    err.code = 'FORBIDDEN_ACCOUNT_SCOPE';
    throw err;
  }
  return acc;
}

module.exports = {
  requireRoles,
  requirePermissions,
  assertInstitutionScope,
  isSafeDocId,
  requireOwnedAccount,
};
