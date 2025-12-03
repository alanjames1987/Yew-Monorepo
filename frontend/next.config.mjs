/** @type {import('next').NextConfig} */
const nextConfig = {
  // Trust the proxy headers for determining protocol (HTTPS via Traefik)
  experimental: {
    trustHostHeader: true,
  },
};

export default nextConfig;
