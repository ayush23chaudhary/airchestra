import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * MediaPipe's FilesetResolver dynamically imports `/wasm/vision_wasm_*.js`.
 * In Vite dev mode, Vite rejects JS imports targeting `public/`.
 * Serving `/wasm/*` directly from disk bypasses Vite's transform middleware
 * so MediaPipe loads identically in dev and production.
 */
function servePublicWasmPlugin(): Plugin {
  const wasmDir = path.resolve(import.meta.dirname, 'public/wasm');
  return {
    name: 'serve-public-wasm',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        const pathname = rawUrl.split('?')[0] ?? '';
        if (!pathname.startsWith('/wasm/')) {
          return next();
        }
        const filename = path.basename(pathname);
        const filePath = path.join(wasmDir, filename);
        if (!filePath.startsWith(wasmDir) || !fs.existsSync(filePath)) {
          return next();
        }
        if (filename.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        } else if (filename.endsWith('.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        }
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [servePublicWasmPlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pixi.js')) return 'pixi';
          if (id.includes('node_modules/@mediapipe/tasks-vision')) return 'mediapipe';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    port: 4173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
});
