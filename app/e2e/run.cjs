const { execFileSync } = require('node:child_process');
const vite = require('node:path').join(__dirname, '../node_modules/vite/bin/vite.js');
const kit = require('./kit.cjs');
(async () => {
  execFileSync(process.execPath, [vite, 'build', '--outDir', 'dist-e2e', '--logLevel', 'error'], { env: { ...process.env, VITE_EMULATOR: '1' }, stdio: 'inherit' });
  // 各段共用同一個模擬器，所以依序執行
  const only = process.env.ONLY; let bad = 0;
  for (const [n, port] of [['players', 4179], ['games', 4180], ['league', 4182], ['live', 4183], ['import', 4184], ['link', 4185]]) if (!only || only === n) bad += await kit(n, port, require(`./${n}.cjs`));
  process.exit(bad ? 1 : 0);
})();
