// 球員個人頁數據、球隊數據頁：遮住名字、期間切換、取消不計入、結束後的更正、排序。比賽用引擎模擬後直接放進模擬器
const path = require('node:path');
const engine = async () => {
  const { build } = await import('vite'), out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, lib: { entry: path.join(__dirname, '../src/play.ts'), formats: ['cjs'], fileName: 'play' } } });
  const m = { exports: {} }; new Function('module', 'exports', 'require', [out].flat()[0].output[0].code)(m, m.exports, require); return m.exports;
};
class Ts { constructor(ms) { this.ms = ms; } }
const enc = v => v === null ? { nullValue: null } : v instanceof Ts ? { timestampValue: new Date(v.ms).toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: encAll(v) } } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const encAll = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)]));

module.exports = async ({ project, ok, phone, shot, btn, nav, add, parent, wide, team }) => {
  const P = await engine(), NAMES = ['王小宇', '李阿哲', '陳小杰', '林安安', '張大樹', '吳小辰', '周樂樂', '黃凱凱', '許小恩'], POS = ['中外野', '游擊', '捕手', '三壘', '投手', '一壘', '二壘', '左外野', '右外野'];
  const { boss, home } = await team(), tid = home.match(/#(\w+)/)[1]; await add(boss, NAMES);
  const api = `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents`, root = `projects/${project}/databases/(default)/documents/teams/${tid}`, auth = { Authorization: 'Bearer owner', 'content-type': 'application/json' };
  const write = async list => { for (let i = 0; i < list.length; i += 400) { const r = await fetch(`${api}:commit`, { method: 'POST', headers: auth, body: JSON.stringify({ writes: list.slice(i, i + 400).map(([p, d]) => ({ update: { name: `${root}/${p}`, fields: encAll(d) } })) }) }); if (!r.ok) throw new Error(await r.text()); } };
  const docs = (await (await fetch(`${api}/teams/${tid}/players?pageSize=50`, { headers: auth })).json()).documents, pid = Object.fromEntries(docs.map(d => [d.fields.name.stringValue, d.name.split('/').pop()]));

  // 模擬比賽
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = o => { let x = rnd() * Object.values(o).reduce((a, b) => a + b); for (const [k, w] of Object.entries(o)) if ((x -= w) < 0) return k; return Object.keys(o)[0]; };
  const now = new Date(), y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1, mask = n => [n[0], '○', ...n.slice(2)].join('');
  const make = (id, date, opp, inn, x = {}) => {
    const roster = NAMES.map((n, i) => i === 8 ? { id: `${id}r8`, pid: null, name: '支援學長A', no: '', pos: POS[i], guest: true } : { id: `${id}r${i}`, pid: pid[n], name: mask(n), no: '', pos: POS[i], guest: false });
    const t0 = Date.now() - 3 * 864e5, live = P.begin(roster, true, false, t0), evs = [], put = (k, x) => evs.push({ id: `${id}e${String(evs.length).padStart(4, '0')}`, k, uid: 'seed', nick: '範○', t: t0 + evs.length, ts: { seconds: Math.floor(t0 / 1000) + evs.length, nanoseconds: 0 }, x });
    for (let p; (p = P.replay({ live, roster }, evs).p).i <= inn;) {
      const key = P.key(p); if (p.bat) { if (p.b[0] && !p.b[1] && rnd() < .25) { put('run', { key, b: 1, how: 'sb' }); continue; } const res = pick({ H1: 20, H2: 6, H3: 1, HR: 1, BB: 15, HP: 3, E: 6, K: 20, GO: 14, FO: 12 }); put('ab', { key, rid: P.batter(p), res, d: P.guess(p, res) }); }
      else { const r = pick({ ball: 34, strike: 32, foul: 12, play: 22 }), end = pick({ h: 35, out: 58, e: 7 }); put('p', { key, rid: P.who(p, '投手'), r, ...(r === 'play' && { end, n: end === 'h' && rnd() < .5 ? 1 : 0 }) }); }
    }
    const p = P.replay({ live, roster }, evs).p;
    return { id, evs, sum: P.summary(p, roster), date, d: { date, time: '10:00', meet: '', opp, venue: '社區棒球場', type: '友誼賽', side: '客場（先攻）', mins: 90, need: 9, note: '', status: 'done', moved: false, roster, pids: roster.flatMap(r => r.pid ?? []), at: new Ts(t0), rev: 'seedseedseed', live: { ...live, end: t0 + 5e6, sum: P.summary(p, roster) }, ...x } };
  };
  const G = [make('g1', `${y}-05-23`, '紅隼隊', 4), make('g2', `${y}-09-01`, '藍鯨隊', 4), make('g3', `${y}-10-17`, '山貓隊', 4), make('g4', `${y}-11-07`, '飛鷹隊', 3), make('g5', `${y}-12-05`, '社區聯合少年棒球隊', 4), make('g6', `${y}-12-06`, '海豹隊', 3, { status: 'cancel' })];
  await write(G.flatMap(g => [[`games/${g.id}`, g.d], ...g.evs.map(({ id, ts, ...e }) => [`games/${g.id}/ev/${id}`, { ...e, ts: new Ts(ts.seconds * 1000) }])]));
  const cur = G.slice(1, 5), won = L => { const r = L.map(g => P.sum(g.sum.us) - P.sum(g.sum.them)), w = r.filter(x => x > 0).length, l = r.filter(x => x < 0).length, t = r.length - w - l; return `${w} 勝 ${l} 敗${t ? ` ${t} 和` : ''}`; };
  const rate = (L, i) => { const a = L.map(g => g.sum.by[`${g.id}r${i}`]), h = P.sum(a.map(x => x.h)), ab = P.sum(a.map(x => x.ab)); return (h / ab).toFixed(3).replace(/^0/, ''); }, term = `${y - 1911} 學年度`, has = (p, t) => p.locator('main').filter({ hasText: t }).waitFor();

  // 沒登入：看得到數據，名字遮住
  const fan = await phone(home + 'games'); await nav(fan, '數據'); await fan.getByRole('heading', { name: won(cur) }).waitFor(); ok('本學年戰績，取消的不計入', await fan.locator('.runs').count() === 4 && !(await fan.textContent('main')).includes('海豹隊'));
  await shot(fan, 's-win'); await wide(fan, '戰績頁'); await btn(fan, '打擊').click(); const body = await fan.textContent('body'); ok('沒登入只看得到遮住的名字', body.includes('王○宇') && NAMES.every(n => !body.includes(n))); ok('支援學長另列一行', body.includes('單場支援')); await wide(fan, '數據頁'); await shot(fan, 's-fan');
  const row = (p, n) => p.locator('.tbl').first().locator('tbody tr').filter({ hasText: n }); ok('個人打擊率', (await row(fan, '王○宇').textContent()).includes(rate(cur, 0)), await row(fan, '王○宇').textContent());
  await btn(fan, '投手').click(); ok('投手分頁', (await fan.textContent('.tbl')).includes('張○樹') && await fan.locator('.tbl').count() === 1); await btn(fan, '戰績').click(); await btn(fan, '生涯').click(); await fan.getByRole('heading', { name: won(G.slice(0, 5)) }).waitFor(); ok('生涯包含上學年', await fan.locator('.runs').count() === 5); await btn(fan, `${y - 1912} 學年度`).click(); await fan.waitForFunction(() => document.querySelectorAll('.runs').length === 1); ok('可以看上學年', true); await btn(fan, term).click();
  await btn(fan, '打擊').click(); await btn(fan, '安打').click(); const hits = (await fan.locator('.tbl').first().locator('tbody tr').evaluateAll(a => a.map(r => [r.cells[0].textContent, +r.cells[3].textContent]))).slice(0, 8).map(x => x[1]); ok('點欄位排序', hits.every((v, i) => !i || hits[i - 1] >= v), hits); await fan.locator('.tbl').first().scrollIntoViewIfNeeded(); await shot(fan, 's-sort', false);

  // 個人頁
  await row(fan, '張○樹').getByRole('link').click(); await fan.getByRole('heading', { name: '張○樹' }).waitFor(); await fan.getByRole('heading', { name: '里程碑' }).waitFor(); const page = await fan.textContent('main'); ok('個人頁數據', page.includes(rate(cur, 4)) && page.includes('第一次出賽') && page.includes('投球') && await fan.locator('.pas').count() === 4); ok('個人頁名字也遮住', !page.includes('張大樹')); await wide(fan, '個人頁'); await shot(fan, 's-player');
  await fan.setViewportSize({ width: 320, height: 640 }); await wide(fan, '個人頁 320'); await nav(fan, '數據'); await has(fan, '怎麼算的'); await wide(fan, '數據頁 320'); await shot(fan, 's-320', false); await fan.setViewportSize({ width: 375, height: 667 });

  // 球員列表：直接看到出賽和安打
  await nav(fan, '球員'); const li = await fan.locator('li').filter({ hasText: '王○宇' }).textContent(), a0 = P.sum(cur.map(g => g.sum.by[`${g.id}r0`].h ?? 0)); ok('球員列表有出賽和安打', li.includes('4 場') && li.includes(`${a0} 安打`), li); await wide(fan, '球員列表'); await shot(fan, 's-list');
  // 家長：看到全名和自己的小孩
  const mom = await parent(boss, home, '媽媽', '王○宇'); await nav(mom, '數據'); await btn(mom, '看王小宇的數據').click(); await mom.getByRole('heading', { name: '王小宇' }).waitFor(); await has(mom, rate(cur, 0)); ok('家長看到全名和小孩的數據', true); await shot(mom, 's-kid', false);
  // 分享圖：沒登入只有遮字的圖；隊上的人預設全名，可以改遮字
  const fs = require('node:fs'), out = process.env.SHOTS, pic = async (p, b) => { await btn(p, b).click(); await p.locator('.pic img').waitFor(); await p.waitForFunction(() => { const i = document.querySelector('.pic img'); return i?.complete && i.naturalWidth === 1080 && i.naturalHeight === 1350; }); }, src = p => p.locator('.pic img').getAttribute('src');
  const keep = async (p, n) => { const [d] = await Promise.all([p.waitForEvent('download'), btn(p, '下載圖片').click()]); const f = await d.path(); if (out) fs.copyFileSync(f, `${out}/c-${n}.png`); return d.suggestedFilename(); };
  await nav(fan, '數據'); await btn(fan, term).click(); await pic(fan, '分享戰績'); ok('沒登入可以做圖，但不能改成全名', await fan.locator('dialog').getByRole('checkbox').count() === 0 && await fan.getByText('圖上的名字會遮一個字').count() === 1); const name = await keep(fan, 'fan'); ok('不能直接分享時改成下載', name === 'team-record.png', name); await btn(fan, '關閉').or(btn(fan, '取消')).first().click();
  await pic(mom, '分享球員卡'); await shot(mom, 's-card', false); await wide(mom, '分享'); await keep(mom, 'kid'); const full = await src(mom); await mom.locator('dialog').getByRole('checkbox', { name: '名字遮一個字' }).check(); await mom.waitForFunction(u => { const i = document.querySelector('.pic img'); return i && i.src !== u; }, full); await keep(mom, 'kid-mask'); ok('隊上的人預設全名，可以改遮字', true); await btn(mom, '取消').click();
  await mom.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.sent = [d.files[0].name, d.files[0].type, d.files[0].size, navigator.userActivation.isActive]; }, configurable: true }); });
  await mom.locator('.mile button').first().click(); await mom.locator('.pic img').waitFor(); await keep(mom, 'mile'); await mom.locator('dialog .foot').getByRole('button', { name: '分享' }).click(); const sent = await mom.waitForFunction(() => window.sent).then(h => h.jsonValue()); ok('可以直接開啟手機的分享選單', sent[0] === 'milestone.png' && sent[1] === 'image/png' && sent[2] > 2e4 && sent[3], sent); await btn(mom, '取消').click();
  await nav(mom, '球員'); await mom.locator('li button').filter({ hasText: '張大樹' }).click(); await pic(mom, '分享球員卡'); await mom.locator('dialog .chips label').filter({ hasText: '投球' }).click(); await mom.waitForTimeout(700); await mom.locator('.pic img').waitFor(); await keep(mom, 'pitch'); await btn(mom, '取消').click(); await nav(mom, '數據'); await pic(mom, '分享戰績'); await keep(mom, 'team'); await btn(mom, '取消').click(); await nav(mom, '比賽'); await mom.locator('.item .res .win').first().scrollIntoViewIfNeeded(); await wide(mom, '比賽列表'); await shot(mom, 'g-res'); await mom.setViewportSize({ width: 320, height: 640 }); await wide(mom, '比賽列表 320'); await shot(mom, 'g-res320'); await mom.setViewportSize({ width: 375, height: 667 }); await mom.goto(home + 'game-g3'); await pic(mom, '分享結果'); await keep(mom, 'game'); await btn(mom, '取消').click(); await mom.goto(home + 'game-g5'); await pic(mom, '分享結果'); await keep(mom, 'game-lose'); await btn(mom, '取消').click(); await fan.goto(home + 'game-g3'); await pic(fan, '分享結果'); await keep(fan, 'game-fan'); ok('比賽結果可以做成圖', true); await btn(fan, '取消').or(btn(fan, '關閉')).first().click(); await nav(fan, '比賽');
  // 球員隱藏後，成績併到「支援與其他」，全隊合計不變。結束後才更正的打席，教練開啟數據頁就更新
  const total = async p => (await row(p, '全隊').textContent()); await nav(fan, '數據'); const before = await total(fan), hitsOf = async () => +(await row(fan, '李○哲').locator('td').nth(3).textContent()), h0 = await hitsOf();
  const e = G[4].evs.find(e => e.k === 'ab' && e.x.rid === 'g5r1' && ['K', 'GO', 'FO', 'E'].includes(e.x.res)); await write([[`games/g5/ev/zfix`, { k: 'fix', uid: 'seed', nick: '範○', t: Date.now(), ts: new Ts(Date.now()), x: { t: e.id, res: 'H1', rbi: 0 } }]]);
  ok('更正前是舊數字', await hitsOf() === h0); await nav(boss, '數據'); await fan.waitForFunction(n => [...document.querySelectorAll('.tbl tbody tr')].some(r => r.cells[0].textContent === '李○哲' && +r.cells[3].textContent === n), h0 + 1); ok('結束後的更正，教練開啟數據頁就更新', await total(fan) !== before); const after = await total(fan);
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '周樂樂' }).click(); await btn(boss, '管理').click(); await btn(boss, '隱藏，只有教練和隊務看得到').click(); await has(fan, '支援與其他'); ok('隱藏的球員不單獨列出，合計不變', await row(fan, '周○樂').count() === 0 && await total(fan) === after);

  // 深色模式與電腦畫面；還沒有比賽時
  await fan.emulateMedia({ colorScheme: 'dark' }); await shot(fan, 's-dark', false); await fan.emulateMedia({ colorScheme: 'light' }); await fan.setViewportSize({ width: 1200, height: 800 }); await wide(fan, '電腦'); await shot(fan, 's-pc');
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '許小恩' }).click(); await has(boss, '第一次出賽後就會開始累積'); ok('沒出賽過的球員有說明', true); await shot(boss, 's-none');
};
