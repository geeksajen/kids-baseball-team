import { toM } from './games';
import type { Game } from './model';

/* 加入手機行事曆。只放比賽資訊，不放任何球員的名字 */
/** 台灣時間換成行事曆用的 UTC，不受手機時區影響 */
const utc = (date: string, min: number) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, -8, min)).toISOString().replace(/[-:]|\.\d+/g, ''); };
export const calInfo = (g: Game, team: string, link: string) => ({
  title: `${team} 對 ${g.opp}`, place: g.venue, from: utc(g.date, toM(g.meet || g.time)), to: utc(g.date, toM(g.time) + g.mins),
  text: [g.meet ? `${g.meet} 集合，${g.time} 開打` : `${g.time} 開打`, g.note && `備註：${g.note}`, link].filter(Boolean).join('\n'),
});
type Info = ReturnType<typeof calInfo>;
export const googleUrl = (c: Info) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: c.title, dates: `${c.from}/${c.to}`, location: c.place, details: c.text })}`;
const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** 規格限制一行 75 bytes，中文一個字 3 bytes，所以每 24 個字換行 */
const fold = (l: string) => (l.match(/.{1,24}/gu) ?? ['']).join('\r\n ');
export const icsOf = (c: Info, uid: string, now = new Date()) => {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), bell = (t: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(c.title)}`, `TRIGGER:${t}`, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//kids-baseball-team//ZH', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${uid}@kids-baseball-team`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.floor(now.getTime() / 6e4) % 1e8}`, `DTSTART:${c.from}`, `DTEND:${c.to}`, `SUMMARY:${esc(c.title)}`, `LOCATION:${esc(c.place)}`, `DESCRIPTION:${esc(c.text)}`, ...bell('-P1D'), ...bell('-PT2H'), 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
};
