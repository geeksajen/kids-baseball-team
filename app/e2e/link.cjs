// 家長從群組連結直接進來、直接認領；沒有連結的人進不來；更換通行碼後舊連結失效
module.exports = async ({ url, ok, phone, shot, btn, nav, wide, team }) => {
  const { boss, pass } = await team(), grab = async () => (await boss.getByLabel('球隊連結和通行碼').inputValue()).match(/http\S+#p=\w{8}/)[0], link = await grab(); ok('邀請文字有免輸入連結', link.endsWith(pass)); await btn(boss, '關閉').click().catch(() => {});
  await nav(boss, '球員'); await btn(boss, '貼上名單匯入').click(); await boss.getByLabel('名單文字').fill('1.王小宇 2.李阿哲 3.陳小杰'); await btn(boss, '比對球員').click(); await btn(boss, '匯入').click(); await boss.getByRole('heading', { name: '現役（3）' }).waitFor();
  await nav(boss, '比賽'); await btn(boss, '建立比賽').first().click(); await boss.getByLabel('貼上教練公告').fill('12/31 9:30 vs 藍鯨隊 在社區棒球場'); await btn(boss, '帶入欄位').click(); await btn(boss, '建立比賽').last().click(); await btn(boss, '貼上名單').click(); await boss.getByLabel('名單文字').fill('1.王小宇'); await btn(boss, '比對球員').click(); await btn(boss, '加入名單').click(); await boss.locator('.lu').waitFor(); await btn(boss, '確定名單').click();
  await btn(boss, '複製給 LINE 群').click(); const game = (await boss.getByLabel('訊息內容').inputValue()).match(/http\S+/)[0]; ok('比賽連結也免輸入', /#game-\w+&p=\w{8}$/.test(game), game); await btn(boss, '關閉').click();

  const mom = await phone(link); await btn(mom, '認領我的小孩').waitFor(); ok('點連結直接進入，網址不留通行碼', !mom.url().includes(pass)); await shot(mom, 'l-home', false); await wide(mom, '首頁');
  await btn(mom, '認領我的小孩').click(); await mom.locator('dialog').getByRole('radio', { name: '王小宇' }).check(); await btn(mom, '認領').click(); await btn(mom, '修改資料').waitFor(); await nav(mom, '更多'); await mom.getByText('你目前以「王小宇家長」的稱呼使用').waitFor(); ok('直接認領，稱呼自動帶入', true);
  await mom.reload(); await nav(mom, '球員'); await mom.locator('li').filter({ hasText: '我的小孩' }).first().waitFor(); ok('重新開啟不用再點連結', true); await nav(mom, '比賽'); await mom.waitForTimeout(500); ok('認領後不再顯示', await btn(mom, '認領我的小孩').count() === 0);
  const dad = await phone(game); await dad.getByRole('heading', { name: '對 藍鯨隊' }).waitFor(); await dad.locator('.lu').waitFor(); ok('比賽連結直接到那一場', !dad.url().includes(pass) && dad.url().includes('#game-'));

  const out = await phone(); await out.getByLabel('通行碼（8 碼）').waitFor(); ok('沒有連結的人看不到資料', !(await out.textContent('body')).includes('王小宇'));
  await out.goto(url + '#p=AAAAAAAA'); await out.waitForTimeout(1500); ok('亂猜的連結進不來', await out.getByLabel('通行碼（8 碼）').count() === 1);
  await mom.goto(url + '#p=AAAAAAAA'); await btn(mom, '修改稱呼').or(mom.locator('nav')).first().waitFor(); await mom.waitForTimeout(1000); ok('點到舊連結不影響已經進來的人', await mom.getByLabel('通行碼（8 碼）').count() === 0);

  await nav(boss, '更多'); await btn(boss, '更換通行碼').click(); await btn(boss, '更換').click(); await boss.waitForFunction(o => !document.querySelector('textarea').value.includes(o), pass); const link2 = await grab();
  await mom.reload(); await mom.getByText('通行碼已經更換').waitFor(); const late = await phone(link); await late.getByLabel('通行碼（8 碼）').waitFor(); ok('更換後舊連結失效', true);
  await mom.goto(link2); await nav(mom, '球員'); await mom.locator('li').filter({ hasText: '我的小孩' }).first().waitFor(); ok('點新連結就回來，孩子還在', true);
};
