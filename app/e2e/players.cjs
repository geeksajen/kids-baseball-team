// 首頁列出球隊、沒登入只能看、認領審核、教練申請、多支球隊、隱藏與刪除、登出
module.exports = async ({ url, ok, phone, shot, btn, nav, login, add, parent, wide, team }) => {
  const { boss, home } = await team(); await add(boss, ['王小宇', '李阿哲']); await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '王小宇' }).click(); await btn(boss, '修改資料').click(); await boss.getByLabel('背號', { exact: true }).fill('7'); await btn(boss, '儲存').click(); await boss.getByLabel('背號 7').waitFor();

  // 沒登入
  const fan = await phone(); await fan.getByRole('link', { name: '範例少棒隊' }).waitFor(); await shot(fan, 'home', false); await wide(fan, '首頁'); await fan.getByRole('link', { name: '範例少棒隊' }).click(); await nav(fan, '球員'); await fan.locator('li').filter({ hasText: '王○宇' }).first().waitFor();
  ok('沒登入點球隊就能看，名字遮住一個字', !(await fan.textContent('body')).includes('王小宇')); ok('沒登入不能新增', await btn(fan, '新增球員').count() === 0); await shot(fan, 'list', false); await wide(fan, '球員');
  await fan.locator('li button').filter({ hasText: '王○宇' }).click(); ok('沒登入不能修改', await btn(fan, '修改資料').count() === 0); await btn(fan, '這是我的小孩').click(); await btn(fan, '用 Google 登入').waitFor(); ok('認領要先登入', true); await shot(fan, 'need', false); await btn(fan, '取消').click().catch(() => btn(fan, '關閉').click()); await nav(fan, '更多'); await btn(fan, '用 Google 登入').first().waitFor(); await shot(fan, 'more'); await wide(fan, '更多');

  // 認領要審核
  const mom = await phone(home + 'players'); await login(mom, '小宇媽媽'); await btn(mom, '認領我的小孩').click(); await btn(mom, '送出申請').click(); await mom.getByText('請先點孩子的名字').waitFor(); await mom.locator('dialog').getByRole('radio', { name: '王○宇' }).check(); await shot(mom, 'claim', false); await btn(mom, '送出申請').click();
  await mom.locator('li button').filter({ hasText: '王○宇' }).click(); await mom.getByText('等教練審核').first().waitFor(); ok('審核前看不到全名', !(await mom.textContent('main')).includes('王小宇')); await shot(mom, 'wait', false);
  await nav(boss, '比賽'); await boss.getByText('有 1 筆申請等待審核').waitFor(); await boss.getByRole('link', { name: '去審核' }).click(); await boss.getByText('認領 王小宇').waitFor(); await shot(boss, 'admin'); await wide(boss, '管理'); await btn(boss, '核准').click(); await mom.getByRole('heading', { name: '王小宇' }).waitFor(); ok('核准後立刻看到全名', true); ok('家長不能修改資料', await btn(mom, '修改資料').count() === 0); await shot(mom, 'player');
  await btn(boss, '取消認領').click(); await mom.getByRole('heading', { name: '王○宇' }).waitFor(); ok('取消認領後又遮住', true);

  // 教練申請：隊名旁的「更多」；可以帶兩隊
  const coach = await phone(home + 'more'); await login(coach, '陳教練'); await btn(coach, '申請成為教練').click(); await coach.getByText('等管理員核准').waitFor(); await btn(boss, '核准').click(); await coach.getByRole('heading', { name: '修改紀錄' }).waitFor(); ok('核准後立即成為教練', true); await wide(coach, '教練的更多');
  await coach.locator('.logs li').filter({ hasText: '修改 王小宇' }).getByRole('button', { name: '還原' }).click(); await nav(coach, '球員'); await coach.waitForFunction(() => !/(^|\D)7(\D|$)/.test(document.querySelector('main').textContent)); ok('教練可以還原', true);
  await boss.goto(url); await btn(boss, '新增球隊').click(); await boss.getByLabel('隊名').fill('第二少棒隊'); await btn(boss, '新增').click(); await boss.getByText('還沒有下一場比賽').waitFor(); await add(boss, ['林安安']); const two = boss.url().replace(/[^/]*$/, '');
  await coach.goto(url); await shot(boss, 'two', false); await coach.getByRole('link', { name: '第二少棒隊' }).click(); await nav(coach, '球員'); await coach.locator('li').filter({ hasText: '林○安' }).first().waitFor(); ok('教練看別隊也是遮住，不能管理', await btn(coach, '新增球員').count() === 0); ok('教練不能新增球隊', (await coach.goto(url), await coach.getByRole('link', { name: '第二少棒隊' }).waitFor(), await btn(coach, '新增球隊').count() === 0));
  await coach.goto(two + 'more'); await btn(coach, '申請成為教練').click(); await nav(boss, '更多'); await btn(boss, '核准').click(); await coach.getByRole('heading', { name: '修改紀錄' }).waitFor(); await nav(coach, '球員'); await coach.locator('li').filter({ hasText: '林安安' }).first().waitFor(); ok('一位教練可以帶兩隊', true);
  await btn(boss, '從首頁隱藏這支球隊').click(); await fan.goto(url); await fan.getByRole('link', { name: '範例少棒隊' }).waitFor(); await fan.waitForFunction(() => !document.body.textContent.includes('第二少棒隊')); ok('隱藏的球隊不出現在首頁', true);
  await boss.goto(url); await boss.getByRole('heading', { name: '備份' }).waitFor(); await boss.locator('li').filter({ hasText: /^管理員$/ }).waitFor(); ok('列出管理員', true); await shot(boss, 'boss'); await wide(boss, '管理員首頁'); const [file] = await Promise.all([boss.waitForEvent('download'), btn(boss, '匯出全部資料').click()]), data = require('node:fs').readFileSync(await file.path(), 'utf8'); ok('備份包含兩隊', data.includes('王小宇') && data.includes('林安安'));

  // 停用教練、隱藏與永久刪除球員
  await boss.goto(home + 'more'); await boss.locator('li').filter({ hasText: '陳教練' }).getByRole('button', { name: '管理' }).click(); await shot(boss, 'staff', false); await btn(boss, '停用權限').click(); await coach.goto(home + 'players'); await coach.locator('li').filter({ hasText: '王○宇' }).first().waitFor(); ok('停用後立刻失去權限', await btn(coach, '新增球員').count() === 0);
  await fan.goto(home + 'players'); await fan.locator('li').filter({ hasText: '王○宇' }).first().waitFor(); await nav(boss, '球員'); await boss.locator('li button').filter({ hasText: '王小宇' }).click(); await btn(boss, '管理').click(); await btn(boss, '隱藏，只有教練和隊務看得到').click(); await fan.waitForFunction(() => !document.body.textContent.includes('王○宇')); ok('隱藏後公開名單看不到', true);
  await btn(boss, '管理').click(); await btn(boss, '永久刪除').click(); await btn(boss, '永久刪除').last().click(); await boss.getByRole('heading', { name: '現役（1）' }).waitFor(); await nav(boss, '更多'); await boss.getByRole('heading', { name: '修改紀錄' }).waitFor(); await boss.waitForTimeout(500); ok('刪除後紀錄不留名字', !(await boss.textContent('.logs')).includes('小宇'));

  // 登出：沒上傳完不能登出；回來權限還在
  const out = p => p.locator('dialog').getByRole('button', { name: '登出' }).click();
  await boss.context().setOffline(true); await btn(boss, '修改稱呼').click(); await boss.getByLabel('稱呼').fill('王管理'); await btn(boss, '儲存').click(); await boss.waitForTimeout(300); await btn(boss, '取消').click().catch(() => {}); await btn(boss, '登出').click(); await out(boss); await boss.getByText('還有資料沒上傳').waitFor(); ok('沒上傳完不能登出', true);
  await boss.context().setOffline(false); await boss.waitForTimeout(1500); if (!await boss.locator('dialog').isVisible()) await btn(boss, '登出').click(); await out(boss); await boss.getByText('沒登入也能看比賽和數據').waitFor(); await nav(boss, '球員'); await boss.locator('li').filter({ hasText: '李○哲' }).first().waitFor(); ok('登出後只看得到遮住的名字', !(await boss.textContent('body')).includes('李阿哲')); await login(boss, 'boss'); await boss.locator('li').filter({ hasText: '李阿哲' }).first().waitFor(); ok('重新登入，權限還在', true);
  await fan.goto(url + '#p=AAAAAAAA'); await fan.getByRole('link', { name: '範例少棒隊' }).waitFor(); ok('舊的通行碼連結會到首頁', !fan.url().includes('p='));
};
