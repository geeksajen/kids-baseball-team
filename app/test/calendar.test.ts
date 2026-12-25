import { expect, test } from 'vitest';
import { calInfo, googleUrl, icsOf } from '../src/calendar';
import type { Game } from '../src/model';

const g = (x: object = {}) => ({ date: '2027-01-01', time: '08:00', meet: '07:15', mins: 90, opp: '藍鯨隊', venue: '甲球場, A 場', note: '帶水壺；穿白色球衣', roster: [{ name: '王小宇' }], ...x }) as unknown as Game, L = 'https://example.com/yh/#game-1';
test('從集合時間開始，用台灣時間換算，跨日和跨年也對', () => { const c = calInfo(g(), '範例隊', L); expect(c).toMatchObject({ title: '範例隊 對 藍鯨隊', from: '20261231T231500Z', to: '20270101T013000Z' }); expect(calInfo(g({ meet: '' }), 'x', L).from).toBe('20270101T000000Z'); expect(calInfo(g({ time: '23:30', meet: '' }), 'x', L).to).toBe('20270101T170000Z'); });
test('Google 日曆連結', () => { const u = new URL(googleUrl(calInfo(g(), '範例隊', L))).searchParams; expect([u.get('text'), u.get('dates'), u.get('location')]).toEqual(['範例隊 對 藍鯨隊', '20261231T231500Z/20270101T013000Z', '甲球場, A 場']); expect(u.get('details')).toContain(L); });
test('行事曆檔：跳脫符號、每行不超過 75 bytes、有兩次提醒、沒有球員名字', () => {
  const t = icsOf(calInfo(g({ note: '很長的備註'.repeat(20) }), '範例隊', L), 'g1'), flat = t.replace(/\r\n /g, ''); expect(t.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75)).toBe(true);
  expect(flat).toContain('LOCATION:甲球場\\, A 場\r\n'); expect(flat).toContain('DESCRIPTION:07:15 集合，08:00 開打\\n備註：'); expect(flat).toContain('UID:g1@'); expect(flat.match(/BEGIN:VALARM/g)).toHaveLength(2); expect(flat).not.toContain('王小宇');
});
