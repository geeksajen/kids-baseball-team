// 設定聯盟、自動帶入、家長先看到、改期、比分、舊資料提醒
module.exports = async ({ ok, phone, shot, btn, nav, more, step, wide, team }) => {
  const HOST = 'https://www.xn--zqsx34b.net/', URL_ = `${HOST}%E8%B3%BD%E7%A8%8B/u12%E8%B3%BD%E7%A8%8B%E8%A1%A8`, soon = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const G = (no, date, time, a, b, sa = null, sb = null) => ({ no, date, time, a, b, sa, sb, venue: '甲球場', note: '' });
  const feed = { url: URL_, title: '某聯盟 2026年U12第五季秋季賽程', season: '2026-U12-5', checked: new Date().toISOString(), error: '', games: [G('1', soon(-20), '08:00', '範例少棒', '藍鯨隊', 10, 3), G('2', soon(-20), '09:30', '藍鯨隊', '飛鷹隊', 1, 2), G('G1', soon(5), '08:00', '飛鷹隊', '範例少棒'), G('G2', soon(5), '11:00', '範例少棒', '藍鯨隊')] };
  const mock = p => p.context().route('https://raw.githubusercontent.com/**', r => r.fulfill({ json: feed, headers: { 'access-control-allow-origin': '*' } }));
  const { boss, home } = await team(); await mock(boss); await boss.reload();
  await btn(boss, '帶入聯盟賽程').click(); await boss.getByText('你們是哪一隊').waitFor(); await shot(boss, 'l-set', false);
  ok('自動猜出隊伍', await boss.getByRole('radio', { name: '範例少棒' }).isChecked()); await btn(boss, '開始同步').click();
  const item = (p, t) => p.locator('.item').filter({ hasText: t });
  await item(boss, '10：3 勝').waitFor(); await item(boss, '11:00').waitFor(); ok('自動帶入三場', await boss.locator('.item').count() === 3, await boss.locator('.item').allTextContents()); await wide(boss, '聯盟'); await shot(boss, 'l-games'); await item(boss, '10：3 勝').click(); await btn(boss, '分享結果').click(); await boss.locator('.pic img').waitFor(); ok('沒有記錄、只有聯盟比分也能分享結果', true); if (process.env.SHOTS) require('node:fs').writeFileSync(`${process.env.SHOTS}/c-game-lg.png`, Buffer.from(await boss.evaluate(async () => [...new Uint8Array(await (await fetch(document.querySelector('.pic img').src)).arrayBuffer())]))); await btn(boss, '取消').click(); await nav(boss, '比賽'); await item(boss, '10：3 勝').waitFor();
  await item(boss, '飛鷹隊').click(); await boss.getByText('07:15 集合').waitFor(); ok('集合時間', true);
  await btn(boss, '加入學長').click(); await btn(boss, '加入名單').click(); await boss.locator('.who input:checked').waitFor({ state: 'attached' }); await more(boss, '修改紀錄'); await boss.locator('.logs li').filter({ hasText: '加入支援學長' }).waitFor(); await boss.waitForTimeout(500);

  // 隊務沒有開網站時，家長也能看到改期後的賽程
  await boss.goto('about:blank'); Object.assign(feed.games[2], { time: '14:00', venue: '乙球場' });
  const mom = await phone('about:blank'); await mock(mom); await mom.goto(home + 'games'); await item(mom, '飛鷹隊').filter({ hasText: '14:00，乙球場，1 人' }).waitFor(); ok('沒登入的人先看到改期', (await item(mom, '飛鷹隊').textContent()).includes('賽程已變更'));
  ok('沒登入沒有設定按鈕', await btn(mom, '帶入聯盟賽程').count() === 0);

  await boss.goto(home + 'more-log'); await boss.locator('.logs li').filter({ hasText: '聯盟賽程變更' }).waitFor(); ok('匯入紀錄合併', (await boss.locator('.logs li').filter({ hasText: '匯入聯盟賽程' }).allTextContents()).join().includes('共 3 場')); await shot(boss, 'l-more');
  await nav(boss, '比賽'); await item(boss, '飛鷹隊').click(); await boss.getByText('13:15 集合').waitFor(); ok('改期後名單還在', (await boss.locator('.steps').textContent()).includes('1 / 9 人'));

  // 建立比賽：對手和場地直接選，不用打字
  await nav(boss, '比賽'); await boss.locator('li button.item').first().waitFor(); ok('聯盟同步的比賽不能刪', await boss.locator('li button.item').count() > 0 && await boss.locator('.bin').count() === 0, await boss.locator('.bin').count()); await btn(boss, '建立比賽').first().click(); const opp = boss.getByLabel('對手', { exact: true }), opts = await opp.locator('option').allTextContents(); ok('對手列出聯盟隊伍，不含自己', opts.join() === '請選擇,飛鷹隊,藍鯨隊,其他，自己輸入', opts);
  await opp.selectOption({ label: '藍鯨隊' }); await boss.getByLabel('比賽場地', { exact: true }).selectOption({ label: '甲球場' }); await boss.locator('dialog .chips button').last().click(); await boss.locator('.six label').filter({ hasText: /^10$/ }).click(); await boss.evaluate(() => { document.querySelector('dialog').scrollTop = 0; }); await shot(boss, 'l-new', false); await wide(boss, '建立比賽');
  await btn(boss, '建立比賽').last().click(); await boss.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); await boss.getByText('甲球場，友誼賽').waitFor(); ok('全部用點的就能建立比賽', true);
  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click(); await opp.selectOption({ label: '其他，自己輸入' }); await boss.getByLabel('自己輸入對手').fill('山貓隊'); await boss.getByText('有教練公告？').click(); await boss.getByLabel('貼上教練公告').fill('1/2 9:30 vs 飛鷹 在新球場'); await btn(boss, '帶入欄位').click();
  ok('公告的簡稱會對上聯盟隊名，沒有的場地改為輸入', await opp.inputValue() === '=飛鷹隊' && await boss.getByLabel('自己輸入比賽場地').inputValue() === '新球場'); await btn(boss, '取消').click();

  Object.assign(feed, { checked: new Date(Date.now() - 5 * 864e5).toISOString() }); feed.games.pop(); await boss.goto('about:blank'); await boss.goto(home + 'games');
  await boss.getByText('就沒有更新').waitFor(); await boss.getByText('聯盟賽程已沒有這場').waitFor(); ok('停止更新和消失的場次會提醒', true);
};
