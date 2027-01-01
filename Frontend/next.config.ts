import type { NextConfig } from "next";

const configuredBackendUrl = (
  process.env.BACKEND_URL ||
  process.env.backend_url ||
  process.env.VITE_API_URL ||
  "https://credlayer-production-2a8d1c04.up.railway.app"
)
  .trim()
  .replace(/\/+$/, "");
const backendUrlWithProtocol = /^https?:\/\//i.test(configuredBackendUrl)
  ? configuredBackendUrl
  : `https://${configuredBackendUrl}`;
let parsedBackendUrl: URL;
try {
  parsedBackendUrl = new URL(backendUrlWithProtocol);
} catch {
  throw new Error(
    "BACKEND_URL must be a valid backend URL, for example https://api.example.com."
  );
}
if (
  (parsedBackendUrl.protocol !== "http:" &&
    parsedBackendUrl.protocol !== "https:") ||
  parsedBackendUrl.username ||
  parsedBackendUrl.password ||
  parsedBackendUrl.search ||
  parsedBackendUrl.hash
) {
  throw new Error(
    "BACKEND_URL must use HTTP or HTTPS and must not contain credentials, a query, or a fragment."
  );
}
const backendOrigin = `${parsedBackendUrl.origin}${parsedBackendUrl.pathname}`
  .replace(/\/+$/, "")
  .replace(/\/api\/v1$/i, "");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://api.devnet.solana.com https://api.testnet.solana.com https://api.mainnet-beta.solana.com wss://api.devnet.solana.com wss://api.testnet.solana.com wss://api.mainnet-beta.solana.com",
      "frame-ancestors 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      // Legacy workspace URLs map to the launchpad console modules.
      { source: "/app/dashboard", destination: "/app", permanent: true },
      {
        source: "/app/analysis",
        destination: "/app/screening",
        permanent: true,
      },
      { source: "/app/agents", destination: "/app/clusters", permanent: true },
      {
        source: "/app/credentials",
        destination: "/app/attestations",
        permanent: true,
      },
      { source: "/app/activity", destination: "/developers", permanent: true },
      { source: "/app/profile", destination: "/app", permanent: true },
      { source: "/app/settings", destination: "/app", permanent: true },
      {
        source: "/developers/dashboard",
        destination: "/developers",
        permanent: true,
      },
      { source: "/dev", destination: "/developers", permanent: true },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "hebbkx1anhila5yf.public.blob.vercel-storage.com",
      },
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
    ],
  },
  serverExternalPackages: ["ws"],
  transpilePackages: ["@credlayer/sdk", "sas-lib"],
  // Suppress next-themes script warning in console
  logging: {
    fetches: {
      fullUrl: false,
    },
  },
  turbopack: {
    resolveAlias: {
      fs: { browser: "./empty-module.js" },
    },
    // Ensure Turbopack follows symlinks for local packages
    resolveExtensions: [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"],
  },
  webpack: (config, { isServer, dev }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        crypto: false,
      };
    }

    config.resolve.symlinks = true;

    // Optimize file watching to prevent WSL memory spikes
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        // Use polling in WSL — inotify is unreliable across the 9P filesystem
        poll: 1000,
        ignored: [
          "**/node_modules/**",
          "**/.git/**",
          "**/.next/**",
          "**/blockchain/**",
        ],
      };
    }

    return config;
  },
  // Filter out next-themes script warning from React
  onDemandEntries: {
    maxInactiveAge: 25 * 1000,
    pagesBufferLength: 2,
  },
};

export default nextConfig;
