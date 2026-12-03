/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';

import { accessCount, accessOf, canSee, pickChanges, togglePick } from './access';
import { flagsFor, hasFlags, localDayOf, parseTimestamp } from './attribution';
import { activeOn, clashingMarks, coverage, dayStatus, latestMonth, marksByDay, monthWeeks, nextStatus, summarize } from './attendance';
import { attendanceEarning, computeBalance, reversedIds, splitBalances } from './balance';
import { labourCash, projectSpend, summarizeExpenses, summarizeRange } from './expenses';
import { addDays, daysBetween, presetRange, formatDay, formatDayUr, weekday } from './dates';
import { formatRupees, parseRupees, toWhatsAppNumber } from './money';
import { displayLogin, formatPhone, loginPhone, memberPhone, phoneLoginEmail, phoneOfLoginEmail, signInEmail } from './phone';
import { makeRefCode } from './ref-code';

describe('money', () => {
  test('formats paisa as rupees with separators', () => {
    expect(formatRupees(500000)).toBe('5,000');
    expect(formatRupees(123456789)).toBe('1,234,567.89');
    expect(formatRupees(-120000)).toBe('1,200');
    expect(formatRupees(0)).toBe('0');
  });

  test('parses typed rupees into integer paisa', () => {
    expect(parseRupees('5000')).toBe(500000);
    expect(parseRupees('5,000')).toBe(500000);
    expect(parseRupees('1200.5')).toBe(120050);
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
    expect(parseRupees('12.345')).toBeNull();
  });

  test('normalizes Pakistani mobile numbers for WhatsApp', () => {
    expect(toWhatsAppNumber('0300-1234567')).toBe('923001234567');
    expect(toWhatsAppNumber('+92 300 1234567')).toBe('923001234567');
    expect(toWhatsAppNumber('12345')).toBeNull();
  });
});

describe('dates', () => {
  test('day arithmetic stays on calendar days', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2026-09-14', '2026-09-24')).toBe(10);
  });

  test('formats in Urdu with Latin digits', () => {
    expect(formatDayUr('2026-09-14')).toBe('14 ستمبر 2026');
  });

  test('formats in English when the app is in English', () => {
    expect(formatDay('2026-09-14', 'en')).toBe('14 September 2026');
    expect(formatDay('2026-09-14', 'ur')).toBe('14 ستمبر 2026');
    expect(weekday('2026-09-24', 'en')).toBe('Thursday');
    expect(weekday('2026-09-24', 'ur')).toBe('جمعرات');
  });
});

describe('balance', () => {
  const days = [
    { status: 'full', rate_applied_paisa: 120000, overtime_hours: 0 },
    { status: 'half', rate_applied_paisa: 120000, overtime_hours: 0 },
    { status: 'absent', rate_applied_paisa: 120000, overtime_hours: 0 },
    { status: 'overtime', rate_applied_paisa: 120000, overtime_hours: 2 },
  ];

  test('wages accrue from attendance at the rate applied that day', () => {
    // 1200 + 600 + 0 + (1200 + 2 × 150)
    expect(computeBalance(days, []).earned).toBe(330000);
  });

  test('advances and payments subtract; a bonus adds', () => {
    const entries = [
      { id: 'a', kind: 'advance', amount_paisa: 500000, reverses_id: null },
      { id: 'b', kind: 'payment', amount_paisa: 100000, reverses_id: null },
      { id: 'c', kind: 'bonus', amount_paisa: 20000, reverses_id: null },
    ];
    expect(computeBalance(days, entries).balance).toBe(330000 - 500000 - 100000 + 20000);
  });

  test('a correction cancels exactly the entry it reverses', () => {
    const entries = [
      { id: 'a', kind: 'advance', amount_paisa: 500000, reverses_id: null },
      { id: 'b', kind: 'correction', amount_paisa: 500000, reverses_id: 'a' },
    ];
    expect(computeBalance([], entries).balance).toBe(0);
    expect(reversedIds(entries).has('a')).toBe(true);
  });

  test('a project total keeps what we owe and what we are owed apart', () => {
    expect(splitBalances([500000, -200000, 0, 100000, -50000])).toEqual({ owed: 600000, recoverable: 250000 });
    expect(splitBalances([])).toEqual({ owed: 0, recoverable: 0 });
  });
});

