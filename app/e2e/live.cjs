// 開始比賽、多人同時記錄、拖拉跑者、離線與補傳、復原權限、更正建議、換投手、結束
module.exports = async ({ ok, phone, shot, btn, nav, step, menu, add, parent, wide, team }) => {
  const radio = (p, name) => p.getByRole('radio', { name, exact: true }).check(), { boss, home } = await team(); await add(boss, ['王小宇', '李阿哲']); const mom = await parent(boss, home, '媽媽', '王○宇'), dad = await parent(boss, home, '爸爸', '李○哲'); await nav(boss, '比賽');
  await btn(boss, '建立比賽').first().click(); await boss.getByText('有教練公告？').click(); await boss.getByLabel('貼上教練公告').fill('12/31 9:30 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click(); await btn(boss, '建立比賽').last().click(); await btn(boss, '加入學長').waitFor();
  for (const n of ['小宇', '阿哲', '小杰', '安安', '大樹', '小辰', '樂樂', '凱凱', '小恩', '阿德']) { await btn(boss, '加入學長').click(); await boss.getByLabel('稱呼').fill(n); await btn(boss, '加入名單').click(); await boss.locator('.who label').filter({ hasText: n }).waitFor(); } await step(boss, 2);
  await boss.locator('.spot[data-p="投手"]').click(); for (let i = 0; i < 9; i++) await boss.locator('#tray .cand button').first().tap(); await boss.locator('#tray').waitFor({ state: 'detached' }); await step(boss, 3); await btn(boss, '確定名單').click();

  for (const p of [mom, dad]) { await nav(p, '比賽'); await btn(p, '查看出賽名單').click(); }
  await mom.getByRole('button', { name: '小宇：沒人記' }).click(); await dad.getByRole('button', { name: '小宇：媽○' }).waitFor(); await dad.getByRole('button', { name: '小宇：媽○' }).click(); await dad.getByText('媽○已經認領了').waitFor(); ok('認領先到先得', await btn(mom, '開始比賽').count() === 0);
  await btn(boss, '開始比賽').click(); await radio(boss, '先攻（先打擊）'); await btn(boss, '開始計時').click(); for (const p of [mom, dad]) await btn(p, '進入比賽記錄').click();
  const board = (p, t) => p.locator('.board .in').filter({ hasText: t }).waitFor(), at = (p, t) => p.getByRole('button', { name: new RegExp(`現在打擊.*${t}`) }).waitFor(), tap = async (p, t) => { await p.waitForTimeout(260); await btn(p, t).click(); };
  // 選錯先攻後攻：記第一筆之前可以改；記了又復原也可以改，不會跳出奇怪的提示
  await boss.getByText('我們先攻，先打擊').waitFor(); await mom.getByText('不對的話請教練修改').waitFor(); await shot(boss, 'v-first', false); await btn(boss, '選錯了，修改').click(); ok('帶出原本的選擇', await boss.getByRole('radio', { name: '先攻（先打擊）', exact: true }).isChecked()); await radio(boss, '後攻（先守備）'); await btn(boss, '儲存').click();
  await boss.getByText('我們後攻，先守備').waitFor(); await btn(boss, '好球').waitFor(); await btn(mom, '好球').waitFor(); ok('改成後攻，其他手機同步', true); await tap(boss, '好球'); await boss.getByText('選錯了，修改').waitFor({ state: 'detached' }); await tap(boss, '復原：小宇 好球'); await btn(boss, '選錯了，修改').click(); await radio(boss, '先攻（先打擊）'); await btn(boss, '儲存').click(); await at(boss, '小宇'); await at(mom, '小宇');
  await boss.waitForTimeout(400); ok('復原後再改回先攻，沒有留下多餘的記錄', await boss.getByText('有別人先記了').count() === 0 && await boss.getByText(/沒有採用的記錄/).count() === 0 && await mom.getByText(/沒有採用的記錄/).count() === 0);
  await mom.getByText('輪到你記錄').waitFor(); await tap(mom, '一壘安打'); await dad.getByRole('button', { name: '一壘跑者小宇' }).waitFor(); await at(dad, '阿哲'); ok('另一支手機即時看到跑者', true); await shot(mom, 'v-bat', false); { const box = l => mom.locator(l).boundingBox(), t = await box('#toast'), k = await box('.keys'), z = await mom.locator('.tools').boundingBox(); ok('記錄的提示不會蓋住按鈕', t.y >= 0 && t.y + t.height <= k.y, [t, k]); ok('打擊的按鈕一個畫面放得下', z.y + z.height <= 667, z); }

  // 壘上有人：拖拉跑者。小宇本來預測到二壘，拖到本壘得分
  await tap(dad, '一壘安打'); await dad.locator('#advsvg').waitFor(); await dad.waitForTimeout(600); const c = async (l) => { const b = await dad.locator(l).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const cdp = await dad.context().newCDPSession(dad), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), [x, y] = await c('.pill[data-k="1"]'), [X, Y] = await c('.zone[aria-label="回本壘得分"]');
  await T('touchStart', x, y); for (let i = 1; i <= 10; i++) { await T('touchMove', x + (X - x) * i / 10, y + (Y - y) * i / 10); await dad.waitForTimeout(12); } await shot(dad, 'v-drag', false); await T('touchEnd'); await dad.getByText('得 1 分').first().waitFor(); await tap(dad, '記下來'); await board(mom, '1 : 0'); ok('拖拉得分，兩支手機比分一致', true);

  // 兩個人同時記同一個打席
  await at(mom, '小杰'); await mom.waitForTimeout(300); await Promise.all([btn(mom, '三振').click(), btn(dad, '三振').click()]); await at(mom, '安安'); await at(dad, '安安'); await mom.waitForTimeout(500); ok('同時記錄只算一次', await mom.getByRole('img', { name: '1 人出局' }).count() === 1 && await dad.getByRole('img', { name: '1 人出局' }).count() === 1);

  // 復原權限與更正建議
  await dad.waitForTimeout(3700); const undo = p => p.getByRole('button', { name: /^復原/ }), who = (await mom.locator('.plays li').first().textContent()).includes('媽○') ? dad : mom; await undo(who).click(); await who.getByText('請本人或隊務復原').waitFor(); ok('不能復原別人的', true);
  await dad.locator('.plays li').filter({ hasText: '小宇 一壘安打' }).getByRole('button', { name: '更正' }).click(); await radio(dad, '失誤上壘'); await btn(dad, '送出建議').click(); await btn(boss, '採用').click(); await dad.locator('.plays li').filter({ hasText: '小宇 失誤上壘' }).waitFor(); ok('建議由隊務採用', true);

  // 離線：重新開啟也能用，連線後補傳
  await boss.waitForFunction(async () => (await caches.keys()).length && (await (await caches.open((await caches.keys())[0])).keys()).length >= 3); await boss.context().setOffline(true); await boss.getByText('沒有網路，可以繼續記錄').waitFor();
  await tap(boss, '保送'); await at(boss, '大樹'); await boss.reload(); await boss.locator('.board').waitFor({ timeout: 25000 }); await at(boss, '大樹'); await boss.getByText('1 筆等待上傳').waitFor(); ok('離線重新開啟，記錄還在', true); await shot(boss, 'v-off', false);
  await tap(boss, '三振'); await at(boss, '小辰'); await tap(boss, '三振'); await boss.getByText('投手').first().waitFor(); await tap(boss, '好球'); await tap(boss, '壞球'); ok('離線時別人看不到', await mom.locator('.keys').count() === 1);
  await boss.context().setOffline(false); await mom.getByText('換投手').waitFor({ timeout: 30000 }); await mom.locator('.now').filter({ hasText: '2 球' }).waitFor(); ok('連線後依序補傳', true);

  // 沒登入的人只能看，網址直接打開也不能記
  const fan = await phone(home + 'games'); await fan.locator('.next .now2').waitFor(); ok('首頁顯示比賽中的比分和局面', await fan.locator('.next .score .num').count() === 2 && (await fan.textContent('.next')).includes('比賽進行中') && await fan.locator('#field').count() === 0); await shot(fan, 'v-home', false); await wide(fan, '首頁比賽中'); await btn(fan, '看完整記錄').click(); await fan.locator('.lu').first().waitFor(); ok('沒登入不能記錄', await btn(fan, '進入比賽記錄').count() === 0 && await fan.getByRole('button', { name: /沒人記/ }).count() === 0); await shot(fan, 'v-fan'); await fan.goto(fan.url().replace('game-', 'live-')); await fan.getByText('記錄比賽要先登入').waitFor(); ok('記錄頁要登入', await fan.locator('.keys').count() === 0);

  // 投球、換投手
  await tap(mom, '打進場'); await radio(mom, '2'); await btn(mom, '被安打').click(); await board(dad, '1 : 2'); await shot(mom, 'v-pit', false);
  await tap(dad, '換投手'); await dad.locator('#tray .cand button').filter({ hasText: '阿德' }).click(); await mom.locator('.now h1').filter({ hasText: '阿德' }).waitFor(); ok('換投手同步', true); await wide(mom, '記錄');

  await boss.reload(); await btn(boss, '結束比賽').click(); await boss.locator('dialog').getByRole('button', { name: '結束比賽' }).click(); await btn(boss, '繼續記錄').waitFor(); await mom.getByText('目前沒有在記錄').waitFor(); await nav(mom, '比賽'); await mom.locator('.item').filter({ hasText: '1：2' }).waitFor(); ok('結束後列表有比分', true); await mom.locator('.item').first().click(); await mom.getByRole('heading', { name: '逐筆記錄' }).waitFor(); { const y = async t => (await mom.getByRole('heading', { name: t, exact: true }).boundingBox()).y; ok('賽後先看各局比分、亮點，再看打擊', await y('各局比分') < await y('這場的亮點') && await y('這場的亮點') < await y('打擊') && !(await mom.locator('.lu').first().isVisible())); } await shot(mom, 'v-done');
  await btn(boss, '繼續記錄').click(); await board(boss, '1 : 2'); ok('可以繼續記錄', true);
  await boss.getByRole('link', { name: '離開' }).click(); await menu(boss, '取消比賽'); await boss.getByRole('heading', { name: '取消對' }).waitFor(); await boss.locator('dialog').getByRole('button', { name: '取消比賽' }).click(); await btn(boss, '恢復這場比賽').waitFor(); await mom.getByText('已取消', { exact: true }).first().waitFor();
  await btn(boss, '恢復這場比賽').click(); await btn(boss, '進入比賽記錄').click(); await board(boss, '1 : 2'); ok('記錄中可以取消，恢復後紀錄還在', true);
};
