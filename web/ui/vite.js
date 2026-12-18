// Shared Vite preset for every NUI app. Plain JS so vite.config.ts can import it without a TS loader.
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** @param {import('vite').UserConfig} [overrides] */
export function nuiConfig(overrides = {}) {
  return {
    plugins: [react(), tailwindcss()],
    base: './', // NUI loads from nui://<resource>/web/dist/
    build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'assets', sourcemap: false },
    server: { port: 3000, strictPort: false },
    ...overrides,
  };
}