describe('attendance', () => {
  test('a half day pays half the daily wage and an absent day pays nothing', () => {
    expect(attendanceEarning({ status: 'full', rate_applied_paisa: 150000, overtime_hours: 0 })).toBe(150000);
    expect(attendanceEarning({ status: 'half', rate_applied_paisa: 150000, overtime_hours: 0 })).toBe(75000);
    expect(attendanceEarning({ status: 'absent', rate_applied_paisa: 150000, overtime_hours: 0 })).toBe(0);
  });

  test('tapping cycles full → half → absent → full', () => {
    expect(nextStatus('full')).toBe('half');
    expect(nextStatus('half')).toBe('absent');
    expect(nextStatus('absent')).toBe('full');
  });

  test('a worker is only expected on days he was assigned', () => {
    const a = { started_on: '2026-09-10', ended_on: '2026-09-20' };
    expect(activeOn(a, '2026-09-09')).toBe(false);
    expect(activeOn(a, '2026-09-10')).toBe(true);
    expect(activeOn(a, '2026-09-20')).toBe(true);
    expect(activeOn(a, '2026-09-21')).toBe(false);
    expect(activeOn({ started_on: '2026-09-10', ended_on: null }, '2027-01-01')).toBe(true);
  });

  test('coverage says whether a day is fully marked', () => {
    expect(coverage(0, 0)).toBe('none');
    expect(coverage(5, 0)).toBe('missing');
    expect(coverage(5, 3)).toBe('partial');
    expect(coverage(5, 5)).toBe('complete');
  });

  test('summary counts overtime as a full day', () => {
    expect(summarize([{ status: 'full' }, { status: 'overtime' }, { status: 'half' }, { status: 'absent' }])).toEqual({
      full: 2,
      half: 1,
      absent: 1,
    });
  });

  test('month grid starts on Monday and pads to whole weeks', () => {
    // 1 September 2026 is a Tuesday.
    const weeks = monthWeeks(2026, 9);
    expect(weeks[0]).toEqual([null, '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06']);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean).length).toBe(30);
  });
});

test('ref codes look like R-YYYY-XXXXXX', () => {
  expect(makeRefCode(2026, new Uint8Array([0, 1, 2, 3, 4, 31]))).toBe('R-2026-23456Z');
  expect(makeRefCode(2026, new Uint8Array(6))).toMatch(/^R-2026-[2-9A-Z]{6}$/);
});

describe('project expenses', () => {
  const row = (id: string, amount: number, date: string, category = 'diesel', reverses: string | null = null) => ({
    id,
    kind: reverses ? 'correction' : 'expense',
    amount_paisa: amount,
    reverses_id: reverses,
    date,
    category_id: category,
  });

  test('sums today, this month and all time by category', () => {
    const s = summarizeExpenses(
      [row('a', 50000, '2026-10-13'), row('b', 20000, '2026-10-02', 'chai'), row('c', 10000, '2026-09-30')],
      '2026-10-13',
    );
    expect(s.today).toBe(50000);
    expect(s.month).toBe(70000);
    expect(s.total).toBe(80000);
    expect(s.byCategory.get('diesel')).toBe(60000);
    expect(s.byCategory.get('chai')).toBe(20000);
  });

  test('a cancelled expense and its correction both drop out', () => {
    const s = summarizeExpenses([row('a', 50000, '2026-10-01'), row('x', 50000, '2026-10-13', 'diesel', 'a')], '2026-10-13');
    expect(s.total).toBe(0);
    expect(s.today).toBe(0);
    expect(s.byCategory.size).toBe(0);
  });
});

