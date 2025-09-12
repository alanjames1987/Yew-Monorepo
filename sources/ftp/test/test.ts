import * as path from "path";

import * as dotenv from "dotenv";

dotenv.config({
  path: path.resolve(__dirname, "../.env"),
  // override to get USER to work
  // otherwise the logged in system user will be used
  override: true,
});

import { FtpSource, FtpAuthCredentials } from "../src/main";

class Test {
  private source: FtpSource;

  constructor(credentials: FtpAuthCredentials) {
    this.source = new FtpSource(credentials);
  }

  async validateAuthentication() {
    const isValid = await this.source.validateAuthentication();

    if (!isValid) {
      throw new Error("Authentication failed. Check credentials.");
      return;
    }

    console.log("Auth valid:", isValid);
  }
}

export function test() {
  const host = process.env.HOST as string;
  const user = process.env.USER as string;
  const password = process.env.PASSWORD as string;
  const port = parseInt(process.env.PORT as string);

  const test = new Test({
    host,
    user,
    password,
    port,
  });

  test.validateAuthentication();
}

test();
