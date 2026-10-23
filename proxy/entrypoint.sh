#!/bin/sh
set -e

mkdir -p /var/lib/tor
# The Debian tor package's postinst pre-creates /var/lib/tor owned by
# debian-tor, but this container runs everything as root (single-purpose
# container, no privilege separation needed) - Tor refuses to start if the
# DataDirectory owner doesn't match the user it's running as, so reclaim it.
chown -R root:root /var/lib/tor
chmod 700 /var/lib/tor

# /var/lib/tor is not a volume - it's this container's own writable layer,
# so it survives container restarts. That's normally fine, but an abrupt
# interruption mid-bootstrap (observed live: a power outage on the host
# killed this container mid-fetch) can leave the on-disk directory cache
# corrupted/inconsistent in a way Tor doesn't detect or recover from on its
# own - it just gets stuck at 0% bootstrap forever, requiring someone to
# SSH in and clear it by hand (which is how this was actually diagnosed
# and fixed the first time). Wiping the cache on every start trades a
# ~10s-2min re-bootstrap for never getting stuck in that state again -
# worth it for a single-purpose proxy where that cost is small and
# bounded. Deliberately keeps keys/ (this instance's identity) and
# control_auth_cookie/lock (rewritten by Tor itself at startup
# regardless). state is included below too, not just the cached-*
# directory files - confirmed live that this exact combination (not a
# subset) is what resolved the stuck container.
rm -f /var/lib/tor/cached-certs \
      /var/lib/tor/cached-microdesc-consensus \
      /var/lib/tor/cached-microdescs \
      /var/lib/tor/cached-microdescs.new \
      /var/lib/tor/state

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
