import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

async function buildAll() {
  console.log('⚡ 1/3: Building Popup UI...');
  await build({
    root,
    plugins: [react(), tailwindcss()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          popup: resolve(root, 'index.html'),
        },
      },
    },
  });

  console.log('⚡ 2/3: Building Content Script (IIFE)...');
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(root, 'src/content/index.ts'),
        name: 'ContextBridgeContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
    },
  });

  console.log('⚡ 3/3: Building Background Service Worker (ESM)...');
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(root, 'src/background/index.ts'),
        name: 'ContextBridgeBackground',
        formats: ['es'],
        fileName: () => 'background.js',
      },
    },
  });

  console.log('✅ Context Bridge Chrome Extension Build Complete!');
}

buildAll().catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
