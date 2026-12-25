import path, { sep } from "node:path";
import { defineConfig, loadEnv, type UserConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import viteReact from "@vitejs/plugin-react";

import { generateKeysFile } from "./src/lib/i18n/generate-keys";
import { storeKey } from "./src/lib/server/picture-store.server";
import { sendPictures } from "./src/lib/server/send-pictures.server";

// Load non-VITE_ env vars into process.env for server-side routes only.
// These are NOT injected into the client bundle.
const serverEnv = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");
Object.assign(process.env, serverEnv);

// The browser gets the same publishable key as the server, so it only has to be set once.
// This value is public: stop the build rather than ship a secret key to visitors.
// The Supabase integration for Vercel provides the NEXT_PUBLIC_ one and keeps it up to date.
const publishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "";
const legacyKeyPayload = Buffer.from(publishableKey.split(".")[1] ?? "", "base64url").toString();
if (publishableKey.startsWith("sb_secret_") || legacyKeyPayload.includes("service_role")) {
  throw new Error("SUPABASE_PUBLISHABLE_KEY holds a secret key. Use the publishable key.");
}

export default defineConfig(async ({ command }): Promise<UserConfig> => {
  // With the key of the picture bucket, the site shows its pictures from there.
  const bucket = command === "build" ? storeKey() : null;
  if (bucket) await sendPictures(bucket);
  return {
    css: { transformer: "lightningcss" },
    define: {
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publishableKey),
      "import.meta.env.VITE_PICTURES_STORED": JSON.stringify(bucket ? "true" : ""),
    },
    resolve: {
      alias: {
        "@": path.resolve(process.cwd(), "src"),
        "entities/lib/decode.js": path.resolve(
          process.cwd(),
          "node_modules/entities/lib/decode.js",
        ),
        "entities/lib/encode.js": path.resolve(
          process.cwd(),
          "node_modules/entities/lib/encode.js",
        ),
        entities: path.resolve(process.cwd(), "node_modules/entities"),
      },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    server: { host: "::", port: 8080 },
    plugins: [
      {
        name: "i18n-keys-generator",
        buildStart() {
          generateKeysFile();
        },
        configureServer(server) {
          generateKeysFile();
          server.watcher.add("locales/en/**/*.json");
          server.watcher.on("change", (file) => {
            if (file.includes(`${sep}locales${sep}en${sep}`)) {
              generateKeysFile();
            }
          });
        },
      },
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      // Enforces that anything under **/server/** (or importing the `server-only`
      // package) can never end up in the client bundle — a real secret-boundary
      // safeguard, not a Lovable-specific feature; kept from the previous wrapper.
      tanstackStart({
        server: { entry: "server" },
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
      }),
      // Vercel's own Nitro preset (Build Output API v3) — the wrapper this
      // replaced silently defaulted to `cloudflare-module` outside Lovable's
      // sandbox, which is the wrong target for this project's actual host and
      // was producing an unused `wrangler.json`/`.wrangler/` on every build.
      // Build-only: TanStack Start's own dev server serves requests directly in
      // `vite dev`, and adding this plugin there breaks it ("Vite environment
      // 'nitro' is unavailable", confirmed by testing) — matching how the
      // wrapper this replaced also gated its own Nitro plugin to `command ===
      // "build"`.
      ...(command === "build"
        ? [
            nitro({
              preset: "vercel",
              // Early morning in Algeria. The free Vercel plan allows once a day.
              vercel: {
                // Dublin, beside the database. From Vercel's default, Washington, each question to
                // the database crosses the Atlantic, and one save asks many.
                functions: { regions: ["dub1"] },
                config: { version: 3, crons: [{ path: "/auth/daily", schedule: "0 6 * * *" }] },
              },
              // Files in public/ keep their names, so not "immutable" except fonts; a month
              // in the phone's cache makes every visit after the first one start faster.
              routeRules: {
                "/fonts/**": {
                  headers: { "cache-control": "public, max-age=31536000, immutable" },
                },
                ...Object.fromEntries(
                  ["/props/**", "/salons/**", "/hero/**"].map((path) => [
                    path,
                    {
                      headers: {
                        "cache-control": "public, max-age=2592000, stale-while-revalidate=31536000",
                      },
                    },
                  ]),
                ),
              },
            }),
          ]
        : []),
      viteReact(),
    ],
  };
});
