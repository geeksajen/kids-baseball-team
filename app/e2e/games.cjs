// 建立比賽、貼上接龍、學長、排守位、拖拉棒次、確定名單、延期、還原、刪除球員後匿名
module.exports = async ({ url, ok, phone, shot, btn, nav, more, step, menu, wide, team }) => {
  const { boss, home } = await team();
  const mom = await phone(home); await mom.getByText('還沒有下一場比賽').waitFor(); ok('家長不能建立比賽', await btn(mom, '建立比賽').count() === 0);

  await nav(boss, '球員');
  const names = ['小宇', '阿哲', '小杰', '安安', '大樹', '小辰', '樂樂', '凱凱', '小恩', '阿德'], spots = ['投手', '捕手', '一壘', '二壘', '三壘', '游擊', '左外野', '中外野', '右外野', '左外野'];
  for (const [i, n] of names.entries()) {
    await btn(boss, '新增球員').click(); await boss.getByLabel('名字', { exact: true }).fill(n); await boss.getByText('其他資訊').click(); await boss.getByLabel('背號', { exact: true }).fill(String(i + 1)); await boss.getByRole('checkbox', { name: spots[i] }).check();
    await btn(boss, '新增').click(); await boss.locator('dialog').waitFor({ state: 'hidden' });
  }

  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click();
  await btn(boss, '建立比賽').last().click(); ok('沒選對手會提醒', (await boss.getByRole('status').textContent()).includes('對手'));
  await boss.getByText('有教練公告？').click(); await boss.getByLabel('貼上教練公告').fill('12/31 2:00 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click();
  ok('公告自動帶入', await boss.getByLabel('對手').inputValue() === '藍鯨隊' && (await boss.locator('.note.sum').textContent()).includes('下午 2:00 開打'), await boss.locator('.note.sum').textContent());
  await boss.locator('.six label').filter({ hasText: /^9$/ }).click(); await boss.locator('.four label').filter({ hasText: '30' }).click(); await boss.locator('.note.sum').scrollIntoViewIfNeeded(); await shot(boss, 'g-form', false);
  ok('時間按鈕與集合時間', (await boss.locator('.note.sum').textContent()).includes('上午 9:30 開打，約 上午 11:00 結束。上午 8:45 集合'), await boss.locator('.note.sum').textContent());
  await btn(boss, '建立比賽').last().click(); await boss.getByRole('heading', { name: '對 藍鯨隊' }).waitFor();
  await mom.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('沒登入也即時看到比賽', true);

  // 貼上接龍
  ok('沒有上一場時不顯示沿用', await btn(boss, '沿用上一場名單').count() === 0); const chain = '12/31 9:30 vs 藍鯨隊 可以到的請接龍\n1. 小宇\n2. 哲爸 +1\n3. 小杰媽 +1\n4. 安安\n5. 大樹\n6. 小辰\n7. 樂樂\n8. 凱凱 這次不能到\n9. 小恩';
  const paste = async () => { await btn(boss, '貼上名單').click(); await boss.getByLabel('名單文字').fill(chain); await btn(boss, '比對球員').click(); await boss.getByRole('heading', { name: '確認比對結果' }).waitFor(); return boss.locator('dialog li .tag').allTextContents(); };
  ok('接龍比對', (await paste()).join() === '略過,已對上,需要選擇,已對上,已對上,已對上,已對上,已對上,略過,已對上'); await shot(boss, 'g-match', false);
  await boss.locator('dialog li').nth(2).getByRole('checkbox', { name: '阿哲' }).check(); await btn(boss, '加入名單').click(); const on = () => boss.locator('.who input:checked').count(), have = n => boss.waitForFunction(k => document.querySelectorAll('.who input:checked').length === k, n); await have(8); ok('加入 8 人', true);
  ok('記住稱呼', (await paste())[2] === '已對上'); await btn(boss, '加入名單').click(); await boss.getByText('沒有新的人需要加入').waitFor(); ok('重貼不重複', await on() === 8);
  await btn(boss, '加入學長').click(); await btn(boss, '加入名單').click(); await have(9); await shot(boss, 'g-pick'); await wide(boss, '選人'); await boss.getByRole('button', { name: '下一步：排守位和棒次' }).click();

  // 球場排守位：快速連點 9 次
  await boss.locator('.spot[data-p="投手"]').click(); await boss.locator('#tray').waitFor(); ok('常守的排最前面', (await boss.locator('#tray .cand button').first().textContent()).includes('小宇')); await shot(boss, 'g-tray', false);
  const tray = boss.locator('#tray'), closed = () => tray.waitFor({ state: 'detached' }), spot = p => boss.locator(`.spot[data-p="${p}"]`);
  ok('選單有標題和完成按鈕', await tray.getByRole('heading', { name: '投手選誰？' }).isVisible() && await btn(boss, '完成').isVisible()); await btn(boss, '完成').click(); await closed();
  await spot('投手').tap(); await tray.waitFor(); const fb = await boss.locator('#field').boundingBox(); await boss.touchscreen.tap(fb.x + 12, fb.y + 12); await closed(); ok('點球場空白處就關閉', true);
  await spot('投手').tap(); await tray.waitFor(); await boss.evaluate(() => scrollTo(0, 0)); await spot('中外野').tap(); await tray.getByRole('heading', { name: '中外野選誰？' }).waitFor(); await boss.waitForTimeout(250); const low = await spot('捕手').boundingBox(), top = await tray.boundingBox(); ok('換守位後整個內野都沒被選單蓋住', low.y + low.height <= top.y + 2, [low, top]); await spot('捕手').tap(); await tray.getByRole('heading', { name: '捕手選誰？' }).waitFor(); await spot('捕手').tap(); await closed(); ok('點別的守位直接換，再點同一個就關閉', true); await spot('投手').tap(); await tray.waitFor();
  for (let i = 0; i < 9; i++) { if (i === 4) { await tray.getByRole('heading', { name: '還沒排（5）' }).waitFor(); await tray.getByRole('heading', { name: '已排守位（4）' }).waitFor(); ok('已排的人另外一區，並標出守位', (await tray.locator('.used .at').allTextContents()).join() === '投手,捕手,一壘,二壘'); await boss.waitForTimeout(300); await shot(boss, 'g-tray2', false); await wide(boss, '選守位'); } await boss.locator('#tray .cand button').first().tap(); }
  await boss.locator('#tray').waitFor({ state: 'detached' }); const pos = () => boss.locator('.lu .dim').allTextContents();
  ok('連點九次排滿', new Set(await pos()).size === 9 && !(await pos()).includes('未排守位'), await pos());
  await spot('捕手').tap(); await tray.waitFor(); await boss.waitForTimeout(300); await shot(boss, 'g-tray3', false); const tip = await boss.locator('#toast').boundingBox(); ok('提示不會變成一大塊', tip.height < 80, tip); await btn(boss, '完成').click(); await closed();
  await mom.getByRole('button', { name: '查看出賽名單' }).click(); await mom.waitForFunction(() => document.querySelectorAll('.lu').length === 9 && !document.body.textContent.includes('未排守位')); ok('沒登入的人同步看到，但不能改', await mom.locator('.spot, .grip').count() === 0); const seen = await mom.textContent('main'); ok('沒登入看到的名字遮住一個字', seen.includes('小○') && names.every(n => !seen.includes(n)), seen);

  // 手指拖拉棒次
  const list = () => boss.locator('.lu b').allTextContents(), before = await list(), cdp = await boss.context().newCDPSession(boss);
  const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await boss.waitForTimeout(3600); await boss.locator('.grip').nth(3).evaluate(e => e.scrollIntoView({ block: 'center' })); await boss.waitForTimeout(100);
  const r = await boss.locator('.grip').nth(3).boundingBox(), h = (await boss.locator('.lu').first().boundingBox()).height, x = r.x + 20, y = r.y + 20;
  await T('touchStart', x, y); for (let k = 1; k <= 10; k++) { await T('touchMove', x, y - h * 2 * k / 10); await boss.waitForTimeout(12); } await boss.waitForTimeout(180); await shot(boss, 'g-drag', false); await T('touchEnd'); await boss.waitForTimeout(150);
  const want = [...before]; want.splice(1, 0, ...want.splice(3, 1)); ok('拖拉棒次', (await list()).join() === want.join() && (await boss.locator('.lu > .num').allTextContents()).join() === '1,2,3,4,5,6,7,8,9', await list());
  await boss.reload(); await boss.locator('.lu').nth(8).waitFor(); ok('重新開啟後順序還在', (await list()).join() === want.join());
  await step(boss, 2); await wide(boss, '守位棒次'); await shot(boss, 'g-page'); await boss.getByRole('button', { name: '下一步：確定名單' }).click();

  // 確定、分享、連結直接開啟
  ok('排好後重新開啟直接到最後一步', await btn(boss, '確定名單').count() === 1); await shot(boss, 'g-check'); await wide(boss, '確認'); await btn(boss, '確定名單').click(); await btn(boss, '複製給 LINE 群').click(); const msg = await boss.getByLabel('訊息內容').inputValue(); ok('分享文字', msg.includes('⚾ 12/31（四）09:30 vs 藍鯨隊') && /#\w+\/game-/.test(msg)); await btn(boss, '關閉').click();
  const full = msg.match(/http\S+/)[0], dad = await phone(full); await dad.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('分享連結不用登入，直接到那場比賽', true);

  // 延期、取消、恢復
  await menu(boss, '延期'); await btn(boss, '確定延期').click(); await dad.getByText('已延期，待確認').waitFor(); await boss.getByRole('button', { name: '更多操作' }).click(); await shot(boss, 'g-menu', false); await boss.locator('dialog').getByRole('button', { name: '取消比賽' }).click(); await boss.getByRole('heading', { name: '取消對' }).waitFor(); await boss.locator('dialog').getByRole('button', { name: '取消比賽' }).click(); await btn(boss, '恢復這場比賽').click(); await btn(boss, '確定名單').waitFor(); ok('延期、取消、恢復', true);

  // 移除後從修改紀錄還原；連續排守位合併成一列
  await step(boss, 1); const was = await dad.locator('.lu b').allTextContents(), chip = n => boss.locator('.who label').filter({ hasText: n }).click(); await chip('小宇'); await have(8); await dad.waitForFunction(() => document.querySelectorAll('.lu').length === 8); await shot(boss, 'g-undo', false); await btn(boss, '復原').click(); await have(9); await dad.waitForFunction(() => document.querySelectorAll('.lu').length === 9); ok('移除後馬上復原，棒次不變', (await dad.locator('.lu b').allTextContents()).join() === was.join()); { const full = await dad.locator('.lu').allTextContents(); await btn(boss, '全取消').click(); await boss.getByText('已選 0 人').waitFor(); await dad.waitForFunction(() => !document.querySelectorAll('.lu').length); ok('全取消後不能再按', await btn(boss, '全取消').isDisabled()); await shot(boss, 'g-none', false); await btn(boss, '復原').click(); await have(9); await dad.waitForFunction(() => document.querySelectorAll('.lu').length === 9); ok('全取消可以復原，守位和棒次不變', (await dad.locator('.lu').allTextContents()).join() === full.join()); await shot(boss, 'g-all', false); } await chip('小宇'); await have(8);
  await more(boss, '修改紀錄'); const row = boss.locator('.logs li'); await row.filter({ hasText: '移除 小宇' }).first().waitFor(); ok('連續修改合併', (await row.filter({ hasText: '排守備位置' }).allTextContents()).length === 1);
  await row.filter({ hasText: '移除 小宇' }).first().getByRole('button', { name: '還原' }).click(); await dad.waitForFunction(() => document.querySelectorAll('.lu').length === 9); ok('還原名單', true);

  // 永久刪除球員後，過去名單匿名
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '小宇' }).click(); await btn(boss, '管理').click(); await btn(boss, '永久刪除').click(); await btn(boss, '永久刪除').last().click();
  await dad.getByText('已刪除球員').first().waitFor(); ok('刪除後名單匿名', !(await dad.textContent('main')).includes('小宇'));
  await more(boss, '修改紀錄'); await boss.waitForTimeout(500); ok('紀錄也不留名字', !(await boss.textContent('.logs')).includes('小宇'));

  // 下一場沿用上一場的陣容：不帶學長和已刪除的人
  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click(); await boss.getByText('有教練公告？').click(); await boss.getByLabel('貼上教練公告').fill('1/2 9:30 vs 黑熊隊 在社區棒球場'); await btn(boss, '帶入欄位').click(); await btn(boss, '建立比賽').last().click(); await btn(boss, '沿用上一場名單').waitFor(); await shot(boss, 'g-last'); await btn(boss, '沿用上一場名單').click(); await have(7); await step(boss, 2);
  ok('沿用上一場，連守位和棒次', (await list()).join() === want.filter(n => n !== '小宇' && !n.startsWith('支援')).join() && !(await pos()).includes('未排守位'), [await list(), await pos()]); await wide(boss, '守位'); await boss.setViewportSize({ width: 1280, height: 800 }); await shot(boss, 'g-pc', false);

  // 刪除自己建立的比賽：列表直接刪、馬上復原、再從修改紀錄還原
  await boss.setViewportSize({ width: 375, height: 667 }); await nav(boss, '比賽'); const bin = boss.getByRole('button', { name: /^刪除 .*黑熊隊$/ }), row2 = mom.locator('li button.item').filter({ hasText: '黑熊隊' }), gone = () => row2.waitFor({ state: 'detached' });
  await nav(mom, '比賽'); await row2.waitFor(); ok('沒登入看不到刪除', await mom.locator('.bin').count() === 0); await bin.waitFor(); ok('列表寫出還缺什麼', (await boss.locator('li').filter({ hasText: '黑熊隊' }).textContent()).includes('還差 2 人')); await shot(boss, 'g-list'); await wide(boss, '比賽列表');
  await bin.click(); await shot(boss, 'g-drop', false); await btn(boss, '刪除比賽').click(); await gone(); await btn(boss, '復原').click(); await row2.waitFor(); ok('刪除後馬上復原', true);
  await boss.locator('li button.item').filter({ hasText: '黑熊隊' }).click(); await boss.locator('.teambar .home').click(); await boss.getByRole('heading', { name: '接下來的比賽' }).waitFor(); ok('點隊名回到比賽列表', true); await boss.locator('li button.item').filter({ hasText: '黑熊隊' }).click(); await menu(boss, '刪除比賽'); await boss.getByRole('heading', { name: '刪除對' }).waitFor(); await btn(boss, '刪除比賽').click(); await gone(); await boss.getByRole('heading', { name: '接下來的比賽' }).waitFor(); ok('從比賽頁刪除會回到列表', true);
  await more(boss, '修改紀錄'); await boss.locator('.logs li').filter({ hasText: '刪除比賽（對 黑熊隊）' }).first().getByRole('button', { name: '還原' }).click(); await row2.waitFor(); await row2.click(); await mom.waitForFunction(() => document.querySelectorAll('.lu').length === 7); ok('從修改紀錄還原，名單還在', true);

  // 加入行事曆：不登入也能用，內容沒有球員名字
  const cal = await phone(home + 'games'); await cal.locator('.item').filter({ hasNotText: '已' }).first().waitFor(); const up = cal.locator('.item').filter({ hasText: '黑熊隊' }).first(); await up.click(); await btn(cal, '加入行事曆').click(); const goo = new URL(await cal.getByRole('link', { name: '加入 Google 日曆' }).getAttribute('href')); ok('行事曆連結', goo.hostname === 'calendar.google.com' && /^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/.test(goo.searchParams.get('dates')) && goo.searchParams.get('text').includes('黑熊隊'), goo.href);
  const [ics] = await Promise.all([cal.waitForEvent('download'), cal.getByRole('link', { name: '下載行事曆檔' }).click()]), txt = require('node:fs').readFileSync(await ics.path(), 'utf8'); ok('可以下載行事曆檔', ics.suggestedFilename() === 'game.ics' && txt.startsWith('BEGIN:VCALENDAR') && txt.includes('END:VEVENT')); await shot(cal, 'g-cal', false);
};
