const { google } = require('googleapis');

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getGmailErrorMessage(error) {
  const response = error.response || {};
  const data = response.data || {};
  const apiError = data.error || {};
  const reasons = [
    typeof apiError === 'string' ? apiError : apiError.status,
    data.error_description,
    ...(Array.isArray(apiError.errors) ? apiError.errors.map(item => item.reason) : []),
    error.code,
    error.message,
  ].filter(Boolean).join(' ').toLowerCase();
  const status = Number(response.status || error.status || 0);

  if (reasons.includes('invalid_grant')) {
    return 'Gmail authorization expired or was revoked. Run `npm --prefix Js run gmail:authorize`, update GMAIL_REFRESH_TOKEN in .env, then restart the backend.';
  }
  if (reasons.includes('invalid_client') || reasons.includes('unauthorized_client')) {
    return 'Google rejected the Gmail OAuth client. Check GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and the registered redirect URI in Google Cloud.';
  }
  if (reasons.includes('accessnotconfigured') || reasons.includes('service_disabled') || reasons.includes('gmail api has not been used')) {
    return 'The Gmail API is not enabled for this Google Cloud project. Enable Gmail API in Google Cloud Console, then retry.';
  }
  if (reasons.includes('insufficientpermissions') || reasons.includes('insufficient permission') || reasons.includes('insufficient_scope')) {
    return 'Gmail authorization lacks the send permission. Reauthorize with the gmail.send scope using `npm --prefix Js run gmail:authorize`.';
  }
  if (status === 429 || reasons.includes('ratelimitexceeded') || reasons.includes('userratelimitexceeded') || reasons.includes('quotaexceeded')) {
    return 'Google temporarily limited Gmail API requests. Wait a few minutes and retry.';
  }
  if (status === 401) {
    return 'Google rejected the Gmail credentials. Recheck the OAuth client settings and authorize the sender account again.';
  }
  if (status === 403) {
    return 'Google denied Gmail API access. Check Gmail API enablement, OAuth consent-screen test users, and that GMAIL_SENDER_EMAIL is authorized to send.';
  }
  if (['ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error.code)) {
    return 'The backend could not reach Google. Check the server internet connection and try again.';
  }
  if (status >= 400 && status < 500) {
    return 'Google rejected the Gmail request. Check the recipient, sender address, and Gmail API settings.';
  }
  return 'Gmail API request failed. Check the backend log and Google Cloud OAuth/API settings.';
}

function getGmailConfig() {
  const config = {
    clientId: process.env.GMAIL_CLIENT_ID,
    clientSecret: process.env.GMAIL_CLIENT_SECRET,
    redirectUri: process.env.GMAIL_REDIRECT_URI,
    refreshToken: process.env.GMAIL_REFRESH_TOKEN,
    sender: process.env.GMAIL_SENDER_EMAIL,
  };
  const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    throw new Error(`Gmail API is not configured. Missing settings: ${missing.join(', ')}.`);
  }
  if (!EMAIL_PATTERN.test(config.sender)) {
    throw new Error('GMAIL_SENDER_EMAIL must be a valid email address.');
  }
  return config;
}

function createRawMessage({ sender, recipient, subject, text }) {
  if (!EMAIL_PATTERN.test(recipient)) throw new Error('The email recipient is invalid.');
  const headers = [
    `From: ${sender}`,
    `To: ${recipient}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text).toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd(),
  ];
  return Buffer.from(headers.join('\r\n')).toString('base64url');
}

async function sendEmail({ to, subject, text }) {
  const config = getGmailConfig();
  const auth = new google.auth.OAuth2(config.clientId, config.clientSecret, config.redirectUri);
  auth.setCredentials({ refresh_token: config.refreshToken });
  const gmail = google.gmail({ version: 'v1', auth });
  try {
    await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw: createRawMessage({ sender: config.sender, recipient: to, subject, text }),
      },
    });
  } catch (error) {
    throw new Error(getGmailErrorMessage(error), { cause: error });
  }
}

module.exports = { GMAIL_SCOPE, createRawMessage, getGmailConfig, getGmailErrorMessage, sendEmail };
