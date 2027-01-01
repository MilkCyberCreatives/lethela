import fs from "node:fs";

// Set once Lethela runs on its own server (docs/IN_HOUSE_HOSTING.md). Vercel then passes visitors on.
const { backend } = JSON.parse(
  fs.readFileSync(new URL("./in-house/front-door.json", import.meta.url), "utf8"),
);

function toRemotePattern(value, defaultPathname = "/**") {
  if (!value) return null;

  try {
    const url = new URL(value);
    const pathname =
      url.pathname && url.pathname !== "/"
        ? `${url.pathname.replace(/\/+$/, "")}/**`
        : defaultPathname;

    return {
      protocol: url.protocol.replace(":", ""),
      hostname: url.hostname,
      port: url.port || undefined,
      pathname,
    };
  } catch {
    return null;
  }
}

const configuredRemotePatterns = [
  toRemotePattern(process.env.NEXT_PUBLIC_SITE_URL),
  toRemotePattern(process.env.STORAGE_BUCKET_URL),
  toRemotePattern(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
    "/storage/v1/object/public/**",
  ),
  // Free photo libraries a store may link to instead of uploading (see src/lib/product-images.ts).
  { protocol: "https", hostname: "images.openfoodfacts.org", pathname: "/images/products/**" },
  { protocol: "https", hostname: "static.openfoodfacts.org", pathname: "/images/products/**" },
  {
    protocol: "https",
    hostname: "openfoodfacts-images.s3.eu-west-3.amazonaws.com",
    pathname: "/data/**",
  },
].filter(Boolean);

function originHost(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.host;
  } catch {
    return null;
  }
}

const allowedServerActionOrigins = Array.from(
  new Set(
    [
      "localhost:3000",
      "localhost:3001",
      originHost(process.env.NEXT_PUBLIC_SITE_URL),
      originHost(process.env.NEXTAUTH_URL),
      process.env.VERCEL_URL || null,
    ].filter(Boolean),
  ),
);

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://*.ozow.com",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://www.google-analytics.com https://js.sentry-cdn.com https://maps.googleapis.com https://maps.gstatic.com https://js.pusher.com https://va.vercel-scripts.com https://connect.facebook.net`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "frame-src 'self' https://*.ozow.com https://*.google.com",
  "worker-src 'self' blob:",
  process.env.NODE_ENV === "production" ? "upgrade-insecure-requests" : "",
]
  .filter(Boolean)
  .join("; ");

const privateRoutePatterns = [
  "/admin/:path*",
  "/owner-access",
  "/vendors/dashboard/:path*",
  "/rider/dashboard/:path*",
  "/account/:path*",
  "/profile/:path*",
  "/api/admin/:path*",
  "/api/vendor/:path*",
  "/api/vendors/:path*",
  "/api/riders/:path*",
  "/api/me/:path*",
  "/api/files/:path*",
  "/api/storage/:path*",
  "/api/upload/:path*",
  "/api/payments/:path*",
];

const privateResponseHeaders = [
  {
    key: "Cache-Control",
    value: "private, no-store, max-age=0, must-revalidate",
  },
  {
    key: "Pragma",
    value: "no-cache",
  },
  {
    key: "Expires",
    value: "0",
  },
  {
    key: "X-Robots-Tag",
    value: "noindex, nofollow, noarchive, nosnippet",
  },
  {
    key: "Cross-Origin-Resource-Policy",
    value: "same-origin",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  compress: true,
  // The package for Lethela's own server is made from this (scripts/build-in-house-package.mjs).
  output: process.env.VERCEL || process.env.LETHELA_PACKAGE === "1" ? "standalone" : undefined,
  async rewrites() {
    // Only the live site. Previews, tests and the server itself must never reach the live data.
    if (!backend || !process.env.VERCEL) return [];
    if (!process.env.VERCEL_ENV) throw new Error("Vercel does not say if this is the live site");
    if (process.env.VERCEL_ENV !== "production") return [];
    const { frontDoorRewrites } = await import("./in-house/front-door.mjs");
    return { beforeFiles: frontDoorRewrites(backend, process.env.NEXTAUTH_SECRET) };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(self), payment=(self), usb=(), interest-cohort=(), geolocation=(self)",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
        ],
      },
      ...privateRoutePatterns.map((source) => ({
        source,
        headers: privateResponseHeaders,
      })),
      // Lets Vercel keep a copy of files that never change, instead of fetching each one again.
      ...(backend
        ? ["/_next/static/:path*", "/media/:path*"].map((source) => ({
            source,
            headers: [{ key: "x-vercel-enable-rewrite-caching", value: "1" }],
          }))
        : []),
    ];
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "@radix-ui/react-dialog",
      "@radix-ui/react-scroll-area",
      "@radix-ui/react-slot",
      "@radix-ui/react-icons",
    ],
    serverActions: {
      allowedOrigins: allowedServerActionOrigins,
    },
  },
  images: {
    // Not Vercel's resizer: its free monthly allowance runs out and then every photo breaks.
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    remotePatterns: configuredRemotePatterns,
  },
  webpack: (config) => {
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      {
        module: /@opentelemetry\/instrumentation/,
        message: /Critical dependency: the request of a dependency is an expression/,
      },
    ];

    return config;
  },
};

export default nextConfig;
