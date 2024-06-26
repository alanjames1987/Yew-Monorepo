let MONGODB_CONNECTION_URL: string = '';
let GOOGLE_CLIENT_ID: string = '';
let GOOGLE_CLIENT_SECRET: string = '';
let GOOGLE_REDIRECT_URI: string = '';

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  MONGODB_CONNECTION_URL = JSON.parse(process.env.MONGODB_URI);
  GOOGLE_CLIENT_ID = JSON.parse(process.env.GOOGLE_CLIENT_ID);
  GOOGLE_CLIENT_SECRET = JSON.parse(process.env.GOOGLE_CLIENT_SECRET);
  GOOGLE_REDIRECT_URI = JSON.parse(process.env.GOOGLE_REDIRECT_URI);
} catch (e) {
  // parse the .env file
  // this happens when running locally
  MONGODB_CONNECTION_URL = process.env.MONGODB_URI;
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
