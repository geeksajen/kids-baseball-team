// 建立比賽、貼上接龍、學長、排守位、拖拉棒次、確定名單、延期、還原、刪除球員後匿名
module.exports = async ({ url, ok, phone, shot, btn, nav, enter, wide, team }) => {
  const { boss, pass } = await team();
  const mom = await phone(); await enter(mom, pass, '小宇媽媽'); await mom.getByText('還沒有下一場比賽').waitFor(); ok('家長不能建立比賽', await btn(mom, '建立比賽').count() === 0);

  await nav(boss, '球員');
  const names = ['小宇', '阿哲', '小杰', '安安', '大樹', '小辰', '樂樂', '凱凱', '小恩', '阿德'], spots = ['投手', '捕手', '一壘', '二壘', '三壘', '游擊', '左外野', '中外野', '右外野', '左外野'];
  for (const [i, n] of names.entries()) {
    await btn(boss, '新增球員').click(); await boss.getByLabel('名字', { exact: true }).fill(n); await boss.getByText('其他資訊').click(); await boss.getByLabel('背號', { exact: true }).fill(String(i + 1)); await boss.getByRole('checkbox', { name: spots[i] }).check();
    await btn(boss, '登錄').click(); await boss.getByLabel('連結和短碼').waitFor(); await btn(boss, '關閉').click();
  }

  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click();
  await btn(boss, '建立比賽').last().click(); ok('沒選日期會提醒', (await boss.getByRole('status').textContent()).includes('日期'));
  await boss.getByLabel('貼上教練公告').fill('12/31 2:00 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click();
  ok('公告自動帶入', await boss.getByLabel('對手').inputValue() === '藍鯨隊' && (await boss.locator('.note.sum').textContent()).includes('下午 2:00 開打'), await boss.locator('.note.sum').textContent());
  await boss.locator('.six label').filter({ hasText: /^9$/ }).click(); await boss.locator('.four label').filter({ hasText: '30' }).click(); await boss.locator('.note.sum').scrollIntoViewIfNeeded(); await shot(boss, 'g-form', false);
  ok('時間按鈕與集合時間', (await boss.locator('.note.sum').textContent()).includes('上午 9:30 開打，約 上午 11:00 結束。上午 8:45 集合'), await boss.locator('.note.sum').textContent());
  await btn(boss, '建立比賽').last().click(); await boss.getByRole('heading', { name: '對 藍鯨隊' }).waitFor();
  await mom.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('家長即時看到比賽', true);

  // 貼上接龍
  const chain = '12/31 9:30 vs 藍鯨隊 可以到的請接龍\n1. 小宇\n2. 哲爸 +1\n3. 小杰媽 +1\n4. 安安\n5. 大樹\n6. 小辰\n7. 樂樂\n8. 凱凱 這次不能到\n9. 小恩';
  const paste = async () => { await btn(boss, '貼上名單').click(); await boss.getByLabel('名單文字').fill(chain); await btn(boss, '比對球員').click(); await boss.getByRole('heading', { name: '確認比對結果' }).waitFor(); return boss.locator('dialog li .tag').allTextContents(); };
  ok('接龍比對', (await paste()).join() === '略過,已對上,需要選擇,已對上,已對上,已對上,已對上,已對上,略過,已對上'); await shot(boss, 'g-match', false);
  await boss.locator('dialog li').nth(2).getByRole('checkbox', { name: '阿哲' }).check(); await btn(boss, '加入名單').click(); await boss.locator('.lu').nth(7).waitFor(); ok('加入 8 人', await boss.locator('.lu').count() === 8);
  ok('記住稱呼', (await paste())[2] === '已對上'); await btn(boss, '加入名單').click(); await boss.getByText('沒有新的人需要加入').waitFor(); ok('重貼不重複', await boss.locator('.lu').count() === 8);
  await btn(boss, '加入學長').click(); await btn(boss, '加入名單').click(); await boss.locator('.lu').filter({ hasText: '支援學長 A' }).waitFor();

  // 球場排守位：快速連點 9 次
  await boss.locator('.spot[data-p="投手"]').click(); await boss.locator('#tray').waitFor(); ok('常守的排最前面', (await boss.locator('#tray .cand button').first().textContent()).includes('小宇')); await shot(boss, 'g-tray', false);
  for (let i = 0; i < 9; i++) await boss.locator('#tray .cand button').first().tap();
  await boss.locator('#tray').waitFor({ state: 'detached' }); const pos = () => boss.locator('.lu .dim').allTextContents();
  ok('連點九次排滿', new Set(await pos()).size === 9 && !(await pos()).includes('未排守位'), await pos());
  await mom.getByRole('button', { name: '查看出賽名單' }).click(); await mom.waitForFunction(() => document.querySelectorAll('.lu').length === 9 && !document.body.textContent.includes('未排守位')); ok('家長同步看到，但不能改', await mom.locator('.spot, .grip').count() === 0);

  // 手指拖拉棒次
  const list = () => boss.locator('.lu b').allTextContents(), before = await list(), cdp = await boss.context().newCDPSession(boss);
  const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await boss.waitForTimeout(3600); await boss.locator('.grip').nth(3).evaluate(e => e.scrollIntoView({ block: 'center' })); await boss.waitForTimeout(100);
  const r = await boss.locator('.grip').nth(3).boundingBox(), h = (await boss.locator('.lu').first().boundingBox()).height, x = r.x + 20, y = r.y + 20;
  await T('touchStart', x, y); for (let k = 1; k <= 10; k++) { await T('touchMove', x, y - h * 2 * k / 10); await boss.waitForTimeout(12); } await boss.waitForTimeout(180); await shot(boss, 'g-drag', false); await T('touchEnd'); await boss.waitForTimeout(150);
  const want = [...before]; want.splice(1, 0, ...want.splice(3, 1)); ok('拖拉棒次', (await list()).join() === want.join() && (await boss.locator('.lu > .num').allTextContents()).join() === '1,2,3,4,5,6,7,8,9', await list());
  await boss.reload(); await boss.locator('.lu').nth(8).waitFor(); ok('重新開啟後順序還在', (await list()).join() === want.join());
  await wide(boss, '比賽'); await boss.evaluate(() => scrollTo(0, 0)); await shot(boss, 'g-page');

  // 確定、分享、連結直接開啟
  await btn(boss, '確定名單').click(); await btn(boss, '複製給 LINE 群').click(); const msg = await boss.getByLabel('訊息內容').inputValue(); ok('分享文字', msg.includes('⚾ 12/31（四）09:30 vs 藍鯨隊') && msg.includes('#game-')); await btn(boss, '關閉').click();
  const full = msg.match(/http\S+/)[0], dad = await phone(full.replace(/&p=\w+/, '')); ok('沒有通行碼看不到比賽', !(await dad.getByLabel('通行碼（8 碼）').waitFor().then(() => dad.textContent('body'))).includes('藍鯨隊')); await enter(dad, pass, '爸爸'); await dad.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('輸入後直接到那場比賽', true);
  const aunt = await phone(full); await aunt.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); ok('完整連結免輸入', true); await aunt.close();

  // 延期、取消、恢復
  await btn(boss, '延期').click(); await btn(boss, '確定延期').click(); await dad.getByText('已延期，待確認').waitFor(); await btn(boss, '取消比賽').click(); await btn(boss, '取消比賽').last().click(); await btn(boss, '恢復這場比賽').click(); await btn(boss, '確定名單').waitFor(); ok('延期、取消、恢復', true);

  // 移除後從修改紀錄還原；連續排守位合併成一列
  await boss.getByRole('button', { name: '移除小宇' }).click(); await boss.waitForFunction(() => document.querySelectorAll('.lu').length === 8);
  await nav(boss, '更多'); const row = boss.locator('.logs li'); await row.filter({ hasText: '移除 小宇' }).waitFor(); ok('連續修改合併', (await row.filter({ hasText: '排守備位置' }).allTextContents()).length === 1);
  await row.filter({ hasText: '移除 小宇' }).getByRole('button', { name: '還原' }).click(); await dad.waitForFunction(() => document.querySelectorAll('.lu').length === 9); ok('還原名單', true);

  // 永久刪除球員後，過去名單匿名
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '小宇' }).click(); await btn(boss, '管理').click(); await btn(boss, '永久刪除').click(); await btn(boss, '永久刪除').last().click();
  await dad.getByText('已刪除球員').first().waitFor(); ok('刪除後名單匿名', !(await dad.textContent('main')).includes('小宇'));
  await nav(boss, '更多'); await boss.getByRole('heading', { name: '修改紀錄' }).waitFor(); await boss.waitForTimeout(500); ok('紀錄也不留名字', !(await boss.textContent('.logs')).includes('小宇'));
};
