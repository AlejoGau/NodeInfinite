import type { FunctionCall, FunctionImplementations } from './index';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

type DateParts = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;
};

/** Un instante (ISO con Z u offset) o una fecha sin hora, que es la medianoche en la zona que se use. */
type ParsedDate =
  | { readonly kind: 'instant'; readonly epochMs: number }
  | { readonly kind: 'localDate'; readonly parts: DateParts };

/** Fecha y hora con Z u offset (±hh, ±hhmm o ±hh:mm), o solo YYYY-MM-DD. Una fecha y hora sin zona no vale. */
const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}(?::?\d{2})?))?$/;

/** Date.UTC lleva los años 0 a 99 a 1900-1999; setUTCFullYear no. */
function utcMillis(parts: DateParts): number {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, parts.millisecond);
  return date.getTime();
}

function partsOfUtc(epochMs: number): DateParts {
  const date = new Date(epochMs);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
  };
}

const midnight = { hour: 0, minute: 0, second: 0, millisecond: 0 };
const MIN_EPOCH_MS = utcMillis({ year: 1, month: 1, day: 1, ...midnight });
const MAX_EPOCH_MS = utcMillis({
  year: 9999,
  month: 12,
  day: 31,
  hour: 23,
  minute: 59,
  second: 59,
  millisecond: 999,
});

/** Fuera de esto, `new Date` da una fecha inválida y `Intl` lanza al formatearla. */
const MAX_JS_DATE_MS = 8.64e15;

function isValidJsDate(epochMs: number): boolean {
  return Number.isFinite(epochMs) && Math.abs(epochMs) <= MAX_JS_DATE_MS;
}

function isInRange(epochMs: number): boolean {
  return Number.isFinite(epochMs) && epochMs >= MIN_EPOCH_MS && epochMs <= MAX_EPOCH_MS;
}

function daysInMonth(year: number, month: number): number {
  return partsOfUtc(utcMillis({ year, month: month + 1, day: 0, ...midnight })).day;
}

function parseOffsetMs(zone: string): number | null {
  if (zone === 'Z') return 0;
  const sign = zone.startsWith('-') ? -1 : 1;
  const digits = zone.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = digits.length > 2 ? Number(digits.slice(2)) : 0;
  return hours > 23 || minutes > 59 ? null : sign * (hours * HOUR_MS + minutes * MINUTE_MS);
}

export function parseDate(text: string): ParsedDate | null {
  const match = ISO_DATE.exec(text);
  if (match === null) return null;
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const parts: DateParts = {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour ?? 0),
    minute: Number(minute ?? 0),
    second: Number(second ?? 0),
    millisecond: Number((fraction ?? '').padEnd(3, '0').slice(0, 3)),
  };
  const isValidDay =
    parts.month >= 1 &&
    parts.month <= 12 &&
    parts.day >= 1 &&
    parts.day <= daysInMonth(parts.year, parts.month);
  const isValidTime = parts.hour <= 23 && parts.minute <= 59 && parts.second <= 59;
  if (parts.year < 1 || !isValidDay || !isValidTime) return null;
  if (zone === undefined) return { kind: 'localDate', parts };
  const offsetMs = parseOffsetMs(zone);
  if (offsetMs === null) return null;
  const epochMs = utcMillis(parts) - offsetMs;
  return isInRange(epochMs) ? { kind: 'instant', epochMs } : null;
}

type TimeZone = {
  /** Diferencia entre la hora local y UTC en ese instante, en milisegundos. */
  offsetAt(epochMs: number): number;
};

/** "GMT", "GMT-03:00" o, en fechas viejas, "GMT-03:53:48". */
const GMT_OFFSET = /^(?:GMT|UTC)(?:([+-])(\d{1,2})(?::?(\d{2}))?(?::?(\d{2}))?)?$/;
const MAX_CACHED = 200;

function parseGmtOffset(text: string): number | null {
  const match = GMT_OFFSET.exec(text);
  if (match === null) return null;
  const [, sign, hours, minutes, seconds] = match;
  const magnitude =
    Number(hours ?? 0) * HOUR_MS + Number(minutes ?? 0) * MINUTE_MS + Number(seconds ?? 0) * 1000;
  return sign === '-' ? -magnitude : magnitude;
}

/** Guarda lo que cuesta construir (los Intl.DateTimeFormat) con un tope simple: al llenarse, se vacía. */
function boundedCache<T>(create: (key: string) => T): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    if (cache.size >= MAX_CACHED) cache.clear();
    const created = create(key);
    cache.set(key, created);
    return created;
  };
}

