// TODO: eventually implement this better
// https://docs.nestjs.com/techniques/mongodb

let MONGODB_CONNECTION_URL: string = '';

if (process.env.MONGO_URL && process.env.MONGO_PORT && process.env.MONGO_DB) {
  if (!process.env.MONGO_USERNAME || !process.env.MONGO_PASSWORD) {
    MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_URL}:${process.env.MONGO_PORT}/${process.env.MONGO_DB}`;
  } else {
    MONGODB_CONNECTION_URL = `mongodb://${process.env.MONGO_USERNAME}:${process.env.MONGO_PASSWORD}@${process.env.MONGO_URL}:${process.env.MONGO_PORT}/${process.env.MONGO_DB}`;
  }
}

export { MONGODB_CONNECTION_URL };
