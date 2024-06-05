// TODO: at some point look into the advantages of create a NestJS logger

export class Logger {
  static log(message: any, ...optionalParams: any[]) {
    if (process.env.LOGGER === 'TRUE') {
      console.log(message, optionalParams);
    }
  }

  static error(message: any, ...optionalParams: any[]) {
    if (process.env.LOGGER === 'TRUE') {
      console.error(message, optionalParams);
    }
  }

  static warn(message: any, ...optionalParams: any[]) {
    if (process.env.LOGGER === 'TRUE') {
      console.warn(message, optionalParams);
    }
  }

  static debug(message: any, ...optionalParams: any[]) {
    if (process.env.LOGGER === 'TRUE') {
      console.debug(message, optionalParams);
    }
  }
}
