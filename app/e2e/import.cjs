// 貼上教練整理的名單：建立球員、排進比賽、同名確認、公開畫面遮名字
module.exports = async ({ ok, phone, shot, btn, nav, step, wide, team }) => {
  const { boss, home } = await team(); const tags = () => boss.locator('dialog li .tag').allTextContents(), dlg = boss.locator('dialog');
  const paste = async (b, t) => { await btn(boss, b).click(); await boss.getByLabel('名單文字').fill(t); await btn(boss, '比對球員').click(); await boss.getByRole('heading', { name: '確認比對結果' }).waitFor(); };
  await nav(boss, '球員'); await paste('貼上名單匯入', '1.王小宇 2.李阿哲\n3.陳小杰4.林安安'); ok('一次讀到 4 位', (await tags()).join() === '新增球員,新增球員,新增球員,新增球員'); await btn(boss, '匯入').click(); await boss.getByText('新增 4 位球員').waitFor(); await boss.getByRole('heading', { name: '現役（4）' }).waitFor(); ok('只有名字就能建立', true);
  await paste('貼上名單匯入', '1.王小宇 2.李阿哲'); await btn(boss, '匯入').click(); await boss.getByText('名單上的人都登錄過了').waitFor(); ok('重貼不會重複建立', await boss.getByRole('heading', { name: '現役（4）' }).count() === 1); await wide(boss, '球員');

  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click(); await boss.getByLabel('貼上教練公告').fill('12/31 9:30 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click(); await btn(boss, '建立比賽').last().click(); await btn(boss, '加入學長').waitFor();
  await paste('貼上名單', '1.王小宇 2.李阿哲 3.張大樹\n4.王小宇 5.林安安'); ok('同名會提醒', (await tags()).join() === '已對上,已對上,新增球員,同名，請確認,已對上'); await btn(boss, '加入名單').click(); await boss.getByText('還有 1 位同名的球員要確認').waitFor(); ok('沒確認不能加入', true);
  await dlg.getByRole('radio', { name: '是另一位同名的球員，新增' }).check(); ok('自動帶出區分的名字', await dlg.locator('li').nth(3).getByLabel('登錄的名字').inputValue() === '王小宇（2）'); await shot(boss, 'i-same', false);
  await dlg.locator('li').nth(3).getByLabel('登錄的名字').fill('王小宇'); await btn(boss, '加入名單').click(); await boss.getByText('已經有人叫王小宇').waitFor(); await dlg.locator('li').nth(3).getByLabel('登錄的名字').fill('王小宇（小）'); await btn(boss, '加入名單').click(); await step(boss, 2); await boss.locator('.lu').nth(4).waitFor();
  ok('依名單順序加入，同名分得開', (await boss.locator('.lu b').allTextContents()).join() === '王小宇,李阿哲,張大樹,王小宇（小）,林安安', await boss.locator('.lu b').allTextContents());
  await step(boss, 1); await paste('貼上名單', '1.王小宇 2.李阿哲 3.張大樹'); ok('之後只寫名字會再問是哪一位', (await tags())[0] === '同名，請確認'); await dlg.getByRole('radio', { name: '是王小宇（小）' }).check(); await dlg.getByRole('checkbox', { name: '移除這次沒有提到的 2 人' }).check(); await shot(boss, 'i-drop', false); await btn(boss, '加入名單').click(); await boss.locator('dialog').waitFor({ state: 'hidden' }); await step(boss, 2); await boss.waitForFunction(() => document.querySelectorAll('.lu').length === 3); ok('可移除沒提到的人', (await boss.locator('.lu b').allTextContents()).join() === '李阿哲,張大樹,王小宇（小）'); await boss.evaluate(() => scrollTo(0, 0)); await wide(boss, '比賽');

  // 沒登入的人看不到全名；教練改名、補背號之後，貼本名還是對得上
  const mom = await phone(home + 'players'); await mom.locator('li').filter({ hasText: '李○哲' }).first().waitFor(); ok('沒登入不能匯入，也看不到全名', await btn(mom, '貼上名單匯入').count() === 0 && !(await mom.textContent('body')).includes('李阿哲'));
  await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '李阿哲' }).click(); await btn(boss, '修改資料').click(); await boss.getByLabel('名字', { exact: true }).fill('小哲'); await boss.getByLabel('背號', { exact: true }).fill('9'); await btn(boss, '儲存').click(); await boss.getByRole('heading', { name: '小哲' }).waitFor();
  await nav(boss, '比賽'); await btn(boss, '設定出賽名單').click(); await step(boss, 2); await boss.locator('.lu').filter({ hasText: '#9' }).waitFor(); ok('補上背號後名單會顯示', true);
  await step(boss, 1); await paste('貼上名單', '1.李阿哲'); ok('改名後貼本名仍對得上', (await tags()).join() === '已對上' && (await dlg.locator('li').textContent()).includes('小哲')); await btn(boss, '取消').click();
  await paste('貼上名單', '1.高學長'); await dlg.getByText('更改').click(); await dlg.getByRole('checkbox', { name: '新增為支援學長' }).check(); ok('球員和學長只能選一種', !await dlg.getByRole('checkbox', { name: '新增為球員' }).isChecked()); await btn(boss, '加入名單').click(); await boss.locator('.who label').filter({ hasText: '高學長' }).waitFor(); await nav(mom, '比賽'); await btn(mom, '查看出賽名單').click(); await mom.locator('.lu').filter({ hasText: '高○長' }).waitFor(); ok('支援學長的名字也會遮住', !(await mom.textContent('body')).includes('高學長'));
};
