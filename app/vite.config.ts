import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// base 用相對路徑，放在 GitHub Pages 的任何子目錄都能開
export default defineConfig({ base: './', plugins: [react()], build: { chunkSizeWarningLimit: 1100 } });
