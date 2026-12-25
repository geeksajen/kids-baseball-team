// 舊版資料：規則還沒更新時的提示、管理員備份並搬移、其他人看到的畫面
const fs = require('node:fs'), path = require('node:path'), base = 'http://127.0.0.1:8080'; let project;
const rules = t => fetch(`${base}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'r', content: t }] } }) }).then(r => { if (!r.ok) throw Error('rules'); });
const val = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : typeof v === 'object' ? { mapValue: { fields: map(v) } } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v };
const map = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const put = (p, o) => fetch(`${base}/v1/projects/${project}/databases/(default)/documents/${p}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: map(o) }) }).then(async r => { if (!r.ok) throw Error(await r.text()); });
module.exports = async ({ url, project: id, ok, phone, shot, btn, nav, login, wide }) => {
  project = id; const now = fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8'), at = new Date();
  try {
    await rules("rules_version = '2'; service cloud.firestore { match /databases/{d}/documents { match /public/app { allow read: if true; } } }");
    const early = await phone(); await early.getByRole('heading', { name: '網站更新中' }).waitFor(); ok('規則還沒更新時有說明', true); await shot(early, 'm-old', false);
  } finally { await rules(now); }
  const boss = await phone(); await boss.getByRole('heading', { name: '建立球隊' }).waitFor(); await login(boss, 'boss'); await boss.getByLabel('隊名').waitFor(); const uid = await boss.evaluate(() => new Promise(r => { const q = indexedDB.open('firebaseLocalStorageDb'); q.onsuccess = () => { const g = q.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => r(g.result[0].value.uid); }; }));
  const P = { name: '王小宇', no: '7', grade: '', school: '國小', type: 'team', pos: ['投手'], throws: '', bats: '', status: 'active', isNew: true, at, upd: at, rev: 'r'.repeat(20) };
  for (const [p, o] of [['team/main', { name: '舊球隊', mins: 90, need: 9 }], ['secrets/gate', { pass: 'AAAAAAAA' }], [`staff/${uid}`, { name: '管理員', role: 'admin', title: '', status: 'active' }], ['staff/c1', { name: '教練甲', role: 'staff', title: '教練', status: 'active' }], ['players/p1', P],
    ['games/g1', { date: '2099-01-02', time: '09:30', meet: '', opp: '藍鯨隊', venue: '社區棒球場', type: '友誼賽', side: '未定', mins: 90, need: 9, note: '', status: 'plan', moved: false, live: null, lg: null, roster: [{ id: 'a', pid: 'p1', name: '王小宇', no: '7', pos: '投手', guest: false }], pids: ['p1'], at, rev: 'l'.repeat(20) }], ['public/app', { at }]]) await put(p, o);
  const fan = await phone(); await fan.getByText('等管理員登入完成最後一步').waitFor(); ok('搬移前其他人看到說明', !(await fan.textContent('body')).includes('王小宇')); await login(fan, '路人'); await fan.getByText('你現在登入的帳號不是管理員').waitFor(); ok('不是管理員不能搬', await btn(fan, '備份並搬移').count() === 0);
  await boss.reload(); await btn(boss, '備份並搬移').waitFor(); await shot(boss, 'm-move', false); const [file] = await Promise.all([boss.waitForEvent('download'), btn(boss, '備份並搬移').click()]); ok('先下載備份', fs.readFileSync(await file.path(), 'utf8').includes('王小宇'));
  await boss.getByRole('link', { name: '舊球隊' }).click(); await nav(boss, '球員'); await boss.locator('li').filter({ hasText: '王小宇' }).first().waitFor(); ok('搬移後管理員看到全名', true);
  await fan.getByRole('link', { name: '舊球隊' }).waitFor(); await fan.goto(url + '#game-g1'); await fan.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); await fan.locator('.lu').filter({ hasText: '王○宇' }).waitFor(); ok('以前分享的比賽連結仍可用，名字遮住', !(await fan.textContent('body')).includes('王小宇') && fan.url().includes('#main/game-g1')); await wide(fan, '比賽');
  await boss.goto(url); await btn(boss, '刪除舊版資料').click(); await btn(boss, '刪除').click(); await boss.getByText(/已刪除 \d+ 筆舊資料/).waitFor(); await boss.getByRole('link', { name: '舊球隊' }).click(); await nav(boss, '球員'); await boss.locator('li').filter({ hasText: '王小宇' }).first().waitFor(); ok('刪除舊資料不影響新資料', true);
  // 球隊短網址
  ok('首頁會連到短網址', boss.url().startsWith(url + 'yh/'), boss.url()); await wide(boss, '短網址'); const html = await (await fetch(url + 'yh/')).text(); ok('短網址的預覽標題有隊名', /<title>\S+ 紀錄簿<\/title>/.test(html) && !html.includes('少棒球隊紀錄簿') && !html.includes('"./assets'));
  await fan.goto(url + 'yh/'); await fan.getByRole('heading', { name: '接下來的比賽' }).waitFor(); await fan.locator('li button.item').first().click(); await fan.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('短網址裡換頁不會離開', fan.url() === url + 'yh/#game-g1', fan.url()); await shot(fan, 'm-short', false);
  await fan.reload(); await fan.locator('.lu').first().waitFor(); await nav(fan, '數據'); await fan.goBack(); await fan.locator('.lu').first().waitFor(); ok('重新整理和上一頁都正常', true);
  await fan.goto(url + '#main/games'); await fan.getByRole('heading', { name: '接下來的比賽' }).waitFor(); ok('舊網址照樣能用', true); await fan.goto(url + 'yh/'); await fan.getByRole('link', { name: '所有球隊' }).click(); await fan.getByRole('heading', { name: '球隊', exact: true }).waitFor(); ok('可以回到所有球隊', fan.url().replace(/#$/, '') === url);
  await nav(boss, '更多'); await boss.locator('.index button').filter({ hasText: '分享球隊' }).click(); ok('分享的是短網址', (await boss.getByLabel('球隊連結').inputValue()).endsWith(url + 'yh/'));
  // 沒有訊號時也能開短網址
  await fan.goto(url + 'yh/'); await fan.evaluate(() => navigator.serviceWorker.ready); await fan.waitForFunction(async p => (await (await caches.open('kbt-app-1')).keys()).some(k => k.url === p), url + 'yh/'); await fan.waitForTimeout(400); await fan.context().setOffline(true); await fan.reload(); await fan.getByRole('heading', { name: '接下來的比賽' }).waitFor(); ok('離線也能開短網址', true); await fan.context().setOffline(false);
};
