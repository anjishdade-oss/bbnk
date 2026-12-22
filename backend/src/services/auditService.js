const crypto = require('crypto');
const { db } = require('../config/firebaseAdmin');
const { COLLECTIONS } = require('../config/constants');

async function recordAuditLog({
  actorUserId = 'SYSTEM',
  actorEmail = 'system@centralreserve.demo',
  actorRole = 'SYSTEM',
  action,
  resourceType,
  resourceId,
  summary,
  beforeState = null,
  afterState = null,
  ipAddress = '127.0.0.1',
}) {
  const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const entry = {
    id,
    timestamp: new Date().toISOString(),
    actorUserId,
    actorEmail,
    actorRole,
    action,
    resourceType,
    resourceId: resourceId || 'N/A',
    summary,
    beforeState,
    afterState,
    ipAddress,
    simulatedEnvironment: true,
  };

  await db.collection(COLLECTIONS.AUDIT_LOGS).doc(id).set(entry);
  return entry;
}

async function recordSecurityEvent({
  eventType,
  severity = 'INFO',
  userId = 'ANONYMOUS',
  email = 'anonymous',
  ipAddress = '127.0.0.1',
  userAgent = 'CentralReserveSimulatorClient',
  details = '',
  resolved = false,
}) {
  const id = `sec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const event = {
    id,
    timestamp: new Date().toISOString(),
    eventType,
    severity,
    userId,
    email,
    ipAddress,
    userAgent,
    details,
    resolved,
    simulatedEnvironment: true,
  };

  await db.collection(COLLECTIONS.SECURITY_EVENTS).doc(id).set(event);
  return event;
}

async function createNotification({
  recipientUserId = null,
  recipientInstitutionId = null,
  recipientRole = null,
  category = 'ANNOUNCEMENT',
  title,
  message,
  actionUrl = '/',
  priority = 'INFO',
}) {
  const id = `ntf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const notif = {
    id,
    recipientUserId,
    recipientInstitutionId,
    recipientRole,
    category,
    title,
    message,
    read: false,
    actionUrl,
    priority,
    simulatedLabel: 'SYSTEM',
    createdAt: new Date().toISOString(),
  };

  await db.collection(COLLECTIONS.NOTIFICATIONS).doc(id).set(notif);
  return notif;
}

module.exports = {
  recordAuditLog,
  recordSecurityEvent,
  createNotification,
};
