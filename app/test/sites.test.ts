import { describe, expect, test } from 'vitest';
import { linkTo, parse, siteOf } from '../src/sites';

const R = 'https://x.github.io/kbt/';
describe('球隊短網址', () => {
  test('從路徑認出球隊', () => expect(['/kbt/yh/', '/kbt/yh/index.html', '/kbt/', '/', '/kbt/other/'].map(siteOf)).toEqual(['main', 'main', '', '', '']));
  test('短網址可以省略球隊，完整寫法也看得懂', () => { expect(parse('', 'main')).toEqual({ tid: 'main', page: 'games' }); expect(parse('#game-1', 'main')).toEqual({ tid: 'main', page: 'game-1' }); expect(parse('#abc/stats', 'main')).toEqual({ tid: 'abc', page: 'stats' }); });
  test('原本的網址不變', () => { expect(parse('', '')).toEqual({ tid: '', page: 'games' }); expect(parse('#main/game-1', '')).toEqual({ tid: 'main', page: 'game-1' }); });
  test('分享連結：有短網址就用，從哪一頁分享都一樣', () => {
    for (const [here, home] of [[`${R}#main/games`, ''], [`${R}yh/?a=1#game-9`, 'main']]) { expect(linkTo(here, home, 'main', 'game-1')).toBe(`${R}yh/#game-1`); expect(linkTo(here, home, 'main', 'games')).toBe(`${R}yh/`); expect(linkTo(here, home, 'abc', 'games')).toBe(`${R}#abc/games`); }
  });
});
