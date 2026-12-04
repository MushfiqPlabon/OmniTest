import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    plugins: [
      solid(),
      tailwindcss(),
      VitePWA({
        registerType: "autoUpdate",
        manifest: {
          name: "OmniTest — AI Exam Prep",
          short_name: "OmniTest",
          description: "AI-assisted GED & Digital SAT exam preparation workspace.",
          theme_color: "#0f766e",
          background_color: "#f4fafb",
          display: "standalone",
          icons: [],
        },
        workbox: {
          navigateFallbackDenylist: [/^\/api\//],
        },
      }),
    ],
    resolve: {
      alias: {
        "@": new URL("./src", import.meta.url).pathname,
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "charts", test: /node_modules\/chart\.js/, priority: 20 },
              { name: "katex", test: /node_modules\/katex/, priority: 15 },
              { name: "fsrs", test: /node_modules\/ts-fsrs/, priority: 12 },
              { name: "markdown", test: /node_modules\/(marked|dompurify)/, priority: 10 },
            ],
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: env.VITE_DEV_PROXY_TARGET || "https://omnitest-6fed.onrender.com",
          changeOrigin: true,
          secure: true,
        },
      },
    },
  };
});
