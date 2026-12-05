import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const publicUrl =
    env.VITE_SUPABASE_URL || "https://qrjcktahxyzogbtvmbst.supabase.co";
  const publishableKey =
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    "sb_publishable_vyXcBdrDeQWZQr-lhd6-fw_qrQB7aJb";
  if (publishableKey.startsWith("sb_secret_")) {
    throw new Error(
      "Set VITE_SUPABASE_PUBLISHABLE_KEY to a public Supabase key.",
    );
  }

  return {
    resolve: { tsconfigPaths: true },
    publicDir: false,
    build: { outDir: "dist/writerswave" },
    define: {
      "import.meta.env.VITE_WRITERSWAVE_DEPLOYMENT": '"true"',
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(publicUrl),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
        JSON.stringify(publishableKey),
    },
    plugins: [
      cloudflare({
        configPath: "writerswave/wrangler.jsonc",
        viteEnvironment: { name: "ssr" },
      }),
      tailwindcss(),
      tanstackStart({ srcDirectory: "writerswave" }),
      react(),
    ],
  };
});
