// TODO: eventually implement this better
// https://docs.nestjs.com/techniques/mongodb

let MONGODB_CONNECTION_URL: string = '';

try {
  const mongoDBJSON = JSON.parse(process.env.MONGODB_URI);
  MONGODB_CONNECTION_URL = mongoDBJSON.MONGODB_URI;
} catch (e) {}

export { MONGODB_CONNECTION_URL };
