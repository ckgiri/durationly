/**
 * durationly — parse and format human durations.
 *
 *   durationly('2h 30m')        // 9000000
 *   durationly(9000000)         // '2h 30m'
 *   durationly.format(9000000, { long: true }) // '2 hours 30 minutes'
 */

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const MS = 1;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const YEAR = 365.25 * DAY; // same convention as `ms`
const MONTH = YEAR / 12;

/** Canonical unit names, largest first. */
export type UnitName = 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second' | 'millisecond';

export const UNITS: Readonly<Record<UnitName, number>> = Object.freeze({
  year: YEAR,
  month: MONTH,
  week: WEEK,
  day: DAY,
  hour: HOUR,
  minute: MINUTE,
  second: SECOND,
  millisecond: MS,
});

const ORDER: readonly UnitName[] = ['year', 'month', 'week', 'day', 'hour', 'minute', 'second', 'millisecond'];

const SHORT_LABEL: Record<UnitName, string> = {
  year: 'y',
  month: 'mo',
  week: 'w',
  day: 'd',
  hour: 'h',
  minute: 'm',
  second: 's',
  millisecond: 'ms',
};

/** Short unit spellings accepted in typed duration strings. */
export type ShortUnit = 'ms' | 's' | 'm' | 'h' | 'd' | 'w' | 'mo' | 'y';

/** Every unit spelling accepted in typed duration strings. */
export type Unit =
  | ShortUnit
  | 'msec' | 'msecs' | 'millisecond' | 'milliseconds'
  | 'sec' | 'secs' | 'second' | 'seconds'
  | 'min' | 'mins' | 'minute' | 'minutes'
  | 'hr' | 'hrs' | 'hour' | 'hours'
  | 'day' | 'days'
  | 'wk' | 'wks' | 'week' | 'weeks'
  | 'month' | 'months'
  | 'yr' | 'yrs' | 'year' | 'years';

const ALIASES: Record<string, UnitName> = {
  ms: 'millisecond', msec: 'millisecond', msecs: 'millisecond', millisecond: 'millisecond', milliseconds: 'millisecond',
  s: 'second', sec: 'second', secs: 'second', second: 'second', seconds: 'second',
  m: 'minute', min: 'minute', mins: 'minute', minute: 'minute', minutes: 'minute',
  h: 'hour', hr: 'hour', hrs: 'hour', hour: 'hour', hours: 'hour',
  d: 'day', day: 'day', days: 'day',
  w: 'week', wk: 'week', wks: 'week', week: 'week', weeks: 'week',
  mo: 'month', month: 'month', months: 'month',
  y: 'year', yr: 'year', yrs: 'year', year: 'year', years: 'year',
};

// ---------------------------------------------------------------------------
// Types that catch typos like '2hr30' or '5 minuts' at compile time
// ---------------------------------------------------------------------------

/** Loose shape of a duration string, for typing config objects. */
export type DurationString = `${number}${string}` | `-${string}` | `+${string}` | `P${string}`;

/** Anything durationly accepts as a duration: milliseconds or a duration string. */
export type Duration = number | DurationString;

// A tiny type-level parser that mirrors the runtime grammar.
type Words<S extends string, Acc extends string[] = []> = S extends `${infer W} ${infer R}`
  ? Words<R, W extends '' ? Acc : [...Acc, W]>
  : S extends '' ? Acc : [...Acc, S];
type NoComma<W extends string> = W extends `${infer X},` ? X : W;
type Glued<S extends string, U extends ShortUnit = ShortUnit> = U extends ShortUnit
  ? S extends `${number}${U}${infer R}` ? (R extends '' ? true : Glued<R>) : false
  : never;
type IsPart<S extends string> = S extends `${number}${Unit}` ? true : true extends Glued<S> ? true : false;
type CheckWords<W extends string[], Started extends boolean = false> = W extends []
  ? Started
  : W extends ['and', ...infer R extends string[]]
    ? Started extends true ? CheckWords<R, true> : false
    : W extends [infer A extends string, ...infer R extends string[]]
      ? IsPart<NoComma<A>> extends true
        ? CheckWords<R, true>
        : A extends `${number}`
          ? R extends [infer U extends string, ...infer R2 extends string[]]
            ? NoComma<U> extends Unit ? CheckWords<R2, true> : false
            : false
          : false
      : false;
type Unsigned<S extends string> = S extends `-${infer R}` ? R : S extends `+${infer R}` ? R : S;

