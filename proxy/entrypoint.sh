#!/bin/sh
set -e

mkdir -p /var/lib/tor
# The Debian tor package's postinst pre-creates /var/lib/tor owned by
# debian-tor, but this container runs everything as root (single-purpose
# container, no privilege separation needed) - Tor refuses to start if the
# DataDirectory owner doesn't match the user it's running as, so reclaim it.
chown -R root:root /var/lib/tor
chmod 700 /var/lib/tor

tor -f /etc/tor/torrc &
TOR_PID=$!

echo "Waiting for Tor control auth cookie..."
for i in $(seq 1 60); do
  if [ -f /var/lib/tor/control_auth_cookie ]; then
    break
  fi
  sleep 1
done

node /app/src/server.js &
SERVER_PID=$!

wait "$TOR_PID" "$SERVER_PID"
