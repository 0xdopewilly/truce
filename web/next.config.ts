import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' https: wss:${dev ? " ws: http://127.0.0.1:*" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// The Truce API runs next to the Fiber nodes; the site proxies /api/* to it so the browser stays same-origin.
const API = (process.env.TRUCE_API ?? "").replace(/\/$/, "");

const config: NextConfig = {
  reactStrictMode: true,
  // quick tunnels buffer server-sent events, so behind one the pages poll instead
  env: { NEXT_PUBLIC_TRUCE_STREAM: /trycloudflare\.com/.test(API) ? "off" : "on" },
  async rewrites() {
    return API ? [{ source: "/api/:path*", destination: `${API}/api/:path*` }] : [];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CSP },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
      ],
    }];
  },
};
export default config;
