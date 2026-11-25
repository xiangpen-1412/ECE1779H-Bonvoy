import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  agentRules: false,
  async headers() {
    return [{
      source: "/verify-email",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }];
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
