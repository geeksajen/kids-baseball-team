/* 把試用頁包成單一檔案：node demo/build.mjs 輸出檔 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
await build({ configFile: new URL('./vite.config.ts', import.meta.url).pathname, logLevel: 'warn' });
const d = new URL('../dist-demo/', import.meta.url).pathname, f = e => readFileSync(`${d}assets/${readdirSync(`${d}assets`).find(x => x.endsWith(e))}`, 'utf8');
const html = readFileSync(`${d}index.html`, 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/, '').replace(/<link[^>]*href="\.\/assets[^>]*>/, () => `<style>${f('.css')}</style>`).replace('</body>', () => `<script type="module">${f('.js').replaceAll('</script', '<\\/script')}</script></body>`);
writeFileSync(process.argv[2], html);
