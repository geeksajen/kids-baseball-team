// 建立球隊、家長登錄、換手機、重發連結、申請隊務、更換通行碼、永久刪除
module.exports = async ({ url, ok, phone, shot, btn, nav, enter, wide, team }) => {
  const { boss, pass } = await team(); ok('取得 8 碼通行碼', pass.length === 8);

  const mom = await phone(); await mom.getByLabel('通行碼（8 碼）').waitFor(); await shot(mom, 'gate');
  await enter(mom, 'AAAAAAAA', '小宇媽媽'); ok('錯的通行碼被擋', (await mom.getByRole('alert').textContent()).includes('不正確'));
  await enter(mom, pass.toLowerCase(), '小宇媽媽'); await nav(mom, '球員'); await btn(mom, '登錄我的小孩').click();
  await mom.getByLabel('名字', { exact: true }).fill('小宇'); await mom.getByText('其他資訊').click(); await mom.getByLabel('背號', { exact: true }).fill('7'); await mom.getByRole('checkbox', { name: '投手' }).check();
  await btn(mom, '登錄').click(); ok('要先同意', (await mom.getByRole('status').textContent()).includes('同意'));
  await mom.getByText('我是家長或監護人').click(); await shot(mom, 'form'); await btn(mom, '登錄').click();
  const link = await mom.getByLabel('連結和短碼').inputValue(), code = link.match(/短碼：(\w{8})/)[1], home = link.match(/http\S+/)[0]; ok('取得家庭連結', !!code); await shot(mom, 'link');
  await btn(mom, '關閉').click(); await mom.locator('li').filter({ hasText: '我的小孩' }).first().waitFor(); await shot(mom, 'list'); await wide(mom, '球員');

  // 換手機：先通行碼，再自動用家庭連結找回
  const dad = await phone(home); await dad.getByRole('heading', { name: '小宇' }).waitFor(); ok('家庭連結直接找回孩子，網址不留短碼和通行碼', !dad.url().includes(code) && !dad.url().includes(pass));
  await btn(dad, '修改資料').click(); await dad.getByLabel('背號', { exact: true }).fill('17'); await btn(dad, '儲存').click(); await dad.getByLabel('背號 17').waitFor();
  await mom.locator('li').filter({ hasText: '17' }).first().waitFor(); ok('另一支手機即時更新', true); await shot(dad, 'player'); await wide(dad, '個人頁');

  // 重複登錄提醒
  const eve = await phone(); await enter(eve, pass, '訪客'); await nav(eve, '球員'); await btn(eve, '登錄我的小孩').click(); await eve.getByLabel('名字', { exact: true }).fill('小宇'); await eve.getByText('我是家長或監護人').click(); await btn(eve, '登錄').click();
  ok('重複時提醒', (await eve.getByRole('alert').textContent()).includes('已經有 小宇')); await btn(eve, '取消').click();
  await eve.locator('li button').first().click(); await eve.getByRole('heading', { name: '小宇' }).waitFor(); ok('訪客看得到但不能改', await btn(eve, '修改資料').count() === 0);

  // 申請隊務
  const coach = await phone(); await enter(coach, pass, '陳教練'); await nav(coach, '更多'); await coach.evaluate(() => window.testGoogle('coach')); await btn(coach, '申請成為隊務').click();
  await btn(boss, '核准').click(); await coach.getByRole('heading', { name: '修改紀錄' }).waitFor(); ok('核准後立即成為隊務', true); await wide(coach, '更多');
  ok('隊務沒有管理員功能', await btn(coach, '更換通行碼').count() === 0 && await btn(coach, '匯出全部資料').count() === 0);
  await coach.locator('.logs li').filter({ hasText: '修改 小宇' }).getByRole('button', { name: '還原' }).click(); await mom.locator('li .jer').filter({ hasText: /^7$/ }).first().waitFor(); ok('隊務還原背號', true);

  // 重發連結後，兩位家長的手機都失效
  await nav(coach, '球員'); await coach.locator('li button').first().click(); await btn(coach, '確認是隊友').click(); await btn(coach, '管理').click(); await btn(coach, '重發家庭連結').click(); await btn(coach, '重發').click();
  const code2 = (await coach.getByLabel('連結和短碼').inputValue()).match(/短碼：(\w{8})/)[1]; await btn(coach, '關閉').click();
  await btn(dad, '修改資料').waitFor({ state: 'detached' }); ok('重發後舊手機立刻失效', code2 !== code);
  await btn(mom, '認領我的小孩').waitFor(); await btn(mom, '輸入家庭短碼').click(); await mom.getByLabel('短碼（8 碼）').fill(code); await btn(mom, '加入我的小孩').click(); await mom.getByText('找不到這組短碼').waitFor();
  await mom.getByLabel('短碼（8 碼）').fill(code2); await btn(mom, '加入我的小孩').click(); await btn(mom, '修改資料').waitFor(); ok('新短碼可以找回', true);

  // 更換通行碼：重新開啟後要重新輸入，孩子還在
  await btn(boss, '更換通行碼').click(); await btn(boss, '更換').click(); await boss.waitForFunction(o => !document.querySelector('textarea').value.includes(o), pass);
  const pass2 = (await boss.getByLabel('球隊連結和通行碼').inputValue()).match(/通行碼：(\w{8})/)[1]; await shot(boss, 'admin');
  await mom.reload(); await mom.getByText('通行碼已經更換').waitFor(); await enter(mom, pass2, '小宇媽媽'); await btn(mom, '修改資料').waitFor(); ok('更換通行碼後孩子還在', true);

  // 家長同時是隊務：登入既有 Google 帳號時，孩子會帶過去
  await mom.evaluate(() => window.testGoogle('coach')); await btn(mom, '管理').waitFor(); await btn(mom, '家庭連結').waitFor(); ok('換身分時孩子帶過去', true);

  // 隱藏與永久刪除
  await nav(boss, '球員'); await boss.locator('li button').first().click(); await btn(boss, '管理').click(); await btn(boss, '隱藏，只有隊務看得到').click(); await boss.getByText('已隱藏').first().waitFor();
  await dad.reload(); await enter(dad, pass2, '小宇爸爸'); await dad.getByText('找不到這位球員').waitFor(); ok('隱藏後家長看不到', true);
  await btn(boss, '管理').click(); await btn(boss, '永久刪除').click(); await btn(boss, '永久刪除').click(); await boss.getByText('還沒有球員').waitFor(); await nav(boss, '更多'); await boss.getByRole('heading', { name: '修改紀錄' }).waitFor(); await boss.waitForTimeout(300);
  ok('刪除後紀錄不留名字', !(await boss.textContent('.logs')).includes('小宇'));

  // 清除資料後回到進場畫面
  await eve.goto(url); await enter(eve, pass2, '訪客'); await nav(eve, '更多'); await btn(eve, '登出').click(); await eve.locator('dialog').getByRole('button', { name: '登出' }).click();
  await eve.getByText('不用註冊帳號').waitFor(); ok('登出後要重新輸入通行碼，也不留孩子資料', await eve.evaluate(() => !localStorage['kbt-me'] && !document.body.textContent.includes('小宇')));

  // 隊務登出後，用同一個 Google 帳號回來；有沒上傳的資料時不能登出；家長登出前拿得到家庭連結
  const out = async p => { await btn(p, '登出').click(); await p.locator('dialog').getByRole('button', { name: '登出' }).click(); };
  await nav(coach, '更多'); await coach.context().setOffline(true); await btn(coach, '修改稱呼').click(); await coach.getByLabel('稱呼').fill('教練'); await btn(coach, '儲存').click(); await coach.waitForTimeout(300); await btn(coach, '取消').click().catch(() => {}); await out(coach); await coach.getByText('還有資料沒上傳').waitFor(); ok('沒上傳完不能登出', true);
  await coach.context().setOffline(false); await coach.waitForTimeout(1500); await coach.locator('dialog').getByRole('button', { name: '登出' }).click(); await coach.getByText('不用註冊帳號').waitFor(); ok('隊務可以登出', true);
  await coach.evaluate(() => window.testGoogle('coach')); await nav(coach, '更多'); await coach.getByRole('heading', { name: '修改紀錄' }).waitFor(); ok('用同一個帳號登入，權限還在', true);
  const pa = await phone(); await enter(pa, pass2, '爸爸'); await nav(pa, '球員'); await btn(pa, '登錄我的小孩').click(); await pa.getByLabel('名字', { exact: true }).fill('小恩'); await pa.getByText('我是家長或監護人').click(); await btn(pa, '登錄').click(); const kc = (await pa.getByLabel('連結和短碼').inputValue()).match(/短碼：(\w{8})/)[1]; await btn(pa, '關閉').click();
  await nav(pa, '更多'); await btn(pa, '登出').click(); ok('家長登出前提醒存連結', (await pa.getByLabel('家庭連結').inputValue()).includes(kc)); await shot(pa, 'out', false);
};
