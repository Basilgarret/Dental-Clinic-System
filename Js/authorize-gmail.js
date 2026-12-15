const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const { GMAIL_SCOPE } = require('./gmail');

const rootEnvPath = path.resolve(__dirname, '..', '.env');
const envPath = fs.existsSync(rootEnvPath) ? rootEnvPath : path.join(__dirname, '.env');
require('dotenv').config({ path: envPath });

const required = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REDIRECT_URI'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  throw new Error(`Missing Gmail OAuth settings: ${missing.join(', ')}.`);
}

const redirectUri = new URL(process.env.GMAIL_REDIRECT_URI);
if (redirectUri.protocol !== 'http:'
  || !['localhost', '127.0.0.1'].includes(redirectUri.hostname)
  || !redirectUri.pathname.startsWith('/')) {
  throw new Error('GMAIL_REDIRECT_URI must be a local HTTP callback URL.');
}

const oauth = new google.auth.OAuth2(
  process.env.GMAIL_CLIENT_ID,
  process.env.GMAIL_CLIENT_SECRET,
  redirectUri.toString()
);
const state = crypto.randomBytes(24).toString('hex');
const authorizationUrl = oauth.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  scope: [GMAIL_SCOPE],
  state,
});

const server = http.createServer(async (req, res) => {
  const callbackUrl = new URL(req.url, redirectUri.origin);
  if (callbackUrl.pathname !== redirectUri.pathname || callbackUrl.searchParams.get('state') !== state) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Invalid OAuth callback.');
    return;
  }
  const code = callbackUrl.searchParams.get('code');
  if (!code) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Google did not return an authorization code. You can close this tab.');
    server.close();
    return;
  }
  try {
    const { tokens } = await oauth.getToken(code);
    if (!tokens.refresh_token) throw new Error('Google did not return a refresh token. Run the authorization command again and approve access.');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Gmail authorization complete. Copy the refresh token from the server terminal into GMAIL_REFRESH_TOKEN.');
    console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Gmail authorization failed. Check the server terminal for details.');
    console.error('Gmail authorization failed:', error.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(Number(redirectUri.port) || 80, redirectUri.hostname, () => {
  console.log('Open this URL in a browser and approve Gmail send access:');
  console.log(authorizationUrl);
  console.log(`Waiting for OAuth callback at ${redirectUri.origin}${redirectUri.pathname}`);
});
