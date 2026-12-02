import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [
    react(), tailwindcss(),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/pdfjs-dist/{cmaps,standard_fonts,wasm,iccs}/*', dest: 'pdfjs', rename: { stripBase: 2 } },
        { src: 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', dest: 'pdfjs', rename: { stripBase: true } },
        { src: 'node_modules/tesseract.js/{LICENSE.md,dist/worker.min.js,dist/worker.min.js.LICENSE.txt}', dest: 'ocr', rename: { stripBase: true } },
        { src: 'node_modules/tesseract.js-core/{LICENSE,*lstm.wasm.js}', dest: 'ocr', rename: { stripBase: true } },
        { src: 'node_modules/@tesseract.js-data/{chi_sim,eng}/4.0.0_best_int/*.traineddata.gz', dest: 'ocr', rename: { stripBase: true } },
      ],
    }),
  ],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
});
