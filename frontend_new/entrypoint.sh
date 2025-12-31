#!/bin/sh
set -e

# Generate config.js from environment variable
cat > /usr/share/nginx/html/config.js <<EOF
window.APP_CONFIG = {
  backendUrl: "${BACKEND_URL:-http://localhost:3000}"
};
EOF

echo "Generated config.js with BACKEND_URL=${BACKEND_URL:-http://localhost:3000}"

# Start nginx
exec nginx -g 'daemon off;'
