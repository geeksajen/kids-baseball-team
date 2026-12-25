import react from '@vitejs/plugin-react';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { SITES } from './src/sites.ts';

/* 每支球隊的短網址各放一份 index.html，差別只有標題，這樣 LINE 預覽才會顯示隊名 */
const teams = (): Plugin => {
  let out = '';
  return { name: 'teams', apply: 'build', configResolved: c => { out = `${c.root}/${c.build.outDir}`; }, closeBundle: () => {
    const html = readFileSync(`${out}/index.html`, 'utf8');
    for (const { code, name } of Object.values(SITES)) {
      if (!/^[a-z0-9-]+$/.test(code) || ['assets', 'docs', 'prototype'].includes(code) || /[<>&"]/.test(name)) throw new Error(`短網址設定不對：${code}`);
      mkdirSync(`${out}/${code}`, { recursive: true }); writeFileSync(`${out}/${code}/index.html`, html.replaceAll('"./assets/', '"../assets/').replaceAll('少棒球隊紀錄簿', `${name} 紀錄簿`));
    }
  } };
};
// base 用相對路徑，放在 GitHub Pages 的任何子目錄都能開
export default defineConfig({ base: './', plugins: [react(), teams()], build: { chunkSizeWarningLimit: 1100 } });
