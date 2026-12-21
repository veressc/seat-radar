// File exchange stays local. Use the same validation for CSV and manual edits.
(function (Radar) {
  'use strict';

  const columns = {
    name: 'Сервис',
    category: 'Категория',
    owner: 'Ответственный',
    billing: 'Тариф',
    cycle: 'Период',
    price: 'Цена',
    seats: 'Места',
    used: 'Используется',
    renewal: 'Продление',
    noticeDays: 'Дней на отказ'
  };
  const keys = Object.keys(columns);
  const labels = { seat: 'за место', flat: 'фиксированный', month: 'месяц', year: 'год' };
  const textFields = ['name', 'category', 'owner'];
  const unsafeStart = /^\s*[=+\-@'＝＋－＠\t\r\n]/u;

  function csvField(value) {
    const text = String(value ?? '');
    // Double initial apostrophes too, so genuine ones survive a round trip.
    const safe = unsafeStart.test(text) ? "'" + text : text;
    return /[;",\r\n\t]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  }

  function toCSV(rows) {
    const lines = [Object.values(columns).join(';')];
    for (const row of rows) {
      const localized = {
        ...row,
        billing: labels[row.billing],
        cycle: labels[row.cycle],
        price: row.price.toFixed(2).replace('.', ',')
      };
      lines.push(keys.map(key => csvField(localized[key])).join(';'));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function* records(text, delimiter) {
    let line = 1, start = 1, cells = [], value = '', quoted = false, closed = false;
    for (let i = 0; i <= text.length; i++) {
      let c = text[i];
      if (c === '\r') {
        if (text[i + 1] === '\n') i++;
        c = '\n';
      }
      if (c === '\n') line++;
      if (quoted) {
        if (c === undefined) throw new Error('В строке ' + start + ' не закрыты кавычки.');
        if (c !== '"') value += c;
        else if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === delimiter || c === '\n' || c === undefined) {
        cells.push(value.trim());
        value = '';
        closed = false;
        if (c !== delimiter) {
          if (cells.length > 1 || cells[0]) yield { line: start, cells };
          cells = [];
          start = line;
        }
      } else if (closed) {
        if (!/\s/.test(c)) throw new Error('В строке ' + start + ' лишний текст после кавычек.');
      } else if (c === '"') {
        if (value) throw new Error('В строке ' + start + ' неожиданная кавычка.');
        quoted = true;
      } else value += c;
    }
  }

  function fromCSV(input) {
    const text = input.replace(/^\uFEFF/, '');
    if (text.includes('\uFFFD') || text.includes('\0')) {
      throw new Error('Проверьте кодировку и сохраните CSV в UTF-8.');
    }
    // None of the accepted column names contain delimiters.
    const separator = text.trimStart().split(/[\r\n]/, 1)[0].match(/[;,\t]/)?.[0];
    if (!separator) throw new Error('Нужен CSV с заголовками. Разделяйте поля точкой с запятой, запятой или табуляцией.');
    const data = records(text, separator);
    const header = data.next().value;
    const order = header.cells.map(cell => {
      const hint = cell.toLowerCase();
      const key = keys.find(k => [k.toLowerCase(), columns[k].toLowerCase()].includes(hint));
      if (!key) throw new Error('Неизвестный столбец «' + cell.slice(0, 60) + '». Сверьте с образцом.');
      return key;
    });
    if (new Set(order).size !== order.length) throw new Error('Повторяются заголовки столбцов.');
    const missing = keys.filter(k => !order.includes(k));
    if (missing.length) throw new Error('Добавьте столбцы «' + missing.map(k => columns[k]).join('», «') + '».');

    const rows = [];
    for (const { line, cells } of data) {
      try {
        if (cells.length !== order.length) throw new Error('Проверьте количество полей и разделители.');
        const row = Object.fromEntries(order.map((key, index) => [key, cells[index]]));
        for (const key of textFields) {
          if (row[key].startsWith("'") && unsafeStart.test(row[key].slice(1))) row[key] = row[key].slice(1);
        }
        const billing = row.billing.toLowerCase(), cycle = row.cycle.toLowerCase();
        row.billing = ['seat', 'flat'].find(k => billing === k || labels[k] === billing);
        row.cycle = ['month', 'year'].find(k => cycle === k || labels[k] === cycle);
        row.renewal = row.renewal.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
        if (rows.length >= Radar.LIMIT) throw new Error('Допустимо не более ' + Radar.LIMIT + ' подписок за раз.');
        rows.push(Radar.parseRow(row));
      } catch (error) {
        throw new Error('Ошибка в строке ' + line + '. ' + error.message);
      }
    }
    if (!rows.length) throw new Error('Под заголовками CSV нет подписок.');
    return rows;
  }

  // RFC 5545 counts bytes, not JS code units. The continuation space counts too.
  const encoder = new TextEncoder();
  function fold(line) {
    if (encoder.encode(line).length <= 75) return line;
    let result = '', bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) { result += '\r\n '; bytes = 1; }
      result += char;
      bytes += size;
    }
    return result;
  }

  function escapeText(text) {
    return text.replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n')
      .replace(/[\x00-\x08\x0B-\x1F\x7F]/g, '');
  }

  function toCalendar(rows, today, timestamp = new Date()) {
    const stamp = timestamp.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Seat Radar//Renewals//RU', 'CALSCALE:GREGORIAN'];
    const date = iso => iso.replace(/-/g, '');
    for (const row of rows) {
      if (row.renewal < today) continue;
      const deadline = Radar.deadline(row);
      const before = row.noticeDays > 0 && deadline >= today;
      const event = before ? deadline : row.renewal;
      const summary = (before ? 'Срок отказа от продления — ' : 'Продление — ') + row.name;
      const details = ['Дата продления ' + row.renewal.split('-').reverse().join('.')];
      if (deadline < today) details.push('Срок уведомления уже прошёл.');
      if (row.owner) details.push('Ответственный — ' + row.owner);
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + encodeURIComponent(row.id) + '-' + date(row.renewal) + '@seat-radar.local',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + date(event),
        'DTEND;VALUE=DATE:' + date(Radar.shift(event, 1)),
        'TRANSP:TRANSPARENT',
        'SUMMARY:' + escapeText(summary),
        'DESCRIPTION:' + escapeText(details.join('\n')),
        'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY',
        'DESCRIPTION:' + escapeText(summary),
        'END:VALARM', 'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  function toPlanCSV(rows, plan) {
    const lines = ['Сервис;Ответственный;Решить до;Мест сейчас;Убрать;Останется;Экономия в год (руб.)'];
    for (const row of rows) {
      const drop=plan.get(row.id);
      if (!drop) continue;
      const amount=Radar.annualPrice({ ...row, seats: drop });
      lines.push([row.name, row.owner, Radar.deadline(row), row.seats, drop, row.seats-drop,
        (amount/100).toFixed(2).replace('.', ',')].map(csvField).join(';'));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
  const api = { toCSV, fromCSV, toCalendar, toPlanCSV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Exchange = api;
})(typeof module !== 'undefined' && module.exports ? require('./core.js') : globalThis.Radar);
