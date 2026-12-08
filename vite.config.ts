import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      includeAssets: [
        "foody_app.svg",
        "foody_green.svg",
        "icon-192.png",
        "icon-512.png",
        "icon-maskable.png",
        "apple-touch-icon.png",
        "foody-share.png",
      ],
      manifest: {
        name: "Foody – Gemeinsam gut essen",
        short_name: "Foody",
        description: "Wochenplan, Rezeptstapel und Kochmodus",
        lang: "de",
        theme_color: "#101a15",
        background_color: "#101a15",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/foody_app.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      injectManifest: { globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] },
    }),
  ],
  server: {
    proxy: {
      // Preserve the browser's authority so the backend's same-origin check
      // also works for writes forwarded through the development server.
      "/api": { target: "http://127.0.0.1:4307", changeOrigin: false },
    },
  },
});
