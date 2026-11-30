import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    plugins: [solid(), tailwindcss()],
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
