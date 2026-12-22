import type { NextConfig } from "next";

// When API_PROXY_TARGET is set, /api calls go through this app to the backend, so the browser
// only needs the web app's own address (useful in Codespaces or behind one domain).
const proxyTarget = process.env.API_PROXY_TARGET?.replace(/\/$/, "");

const config: NextConfig = {
  reactStrictMode: true,
  // Lets a second copy (e.g. a test build) use its own folder instead of .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Don't write AGENTS.md or upgrade notes into the project on `next dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" },
  async rewrites() {
    return proxyTarget ? [{ source: "/api/:path*", destination: `${proxyTarget}/api/:path*` }] : [];
  },
};

export default config;
