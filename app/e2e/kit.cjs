// 流程測試共用：清空模擬器、開網站、模擬手機
const { chromium } = require('playwright');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const root = path.join(__dirname, '../dist-e2e'), TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const shots = process.env.SHOTS;

module.exports = async (name, port, flow) => {
  const url = `http://127.0.0.1:${port}/`, errs = []; let bad = 0;
  const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', name, n, v ? '' : JSON.stringify(x)); };
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-kbt-' + port + '/databases/(default)/documents', { method: 'DELETE' });
  const srv = http.createServer((q, r) => {
    const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPE[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
  }); await new Promise(r => srv.listen(port, '127.0.0.1', r));
  const b = await chromium.launch();
  const phone = async (u = url) => {
    const c = await b.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); await p.goto(u); return p;
  };
  const shot = (p, n, fullPage = true) => shots && p.screenshot({ path: `${shots}/a-${n}.png`, fullPage });
  const btn = (p, t) => p.getByRole('button', { name: t, exact: true });
  const nav = (p, t) => p.locator('nav').getByRole('link', { name: t }).click();
  /** 教練的「更多」是目錄，再點進其中一項 */
  const more = async (p, t) => { await nav(p, '更多'); await p.locator('.index a').filter({ hasText: t }).click(); await p.getByRole('heading', { name: t, exact: true }).waitFor(); };
  /** 排名單的步驟：1 選人、2 守位棒次、3 確定分享 */
  const step = (p, n) => p.locator('.steps button').nth(n - 1).click();
  const menu = async (p, t) => { await p.getByRole('button', { name: '更多操作' }).click(); await p.locator('dialog').getByRole('button', { name: t, exact: true }).click(); };
  const login = (p, name) => p.evaluate(n => window.testGoogle(n), name);
  const add = async (boss, names) => { await nav(boss, '球員'); await btn(boss, '貼上名單匯入').click(); await boss.getByLabel('名單文字').fill(names.map((n, i) => `${i + 1}.${n}`).join('\n')); await btn(boss, '比對球員').click(); await btn(boss, '匯入').click(); await boss.getByText(`新增 ${names.length} 位球員`).waitFor(); };
  /** 家長登入、申請認領，由教練核准。kid 是公開畫面看到的名字 */
  const parent = async (boss, home, nick, kid) => {
    const p = await phone(home); await login(p, nick); await nav(p, '球員'); await btn(p, '認領我的小孩').click(); await p.locator('dialog').getByRole('radio', { name: kid }).check(); await btn(p, '送出申請').click(); await p.getByText('已送出').waitFor();
    await more(boss, '待審核'); const row = boss.locator('li').filter({ hasText: nick }).filter({ hasText: '認領' }); await row.getByRole('button', { name: '核准' }).click(); await p.locator('li').filter({ hasText: '我的小孩' }).first().waitFor(); return p;
  };
  const wide = async (p, n) => ok(`${n} 沒有超出畫面`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const team = async () => {
    const boss = await phone(); await boss.getByRole('heading', { name: '建立球隊' }).waitFor(); await shot(boss, 'setup'); await boss.evaluate(() => window.testGoogle('boss'));
    await boss.getByLabel('隊名').fill('範例少棒隊'); await boss.getByLabel('你的稱呼').fill('管理員'); await btn(boss, '建立球隊').click();
    await boss.locator('nav').waitFor(); return { boss, home: boss.url().replace(/#.*/, '') + '#' + boss.url().match(/#(\w+)/)[1] + '/' };
  };
  try {
    await flow({ url, project: `demo-kbt-${port}`, ok, phone, shot, btn, nav, more, step, menu, login, add, parent, wide, team });
  } catch (e) { bad++; console.log('FAIL 中斷', name, e.message.split('\n').slice(0, 14).join(' | '), e.stack.match(/e2e\/(?!kit)\w+\.cjs:\d+/)?.[0]); if (shots) for (const [i, c] of b.contexts().entries()) await c.pages()[0].screenshot({ path: `${shots}/x-${name}${i}.png` }); }
  console.log(name, 'errors', errs); await b.close(); srv.close(); srv.closeAllConnections(); return bad + errs.length;
};
