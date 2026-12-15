const test = require('node:test');
const assert = require('node:assert/strict');
const { createRawMessage, getGmailErrorMessage } = require('../gmail');

test('createRawMessage encodes UTF-8 mail content as Gmail-safe base64url', () => {
  const raw = createRawMessage({
    sender: 'clinic@example.com',
    recipient: 'patient@example.com',
    subject: 'Verify your account',
    text: 'Hello patient,\nVisit https://example.com/verify?token=abc',
  });
  const message = Buffer.from(raw, 'base64url').toString('utf8');
  const [headers, encodedBody] = message.split('\r\n\r\n');

  assert.match(headers, /From: clinic@example\.com/);
  assert.match(headers, /To: patient@example\.com/);
  assert.match(headers, /Subject: =\?UTF-8\?B\?/);
  assert.match(headers, /Content-Transfer-Encoding: base64/);
  assert.equal(Buffer.from(encodedBody.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Hello patient,\nVisit https://example.com/verify?token=abc');
  assert.match(raw, /^[A-Za-z0-9_-]+$/);
});

test('createRawMessage rejects invalid recipients', () => {
  assert.throws(() => createRawMessage({
    sender: 'clinic@example.com',
    recipient: 'patient@example.com\r\nBcc: other@example.com',
    subject: 'Test',
    text: 'Test',
  }), /recipient is invalid/);
});

test('Gmail errors explain how to recover from an expired OAuth refresh token', () => {
  assert.match(getGmailErrorMessage({
    response: { status: 400, data: { error: 'invalid_grant' } },
  }), /Run `npm --prefix Js run gmail:authorize`/);
});

test('Gmail errors explain missing Gmail API permissions', () => {
  assert.match(getGmailErrorMessage({
    response: {
      status: 403,
      data: { error: { errors: [{ reason: 'insufficientPermissions' }] } },
    },
  }), /gmail\.send scope/);
});

test('Gmail errors explain a disabled Gmail API', () => {
  assert.match(getGmailErrorMessage({
    response: { status: 403, data: { error: 'accessNotConfigured' } },
  }), /Enable Gmail API/);
});

test('Gmail errors explain quota throttling and connectivity failures', () => {
  assert.match(getGmailErrorMessage({
    response: { status: 429, data: { error: 'rateLimitExceeded' } },
  }), /limited Gmail API requests/);
  assert.match(getGmailErrorMessage({ code: 'ENOTFOUND' }), /could not reach Google/);
});
