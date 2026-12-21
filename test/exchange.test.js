const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { LIMIT } = require('../core.js');
const { toCSV, fromCSV, toCalendar } = require('../exchange.js');

const row = {
  id: 'alpha', name: 'План; "Дела", 2', category: 'Дизайн', owner: 'Юлия',
  billing: 'seat', cycle: 'year', price: 493.01, seats: 8, used: 6,
  renewal: '2027-01-03', noticeDays: 4
};
const header = 'name,category,owner,billing,cycle,price,seats,used,renewal,noticeDays';
const valid = 'А,ИИ,Анна,flat,month,100,,,28.02.2027,0';

test('CSV round trip keeps Cyrillic, decimals, quotes and delimiters, and creates a fresh ID', () => {
  const csv = toCSV([row]);
  assert.ok(csv.startsWith('\uFEFFСервис;Категория;Ответственный;'));
  assert.ok(csv.includes('"493,01"'));
  const [copy] = fromCSV(csv);
  assert.ok(copy.id);
  assert.notEqual(copy.id, row.id);
  assert.deepEqual(copy, { ...row, id: copy.id });
});

test('Example file loads with two per-seat products and one fixed-price product', () => {
  const example = fs.readFileSync(path.join(__dirname, '../example.csv'), 'utf8');
  const rows = fromCSV(example);
  assert.deepEqual(rows.map(r => [r.billing, r.price]), [['seat', 1490], ['seat', 11990.5], ['flat', 4900]]);
  assert.equal(new Set(rows.map(r => r.id)).size, 3);
});

test('Formula-like names are prefixed once on export and restored on import', () => {
  for (const name of ['=1+1', '+42', '-1', '@test', "'=1", '＝1+1']) {
    const csv = toCSV([{ ...row, name }]);
    assert.ok(csv.includes("\r\n'" + name + ';'));
    assert.equal(fromCSV(csv)[0].name, name);
  }
});

test('CSV accepts English headers, tabs, local dates and empty flat-rate seat counts', () => {
  for (const separator of [',', '\t']) {
    const [item] = fromCSV([header, valid].join('\n').replaceAll(',', separator));
    assert.equal(item.renewal, '2027-02-28');
    assert.equal(item.seats, 0);
    assert.equal(item.used, 0);
    assert.equal(item.cycle, 'month');
  }
});

test('CSV accepts reordered columns and refuses files beyond the workspace limit', () => {
  const reversed = [header, valid].map(line => line.split(',').reverse().join(',')).join('\r\n');
  assert.equal(fromCSV(reversed)[0].owner, 'Анна');
  assert.throws(() => fromCSV(header + ('\n' + valid).repeat(LIMIT + 1)), /не более/);
});

test('Classic scripts expose the same functions without require or a web server', () => {
  const page = vm.createContext({ TextEncoder });
  for (const script of ['core.js', 'exchange.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', script), 'utf8'), page);
  }
  const rows = page.Exchange.fromCSV(toCSV([row]));
  assert.equal(rows[0].name, row.name);
  assert.match(page.Exchange.toCalendar(rows, '2026-12-30'), /BEGIN:VEVENT/);
});

test('CSV errors report the physical start line and never return a partial result', () => {
  const prefix = header + '\r\n' + valid + '\r\n';
  for (const bad of [valid.replace('100', '100.005'), valid.replace('28.', '29.'),
    valid.replace('flat', 'other'), valid.replace('month', ''), 'x,y', '"open', '"end"x', 'bad"']) {
    assert.throws(() => fromCSV(prefix + bad), /строке 3/);
  }
  assert.throws(() => fromCSV(prefix + '"a\nb",bad'), /строке 3/);
  assert.throws(() => fromCSV(header + ',Сервис'), /Повторяются/);
  assert.throws(() => fromCSV(header.replace('owner,', '')), /Ответственный/);
  assert.throws(() => fromCSV(header + ',id'), /Неизвестный/);
  assert.throws(() => fromCSV(header), /нет подписок/);
  assert.throws(() => fromCSV(''));
});

test('iCalendar uses all-day deadline across year boundary and a one-day alarm', () => {
  const ics = toCalendar([row], '2026-12-30', new Date('2026-12-30T06:00:00+03:00'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTAMP:20261230T030000Z\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20261231\r\n'));
  assert.ok(ics.includes('TRIGGER:-P1D\r\n'));
  assert.ok(ics.includes('UID:alpha-20270103@seat-radar.local\r\n'));
});

test('iCalendar keeps upcoming renewals with missed deadlines and skips past renewals', () => {
  const past = { ...row, id: 'past', renewal: '2026-12-31' };
  const today = { ...row, id: 'today', noticeDays: 0, renewal: '2027-01-01' };
  const ics = toCalendar([row, past, today], '2027-01-01');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270103'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270101'));
  assert.ok(!ics.includes('UID:past'));
});

test('Calendar escapes text, folds whole UTF-8 characters and resists extra properties', () => {
  const name = '😄Пример'.repeat(6) + ', xy; z\\a\r\nATTENDEE:abc';
  const ics = toCalendar([{ ...row, name }], '2026-12-24');
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  assert.equal(Buffer.from(ics).toString('utf8'), ics);
  assert.ok(!ics.includes('\nATTENDEE'));
  assert.ok(ics.replace(/\r\n /g, '').includes('😄Пример'.repeat(6) + '\\, xy\\; z\\\\a\\nATTENDEE:abc'));
});