describe('expense date filter', () => {
  const row = (id: string, amount: number, date: string, reverses: string | null = null) => ({
    id,
    kind: reverses ? 'correction' : 'expense',
    amount_paisa: amount,
    reverses_id: reverses,
    date,
    category_id: 'diesel',
  });

  test('counts only expenses dated inside the range, ends included', () => {
    const rows = [row('a', 100, '2026-10-01'), row('b', 200, '2026-10-05'), row('c', 400, '2026-10-06')];
    expect(summarizeRange(rows, { from: '2026-10-01', to: '2026-10-05' }).total).toBe(300);
  });

  test('a cancelled expense drops out even if the correction is dated outside the range', () => {
    const rows = [row('a', 100, '2026-09-20'), row('x', 100, '2026-10-02', 'a')];
    expect(summarizeRange(rows, { from: '2026-09-01', to: '2026-09-30' }).total).toBe(0);
  });

  test('presets', () => {
    // 2026-10-14 is a Wednesday.
    expect(presetRange('week', '2026-10-14')).toEqual({ from: '2026-10-12', to: '2026-10-14' });
    expect(presetRange('month', '2026-10-14')).toEqual({ from: '2026-10-01', to: '2026-10-14' });
    expect(presetRange('lastMonth', '2026-10-14')).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(presetRange('lastMonth', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
});

describe('project spending', () => {
  const site = (id: string, amount: number, date: string) => ({
    id,
    kind: 'expense',
    amount_paisa: amount,
    reverses_id: null,
    date,
    category_id: 'diesel',
  });
  const led = (id: string, kind: string, amount: number, date: string, reverses: string | null = null) => ({
    id,
    kind,
    amount_paisa: amount,
    reverses_id: reverses,
    date,
  });
  const october = { from: '2026-10-01', to: '2026-10-31' };

  test('adds cash paid to workers to site expenses', () => {
    const s = projectSpend(
      [site('e1', 50000, '2026-10-02')],
      [led('a', 'advance', 300000, '2026-10-03'), led('p', 'payment', 200000, '2026-10-05')],
      october,
    );
    expect(s.labour).toBe(500000);
    expect(s.site).toBe(50000);
    expect(s.total).toBe(550000);
  });

  test('bonuses, deductions and cancelled advances are not spending', () => {
    const s = projectSpend(
      [],
      [
        led('a', 'advance', 300000, '2026-10-03'),
        led('x', 'correction', 300000, '2026-10-04', 'a'),
        led('b', 'bonus', 100000, '2026-10-04'),
        led('d', 'deduction', 50000, '2026-10-04'),
        led('p', 'payment', 200000, '2026-09-30'),
      ],
      october,
    );
    expect(s.labour).toBe(0);
  });
});

describe('attribution', () => {
  test('reads server and phone timestamps', () => {
    expect(parseTimestamp('2026-10-17 19:07:00+00')?.toISOString()).toBe('2026-10-17T19:07:00.000Z');
    expect(parseTimestamp('2026-10-17T19:07:00.000Z')?.toISOString()).toBe('2026-10-17T19:07:00.000Z');
    expect(parseTimestamp('nonsense')).toBeNull();
    expect(localDayOf('nonsense-ish')).toBe('nonsense-i');
  });

  test('flags backdated entries, late uploads and a fast phone clock', () => {
    // Entered on the day, uploaded a minute later: nothing to see.
    const ok = flagsFor('2026-10-20', '2026-10-20T07:00:00.000Z', '2026-10-20 07:01:00+00');
    expect(hasFlags(ok)).toBe(false);
    // Two days late is still normal for a munshi who syncs every other day.
    expect(flagsFor('2026-10-18', '2026-10-20T07:00:00.000Z', '2026-10-20 07:01:00+00').backdatedDays).toBeNull();
    expect(flagsFor('2026-10-15', '2026-10-20T07:00:00.000Z', '2026-10-20 07:01:00+00').backdatedDays).toBe(5);
    // Made on the phone at 7:00, reached the server 20 hours later.
    expect(flagsFor('2026-10-20', '2026-10-20T07:00:00.000Z', '2026-10-21 03:00:00+00').uploadedLateHours).toBe(20);
    // The phone says an hour after the server received it.
    expect(flagsFor('2026-10-20', '2026-10-20T08:00:00.000Z', '2026-10-20 07:00:00+00').clockAhead).toBe(true);
  });

});

describe('one day per worker across projects', () => {
  const at = (status: string) => ({ status });
  test('blocks a second full day, allows half and half', () => {
    expect(clashingMarks('full', [at('full')])).toHaveLength(1);
    expect(clashingMarks('half', [at('full')])).toHaveLength(1);
    expect(clashingMarks('full', [at('half')])).toHaveLength(1);
    expect(clashingMarks('half', [at('half')])).toHaveLength(0);
    expect(clashingMarks('half', [at('half'), at('half')])).toHaveLength(2);
  });
  test('absent never clashes', () => {
    expect(clashingMarks('absent', [at('full')])).toHaveLength(0);
    expect(clashingMarks('full', [at('absent')])).toHaveLength(0);
    expect(clashingMarks('full', [])).toHaveLength(0);
  });
});

describe('repayment (واپسی)', () => {
  const e = (id: string, kind: string, amount: number, reverses: string | null = null, date = '2026-10-10') => ({
    id,
    kind,
    amount_paisa: amount,
    reverses_id: reverses,
    date,
  });
  test('lowers what the worker owes', () => {
    // 50,000 advance, 40,000 back: he owes 10,000.
    expect(computeBalance([], [e('a', 'advance', 5000000), e('r', 'repayment', 4000000)]).balance).toBe(-1000000);
  });
  test('a correction cancels a repayment like any other entry', () => {
    const entries = [e('a', 'advance', 5000000), e('r', 'repayment', 4000000), e('c', 'correction', 4000000, 'r')];
    expect(computeBalance([], entries).balance).toBe(-5000000);
  });
  test('comes off the cash paid to workers', () => {
    const all = { from: '0000-01-01', to: '9999-12-31' };
    expect(labourCash(e('r', 'repayment', 100))).toBe(-100);
    expect(projectSpend([], [e('a', 'advance', 5000000), e('r', 'repayment', 4000000)], all).labour).toBe(1000000);
    // A cancelled repayment isn't cash back.
    expect(
      projectSpend([], [e('a', 'advance', 5000000), e('r', 'repayment', 4000000), e('c', 'correction', 4000000, 'r')], all).labour,
    ).toBe(5000000);
  });
});

describe('munshi project access', () => {
  const picks = [
    { membership_id: 'm1', project_id: 'p489' },
    { membership_id: 'm2', project_id: 'p544' },
  ];

  test('owners see every project, whatever is stored', () => {
    const a = accessOf({ id: 'o', role: 'owner', all_projects: false }, picks);
    expect(a.all).toBe(true);
    expect(canSee(a, 'anything')).toBe(true);
  });

  test('a munshi sees only his own picks', () => {
    const a = accessOf({ id: 'm1', role: 'munshi', all_projects: false }, picks);
    expect(a).toEqual({ all: false, ids: ['p489'] });
    expect(canSee(a, 'p489')).toBe(true);
    expect(canSee(a, 'p544')).toBe(false);
  });

  test('all projects covers new ones; null (older rows) means off', () => {
    expect(canSee(accessOf({ id: 'm1', role: 'munshi', all_projects: true }, picks), 'new')).toBe(true);
    expect(accessOf({ id: 'm3', role: 'munshi', all_projects: null }, picks)).toEqual({ all: false, ids: [] });
  });

  test('only the difference is written', () => {
    expect(pickChanges(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] });
    expect(pickChanges(['a'], ['a'])).toEqual({ add: [], remove: [] });
    expect(pickChanges([], ['a', 'a'])).toEqual({ add: ['a'], remove: [] });
  });

  test('toggle adds then removes', () => {
    expect(togglePick(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePick(['a', 'b'], 'a')).toEqual(['b']);
  });

  test('the count ignores picks of projects that no longer exist', () => {
    expect(accessCount({ all: false, ids: ['a', 'gone'] }, ['a', 'b'])).toBe(1);
    expect(accessCount({ all: false, ids: [] }, ['a'])).toBe(0);
    expect(accessCount({ all: true, ids: [] }, ['a'])).toBe('all');
  });
});

describe('worker attendance calendar', () => {
  test('overtime counts as a full day, unknown statuses count as nothing', () => {
    expect(dayStatus('overtime')).toBe('full');
    expect(dayStatus('half')).toBe('half');
    expect(dayStatus('absent')).toBe('absent');
    expect(dayStatus('leave')).toBeNull();
  });

  test('marks group by date; half a day on two projects keeps both', () => {
    const days = marksByDay([
      { date: '2026-11-02', status: 'full', p: '489' },
      { date: '2026-11-03', status: 'half', p: '489' },
      { date: '2026-11-03', status: 'half', p: '544' },
    ]);
    expect(days.get('2026-11-02')?.map((m) => m.p)).toEqual(['489']);
    expect(days.get('2026-11-03')?.map((m) => m.p)).toEqual(['489', '544']);
    expect(days.has('2026-11-04')).toBe(false);
  });

  test('the calendar opens on the newest month with a mark', () => {
    expect(latestMonth([{ date: '2026-09-30' }, { date: '2026-11-01' }, { date: '2026-10-15' }])).toBe('2026-11');
    expect(latestMonth([])).toBeNull();
  });
});

describe('phone login', () => {
  test('any usual spelling of a number is one login', () => {
    for (const n of ['03001234567', '0300-1234567', '+92 300 1234567', '923001234567', '3001234567']) {
      expect(loginPhone(n)).toBe('923001234567');
    }
    expect(loginPhone('+971 50 123 4567')).toBe('971501234567');
    expect(loginPhone('00971501234567')).toBe('971501234567');
    expect(loginPhone('12345')).toBeNull();
    expect(loginPhone('971501234567')).toBeNull(); // a foreign number needs its + or 00
    expect(loginPhone('')).toBeNull();
  });

  test('sign-in takes a number or an email', () => {
    expect(signInEmail(' 0300 1234567 ')).toBe('923001234567@phone.roznamcha.app');
    expect(signInEmail('Admin@YopMail.com ')).toBe('admin@yopmail.com');
    expect(signInEmail('123')).toBeNull();
    expect(phoneLoginEmail('0300-1234567')).toBe('923001234567@phone.roznamcha.app');
  });

  test('a phone login shows as the number, a real email as itself', () => {
    expect(phoneOfLoginEmail('923001234567@phone.roznamcha.app')).toBe('923001234567');
    expect(phoneOfLoginEmail('admin@yopmail.com')).toBeNull();
    expect(displayLogin('923001234567@phone.roznamcha.app')).toBe('03001234567');
    expect(formatPhone('+923001234567')).toBe('03001234567');
    expect(memberPhone('+92 300 1234567')).toBe('03001234567');
    expect(memberPhone('+971 50 123 4567')).toBe('+971501234567');
    expect(memberPhone('123')).toBeNull();
    expect(displayLogin('admin@yopmail.com')).toBe('admin@yopmail.com');
    expect(displayLogin(null)).toBeNull();
    expect(formatPhone('971501234567')).toBe('+971501234567');
  });
});
