// 貼上教練整理的名單：建立球員、排進比賽、同名確認、家長補資料
module.exports = async ({ ok, phone, shot, btn, nav, enter, wide, team }) => {
  const { boss, pass } = await team(); await btn(boss, '關閉').click().catch(() => {}); const tags = () => boss.locator('dialog li .tag').allTextContents(), dlg = boss.locator('dialog');
  const paste = async (b, t) => { await btn(boss, b).click(); await boss.getByLabel('名單文字').fill(t); await btn(boss, '比對球員').click(); await boss.getByRole('heading', { name: '確認比對結果' }).waitFor(); };
  await nav(boss, '球員'); await paste('貼上名單匯入', '1.王小宇 2.李阿哲\n3.陳小杰4.林安安'); ok('一次讀到 4 位', (await tags()).join() === '新增球員,新增球員,新增球員,新增球員'); await btn(boss, '匯入').click(); await boss.getByText('新增 4 位球員').waitFor(); await boss.getByRole('heading', { name: '現役（4）' }).waitFor(); ok('只有名字就能建立', true);
  await paste('貼上名單匯入', '1.王小宇 2.李阿哲'); await btn(boss, '匯入').click(); await boss.getByText('名單上的人都登錄過了').waitFor(); ok('重貼不會重複建立', await boss.getByRole('heading', { name: '現役（4）' }).count() === 1); await wide(boss, '球員');

  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click(); await boss.getByLabel('貼上教練公告').fill('12/31 9:30 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click(); await btn(boss, '建立比賽').last().click(); await btn(boss, '加入學長').waitFor();
  await paste('貼上名單', '1.王小宇 2.李阿哲 3.張大樹\n4.王小宇 5.林安安'); ok('同名會提醒', (await tags()).join() === '已對上,已對上,新增球員,同名，請確認,已對上'); await btn(boss, '加入名單').click(); await boss.getByText('還有 1 位同名的球員要確認').waitFor(); ok('沒確認不能加入', true);
  await dlg.getByRole('radio', { name: '是另一位同名的球員，新增' }).check(); ok('自動帶出區分的名字', await dlg.locator('li').nth(3).getByLabel('登錄的名字').inputValue() === '王小宇（2）'); await shot(boss, 'i-same', false);
  await dlg.locator('li').nth(3).getByLabel('登錄的名字').fill('王小宇'); await btn(boss, '加入名單').click(); await boss.getByText('已經有人叫王小宇').waitFor(); await dlg.locator('li').nth(3).getByLabel('登錄的名字').fill('王小宇（小）'); await btn(boss, '加入名單').click(); await boss.locator('.lu').nth(4).waitFor();
  ok('依名單順序加入，同名分得開', (await boss.locator('.lu b').allTextContents()).join() === '王小宇,李阿哲,張大樹,王小宇（小）,林安安', await boss.locator('.lu b').allTextContents());
  await paste('貼上名單', '1.王小宇 2.李阿哲 3.張大樹'); ok('之後只寫名字會再問是哪一位', (await tags())[0] === '同名，請確認'); await dlg.getByRole('radio', { name: '是王小宇（小）' }).check(); await dlg.getByRole('checkbox', { name: '移除這次沒有提到的 2 人' }).check(); await shot(boss, 'i-drop', false); await btn(boss, '加入名單').click(); await boss.waitForFunction(() => document.querySelectorAll('.lu').length === 3); ok('可移除沒提到的人', (await boss.locator('.lu b').allTextContents()).join() === '李阿哲,張大樹,王小宇（小）'); await boss.evaluate(() => scrollTo(0, 0)); await wide(boss, '比賽');

  // 家長自己認領、改名字、補背號，之後貼本名還是對得上，名單也顯示背號
  const mom = await phone(), dad = await phone(); await enter(mom, pass, '阿哲媽媽'); await enter(dad, pass, '路人'); await nav(mom, '球員'); ok('家長不能匯入', await btn(mom, '貼上名單匯入').count() === 0); await shot(mom, 'c-list', false);
  await btn(mom, '認領我的小孩').click(); await btn(mom, '認領').click(); await mom.getByText('請先點孩子的名字').waitFor(); await mom.locator('dialog').getByRole('radio', { name: '李阿哲' }).check(); await shot(mom, 'c-pick', false);
  await nav(dad, '球員'); await dad.locator('li button').filter({ hasText: '李阿哲' }).click(); await btn(dad, '這是我的小孩').click(); await dad.getByRole('button', { name: '認領', exact: true }).waitFor();
  await btn(mom, '認領').click(); await btn(mom, '修改資料').waitFor(); ok('家長兩步完成認領', true); await shot(mom, 'c-mine', false);
  await btn(dad, '認領').click(); await dad.getByText('可能剛剛有別人認領了').waitFor(); await btn(dad, '取消').click(); await dad.getByText('已經有家長認領').waitFor(); ok('別人不能再認領', await btn(dad, '修改資料').count() === 0 && await btn(dad, '這是我的小孩').count() === 0); await wide(dad, '個人頁');
  await btn(mom, '修改資料').click(); await shot(mom, 'i-form', false);
  await mom.getByLabel('名字', { exact: true }).fill('小哲'); await mom.getByLabel('背號', { exact: true }).fill('9'); await btn(mom, '儲存').click(); await mom.getByRole('heading', { name: '小哲' }).waitFor();
  await nav(boss, '比賽'); await btn(boss, '設定出賽名單').click(); await boss.locator('.lu').filter({ hasText: '#9' }).waitFor(); ok('補上背號後名單會顯示', true);
  await paste('貼上名單', '1.李阿哲'); ok('改名後貼本名仍對得上', (await tags()).join() === '已對上' && (await dlg.locator('li').textContent()).includes('小哲'));
  await btn(boss, '取消').click();

  // 認錯：自己取消，或隊務取消
  await btn(mom, '認錯了，取消認領').click(); await btn(mom, '取消認領').click(); await btn(mom, '這是我的小孩').waitFor(); await btn(dad, '這是我的小孩').click(); await btn(dad, '認領').click(); await btn(dad, '修改資料').waitFor(); ok('自己取消後別人可以認領', true);
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '小哲' }).click(); await btn(boss, '管理').click(); await btn(boss, '取消路人的認領').click(); await btn(boss, '取消認領').click(); await btn(dad, '修改資料').waitFor({ state: 'detached' }); await btn(dad, '這是我的小孩').waitFor(); ok('隊務可以取消認領', true);
};
