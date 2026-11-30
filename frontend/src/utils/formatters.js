function parseDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(isoString) {
  const date = parseDate(isoString);
  if (!date) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(date);
}

export function formatCalendarDate(value) {
  const date = parseDate(value);
  if (!date) {
    return 'Date unavailable';
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

export function isBeforeOpenDate(openDate, now = new Date()) {
  return Boolean(openDate && now < new Date(openDate));
}

export function timeAgo(isoString) {
  const date = parseDate(isoString);
  if (!date) {
    return 'Date unavailable';
  }

  const secondsAgo = Math.round((date.getTime() - Date.now()) / 1000);
  const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const intervals = [
    { unit: 'year', seconds: 31536000 },
    { unit: 'month', seconds: 2592000 },
    { unit: 'week', seconds: 604800 },
    { unit: 'day', seconds: 86400 },
    { unit: 'hour', seconds: 3600 },
    { unit: 'minute', seconds: 60 },
    { unit: 'second', seconds: 1 }
  ];

  const interval = intervals.find(({ seconds }) => Math.abs(secondsAgo) >= seconds);
  if (!interval) {
    return relativeTime.format(0, 'second');
  }

  return relativeTime.format(Math.round(secondsAgo / interval.seconds), interval.unit);
}

export function formatSalary(salary) {
  if (salary === null || salary === undefined || String(salary).trim() === '') {
    return 'Competitive';
  }

  return String(salary).trim();
}

export function truncateText(text, maxLength = 140) {
  const value = text === null || text === undefined ? '' : String(text);
  const limit = Number.isFinite(maxLength) ? Math.max(0, Math.floor(maxLength)) : 140;

  if (value.length <= limit) {
    return value;
  }
  if (limit <= 3) {
    return value.slice(0, limit);
  }

  return `${value.slice(0, limit - 3).trimEnd()}...`;
}
