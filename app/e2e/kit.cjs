// 流程測試共用：清空模擬器、開網站、模擬手機
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const vite = require('node:path').join(__dirname, '../node_modules/vite/bin/vite.js');
const shots = process.env.SHOTS;

module.exports = async (name, port, flow) => {
  const url = `http://127.0.0.1:${port}/`, errs = []; let bad = 0;
  const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : JSON.stringify(x)); };
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-kbt/databases/(default)/documents', { method: 'DELETE' });
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-kbt/accounts', { method: 'DELETE' });
  const srv = spawn(process.execPath, [vite, 'preview', '--outDir', 'dist-e2e', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  const b = await chromium.launch();
  const phone = async (u = url) => {
    const c = await b.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); await p.goto(u); return p;
  };
  const shot = (p, n, fullPage = true) => shots && p.screenshot({ path: `${shots}/a-${n}.png`, fullPage });
  const btn = (p, t) => p.getByRole('button', { name: t, exact: true });
  const nav = (p, t) => p.locator('nav').getByRole('link', { name: t }).click();
  const enter = async (p, pass, nick) => { await p.getByLabel('通行碼（8 碼）').fill(pass); await p.getByLabel('怎麼稱呼你').fill(nick); await btn(p, '進入球隊').click(); };
  const wide = async (p, n) => ok(`${n} 沒有超出畫面`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const team = async () => {
    const boss = await phone(); await boss.getByRole('heading', { name: '建立球隊' }).waitFor(); await shot(boss, 'setup'); await boss.evaluate(() => window.testGoogle('boss'));
    await boss.getByLabel('隊名').fill('範例少棒隊'); await boss.getByLabel('你的稱呼').fill('管理員'); await btn(boss, '建立球隊').click();
    const pass = (await boss.getByLabel('球隊連結和通行碼').inputValue()).match(/通行碼：(\w{8})/)[1]; return { boss, pass };
  };
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(url); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    await flow({ url, ok, phone, shot, btn, nav, enter, wide, team });
  } catch (e) { bad++; console.log('FAIL 中斷', name, e.message.split('\n').slice(0, 14).join(' | '), e.stack.match(/e2e\/(?!kit)\w+\.cjs:\d+/)?.[0]); if (shots) for (const [i, c] of b.contexts().entries()) await c.pages()[0].screenshot({ path: `${shots}/x-${name}${i}.png` }); }
  console.log(name, 'errors', errs); await b.close(); srv.kill(); return bad + errs.length;
};
