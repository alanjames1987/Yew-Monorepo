#!/bin/sh
set -e

# Generate config.js from environment variable
cat > /app/frontend/dist/config.js <<EOF
window.APP_CONFIG = {
  BACKEND_URL: "${BACKEND_URL:-http://localhost:3000}"
};
EOF

echo "Generated config.js with BACKEND_URL=${BACKEND_URL:-http://localhost:3000}"

# Generate version.json from environment variable, served statically alongside the app
cat > /app/frontend/dist/version.json <<EOF
{"version": "${VERSION:-unknown}"}
EOF

echo "Generated version.json with VERSION=${VERSION:-unknown}"

# Push the running version to Loki (filter event="service.version"), fire and
# forget so it never blocks startup. Trello card 3D7Vh00s.
node /app/frontend/push-version.js &

# Start Node server to serve static files
cd /app/frontend
exec npx serve dist -l 3000 --no-port-switching --no-clipboard
