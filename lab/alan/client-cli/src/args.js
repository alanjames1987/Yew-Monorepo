function toCamelCase(flagName) {
  return flagName.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase());
}

// Parses `--key=value`, `--key value`, and bare `--key` boolean flags into
// a { camelCaseKey: value } object. Non-flag tokens are ignored since none
// of the commands here take positional arguments.
function parseArgs(argv) {
  const args = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;

    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1) {
      const key = toCamelCase(token.slice(2, eqIndex));
      args[key] = token.slice(eqIndex + 1);
      continue;
    }

    const key = toCamelCase(token.slice(2));
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args[key] = next;
      i++;
    } else {
      args[key] = true;
    }
  }

  return args;
}

module.exports = { parseArgs };
