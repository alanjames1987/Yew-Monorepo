# Gmail OAuth Express Demo

Simple Express.js application demonstrating Gmail OAuth integration to fetch recent emails.

## Quick Start

1. **Get OAuth Credentials**

   ### Step 1: Create or Select a Google Cloud Project
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Click on the project dropdown at the top of the page
   - Either select an existing project or click "New Project"
   - If creating new: Enter a project name and click "Create"
   - Note your `project_id` (shown in the project info)

   ### Step 2: Enable Gmail API
   - In the Google Cloud Console, go to "APIs & Services" > "Library"
   - Search for "Gmail API"
   - Click on "Gmail API" from the results
   - Click "Enable" button

   ### Step 3: Configure OAuth Consent Screen
   - Go to "APIs & Services" > "OAuth consent screen"
   - Choose "External" user type and click "Create"
   - Fill in the required fields:
     - App name: Enter your application name
     - User support email: Your email address
     - Developer contact information: Your email address
   - Click "Save and Continue"
   - On Scopes page, click "Save and Continue" (no additional scopes needed)
   - On Test users page, add your email address and click "Save and Continue"
   - Review and click "Back to Dashboard"

   **Important for Development:** When testing the application, you must add any user who will be testing the app to the "Test users" list in the OAuth consent screen. Without this, users will receive a 403 error when attempting to authenticate. To add additional test users:
   - Return to "APIs & Services" > "OAuth consent screen"
   - In the sidebar click "Audience"
   - In the "Test users" section, click "Add Users"
   - Enter the email addresses of users who need access
   - Click "Save"

   ### Step 4: Create OAuth Client ID
   - Go to "APIs & Services" > "Credentials"
   - Click "Create Credentials" > "OAuth client ID"
   - Choose "Web application" as the application type
   - Name: Enter a name for your OAuth client
   - Under "Authorized redirect URIs", click "Add URI"
   - Add: `http://localhost:3000/oauth2callback`
   - Click "Create"

   ### Step 5: Download Credentials
   - After creating, you'll see a modal with your client ID and secret
   - Click "Download JSON" to download the credentials file
   - Rename the downloaded file to `credentials.json`
   - Place it in your project root directory

   Your `credentials.json` should contain:
   - `client_id`: Your OAuth client ID
   - `project_id`: Your Google Cloud project ID
   - `client_secret`: Your OAuth client secret
   - `redirect_uris`: Should include `http://localhost:3000/oauth2callback`

2. **Install & Run**
   ```bash
   npm install
   npm start
   ```

3. **Use the App**
   - Visit `http://localhost:3000`
   - Click "Authorize Gmail Access"
   - View recent email at `/email`

## Project Structure

```
app.js          # Express routes and server
auth.js         # OAuth authentication service
gmail.js        # Gmail API service
credentials.json # OAuth credentials (create this)
token.json      # Stored tokens (auto-generated)
```

## Routes

- `GET /` - Home page with navigation
- `GET /auth` - Start OAuth flow
- `GET /oauth2callback` - OAuth callback handler
- `GET /email` - Display most recent email

## Services

**auth.js** - Handles OAuth flow
- `createOAuthClient()` - Initialize OAuth client
- `getAuthUrl()` - Generate authorization URL
- `handleCallback()` - Process OAuth callback
- `hasValidTokens()` - Check token validity

**gmail.js** - Gmail API operations
- `getRecentEmail()` - Fetch and parse recent email

Clean, modular structure for easy experimentation and extension.