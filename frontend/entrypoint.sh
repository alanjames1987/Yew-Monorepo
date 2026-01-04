#!/bin/sh
set -e

# Generate config.js from environment variable
cat > /app/frontend/dist/config.js <<EOF
window.APP_CONFIG = {
  BACKEND_URL: "${BACKEND_URL:-http://localhost:3000}"
};
EOF

echo "Generated config.js with BACKEND_URL=${BACKEND_URL:-http://localhost:3000}"

# Start Node server to serve static files
cd /app/frontend
exec npx serve dist -l 3000 --no-port-switching --no-clipboard