/** `true` if the string literal `S` is a valid duration. */
export type IsValidDuration<S extends string> = S extends `${number}`
  ? true
  : S extends `P${string}` | `-P${string}`
    ? true
    : CheckWords<Words<Lowercase<Unsigned<S>>>>;

/**
 * Literal strings are type-checked; values typed as plain `string`
 * (e.g. from env vars or config files) are accepted and checked at runtime.
 */
export type CheckDuration<T extends string> = string extends T
  ? T
  : IsValidDuration<T> extends true ? T : `Invalid duration - use e.g. '90s', '2h 30m' or '1 day'`;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class DurationError extends TypeError {
  readonly input: unknown;
  constructor(message: string, input: unknown) {
    super(message);
    this.name = 'DurationError';
    this.input = input;
  }
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const NUMBER_ONLY = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const TOKEN = /([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zµ]+)/giy;
const ISO = /^([+-])?P(?:(\d+(?:[.,]\d+)?)Y)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i;
const MAX_INPUT = 200;

function suggestUnit(unit: string): string {
  let best = '';
  let bestScore = Infinity;
  for (const alias of Object.keys(ALIASES)) {
    const d = editDistance(unit, alias);
    if (d < bestScore) {
      bestScore = d;
      best = alias;
    }
  }
  return bestScore <= 2 ? ` Did you mean '${best}'?` : '';
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}

function parseISO(str: string): number | undefined {
  const m = ISO.exec(str);
  if (!m || str.length < 3 || /T$/i.test(str)) return undefined;
  const n = (i: number) => (m[i] ? Number(m[i]!.replace(',', '.')) : 0);
  const total = n(2) * YEAR + n(3) * MONTH + n(4) * WEEK + n(5) * DAY + n(6) * HOUR + n(7) * MINUTE + n(8) * SECOND;
  return m[1] === '-' ? -total : total;
}

function parseString(input: string): number {
  const str = input.trim();
  if (str === '') throw new DurationError('Cannot parse an empty string as a duration.', input);
  if (str.length > MAX_INPUT) throw new DurationError(`Duration string is too long (max ${MAX_INPUT} characters).`, input);

  // Plain number => milliseconds (same as `ms`)
  if (NUMBER_ONLY.test(str)) return Number(str);

  // ISO 8601: PT2H30M, P1DT12H, -PT5S
  if (/^[+-]?P/i.test(str)) {
    const iso = parseISO(str);
    if (iso === undefined) throw new DurationError(`Invalid ISO 8601 duration: '${input}'.`, input);
    return iso;
  }

  // Leading sign applies to the whole expression: '-1h 30m' => -(1h + 30m)
  let sign = 1;
  let body = str.toLowerCase();
  if (body[0] === '-' || body[0] === '+') {
    if (body[0] === '-') sign = -1;
    body = body.slice(1).trimStart();
  }

  let total = 0;
  let pos = 0;
  let count = 0;
  TOKEN.lastIndex = 0;
  while (pos < body.length) {
    // Separators between parts: spaces, commas, 'and'
    const sep = /^(?:\s|,|and\b)+/.exec(body.slice(pos));
    if (sep && count > 0) {
      pos += sep[0].length;
      continue;
    }
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(body);
    if (!m) {
      throw new DurationError(
        `Invalid duration: '${input}'. Expected something like '90s', '2h 30m' or '1 day'.`,
        input,
      );
    }
    const value = Number(m[1]);
    const unitText = m[2]!;
    const unit = ALIASES[unitText];
    if (!unit) {
      throw new DurationError(`Unknown unit '${unitText}' in duration '${input}'.${suggestUnit(unitText)}`, input);
    }
    if (count > 0 && (m[1]![0] === '-' || m[1]![0] === '+')) {
      throw new DurationError(`Only the whole duration can have a sign: '${input}'.`, input);
    }
    total += value * UNITS[unit];
    pos = TOKEN.lastIndex;
    count++;
  }
  if (!Number.isFinite(total)) throw new DurationError(`Duration is out of range: '${input}'.`, input);
  return sign * total + 0; // `+ 0` turns -0 into 0
}

/**
 * Parse a duration into milliseconds. Numbers are returned unchanged.
 * Throws a `DurationError` with a helpful message on invalid input.
 *
 *   parse('2h 30m')   // 9000000
 *   parse('1.5 days') // 129600000
 *   parse('PT1M30S')  // 90000
 */
export function parse<T extends string | number>(input: T extends string ? CheckDuration<T> : T): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new DurationError(`Duration must be a finite number, got ${input}.`, input);
    return input;
  }
  if (typeof input !== 'string') {
    throw new DurationError(`Duration must be a string or number, got ${input === null ? 'null' : typeof input}.`, input);
  }
  return parseString(input);
}