const timeZoneFor = boundedCache<TimeZone | null>((name) => {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone: name, timeZoneName: 'longOffset' });
  } catch {
    return null;
  }
  const offsetText = (epochMs: number): string =>
    isValidJsDate(epochMs)
      ? (formatter.formatToParts(new Date(epochMs)).find((part) => part.type === 'timeZoneName')?.value ?? '')
      : '';
  // Se verifica una vez que el motor da el offset en el formato esperado; después no puede fallar.
  if (parseGmtOffset(offsetText(0)) === null) return null;
  return { offsetAt: (epochMs) => parseGmtOffset(offsetText(epochMs)) ?? 0 };
});

/** Si `Intl` acepta la zona (IANA, como America/Argentina/Buenos_Aires). */
export function isValidTimeZone(name: string): boolean {
  return timeZoneFor(name) !== null;
}

function wallPartsAt(epochMs: number, zone: TimeZone): DateParts {
  return partsOfUtc(epochMs + zone.offsetAt(epochMs));
}

/**
 * Instante en que la hora local de la zona es `wallMs` (la hora local escrita como si fuera UTC). Como Temporal
 * con 'compatible': si esa hora se repite al atrasar el reloj, la primera; si no existe porque se adelantó,
 * se corre hacia adelante lo que dura el salto.
 */
function instantFromWall(wallMs: number, zone: TimeZone): number {
  const offsetBefore = zone.offsetAt(wallMs - DAY_MS);
  const offsetAfter = zone.offsetAt(wallMs + DAY_MS);
  const candidates = [wallMs - offsetBefore, wallMs - offsetAfter].filter(
    (epochMs) => epochMs + zone.offsetAt(epochMs) === wallMs,
  );
  return candidates.length > 0 ? Math.min(...candidates) : wallMs - offsetBefore;
}

function zoneNamed(call: FunctionCall, name: string, argumentIndex: number | null): TimeZone {
  return timeZoneFor(name) ?? call.fail('invalidTimezone', argumentIndex);
}

function contextZone(call: FunctionCall): TimeZone {
  return zoneNamed(call, call.environment.timezone, null);
}

/** La zona del argumento `index`, o la del contexto si no vino. */
function zoneArgument(call: FunctionCall, index: number): TimeZone {
  return call.has(index) ? zoneNamed(call, call.text(index), index) : contextZone(call);
}

function dateArgument(call: FunctionCall, index: number): ParsedDate {
  return parseDate(call.text(index)) ?? call.failWith('EXPR_INVALID_DATE', index);
}

function toEpochMs(date: ParsedDate, zone: () => TimeZone): number {
  return date.kind === 'instant' ? date.epochMs : instantFromWall(utcMillis(date.parts), zone());
}

function isoString(call: FunctionCall, epochMs: number): string {
  if (!isInRange(epochMs)) return call.failWith('EXPR_INVALID_DATE', null, { reason: 'outOfRange' });
  return new Date(epochMs).toISOString();
}

function addDays(call: FunctionCall): string {
  const date = dateArgument(call, 0);
  const days = call.number(1);
  if (!Number.isInteger(days)) call.fail('notInteger', 1);
  const zone = zoneArgument(call, 2);
  const instant = toEpochMs(date, () => zone);
  const wall = wallPartsAt(instant, zone);
  const shiftedWallMs = utcMillis({ ...wall, day: wall.day + days });
  if (!isValidJsDate(shiftedWallMs))
    return call.failWith('EXPR_INVALID_DATE', null, { reason: 'outOfRange' });
  return isoString(call, instantFromWall(shiftedWallMs, zone));
}

/** addHours y addMinutes: tiempo absoluto, sin mirar el horario de verano. */
function addDuration(unitMs: number) {
  return (call: FunctionCall): string => {
    const date = dateArgument(call, 0);
    const amount = call.number(1);
    const epochMs = toEpochMs(date, () => contextZone(call));
    return isoString(call, epochMs + Math.round(amount * unitMs));
  };
}

// ---- formatDate ----

const DATE_TOKENS = ['d', 'dd', 'M', 'MM', 'MMMM', 'yy', 'yyyy', 'H', 'HH', 'mm', 'ss', 'EEEE'] as const;
type DateToken = (typeof DATE_TOKENS)[number];
const DATE_TOKEN_SET: ReadonlySet<string> = new Set(DATE_TOKENS);
const LETTER = /\p{L}/u;

