// All imports
const fs = require('fs');
const express = require('express');
const { google } = require('googleapis');

// Configuration constants
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
const TOKEN_PATH = 'token.json';
const CREDENTIALS_PATH = 'credentials.json';
const CREDENTIALS_FETCHED_PATH = 'credentials-fetched.json';
const PORT = 3000;

// Create Express app
const app = express();

// Load credentials from file
const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
const { client_secret, client_id, redirect_uris } = credentials.web;

// Create OAuth2 client
const oAuth2Client = new google.auth.OAuth2(
  client_id,
  client_secret,
  redirect_uris[0]
);

// Load existing token if available
try {
  const token = JSON.parse(fs.readFileSync(TOKEN_PATH));
  oAuth2Client.setCredentials(token);
  console.log('Existing token loaded');
} catch (error) {
  console.log('No existing token found');
}

// Home route
app.get('/', (req, res) => {
  res.send(`
    <h1>Gmail OAuth Demo</h1>
    <p><a href="/auth">Authorize Gmail Access</a></p>
    <p><a href="/email">Get Recent Email</a> (requires authorization)</p>
  `);
});

// Start OAuth flow
app.get('/auth', (req, res) => {
  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
  });
  res.redirect(authUrl);
});

// OAuth callback handler
app.get('/oauth2callback', async (req, res) => {
  try {
    const { code } = req.query;
    console.log('Authorization code received:', code);

    // Exchange code for tokens
    const { tokens } = await oAuth2Client.getToken(code);
    oAuth2Client.setCredentials(tokens);

    console.log('Tokens received:', tokens);

    // Save to token.json (existing behavior)
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
    console.log('Token saved to', TOKEN_PATH);

    // Save to credentials-fetched.json (new requirement)
    const credentialsFetched = {
      timestamp: new Date().toISOString(),
      authorization_code: code,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      scope: tokens.scope,
      token_type: tokens.token_type,
      expiry_date: tokens.expiry_date
    };

    fs.writeFileSync(CREDENTIALS_FETCHED_PATH, JSON.stringify(credentialsFetched, null, 2));
    console.log('Credentials logged to', CREDENTIALS_FETCHED_PATH);

    res.send('Authorization successful! <a href="/email">Get Recent Email</a>');
  } catch (error) {
    console.error('Authorization error:', error);
    res.status(500).send(`Authorization failed: ${error.message}`);
  }
});

// Get recent email
app.get('/email', async (req, res) => {
  try {
    // Check if we have valid tokens
    const credentials = oAuth2Client.credentials;
    if (!credentials || !credentials.access_token) {
      return res.send('Not authorized. <a href="/auth">Click here to authorize</a>');
    }

    console.log('Fetching recent email...');

    // Create Gmail client
    const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });

    // Get the most recent message
    const listResponse = await gmail.users.messages.list({
      userId: 'me',
      maxResults: 1,
    });

    if (!listResponse.data.messages || listResponse.data.messages.length === 0) {
      return res.send('No messages found.');
    }

    const messageId = listResponse.data.messages[0].id;
    console.log('Message ID:', messageId);

    // Get full message details
    const messageResponse = await gmail.users.messages.get({
      userId: 'me',
      id: messageId,
    });

    const message = messageResponse.data;
    const headers = message.payload.headers;

    // Extract email details
    const subject = headers.find(h => h.name === 'Subject')?.value || 'No Subject';
    const from = headers.find(h => h.name === 'From')?.value || 'Unknown Sender';
    const date = headers.find(h => h.name === 'Date')?.value || 'Unknown Date';

    // Extract body content
    let body = '';
    if (message.payload.body && message.payload.body.data) {
      body = Buffer.from(message.payload.body.data, 'base64').toString();
    } else if (message.payload.parts) {
      // Handle multipart messages
      for (const part of message.payload.parts) {
        if (part.mimeType === 'text/plain' && part.body.data) {
          body = Buffer.from(part.body.data, 'base64').toString();
          break;
        }
      }
    }

    // Truncate body for display
    const displayBody = body.substring(0, 1000) + (body.length > 1000 ? '...' : '');

    console.log('Email fetched successfully');

    res.send(`
      <h1>Most Recent Email</h1>
      <p><strong>From:</strong> ${from}</p>
      <p><strong>Subject:</strong> ${subject}</p>
      <p><strong>Date:</strong> ${date}</p>
      <p><strong>Message ID:</strong> ${messageId}</p>
      <hr>
      <h3>Body:</h3>
      <pre>${displayBody}</pre>
      <hr>
      <p><a href="/">Back to Home</a> | <a href="/email">Refresh</a></p>
    `);
  } catch (error) {
    console.error('Email fetch error:', error);
    res.status(500).send(`Error fetching email: ${error.message}`);
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Gmail OAuth demo running at http://localhost:${PORT}`);
});