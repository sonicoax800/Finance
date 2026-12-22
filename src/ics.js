// Calendar file (.ics) of scheduled payments, with a reminder the day before at 9am.
import { accountById, fmt, currencyOf } from './ledger.js';

const RR = { weekly: 'FREQ=WEEKLY', fortnightly: 'FREQ=WEEKLY;INTERVAL=2', fourweekly: 'FREQ=WEEKLY;INTERVAL=4', monthly: 'FREQ=MONTHLY', quarterly: 'FREQ=MONTHLY;INTERVAL=3', sixmonthly: 'FREQ=MONTHLY;INTERVAL=6', yearly: 'FREQ=YEARLY' };
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const d8 = (iso) => iso.replace(/-/g, '');
const fold = (line) => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };

export function buildICS(L, { name = "Mark's Finance", now = new Date() } = {}) {
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MarksFinance//Scheduled payments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)} payments`];
  let n = 0;
  for (const s of L.schedules) {
    if (!s.next || s.done) continue;
    const t = s.template;
    const from = accountById(L, t.account)?.name || '';
    const to = t.to ? accountById(L, t.to)?.name || '' : '';
    const amt = t.calc ? 'interest' : fmt(Math.abs(t.amount), currencyOf(L, t.account));
    const what = t.to ? `Transfer ${amt} to ${to}` : `${t.amount < 0 ? 'Pay' : 'Receive'} ${amt}${t.payee ? (t.amount < 0 ? ' to ' : ' from ') + t.payee : ''}`;
    let rule = RR[s.freq];
    if (/MONTHLY/.test(rule) && s.anchor >= 29) rule += ';BYMONTHDAY=-1';
    if (s.remaining != null) rule += `;COUNT=${s.remaining}`;
    else if (s.end) rule += `;UNTIL=${d8(s.end)}`;
    const next = new Date(Date.parse(s.next) + 86400000).toISOString().slice(0, 10);
    out.push('BEGIN:VEVENT', `UID:${s.id}@marks-finance`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(s.next)}`, `DTEND;VALUE=DATE:${d8(next)}`,
      `RRULE:${rule}`, fold(`SUMMARY:${esc(what)}`), fold(`DESCRIPTION:${esc(`${from}${t.memo ? ' · ' + t.memo : ''}${s.auto ? ' · entered automatically' : ''}`)}`), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(what)}`), 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
    n++;
  }
  out.push('END:VCALENDAR');
  return { text: out.join('\r\n') + '\r\n', count: n };
}