export type DatePatternPart =
  { readonly kind: 'literal'; readonly text: string } | { readonly kind: 'token'; readonly token: DateToken };

function isDateToken(text: string): text is DateToken {
  return DATE_TOKEN_SET.has(text);
}

/**
 * Tokens `d dd M MM MMMM yy yyyy H HH mm ss EEEE`; el texto literal va entre comillas simples y `''` es una
 * comilla. Una letra fuera de comillas que no forma un token, o una comilla sin cerrar, hacen que el patrón no
 * valga: devuelve null.
 */
export function compileDatePattern(pattern: string): readonly DatePatternPart[] | null {
  const parts: DatePatternPart[] = [];
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index] ?? '';
    if (char === "'") {
      const quoted = readQuoted(pattern, index);
      if (quoted === null) return null;
      parts.push({ kind: 'literal', text: quoted.text });
      index = quoted.end;
    } else if (LETTER.test(char)) {
      let end = index;
      while (pattern[end] === char) end++;
      const token = pattern.slice(index, end);
      if (!isDateToken(token)) return null;
      parts.push({ kind: 'token', token });
      index = end;
    } else {
      parts.push({ kind: 'literal', text: char });
      index++;
    }
  }
  return parts;
}

/** Lee desde la comilla en `start`: `''` es una comilla; `'texto'` es texto (adentro, `''` también). */
function readQuoted(pattern: string, start: number): { readonly text: string; readonly end: number } | null {
  if (pattern[start + 1] === "'") return { text: "'", end: start + 2 };
  let text = '';
  for (let index = start + 1; index < pattern.length; index++) {
    if (pattern[index] !== "'") {
      text += pattern[index];
    } else if (pattern[index + 1] === "'") {
      text += "'";
      index++;
    } else {
      return { text, end: index + 1 };
    }
  }
  return null;
}

type LocaleNames = {
  readonly month: (month: number) => string;
  readonly weekday: (parts: DateParts) => string;
};

const localeNamesFor = boundedCache<LocaleNames | null>((locale) => {
  let monthFormatter: Intl.DateTimeFormat;
  let weekdayFormatter: Intl.DateTimeFormat;
  try {
    // Con el día incluido, Intl da el mes en la forma que va dentro de una fecha (el genitivo, en algunos idiomas).
    monthFormatter = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
    weekdayFormatter = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  } catch {
    return null;
  }
  return {
    month: (month) => {
      const date = new Date(utcMillis({ year: 2000, month, day: 1, ...midnight }));
      return monthFormatter.formatToParts(date).find((part) => part.type === 'month')?.value ?? String(month);
    },
    weekday: (parts) => weekdayFormatter.format(new Date(utcMillis({ ...parts, ...midnight }))),
  };
});

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

function formatToken(token: DateToken, parts: DateParts, names: () => LocaleNames): string {
  switch (token) {
    case 'd':
      return String(parts.day);
    case 'dd':
      return pad(parts.day);
    case 'M':
      return String(parts.month);
    case 'MM':
      return pad(parts.month);
    case 'MMMM':
      return names().month(parts.month);
    case 'yy':
      return pad(parts.year % 100);
    case 'yyyy':
      return pad(parts.year, 4);
    case 'H':
      return String(parts.hour);
    case 'HH':
      return pad(parts.hour);
    case 'mm':
      return pad(parts.minute);
    case 'ss':
      return pad(parts.second);
    case 'EEEE':
      return names().weekday(parts);
  }
}

function formatDate(call: FunctionCall): string {
  const date = dateArgument(call, 0);
  const pattern = compileDatePattern(call.text(1)) ?? call.fail('invalidPattern', 1);
  const zone = zoneArgument(call, 2);
  const parts = wallPartsAt(
    toEpochMs(date, () => zone),
    zone,
  );
  const names = (): LocaleNames => localeNamesFor(call.environment.locale) ?? call.fail('invalidLocale');
  return pattern
    .map((part) => (part.kind === 'literal' ? part.text : formatToken(part.token, parts, names)))
    .join('');
}

export const dateFunctions = {
  /** Determinista: la hora la da quien evalúa. */
  now: (call) => call.environment.now,
  formatDate,
  addDays,
  addHours: addDuration(HOUR_MS),
  addMinutes: addDuration(MINUTE_MS),
} satisfies FunctionImplementations;
