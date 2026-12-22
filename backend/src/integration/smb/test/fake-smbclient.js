#!/usr/bin/env node
// Stands in for Samba's smbclient in the unit tests. Serves the directory in
// the "root" file next to it, and prints what the real one prints
// (4.17). Records each call's arguments, so tests can check them.
const { appendFileSync, copyFileSync, existsSync } = require('fs');
const { readdirSync, readFileSync, statSync } = require('fs');
const { basename, dirname, join } = require('path');

const root = readFileSync(join(__dirname, 'root'), 'utf8');
const args = process.argv.slice(2);
const command = readFileSync(0, 'utf8').trim();
appendFileSync(
  join(__dirname, 'calls'),
  `${JSON.stringify({ args, command })}\n`,
);

if (process.env.PASSWD !== 'p"a s$') {
  console.log('session setup failed: NT_STATUS_LOGON_FAILURE');
  process.exit(1);
}

function printEntry(name, path) {
  const stat = statSync(path);
  const [day, month, date, year, time] = [
    ...stat.mtime.toUTCString().replace(',', '').split(' '),
  ].reduce((parts, part, index) => {
    parts[[0, 2, 1, 3, 4][index]] = part;
    return parts;
  }, []);
  const size = stat.isDirectory() ? 0 : stat.size;
  const attributes = (stat.isDirectory() ? 'D' : 'N').padStart(7);
  const when = `${day} ${month} ${String(Number(date)).padStart(2)} ${time} ${year}`;
  console.log(
    `  ${name.padEnd(30)}${attributes} ${String(size).padStart(8)}  ${when}`,
  );
}

// The real one prints this before anything else, on stdout
console.log('Try "help" to get a list of possible commands.');

const [verb, path, target] = command
  .split('"')
  .map((part) => part.trim())
  .filter(Boolean);

if (verb === 'get') {
  copyFileSync(join(root, path), target);
  console.log(`getting file ${path} of size 1 as ${target}`);
} else if (basename(path) === '*') {
  const directory = join(root, dirname(path));
  if (!existsSync(directory) || existsSync(join(directory, '.denied'))) {
    // The real one exits with 0 here too
    console.log(`NT_STATUS_ACCESS_DENIED listing ${path}`);
    process.exit(0);
  }
  printEntry('.', directory);
  printEntry('..', directory);
  readdirSync(directory).forEach((name) => {
    printEntry(name, join(directory, name));
  });
  // Stand-ins for a future output format and a listing that was cut short
  if (existsSync(join(directory, '.new-format'))) {
    console.log('  report.txt  N  12  2026-12-21T20:03:15Z');
  }
  if (existsSync(join(directory, '.cut-short'))) {
    process.exit(0);
  }
  console.log('\n\t\t100 blocks of size 1024. 50 blocks available');
} else {
  printEntry(basename(path), join(root, path));
  console.log('\n\t\t100 blocks of size 1024. 50 blocks available');
}