/** Like `parse`, but returns `undefined` instead of throwing. */
export function tryParse(input: unknown): number | undefined {
  try {
    return parse(input as string);
  } catch {
    return undefined;
  }
}

/** `true` if the value can be parsed as a duration. */
export function isDuration(input: unknown): input is Duration {
  return tryParse(input) !== undefined;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export interface FormatOptions {
  /** Use long unit names: '2 hours 30 minutes'. Default `false` ('2h 30m'). */
  long?: boolean;
  /** Keep at most this many units; the last one is rounded. `format(5_430_000, { maxUnits: 1 })` => '2h'. */
  maxUnits?: number;
  /** Units to use, largest first. Default: day, hour, minute, second, millisecond. */
  units?: readonly UnitName[];
  /** Smallest unit to show; smaller remainders are rounded. Default 'millisecond'. */
  smallest?: UnitName;
  /** Text between parts. Default ' '. */
  separator?: string;
  /**
   * Format using `Intl` for the given locale, e.g. 'de' => '2 Stunden, 30 Minuten' (exact text depends on the runtime's Intl data).
   * Implies long names unless `style` is set.
   */
  locale?: string | string[];
  /** `Intl` unit display when `locale` is set. Default 'long'. */
  style?: 'long' | 'short' | 'narrow';
}

const DEFAULT_UNITS: readonly UnitName[] = ['day', 'hour', 'minute', 'second', 'millisecond'];

function split(ms: number, units: readonly UnitName[], maxUnits: number): Array<[UnitName, number]> {
  let remaining = Math.abs(ms);
  const parts: Array<[UnitName, number]> = [];
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    const size = UNITS[unit];
    const started = parts.length > 0 || remaining >= size;
    const isLast = i === units.length - 1 || (started && parts.length === maxUnits - 1);
    if (isLast) {
      const value = Math.round(remaining / size);
      if (value > 0 || parts.length === 0) parts.push([unit, value]);
      break;
    }
    const value = Math.floor(remaining / size + 1e-9);
    if (value > 0) {
      parts.push([unit, value]);
      remaining = Math.max(0, remaining - value * size);
      if (remaining < 1e-9) break;
    }
  }
  // Rounding may produce e.g. '1m 60s' => carry into the bigger unit ('2m')
  for (let i = parts.length - 1; i >= 0; i--) {
    const [unit, value] = parts[i]!;
    const biggerIndex = units.indexOf(unit) - 1;
    if (biggerIndex < 0) continue;
    const bigger = units[biggerIndex]!;
    const ratio = UNITS[bigger] / UNITS[unit];
    if (!Number.isInteger(ratio) || value < ratio) continue;
    parts[i]![1] = value % ratio;
    const prev = parts[i - 1];
    if (prev && prev[0] === bigger) prev[1] += Math.floor(value / ratio);
    else parts.splice(i, 0, [bigger, Math.floor(value / ratio)]), i++;
  }
  const nonZero = parts.filter(([, v]) => v !== 0);
  return nonZero.length ? nonZero : [parts[parts.length - 1] ?? [units[units.length - 1]!, 0]];
}

function intlPart(value: number, unit: UnitName, locale: string | string[], style: 'long' | 'short' | 'narrow'): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: style, maximumFractionDigits: 0 }).format(value);
}

/**
 * Format milliseconds (or a duration string) as readable text.
 *
 *   format(9000000)                    // '2h 30m'
 *   format(9000000, { long: true })    // '2 hours 30 minutes'
 *   format(5430000, { maxUnits: 1 })   // '2h'
 *   format(9000000, { locale: 'de' })  // '2 Stunden, 30 Minuten'
 */
