import type { NextConfig } from "next";

// The browser only talks to this origin; /api is proxied to the FastAPI backend,
// so the session cookie stays first-party and no API key ever reaches the client.
const backend = process.env.BACKEND_URL || "http://localhost:8000";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};
export default config;
