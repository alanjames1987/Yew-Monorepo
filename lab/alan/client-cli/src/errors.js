class CliError extends Error {
  constructor(message) {
    super(message);
    this.isCliError = true;
  }
}

module.exports = { CliError };
