import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  build: { rollupOptions: { input: ["index.html", "lp/index.html"] } },
  server: { host: "127.0.0.1" },
});
