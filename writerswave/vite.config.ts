import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  publicDir: false,
  build: { outDir: "dist/writerswave" },
  define: { "import.meta.env.VITE_WRITERSWAVE_DEPLOYMENT": '"true"' },
  plugins: [
    cloudflare({
      configPath: "writerswave/wrangler.jsonc",
      viteEnvironment: { name: "ssr" },
    }),
    tailwindcss(),
    tanstackStart({ srcDirectory: "writerswave" }),
    react(),
  ],
});
