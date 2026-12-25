import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/* 試用頁：npx vite build -c demo/vite.config.ts。用真正的畫面配範例資料，不會連到資料庫 */
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({ root: here('.'), base: './', publicDir: false, plugins: [react()], resolve: { alias: [{ find: /^\.\/firebase$/, replacement: here('./firebase.ts') }] }, build: { outDir: here('../dist-demo'), emptyOutDir: true, chunkSizeWarningLimit: 1100 } });
