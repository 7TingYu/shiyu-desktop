'use strict';

const DAY_MS = 86400000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function asDate(value) {
  if (value instanceof Date) return value;
  return new Date(value);
}

/** Local calendar date as YYYY-MM-DD. */
function localDateOf(value = new Date()) {
  const d = asDate(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function localTimeHHmm(value = new Date()) {
  const d = asDate(value);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function isValidTimeStr(str) {
  return typeof str === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(str);
}

function isValidMonthStr(str) {
  return typeof str === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(str);
}

function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function addDays(dateStr, delta) {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return localDateOf(d);
}

function diffDays(fromStr, toStr) {
  const [ay, am, ad] = fromStr.split('-').map(Number);
  const [by, bm, bd] = toStr.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

/** ISO weekday: Monday = 1 ... Sunday = 7. */
function weekdayOf(dateStr) {
  const jsDay = parseLocalDate(dateStr).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

function monthOf(dateStr) {
  return dateStr.slice(0, 7);
}

function monthRange(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    year: y,
    monthIndex: m - 1,
    start: `${y}-${pad2(m)}-01`,
    end: `${y}-${pad2(m)}-${pad2(lastDay)}`,
    days: lastDay,
  };
}

function addMonths(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1, 12, 0, 0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

module.exports = {
  pad2,
  localDateOf,
  localTimeHHmm,
  isValidDateStr,
  isValidTimeStr,
  isValidMonthStr,
  parseLocalDate,
  addDays,
  diffDays,
  weekdayOf,
  monthOf,
  monthRange,
  addMonths,
};
