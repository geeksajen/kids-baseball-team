// 設定聯盟、自動帶入、家長先看到、改期、比分、舊資料提醒
module.exports = async ({ url, ok, phone, shot, btn, nav, enter, wide, team }) => {
  const HOST = 'https://www.xn--zqsx34b.net/', URL_ = `${HOST}%E8%B3%BD%E7%A8%8B/u12%E8%B3%BD%E7%A8%8B%E8%A1%A8`, soon = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const G = (no, date, time, a, b, sa = null, sb = null) => ({ no, date, time, a, b, sa, sb, venue: '甲球場', note: '' });
  const feed = { url: URL_, title: '某聯盟 2026年U12第五季秋季賽程', season: '2026-U12-5', checked: new Date().toISOString(), error: '', games: [G('1', soon(-20), '08:00', '範例少棒', '藍鯨隊', 10, 3), G('2', soon(-20), '09:30', '藍鯨隊', '飛鷹隊', 1, 2), G('G1', soon(5), '08:00', '飛鷹隊', '範例少棒'), G('G2', soon(5), '11:00', '範例少棒', '藍鯨隊')] };
  const mock = p => p.context().route('https://raw.githubusercontent.com/**', r => r.fulfill({ json: feed, headers: { 'access-control-allow-origin': '*' } }));
  const { boss, pass } = await team(); await btn(boss, '關閉').click().catch(() => {}); await mock(boss); await boss.goto(url + '#games'); await boss.reload();
  await btn(boss, '帶入聯盟賽程').click(); await boss.getByText('你們是哪一隊').waitFor(); await shot(boss, 'l-set', false);
  ok('自動猜出隊伍', await boss.getByRole('radio', { name: '範例少棒' }).isChecked()); await btn(boss, '開始同步').click();
  const item = (p, t) => p.locator('.item').filter({ hasText: t });
  await item(boss, '10：3 勝').waitFor(); await item(boss, '11:00').waitFor(); ok('自動帶入三場', await boss.locator('.item').count() === 3, await boss.locator('.item').allTextContents()); await wide(boss, '聯盟'); await shot(boss, 'l-games');
  await item(boss, '飛鷹隊').click(); await boss.getByText('07:15 集合').waitFor(); ok('集合時間', true);
  await btn(boss, '加入學長').click(); await btn(boss, '加入名單').click(); await boss.locator('.lu').waitFor(); await nav(boss, '更多'); await boss.locator('.logs li').filter({ hasText: '加入支援學長' }).waitFor(); await boss.waitForTimeout(500);

  // 隊務沒有開網站時，家長也能看到改期後的賽程
  await boss.goto('about:blank'); Object.assign(feed.games[2], { time: '14:00', venue: '乙球場' });
  const mom = await phone('about:blank'); await mock(mom); await mom.goto(url); await enter(mom, pass, '媽媽'); await item(mom, '飛鷹隊').filter({ hasText: '14:00，乙球場，1 人' }).waitFor(); ok('家長先看到改期', (await item(mom, '飛鷹隊').textContent()).includes('賽程已變更'));
  ok('家長沒有設定按鈕', await btn(mom, '帶入聯盟賽程').count() === 0);

  await boss.goto(url + '#more'); await boss.locator('.logs li').filter({ hasText: '聯盟賽程變更' }).waitFor(); ok('匯入紀錄合併', (await boss.locator('.logs li').filter({ hasText: '匯入聯盟賽程' }).allTextContents()).join().includes('共 3 場')); await shot(boss, 'l-more');
  await nav(boss, '比賽'); await item(boss, '飛鷹隊').click(); await boss.getByText('13:15 集合').waitFor(); ok('改期後名單還在', await boss.locator('.lu').count() === 1);

  Object.assign(feed, { checked: new Date(Date.now() - 5 * 864e5).toISOString() }); feed.games.pop(); await boss.goto('about:blank'); await boss.goto(url + '#games');
  await boss.getByText('就沒有更新').waitFor(); await boss.getByText('聯盟賽程已沒有這場').waitFor(); ok('停止更新和消失的場次會提醒', true);
};
