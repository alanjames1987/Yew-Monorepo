let MONGODB_CONNECTION_URL: string = '';
let GOOGLE_CLIENT_ID: string = '';
let GOOGLE_CLIENT_SECRET: string = '';
let GOOGLE_REDIRECT_URI: string = '';

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.YEW_SECRETS);
  MONGODB_CONNECTION_URL = secrets.MONGODB_CONNECTION_URL;
  GOOGLE_CLIENT_ID = secrets.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = secrets.GOOGLE_CLIENT_SECRET;
  GOOGLE_REDIRECT_URI = secrets.GOOGLE_REDIRECT_URI;
} catch (e) {
  // parse the .env file
  // this happens when running locally
  MONGODB_CONNECTION_URL = process.env.MONGODB_CONNECTION_URL;
  GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
  GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
}

export {
  MONGODB_CONNECTION_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
};
