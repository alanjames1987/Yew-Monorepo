const commands = {
  // auth
  auth: require("./commands/auth"),

  // user
  "user-bootstrap-status-read-one": require("./commands/user-bootstrap-status-read-one"),
  "user-bootstrap-create-one": require("./commands/user-bootstrap-create-one"),
  "user-create-one": require("./commands/user-create-one"),
  "user-read-many": require("./commands/user-read-many"),
  "user-read-current": require("./commands/user-read-current"),
  "user-read-one": require("./commands/user-read-one"),
  "user-update-one": require("./commands/user-update-one"),
  "user-delete-one": require("./commands/user-delete-one"),

  // user-session
  "user-session-read-many": require("./commands/user-session-read-many"),
  "user-session-read-current": require("./commands/user-session-read-current"),
  "user-session-read-one": require("./commands/user-session-read-one"),
  "user-session-delete-current": require("./commands/user-session-delete-current"),
  "user-session-delete-one": require("./commands/user-session-delete-one"),

  // integration catalog
  "integration-read-many": require("./commands/integration-read-many"),
  "integration-read-one": require("./commands/integration-read-one"),
  "integration-icon-read-one": require("./commands/integration-icon-read-one"),

  // user-integration
  "user-integration-create-one": require("./commands/user-integration-create-one"),
  "user-integration-read-many": require("./commands/user-integration-read-many"),
  "user-integration-read-one": require("./commands/user-integration-read-one"),
  "user-integration-update-one": require("./commands/user-integration-update-one"),
  "user-integration-delete-one": require("./commands/user-integration-delete-one"),
  "user-integration-reauth-url-read-one": require("./commands/user-integration-reauth-url-read-one"),
  "user-integration-authorize": require("./commands/user-integration-authorize"),
  "user-integration-debug-polling-due-read-many": require("./commands/user-integration-debug-polling-due-read-many"),
  "user-integration-debug-tasks-queued-read-many": require("./commands/user-integration-debug-tasks-queued-read-many"),

  // user-integration-content
  "user-integration-content-read-many": require("./commands/user-integration-content-read-many"),
  "user-integration-content-read-one": require("./commands/user-integration-content-read-one"),

  // search
  search: require("./commands/search"),

  // ops / health
  healthcheck: require("./commands/healthcheck"),
  secretcheck: require("./commands/secretcheck"),
  databasecheck: require("./commands/databasecheck"),
  metrics: require("./commands/metrics"),

  // testing (dev/test fixture scaffolding)
  "testing-read-many": require("./commands/testing-read-many"),
  "testing-session-set": require("./commands/testing-session-set"),
  "testing-session-get": require("./commands/testing-session-get"),
};

function printHelp() {
  console.log(`yew <command> [flags]

Auth:
  auth                                            Log in, save session.json

User:
  user-bootstrap-status-read-one                  Check if a first user can be bootstrapped
  user-bootstrap-create-one                       Create the first user (only works once)
  user-create-one                                 Create a user account
  user-read-many                                  List user accounts
  user-read-current                               Read the logged-in user
  user-read-one                                   Read a user by id
  user-update-one                                 Update a user account
  user-delete-one                                 Delete a user account

User session:
  user-session-read-many                          List the logged-in user's sessions
  user-session-read-current                       Read the current session
  user-session-read-one                           Read a session by id
  user-session-delete-current                     Destroy the current session server-side
  user-session-delete-one                         Revoke a session by id

Integration catalog:
  integration-read-many                           List available integration types
  integration-read-one                            Read one integration type
  integration-icon-read-one                       Save an integration's icon.png to disk

User integration:
  user-integration-create-one                     Connect an integration (credential-based)
  user-integration-read-many                      List the logged-in user's integrations
  user-integration-read-one                       Read one user integration
  user-integration-update-one                     Update a user integration
  user-integration-delete-one                     Delete a user integration
  user-integration-reauth-url-read-one            Get a re-auth OAuth URL for an existing integration
  user-integration-authorize                      Get an OAuth URL to connect a new integration
  user-integration-debug-polling-due-read-many    (dev servers only) list integrations due for polling
  user-integration-debug-tasks-queued-read-many   (dev servers only) list tasks sitting in the Bull queue

User integration content:
  user-integration-content-read-many              List synced content
  user-integration-content-read-one               Read one synced content record

Search:
  search                                           Full-text search across synced content


Ops / health (no auth, not versioned under /v1):
  healthcheck                                     Plain-text liveness check
  secretcheck                                     Confirm secrets are configured (hashed, not shown)
  databasecheck                                   Postgres connectivity info
  metrics                                         Prometheus metrics (plain text)

Testing (dev/test fixture scaffolding, no auth):
  testing-read-many
  testing-session-set
  testing-session-get

See README.md for flags and examples.`);
}

async function main() {
  const [, , commandName, ...rest] = process.argv;

  if (!commandName || commandName === "--help" || commandName === "-h") {
    printHelp();
    process.exitCode = commandName ? 0 : 1;
    return;
  }

  const command = commands[commandName];
  if (!command) {
    console.error(`Unknown command: ${commandName}`);
    printHelp();
    process.exitCode = 1;
    return;
  }

  try {
    await command.run(rest);
  } catch (error) {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  }
}

module.exports = { main };
