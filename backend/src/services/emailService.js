const nodemailer = require('nodemailer');
const crypto = require('crypto');
const env = require('../config/env');
const { db } = require('../config/firebaseAdmin');
const { BRAND, COLLECTIONS } = require('../config/constants');

let sentEmailCaptureLog = [];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHtmlBody(html = '') {
  return String(html)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|form|style|meta|link|base)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(javascript:|vbscript:|data:text\/html)/gi, '$1=$2#blocked-');
}

function interpolateTemplate(templateStr = '', variables = {}, { escapeValues = true } = {}) {
  return String(templateStr).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key) || variables[key] == null) {
      return `{{${key}}}`;
    }
    const raw = String(variables[key]);
    return escapeValues ? escapeHtml(raw) : raw;
  });
}

async function sendTemplatedEmail({
  templateKey,
  toEmail,
  variables = {},
  institutionId = null,
}) {
  const snap = await db
    .collection(COLLECTIONS.EMAIL_TEMPLATES)
    .where('templateKey', '==', templateKey)
    .limit(1)
    .get();

  let template = {
    templateKey,
    subject: `[Federal Reserve Bank of New York] Notification: {{title}}`,
    headerTitle: 'CENTRAL RESERVE',
    logoText: 'CENTRAL RESERVE',
    bodyHtml:
      '<p>This is a simulated educational notification from <strong>CENTRAL RESERVE</strong>.</p><p>Reference: {{referenceNumber}}</p>',
    footerText: BRAND.WATERMARK,
    category: 'GENERAL',
  };

  if (!snap.empty) {
    template = snap.docs[0].data();
  }

  const mergedVars = {
    simulatorName: BRAND.NAME,
    simulatorSubtitle: BRAND.SUBTITLE,
    watermark: BRAND.WATERMARK,
    dateFormatted: new Date().toISOString().slice(0, 10),
    ...variables,
  };

  const renderedSubject = interpolateTemplate(template.subject, mergedVars, { escapeValues: false });
  const renderedHeader = interpolateTemplate(template.headerTitle, mergedVars, { escapeValues: true });
  const renderedBody = sanitizeHtmlBody(
    interpolateTemplate(template.bodyHtml, mergedVars, { escapeValues: true })
  );
  const renderedFooter = interpolateTemplate(template.footerText, mergedVars, { escapeValues: true });

  const fullHtml = `
    <div style="font-family: 'Inter', -apple-system, sans-serif; max-width: 680px; margin: 0 auto; border: 1px solid #cbd5e1; background: #ffffff;">
      <div style="background: #991b1b; color: #ffffff; text-align: center; padding: 6px 12px; font-size: 11px; font-weight: 700; letter-spacing: 0.08em;">
        ${BRAND.WATERMARK}
      </div>
      <div style="background: #0a1628; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #2563eb;">
        <div style="font-size: 11px; color: #93c5fd; letter-spacing: 0.12em; text-transform: uppercase;">${template.logoText || 'CENTRAL RESERVE'}</div>
        <div style="font-size: 18px; font-weight: 700; margin-top: 4px;">${renderedHeader}</div>
      </div>
      <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        ${renderedBody}
      </div>
      <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; font-size: 11px; color: #64748b;">
        <div><strong>${renderedFooter}</strong></div>
        <div style="margin-top: 6px;">${BRAND.DISCLAIMER}</div>
      </div>
    </div>
  `;

  let deliveryStatus = 'CAPTURED_IN_SIMULATOR_LOG';

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    try {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: toEmail,
        subject: renderedSubject,
        html: fullHtml,
      });
      deliveryStatus = 'DELIVERED_SMTP';
    } catch (err) {
      deliveryStatus = `CAPTURED_LOCAL_FALLBACK (${err.message})`;
    }
  }

  const emailLogEntry = {
    id: `eml_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    templateKey,
    category: template.category || 'NOTIFICATION',
    toEmail,
    institutionId,
    subject: renderedSubject,
    html: fullHtml,
    variables: mergedVars,
    deliveryStatus,
    simulatedLabel: BRAND.BADGE_LABEL,
    sentAt: new Date().toISOString(),
  };

  sentEmailCaptureLog.unshift(emailLogEntry);
  if (sentEmailCaptureLog.length > 100) {
    sentEmailCaptureLog = sentEmailCaptureLog.slice(0, 100);
  }

  return emailLogEntry;
}

function getSentEmailLog() {
  return sentEmailCaptureLog;
}

module.exports = {
  sendTemplatedEmail,
  interpolateTemplate,
  escapeHtml,
  sanitizeHtmlBody,
  getSentEmailLog,
};
