import type { NextConfig } from "next";

const nextConfig: NextConfig = {

  // SEGURANCA DOS LOGS

  logging: {
    serverFunctions: false,
  },

  experimental: {
    agentFeedback: true,
  },

  cacheComponents: true,

  partialPrefetching: true,

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;