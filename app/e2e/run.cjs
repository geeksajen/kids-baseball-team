const { execFileSync } = require('node:child_process');
const vite = require('node:path').join(__dirname, '../node_modules/vite/bin/vite.js');
const kit = require('./kit.cjs');
(async () => {
  execFileSync(process.execPath, [vite, 'build', '--outDir', 'dist-e2e', '--logLevel', 'error'], { env: { ...process.env, VITE_EMULATOR: '1' }, stdio: 'inherit' });
  // 每一段用自己的專案，資料互不影響，所以同時跑三段
  const only = process.env.ONLY, todo = [['players', 4179], ['games', 4180], ['live', 4183], ['import', 4184], ['league', 4182], ['migrate', 4185], ['stats', 4186], ['sim', 4187]].filter(x => !only || only.split(',').includes(x[0])); let bad = 0;
  await Promise.all([1, 2, 3].map(async () => { for (let x; (x = todo.shift());) bad += await kit(...x, require(`./${x[0]}.cjs`)); }));
  process.exit(bad ? 1 : 0);
})();
