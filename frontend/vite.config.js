/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
    plugins: [
        react(),
        tailwindcss(),
        VitePWA({
            registerType: "autoUpdate",
            // Load registerSW.js with `defer` so it doesn't block the first render.
            injectRegister: "script-defer",
            includeAssets: [
                "favicon.ico",
                "favicon-16.png",
                "favicon-32.png",
                "favicon-192.png",
                "apple-touch-icon.png",
            ],
            manifest: {
                id: "/",
                name: "Praxis",
                short_name: "Praxis",
                description: "Red social académica colaborativa para proyectos con impacto social.",
                start_url: "/",
                scope: "/",
                display: "standalone",
                background_color: "#fbfaf8",
                theme_color: "#2d5e3a",
                icons: [
                    {
                        src: "/favicon-192.png",
                        sizes: "192x192",
                        type: "image/png",
                    },
                    {
                        src: "/pwa-512.png",
                        sizes: "512x512",
                        type: "image/png",
                    },
                ],
            },
            // Own Service Worker (src/sw.ts) so it can handle Web Push. The
            // precache, cleanupOutdatedCaches, the index.html navigation fallback
            // (with /api/ denied) and skipWaiting/clientsClaim for autoUpdate are
            // implemented there, matching the former generateSW options.
            strategies: "injectManifest",
            srcDir: "src",
            filename: "sw.ts",
            injectManifest: {
                globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest}"],
            },
            devOptions: {
                enabled: true,
                type: "module",
                navigateFallback: "index.html",
            },
        }),
    ],
    server: {
        port: 5173,
    },
    test: {
        environment: "jsdom",
        globals: true,
        setupFiles: ["./src/test-setup.ts"],
    },
});
