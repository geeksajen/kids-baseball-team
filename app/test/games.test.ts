import { describe, expect, test } from 'vitest';
import { addTo, assign, entry, guest, move, readChain, readNotice, split, weekend } from '../src/games';
import { emptyPlayer, POS, type Entry, type Game, type Player } from '../src/model';

const P = (id: string, name: string, no: string, x: Partial<Player> = {}) => ({ ...emptyPlayer, id, name, no, ...x }) as Player;
const NOW = new Date(2026, 11, 24, 10);

describe('教練公告', () => {
  test.each([
    ['1/1 11:00 vs 飛鷹隊 在河堤棒球場', '11:00', undefined], ['1/1 2:00 vs 飛鷹隊', '14:00', undefined], ['1/1 9:30 vs A隊', '09:30', undefined], ['1/1 早上6:00 vs A隊', '06:00', undefined],
    ['1/1 下午3點半 vs A隊', '15:30', undefined], ['1/1 晚上7點 vs A隊', '19:00', undefined], ['1/1 中午12:00 vs A隊', '12:00', undefined], ['1/1 10:15集合 11:00 vs A隊', '11:00', '10:15'],
    ['1/1 1:30 vs A隊 集合時間 1:00', '13:30', '13:00'], ['1/1 11:00 vs A隊 10:40集合', '11:00', '10:40'], ['1/1 2點15分 vs A隊', '14:15', undefined],
  ])('%s', (s, time, meet) => { const r = readNotice(s, NOW); expect([r.date, r.time, r.meet]).toEqual(['2027-01-01', time, meet]); });
  test('對手和地點', () => expect(readNotice('1/1 11:00 vs 飛鷹隊 在河堤棒球場，可以到的請接龍', NOW)).toMatchObject({ opp: '飛鷹隊', venue: '河堤棒球場' }));
  test('看不懂就留空', () => expect(readNotice('明天見', NOW)).toEqual({}));
  test('週末按鈕，週日時不出現已過的週六', () => {
    expect(weekend(NOW).map(x => x[1])).toEqual(['2026-12-26', '2026-12-27', '2027-01-02', '2027-01-03']);
    expect(weekend(new Date(2026, 11, 27)).map(x => x[0])).toEqual(['這週日', '下週六', '下週日']);
  });
});

describe('接龍', () => {
  const A = [P('p2', '阿哲', '12'), P('p4', '安安', '21'), P('p7', '樂樂', '16'), P('p9', '小恩', '27'), P('p10', '阿德', '33'), P('px', '離隊的', '99', { status: 'left' })];
  const txt = '1/1 11:00 vs 藍鯨隊 可以到的請接龍\n1. 小恩\n2. 哲爸 +1\n3. 樂樂媽 +1\n4. 德德阿嬤\n5. 安安 這次不能到';
  test('對上、需要選擇、略過', () => expect(readChain(txt, A, { 哲爸: ['p2'] }).map(x => [x.st, x.ids.join()])).toEqual([['skip', ''], ['ok', 'p9'], ['ok', 'p2'], ['ok', 'p7'], ['ask', ''], ['skip', '']]));
  test('記住的稱呼、背號、兄弟檔', () => {
    expect(readChain('德德阿嬤', A, { 德德阿嬤: ['p10'] })[0].ids).toEqual(['p10']);
    expect(readChain('#21 可以', A, {})[0].ids).toEqual(['p4']);
    expect(readChain('安安樂樂 +2', A, {})[0]).toMatchObject({ st: 'ok', ids: ['p7', 'p4'].sort((a, b) => a < b ? -1 : 1) });
    expect(readChain('安安家 +2', A, {})[0].st).toBe('ask');
  });
  test('離隊的不會對上，特殊稱呼不會出錯', () => { expect(readChain('離隊的\nconstructor\n+1', A, { 離隊的: ['px'] }).map(x => x.ids)).toEqual([[], [], []]); });
});

describe('名單', () => {
  const ro = () => POS.map((_, i) => ({ id: `r${i}`, pid: `p${i}`, name: `球員${i}`, no: '', pos: '', guest: false }) as Entry);
  test('連續點九次排滿並結束', () => {
    let r = ro(), spot: string | null = '投手';
    for (let i = 0; i < 9; i++) { const x = assign(r, r.find(e => !e.pos)!.id, spot!); r = x.roster; spot = x.next; }
    expect(spot).toBeNull(); expect(new Set(r.map(e => e.pos)).size).toBe(9);
  });
  test('互換、換下、取消', () => {
    let r = assign(assign(ro(), 'r0', '投手').roster, 'r1', '捕手').roster;
    r = assign(r, 'r1', '投手').roster; expect([r[0].pos, r[1].pos]).toEqual(['捕手', '投手']);
    r = assign(r, 'r2', '投手').roster; expect([r[1].pos, r[2].pos]).toEqual(['', '投手']);
    expect(assign(r, 'r2', '投手').roster[2].pos).toBe('');
  });
  test('不重複加入；調整棒次', () => {
    const a = P('p1', '小宇', '7'), r = addTo(addTo([], [entry(a), guest('學長')]), [entry(a), guest('學長'), guest('學長B')]);
    expect(r.map(x => x.name)).toEqual(['小宇', '學長', '學長B']); expect(move(r, r[2].id, 0).map(x => x.name)).toEqual(['學長B', '小宇', '學長']);
  });
  test('接下來與過去的比賽', () => {
    const G = (id: string, date: string, status: string) => ({ id, date, time: '10:00', status }) as Game;
    const { up, old } = split([G('a', '2027-01-09', 'draft'), G('b', '2027-01-02', 'set'), G('c', '2026-12-01', 'draft'), G('d', '2027-01-03', 'cancel')], '2026-12-24');
    expect(up.map(g => g.id)).toEqual(['b', 'a']); expect(old.map(g => g.id)).toEqual(['d', 'c']);
  });
});
