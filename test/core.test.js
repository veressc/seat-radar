const test = require('node:test');
const assert = require('node:assert/strict');
const Radar = require('../core.js');

const base = {
  id: 'editor', name: 'Редактор', owner: 'Мария', category: 'Дизайн',
  billing: 'seat', cycle: 'month', price: 417.29, seats: 5, used: 3,
  renewal: '2027-01-03', noticeDays: 7
};
const fixed = { ...base, billing: 'flat', cycle: 'year', price: 799.99, id: 'mail' };

test('Manual input normalizes localized prices, strings and empty fixed-plan seats', () => {
  assert.deepEqual(Radar.parseRow({
    ...base, price: '417,29', seats: '5', used: '3', owner: '  Мария ', noticeDays: '7'
  }), base);
  assert.deepEqual(Radar.parseRow({ ...fixed, seats: '', used: '' }), { ...fixed, seats: 0, used: 0 });
});

test('Invalid rows are rejected rather than silently coerced', () => {
  const invalid = [
    { name: ' ' }, { owner: 'x'.repeat(81) }, { category: 'A\nB' }, { id: 'id 1' },
    { billing: 'variable' }, { cycle: 'weekly' }, { price: -1 }, { price: 0.001 },
    { price: '2e3' }, { price: 1000001 }, { seats: 0, used: 0 }, { seats: 10001 },
    { seats: 5.5 }, { used: 6 }, { used: -1 }, { noticeDays: 366 }, { noticeDays: -1 },
    { renewal: '2027-02-29' }, { renewal: '2027-13-01' }, { renewal: '31.01.2027' }
  ];
  for (const patch of invalid) {
    assert.throws(() => Radar.parseRow({ ...base, ...patch }), JSON.stringify(patch));
  }
});

test('Stored inventories reject duplicate IDs and excessive row counts', () => {
  assert.throws(() => Radar.validateList([base, base]), /идентификатор/);
  assert.throws(() => Radar.validateList(Array(Radar.LIMIT + 1).fill(base)), /до 500/);
  assert.throws(() => Radar.validateList(null));
  assert.deepEqual(Radar.validateList([base, fixed]), [base, fixed]);
});

test('Totals use integer kopecks, with no free or flat seats counted as savings', () => {
  assert.equal(Radar.periodPrice(base), 208645);
  assert.equal(Radar.annualPrice(base), 2503740);
  assert.equal(Radar.monthlyPrice(Radar.annualPrice(fixed)), 6667);
  assert.equal(Radar.annualPrice(fixed), 79999);
  assert.equal(Radar.savings(fixed), 0);
  assert.deepEqual(Radar.summary([base, fixed, { ...base, id: 'free', price: 0 }]), {
    annual: 2583739, potential: 1001496, seats: 5, spare: 2
  });
  assert.deepEqual(Radar.summary([]), { annual: 0, potential: 0, seats: 0, spare: 0 });
});

test('Maximum supported monthly spend stays inside the safe integer range', () => {
  const max = Radar.parseRow({ ...base, price: 1000000, seats: 10000, used: 0 });
  const totals = Radar.summary(Array(Radar.LIMIT).fill(max));
  assert.equal(totals.annual, 6000000000000000);
  assert.ok(Number.isSafeInteger(totals.annual));
  assert.equal(totals.annual, totals.potential);
});

test('Simulations retain active seats and never mutate the original inventory', () => {
  const unused = { ...base, id: 'unused', used: 0 };
  const rows = [base, fixed, unused].map(item => Object.freeze({ ...item }));
  const plan = Radar.simulate(rows, new Map([['editor', 2], ['unused', 5]]));
  assert.deepEqual(plan, [{ ...base, seats: 3 }, fixed]);
  assert.deepEqual(rows, [base, fixed, unused]);
  assert.equal(Radar.summary(rows).annual - Radar.summary(plan).annual, Radar.summary(rows).potential);
  for (const change of [['editor', 3], ['editor', -1], ['editor', 0.5], ['mail', 1]]) {
    assert.throws(() => Radar.simulate(rows, new Map([change])));
  }
});

test('Calendar handles month-end, leap years, year boundaries and local midnight', () => {
  assert.equal(Radar.localDay(new Date(2027, 0, 1, 0, 1)), '2027-01-01');
  assert.equal(Radar.nextRenewal({ ...base, renewal: '2027-01-31' }), '2027-02-28');
  assert.equal(Radar.nextRenewal({ ...base, renewal: '2028-01-31' }), '2028-02-29');
  assert.equal(Radar.nextRenewal({ ...fixed, renewal: '2028-02-29' }), '2029-02-28');
  assert.equal(Radar.nextRenewal({ ...base, renewal: '2027-12-31' }), '2028-01-31');
  assert.equal(Radar.deadline(base), '2026-12-27');
  assert.equal(Radar.interval('2028-03-01', '2028-02-28'), -2);
});

test('Decision dates are sorted before payment dates, with the earliest renewal first on ties', () => {
  const later = { ...base, renewal: '2027-01-04', noticeDays: 8 };
  const sooner = { ...base, renewal: '2027-01-02', noticeDays: 0 };
  assert.deepEqual([sooner, later, base].sort(Radar.byDeadline), [base, later, sooner]);
});

test('Demo renewals follow the current day and are regenerated independently', () => {
  const demo = Radar.demo('2026-12-30');
  const tomorrow = Radar.demo('2026-12-31');
  assert.ok(demo.length > 0);
  assert.deepEqual(Radar.validateList(demo), demo);
  assert.equal(Radar.shift(demo[0].renewal, 1), tomorrow[0].renewal);
  assert.notEqual(demo[0], tomorrow[0]);
});
