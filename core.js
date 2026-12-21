// All monetary results are integer kopecks until the final display step.
(function (root) {
  'use strict';
  const LIMIT = 500;
  const DAY = 86400000;
  const fail = message => { throw new Error(message); };
  const iso = date => date.toISOString().slice(0, 10);
  const localDay = (date = new Date()) => iso(new Date(date - date.getTimezoneOffset() * 60000));
  const shift = (day, offset) => iso(new Date(Date.parse(day) + offset * DAY));
  const interval = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY;

  function nextRenewal(item) {
    const date = new Date(item.renewal);
    const previousDay = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() + (item.cycle === 'month' ? 1 : 12), 1);
    const end = new Date(date);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(previousDay, end.getUTCDate()));
    return iso(date);
  }

  function field(raw, label) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
      fail('«' + label + '» должно содержать от 1 до 80 символов в одну строку.');
    }
    return value;
  }
  function count(raw, label, min, max) {
    const value = String(raw).trim();
    if (!/^\d+$/.test(value) || +value < min || +value > max) {
      fail('«' + label + '» должно быть целым числом от ' + min + ' до ' + max + '.');
    }
    return +value;
  }
  function parseRow(raw) {
    const name = field(raw.name, 'Сервис');
    const category = field(raw.category, 'Категория');
    const owner = field(raw.owner, 'Ответственный');
    const { cycle, billing, renewal } = raw;
    if (!['seat', 'flat'].includes(billing)) fail('Выберите тариф за место или фиксированный.');
    if (!['month', 'year'].includes(cycle)) fail('Выберите период оплаты, месяц или год.');
    const amount = String(raw.price).trim().replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || +amount > 1000000) {
      fail('Укажите цену от 0 до 1 000 000 ₽ с точностью до копейки.');
    }
    const optional = input => billing === 'flat' && (input == null || input === '') ? 0 : input;
    const seats = count(optional(raw.seats), 'Места', billing === 'seat' ? 1 : 0, 10000);
    const used = count(optional(raw.used), 'Используется', 0, seats);
    const noticeDays = count(raw.noticeDays, 'Дней на отказ', 0, 365);
    if (typeof renewal !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(renewal) ||
        renewal < '2000-01-01' || renewal > '2199-12-31' ||
        !Number.isFinite(Date.parse(renewal)) || iso(new Date(renewal)) !== renewal) {
      fail('Проверьте дату продления. Допустимы годы с 2000 по 2199.');
    }
    const id = raw.id || (root.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) fail('Неизвестный идентификатор.');
    return { id, name, category, owner, billing, cycle, price: +amount, seats, used, renewal, noticeDays };
  }

  function validateList(input) {
    if (!Array.isArray(input) || input.length > LIMIT) fail('В одном пространстве доступно до 500 сервисов.');
    const rows = input.map(parseRow);
    if (new Set(rows.map(item => item.id)).size !== rows.length) fail('Повторяется идентификатор сервиса.');
    return rows;
  }

  const periodPrice = row => Math.round(row.price * 100) * (row.billing === 'seat' ? row.seats : 1);
  const annualPrice = row => periodPrice(row) * (row.cycle === 'month' ? 12 : 1);
  const monthlyPrice = annual => Math.round(annual / 12);
  const spare = row => row.billing === 'seat' && row.price > 0 ? row.seats - row.used : 0;
  const savings = row => annualPrice({ ...row, seats: spare(row) }) * (row.billing === 'seat' ? 1 : 0);
  const deadline = row => shift(row.renewal, -row.noticeDays);
  const byDeadline = (a, b) => deadline(a).localeCompare(deadline(b)) || a.renewal.localeCompare(b.renewal);
  function summary(rows) {
    const result = { annual: 0, potential: 0, seats: 0, spare: 0 };
    for (const row of rows) {
      result.annual += annualPrice(row);
      result.potential += savings(row);
      if (row.billing === 'seat' && row.price > 0) {
        result.seats += row.seats;
        result.spare += spare(row);
      }
    }
    return result;
  }
  // All seats removed means the planned subscription is cancelled.
  function simulate(rows, reductions) {
    return rows.map(row => {
      const drop = count(reductions.get(row.id) ?? 0, 'Убрать мест', 0, spare(row));
      return { ...row, seats: row.seats - drop };
    }).filter(row => row.billing === 'flat' || row.seats > 0);
  }
  function demo(today) {
    const entries = [
      ['Figma', 'Дизайн', 'Алина Соколова', 'seat', 'month', 1800, 14, 10, 4, 2],
      ['Яндекс 360', 'Офис', 'Марк Климов', 'seat', 'year', 4800, 32, 29, 33, 14],
      ['Claude', 'ИИ', 'Вера Лебедева', 'seat', 'month', 3000, 8, 6, 12, 5],
      ['Notion', 'База знаний', 'Марк Климов', 'seat', 'month', 1200, 22, 19, 21, 0],
      ['Linear', 'Разработка', 'Игорь Белов', 'seat', 'year', 9000, 12, 12, 84, 14],
      ['Zoom', 'Связь', 'Вера Лебедева', 'flat', 'month', 3500, 0, 0, 9, 0],
      ['Контур.Диадок', 'Документы', 'Анна Орлова', 'flat', 'year', 24000, 0, 0, 47, 7],
      ['Miro', 'Дизайн', 'Алина Соколова', 'seat', 'month', 900, 6, 4, 25, 2]
    ];
    return entries.map(([name, category, owner, billing, cycle, price, seats, used, offset, noticeDays], i) =>
      parseRow({ id: 'demo-' + i, name, category, owner, billing, cycle, price, seats, used, renewal: shift(today, offset), noticeDays }));
  }
  const api = { LIMIT, localDay, shift, interval, nextRenewal, parseRow, validateList, periodPrice,
    annualPrice, monthlyPrice, spare, savings, deadline, byDeadline, summary, simulate, demo };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Radar = api;
})(globalThis);
