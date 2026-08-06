'use strict';

const net = require('net');
const fs = require('fs');

const CONTROL_HOST = '127.0.0.1';
const CONTROL_PORT = Number(process.env.TOR_CONTROL_PORT || 9051);
const COOKIE_PATH =
  process.env.TOR_COOKIE_PATH || '/var/lib/tor/control_auth_cookie';

// Tor control-port replies are one or more lines; every line but the last
// separates its status code from its text with "-", the last line uses " "
// instead - that's the only way to know a multi-line reply (like GETINFO's)
// is actually finished, a plain "first CRLF" check isn't enough.
const FINAL_LINE = /^\d{3} /m;

function sendCommand(socket, command) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      if (FINAL_LINE.test(buffer)) {
        socket.removeListener('data', onData);
        resolve(buffer.trim());
      }
    };
    socket.on('data', onData);
    socket.once('error', reject);
    socket.write(command + '\r\n');
  });
}

async function withControlConnection(fn) {
  const cookie = fs.readFileSync(COOKIE_PATH);
  const hexCookie = cookie.toString('hex');

  const socket = net.createConnection({
    host: CONTROL_HOST,
    port: CONTROL_PORT,
  });

  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  });

  try {
    const authReply = await sendCommand(socket, `AUTHENTICATE ${hexCookie}`);
    if (!authReply.startsWith('250')) {
      throw new Error(`Tor control AUTHENTICATE failed: ${authReply}`);
    }

    return await fn(socket);
  } finally {
    socket.end();
  }
}

/**
 * Authenticates to Tor's control port using cookie auth and sends
 * SIGNAL NEWNYM, which tells Tor to stop reusing existing circuits for new
 * connections - the mechanism behind both yew-proxy's scheduled rotation
 * and its on-demand /rotate-identity endpoint.
 */
async function rotateIdentity() {
  await withControlConnection(async (socket) => {
    const signalReply = await sendCommand(socket, 'SIGNAL NEWNYM');
    if (!signalReply.startsWith('250')) {
      throw new Error(`Tor control SIGNAL NEWNYM failed: ${signalReply}`);
    }
  });
}

/**
 * Reads Tor's own bootstrap progress (0-100) via the control port. Opening
 * the SOCKS port happens early in bootstrap, well before Tor can actually
 * route traffic - a bare "can I connect to the SOCKS port" check reports
 * healthy far too early, so /healthz uses this instead.
 */
async function getBootstrapPercent() {
  return withControlConnection(async (socket) => {
    const reply = await sendCommand(socket, 'GETINFO status/bootstrap-phase');
    const match = reply.match(/PROGRESS=(\d+)/);
    if (!match) {
      throw new Error(`Could not parse bootstrap phase from: ${reply}`);
    }
    return Number(match[1]);
  });
}

module.exports = { rotateIdentity, getBootstrapPercent };
