// 模擬模式：用現有球員和過去比賽產生假數據、換身分、記錄、結束後完全恢復，資料庫一個字都不能變
class Ts { constructor(ms) { this.ms = ms; } }
const enc = v => v === null ? { nullValue: null } : v instanceof Ts ? { timestampValue: new Date(v.ms).toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: encAll(v) } } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const encAll = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
module.exports = async ({ project, ok, phone, shot, btn, nav, more, add, parent, wide, team }) => {
  const NAMES = ['王小宇', '李阿哲', '陳小杰', '林安安', '張大樹', '吳小辰', '周樂樂', '黃凱凱', '許小恩', '蔡小米', '鄭小安', '謝小風'];
  const { boss, home } = await team(), tid = home.match(/#(\w+)/)[1]; await add(boss, NAMES);
  const api = `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents`, root = `projects/${project}/databases/(default)/documents/teams/${tid}`, auth = { Authorization: 'Bearer owner', 'content-type': 'application/json' };
  const now = new Date(), y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1, S = [[2, 7], [1, 17], [17, 6], [null, null]];
  const games = S.map(([us, them], i) => ({ date: `${y}-09-0${i + 1}`, time: '14:00', meet: '', opp: `測試${'甲乙丙丁'[i]}隊`, venue: '社區棒球場', type: '聯賽', side: '未定', mins: 90, need: 9, note: '', status: 'draft', moved: false, roster: [], pids: [], at: new Ts(1.7e12), rev: 'seedseedseed', lg: { season: 's', no: String(i), date: `${y}-09-0${i + 1}`, time: '14:00', venue: '社區棒球場', opp: `測試${'甲乙丙丁'[i]}隊`, us, them } }));
  const r = await fetch(`${api}:commit`, { method: 'POST', headers: auth, body: JSON.stringify({ writes: games.map((g, i) => ({ update: { name: `${root}/games/g${i}`, fields: encAll(g) } })) }) }); if (!r.ok) throw new Error(await r.text());
  const mom = await parent(boss, home, '王媽', '王○宇'); await boss.waitForTimeout(300);
  const dump = async () => { const out = {}, walk = async p => { const l = await (await fetch(`${api}${p}:listCollectionIds`, { method: 'POST', headers: auth, body: '{}' })).json(); for (const c of l.collectionIds ?? []) { const d = (await (await fetch(`${api}${p}/${c}?pageSize=300`, { headers: auth })).json()).documents ?? []; for (const x of d) { out[x.name] = JSON.stringify(x.fields); await walk(x.name.split('/documents')[1]); } } }; await walk(''); return JSON.stringify(out); };
  const before = await dump();

  await nav(mom, '更多'); ok('只有管理員看得到入口', await mom.getByText('模擬資料').count() === 0);
  await nav(boss, '更多'); await boss.locator('.index button').filter({ hasText: '模擬資料' }).click(); await boss.getByText('過去的 4 場比賽').waitFor(); await shot(boss, 'z-sheet', false); await btn(boss, '開始模擬').click();
  await boss.locator('.simbar').waitFor(); await boss.getByText('對 模擬對手').first().waitFor(); const reqs = []; boss.on('request', q => { if (/:(8080|9099)\b|googleapis\.com\/(google\.firestore|identitytoolkit)/.test(q.url())) reqs.push(q.url()); }); await shot(boss, 'z-home'); await wide(boss, '模擬首頁');
  await nav(boss, '數據'); await boss.locator('.runs').first().waitFor(); ok('四場都有戰績', await boss.locator('.runs').count() === 4 && /測試丙隊\D*176勝/.test(await boss.textContent('main'))); await shot(boss, 'z-stats'); await btn(boss, '打擊').click(); await shot(boss, 'z-bat'); await btn(boss, '投手').click(); ok('有投手數據', await boss.locator('.tbl tbody tr').count() > 1); await shot(boss, 'z-pit');
  await btn(boss, '分享戰績').click(); await boss.locator('dialog img').waitFor(); await boss.waitForTimeout(300); await shot(boss, 'z-card', false); await boss.keyboard.press('Escape');
  await nav(boss, '球員'); await shot(boss, 'z-players'); await boss.locator('button.item').filter({ hasText: '王小宇' }).first().click(); await boss.getByRole('heading', { name: /王小宇/ }).first().waitFor(); await shot(boss, 'z-player');
  await nav(boss, '比賽'); await boss.locator('button.item').filter({ hasText: '測試乙隊' }).click(); await boss.getByText('逐局').or(boss.locator('table')).first().waitFor(); await boss.waitForTimeout(500); await shot(boss, 'z-game'); ok('單場頁比分', (await boss.textContent('main')).includes('17'));
  await more(boss, '待審核'); await boss.locator('li').filter({ hasText: '李爸爸' }).getByRole('button', { name: '核准' }).click(); await boss.getByText('已核准').waitFor(); await more(boss, '成員'); await boss.getByText('李爸爸').waitFor(); ok('可以試審核', true);
  await nav(boss, '比賽'); await boss.getByRole('button', { name: '查看出賽名單' }).or(boss.locator('button.item').filter({ hasText: '模擬對手' })).first().click(); await btn(boss, '開始比賽').first().click(); await boss.locator('dialog').getByRole('radio', { name: '先攻（先打擊）' }).check(); await btn(boss, '開始計時').click(); await btn(boss, '一壘安打').click(); await boss.waitForTimeout(400); const go = boss.locator('dialog button.go, .stage button.go'); if (await go.count()) await go.first().click();
  await boss.getByText(/復原：.*一壘安打/).waitFor(); ok('可以試記錄，沒有還沒上傳的提示', await boss.locator('.sync').count() === 0); await boss.waitForTimeout(300); await shot(boss, 'z-live', false);
  await boss.getByRole('link', { name: '離開' }).click(); const who = boss.getByLabel('用誰的身分看');
  await who.selectOption({ label: '沒登入' }); await nav(boss, '球員'); await boss.getByText('王○宇').first().waitFor(); ok('沒登入的畫面看不到全名', await boss.textContent('main').then(t => NAMES.every(n => !t.includes(n)))); await who.selectOption({ label: '家長' }); await boss.getByText('我的小孩').first().waitFor(); await shot(boss, 'z-mom'); await who.selectOption({ label: '教練' }); await nav(boss, '更多'); await boss.locator('.index').waitFor(); ok('教練的更多', await boss.locator('.index').count() === 1 && await boss.getByText('用假數據試用').count() === 0);
  await who.selectOption({ label: '管理員' }); await more(boss, '我的帳號'); await btn(boss, '登出').click(); await boss.locator('dialog').getByRole('button', { name: '登出' }).click(); await boss.getByText('模擬模式不能這樣做').waitFor(); await btn(boss, '取消').click(); ok('模擬中不會真的登出', true);
  await boss.reload(); await boss.locator('.simbar').waitFor(); await nav(boss, '數據'); await btn(boss, '戰績').click(); ok('重新整理後數據還在', await boss.locator('.runs').first().waitFor().then(() => true)); ok('模擬中沒有連到資料庫', reqs.length === 0, reqs.slice(0, 3));

  await btn(boss, '結束模擬').click(); await boss.locator('.simbar').waitFor({ state: 'detached' }); await boss.getByText('對 測試甲隊').waitFor(); await nav(boss, '數據'); await boss.waitForTimeout(500);
  ok('結束後恢復，還是登入的狀態', await boss.locator('.runs').count() < 4 && await boss.getByText('模擬對手').count() === 0); await nav(boss, '更多'); await boss.locator('.index').waitFor(); ok('沒有留下模擬資料', await boss.evaluate(() => !sessionStorage.length));
  ok('資料庫完全沒有變', await dump() === before);
};