export function format(input: Duration | string, options: FormatOptions = {}): string {
  const ms = typeof input === 'number' ? parse(input) : parseString(input);
  const allUnits = options.units ?? DEFAULT_UNITS;
  for (const u of allUnits) {
    if (!(u in UNITS)) throw new DurationError(`Unknown unit '${u}' in format options.`, u);
  }
  const smallestIndex = options.smallest ? allUnits.indexOf(options.smallest) : -1;
  const units = smallestIndex >= 0 ? allUnits.slice(0, smallestIndex + 1) : allUnits;
  const maxUnits = Math.max(1, options.maxUnits ?? Infinity);
  const parts = split(ms, units, maxUnits);
  const sign = ms < 0 ? '-' : '';

  if (options.locale !== undefined) {
    const style = options.style ?? 'long';
    const texts = parts.map(([u, v]) => intlPart(v, u, options.locale!, style));
    if (options.separator !== undefined) return sign + texts.join(options.separator);
    const list = typeof Intl.ListFormat === 'function'
      ? new Intl.ListFormat(options.locale, { style: style === 'long' ? 'long' : 'narrow', type: 'unit' }).format(texts)
      : texts.join(' ');
    return sign + list;
  }

  const sep = options.separator ?? ' ';
  const texts = parts.map(([u, v]) =>
    options.long ? `${v} ${u}${v === 1 ? '' : 's'}` : `${v}${SHORT_LABEL[u]}`,
  );
  return sign + texts.join(sep);
}

/**
 * Format as an ISO 8601 duration ('PT2H30M'), handy for APIs, <time> and Temporal.
 * Uses days, hours, minutes and (fractional) seconds, so it round-trips exactly.
 */
export function toISO(input: Duration | string): string {
  const ms = typeof input === 'number' ? parse(input) : parseString(input);
  let rest = Math.abs(ms);
  const days = Math.floor(rest / DAY);
  rest -= days * DAY;
  const hours = Math.floor(rest / HOUR);
  rest -= hours * HOUR;
  const minutes = Math.floor(rest / MINUTE);
  rest -= minutes * MINUTE;
  const seconds = Math.round(rest) / 1000;
  let out = 'P';
  if (days) out += `${days}D`;
  if (hours || minutes || seconds || !days) {
    out += 'T';
    if (hours) out += `${hours}H`;
    if (minutes) out += `${minutes}M`;
    if (seconds || (!hours && !minutes)) out += `${seconds}S`;
  }
  return (ms < 0 ? '-' : '') + out;
}

// ---------------------------------------------------------------------------
// Conversions
// ---------------------------------------------------------------------------

type In<T> = T extends string ? CheckDuration<T> : T;
const conv = (size: number) => <T extends string | number>(input: In<T>): number => parse<T>(input) / size;

/** Duration in milliseconds. */
export const toMilliseconds = conv(MS);
/** Duration in seconds, e.g. for `Cache-Control: max-age` or JWT `exp`. */
export const toSeconds = conv(SECOND);
export const toMinutes = conv(MINUTE);
export const toHours = conv(HOUR);
export const toDays = conv(DAY);
export const toWeeks = conv(WEEK);

/** Returns a Date that is `duration` from `from` (default now). */
export function fromNow<T extends string | number>(input: In<T>, from: Date | number = Date.now()): Date {
  return new Date((typeof from === 'number' ? from : from.getTime()) + parse<T>(input));
}

/** Returns a Date that is `duration` before `from` (default now). */
export function ago<T extends string | number>(input: In<T>, from: Date | number = Date.now()): Date {
  return new Date((typeof from === 'number' ? from : from.getTime()) - parse<T>(input));
}

// ---------------------------------------------------------------------------
// Default export: durationly('2h') => ms, durationly(ms) => '2h'
// ---------------------------------------------------------------------------

export interface Durationly {
  /** Parse a duration string into milliseconds. */
  <T extends string>(input: CheckDuration<T>): number;
  /** Format milliseconds as a short readable string. */
  (input: number, options?: FormatOptions): string;
  parse: typeof parse;
  tryParse: typeof tryParse;
  isDuration: typeof isDuration;
  format: typeof format;
  toISO: typeof toISO;
  toMilliseconds: typeof toMilliseconds;
  toSeconds: typeof toSeconds;
  toMinutes: typeof toMinutes;
  toHours: typeof toHours;
  toDays: typeof toDays;
  toWeeks: typeof toWeeks;
  fromNow: typeof fromNow;
  ago: typeof ago;
  UNITS: typeof UNITS;
}

const durationly = ((input: string | number, options?: FormatOptions) =>
  typeof input === 'number' ? format(input, options) : parseString(assertString(input))) as Durationly;

function assertString(input: unknown): string {
  if (typeof input !== 'string') {
    throw new DurationError(`Duration must be a string or number, got ${input === null ? 'null' : typeof input}.`, input);
  }
  return input;
}

Object.assign(durationly, {
  parse, tryParse, isDuration, format, toISO,
  toMilliseconds, toSeconds, toMinutes, toHours, toDays, toWeeks,
  fromNow, ago, UNITS,
});

export default durationly;
