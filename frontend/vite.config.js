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
            // A new version waits until the person chooses "Actualizar" (see
            // UpdatePrompt.tsx), so open tabs keep the files they were built with.
            registerType: "prompt",
            // Registered from UpdatePrompt via virtual:pwa-register/react, after the
            // window load event so it doesn't compete with the first render.
            injectRegister: false,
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
                    {
                        // Logo inside the central 80% on a solid background, so Android
                        // launchers can crop it to any shape without cutting the logo.
                        src: "/pwa-maskable-512.png",
                        sizes: "512x512",
                        type: "image/png",
                        purpose: "maskable",
                    },
                ],
                // Shown in Chrome's richer install dialog. WebP, so they stay out of
                // the Service Worker precache (only downloaded when installing).
                screenshots: [
                    {
                        src: "/screenshots/explorar-movil.webp",
                        sizes: "824x1830",
                        type: "image/webp",
                        form_factor: "narrow",
                        label: "Explora proyectos con impacto social",
                    },
                    {
                        src: "/screenshots/explorar-escritorio.webp",
                        sizes: "1280x800",
                        type: "image/webp",
                        form_factor: "wide",
                        label: "Explora proyectos con impacto social",
                    },
                ],
            },
            // Own Service Worker (src/sw.ts) so it can handle Web Push. The
            // precache, cleanupOutdatedCaches, the index.html navigation fallback
            // (with /api/ denied) and the SKIP_WAITING message for the update prompt
            // are implemented there.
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
