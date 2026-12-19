/**
 * Business-day helpers for Afghanistan (Asia/Kabul).
 * Kabul is UTC+04:30 year-round (no daylight saving).
 *
 * All dashboard "today" / daily buckets use these boundaries so metrics
 * match local supermarket operating days rather than UTC midnight.
 */
const BUSINESS_TIMEZONE = process.env.BUSINESS_TIMEZONE || 'Asia/Kabul';
const KABUL_OFFSET_MS = 4.5 * 60 * 60 * 1000;

const toBusinessParts = (date = new Date()) => {
  const shifted = new Date(date.getTime() + KABUL_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
};

const fromBusinessParts = (year, month, day) =>
  new Date(Date.UTC(year, month, day) - KABUL_OFFSET_MS);

/**
 * Start of the business day containing `date` (inclusive), as a Date (UTC instant).
 */
const startOfBusinessDay = (date = new Date()) => {
  const { year, month, day } = toBusinessParts(date);
  return fromBusinessParts(year, month, day);
};

/**
 * Exclusive end = start of next business day.
 */
const endOfBusinessDay = (date = new Date()) => {
  const start = startOfBusinessDay(date);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
};

/**
 * Format YYYY-MM-DD for the business calendar day of `date`.
 */
const formatBusinessDateKey = (date = new Date()) => {
  const { year, month, day } = toBusinessParts(date);
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
};

/**
 * Inclusive range of the last `days` business days ending today.
 * Returns { start, endExclusive, keys[] } where keys are YYYY-MM-DD.
 */
const getLastNBusinessDays = (days = 7, now = new Date()) => {
  const count = Math.max(1, Math.min(90, Number(days) || 7));
  const endExclusive = endOfBusinessDay(now);
  const start = new Date(endOfBusinessDay(now).getTime() - count * 24 * 60 * 60 * 1000);

  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const dayInstant = new Date(endExclusive.getTime() - (i + 1) * 24 * 60 * 60 * 1000);
    keys.push(formatBusinessDateKey(dayInstant));
  }

  return { start, endExclusive, keys, days: count };
};

/**
 * Start of the Monday-based business week containing `date` (Asia/Kabul).
 */
const startOfBusinessWeek = (date = new Date()) => {
  const start = startOfBusinessDay(date);
  const shifted = new Date(date.getTime() + KABUL_OFFSET_MS);
  const dow = shifted.getUTCDay(); // 0=Sun … 6=Sat
  const daysFromMonday = (dow + 6) % 7;
  return new Date(start.getTime() - daysFromMonday * 24 * 60 * 60 * 1000);
};

/**
 * Start of the calendar month containing `date` (Asia/Kabul).
 */
const startOfBusinessMonth = (date = new Date()) => {
  const { year, month } = toBusinessParts(date);
  return fromBusinessParts(year, month, 1);
};

/**
 * Resolve report date presets / custom ranges into [start, endExclusive).
 * Presets: today | yesterday | week | month | year | custom
 */
const resolveReportRange = (preset, from, to, now = new Date()) => {
  const allowed = new Set(['today', 'yesterday', 'week', 'month', 'year', 'custom']);
  const key = String(preset || 'month').toLowerCase();
  if (!allowed.has(key)) {
    const err = new Error('preset must be today, yesterday, week, month, year, or custom');
    err.statusCode = 400;
    throw err;
  }

  if (key === 'custom') {
    if (!from || !to) {
      const err = new Error('Custom range requires both from and to (YYYY-MM-DD).');
      err.statusCode = 400;
      throw err;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
      const err = new Error('from and to must be YYYY-MM-DD.');
      err.statusCode = 400;
      throw err;
    }
    const [fy, fm, fd] = String(from).split('-').map(Number);
    const [ty, tm, td] = String(to).split('-').map(Number);
    const start = fromBusinessParts(fy, fm - 1, fd);
    const endExclusive = endOfBusinessDay(fromBusinessParts(ty, tm - 1, td));
    if (start >= endExclusive) {
      const err = new Error('from must be on or before to.');
      err.statusCode = 400;
      throw err;
    }
    return {
      preset: 'custom',
      label: `${from} to ${to}`,
      start,
      endExclusive,
      fromKey: from,
      toKey: to,
    };
  }

  if (key === 'today') {
    const start = startOfBusinessDay(now);
    const endExclusive = endOfBusinessDay(now);
    const fromKey = formatBusinessDateKey(now);
    return { preset: key, label: 'Today', start, endExclusive, fromKey, toKey: fromKey };
  }

  if (key === 'yesterday') {
    const todayStart = startOfBusinessDay(now);
    const start = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const endExclusive = todayStart;
    const fromKey = formatBusinessDateKey(start);
    return { preset: key, label: 'Yesterday', start, endExclusive, fromKey, toKey: fromKey };
  }

  if (key === 'week') {
    const start = startOfBusinessWeek(now);
    const endExclusive = endOfBusinessDay(now);
    return {
      preset: key,
      label: 'This week (Mon–today)',
      start,
      endExclusive,
      fromKey: formatBusinessDateKey(start),
      toKey: formatBusinessDateKey(now),
    };
  }

  if (key === 'year') {
    const { year } = toBusinessParts(now);
    const start = fromBusinessParts(year, 0, 1);
    const endExclusive = endOfBusinessDay(now);
    return {
      preset: key,
      label: 'This year to date',
      start,
      endExclusive,
      fromKey: formatBusinessDateKey(start),
      toKey: formatBusinessDateKey(now),
    };
  }

  // default: month
  const start = startOfBusinessMonth(now);
  const endExclusive = endOfBusinessDay(now);
  return {
    preset: 'month',
    label: 'This month to date',
    start,
    endExclusive,
    fromKey: formatBusinessDateKey(start),
    toKey: formatBusinessDateKey(now),
  };
};

module.exports = {
  BUSINESS_TIMEZONE,
  startOfBusinessDay,
  endOfBusinessDay,
  formatBusinessDateKey,
  getLastNBusinessDays,
  startOfBusinessWeek,
  startOfBusinessMonth,
  resolveReportRange,
};
