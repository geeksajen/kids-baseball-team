/* 球隊的短網址：網站網址後面加上代號，例如 …/yh/。新增一隊就在這裡加一行，再建置和部署。
   代號只能用小寫英文、數字和 -，發出去之後不要改，否則舊連結會失效。隊名會寫進公開的網頁，讓 LINE 預覽顯示 */
export const SITES: Record<string, { code: string; name: string }> = { main: { code: 'yh', name: '永和遊騎兵' } };
/** 從網址路徑找出這是哪一隊的短網址，不是的話回傳空字串 */
export const siteOf = (path: string) => { const c = path.match(/\/([a-z0-9-]+)\/(?:index\.html)?$/)?.[1]; return Object.keys(SITES).find(t => SITES[t].code === c) ?? ''; };
/** # 後面的內容換成球隊和頁面。短網址裡可以省略球隊 */
export const parse = (hash: string, home: string) => { const h = hash.replace(/^#/, ''); if (home && !h.includes('/')) return { tid: home, page: h || 'games' }; const [tid = '', page = ''] = h.split('/'); return { tid, page: page || 'games' }; };
/** 給別人的完整連結，有短網址就用短網址。here 是目前頁面的網址，home 是目前短網址的球隊 */
export const linkTo = (here: string, home: string, tid: string, page: string) => { const root = new URL(home ? '../' : './', here).href.split(/[?#]/)[0], s = SITES[tid]; return s ? `${root}${s.code}/${page === 'games' ? '' : `#${page}`}` : `${root}#${tid}/${page}`; };
