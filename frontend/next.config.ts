import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  agentRules: false,
  async redirects() {
    return [{
      source: "/verify-email",
      has: [{ type: "query", key: "token" }],
      destination: "/api/auth/verify-email",
      permanent: false,
    }];
  },
  async rewrites() {
    const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (!apiBase || !/^https?:\/\//i.test(apiBase)) return [];
    return [{
      source: "/api/auth/verify-email",
      destination: apiBase.replace(/\/+$/, "") + "/api/auth/verify-email",
    }];
  },
  async headers() {
    const noReferrer = { key: "Referrer-Policy", value: "no-referrer" };
    return [
      {
        source: "/verify-email/:path*",
        headers: [noReferrer, { key: "Cache-Control", value: "private, no-store" }],
      },
      { source: "/reset-password", headers: [noReferrer] },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
