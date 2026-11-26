import { describe, expect, it, expectTypeOf } from 'vitest';
import durationly, {
  parse, tryParse, isDuration, format, toISO, toSeconds, toMinutes, toHours, fromNow, ago, DurationError,
} from '../src/index';

describe('parse', () => {
  it('parses single units like ms', () => {
    expect(parse('100')).toBe(100);
    expect(parse('100ms')).toBe(100);
    expect(parse('90s')).toBe(90_000);
    expect(parse('5m')).toBe(300_000);
    expect(parse('2h')).toBe(7_200_000);
    expect(parse('1d')).toBe(86_400_000);
    expect(parse('1w')).toBe(604_800_000);
    expect(parse('1y')).toBe(31_557_600_000);
    expect(parse('1.5h')).toBe(5_400_000);
    expect(parse('.5s')).toBe(500);
  });

  it('parses compound durations (what ms cannot)', () => {
    expect(parse('2h 30m')).toBe(9_000_000);
    expect(parse('2h30m')).toBe(9_000_000);
    expect(parse('1d 4h 30m 15s')).toBe(86_400_000 + 4 * 3_600_000 + 30 * 60_000 + 15_000);
    expect(parse('1 hour and 30 minutes')).toBe(5_400_000);
    expect(parse('1 hour, 30 minutes, 5 seconds')).toBe(5_405_000);
  });

  it('accepts long names, plurals and case', () => {
    expect(parse('2 Hours')).toBe(7_200_000);
    expect(parse('1 day')).toBe(86_400_000);
    expect(parse('3 mins')).toBe(180_000);
    expect(parse('10 secs')).toBe(10_000);
    expect(parse('1 month')).toBe(31_557_600_000 / 12);
  });

  it('handles signs for the whole expression', () => {
    expect(parse('-2h 30m')).toBe(-9_000_000);
    expect(parse('-1s')).toBe(-1000);
    expect(parse('+5m')).toBe(300_000);
    expect(Object.is(parse('-0s'), 0)).toBe(true);
  });

  it('parses ISO 8601', () => {
    expect(parse('PT2H30M')).toBe(9_000_000);
    expect(parse('P1DT12H')).toBe(129_600_000);
    expect(parse('PT0.5S')).toBe(500);
    expect(parse('-PT5S')).toBe(-5000);
    expect(parse('P2W')).toBe(2 * 604_800_000);
  });

  it('passes numbers through', () => {
    expect(parse(1234)).toBe(1234);
  });

  it('throws helpful errors instead of returning undefined', () => {
    expect(() => parse('2hr30' as string)).toThrow(DurationError);
    expect(() => parse('5 minuts' as string)).toThrow(/Did you mean 'minute'/);
    expect(() => parse('' as string)).toThrow(/empty/);
    expect(() => parse('abc' as string)).toThrow(/Invalid duration/);
    expect(() => parse('1h -30m' as string)).toThrow(/sign/);
    expect(() => parse('P' as string)).toThrow(/ISO/);
    expect(() => parse('PT' as string)).toThrow(/ISO/);
    expect(() => parse(NaN)).toThrow(/finite/);
    expect(() => parse(null as unknown as string)).toThrow(/got null/);
    expect(() => parse('1h'.repeat(200) as string)).toThrow(/too long/);
  });

  it('tryParse and isDuration never throw', () => {
    expect(tryParse('2h')).toBe(7_200_000);
    expect(tryParse('nope')).toBeUndefined();
    expect(tryParse({})).toBeUndefined();
    expect(isDuration('5m')).toBe(true);
    expect(isDuration('5 parsecs')).toBe(false);
  });
});

describe('format', () => {
  it('formats compound short output by default', () => {
    expect(format(9_000_000)).toBe('2h 30m');
    expect(format(90_061_001)).toBe('1d 1h 1m 1s 1ms');
    expect(format(0)).toBe('0ms');
    expect(format(-90_000)).toBe('-1m 30s');
    expect(format('2h 30m')).toBe('2h 30m');
  });

  it('formats long names with correct plurals', () => {
    expect(format(9_000_000, { long: true })).toBe('2 hours 30 minutes');
    expect(format(3_661_000, { long: true })).toBe('1 hour 1 minute 1 second');
  });

  it('limits units with rounding and carry', () => {
    expect(format(5_430_000, { maxUnits: 1 })).toBe('2h');
    expect(format(9_000_000, { maxUnits: 1 })).toBe('3h');
    expect(format(3_599_999, { maxUnits: 2 })).toBe('1h');
    expect(format(59_600, { smallest: 'second' })).toBe('1m');
    expect(format(119_500, { smallest: 'second' })).toBe('2m');
    expect(format(1_500, { smallest: 'second' })).toBe('2s');
    expect(format(400, { smallest: 'second' })).toBe('0s');
  });

  it('supports custom units and separators', () => {
    expect(format(2 * 604_800_000 + 86_400_000, { units: ['week', 'day'] })).toBe('2w 1d');
    expect(format(9_000_000, { separator: ', ', long: true })).toBe('2 hours, 30 minutes');
  });

  it('formats with Intl for any locale', () => {
    expect(format(9_000_000, { locale: 'en' })).toBe('2 hours, 30 minutes');
    expect(format(9_000_000, { locale: 'de' })).toContain('Stunden');
    expect(format(9_000_000, { locale: 'en', style: 'short' })).toBe('2 hr 30 min');
  });

  it('toISO round-trips', () => {
    expect(toISO(9_000_000)).toBe('PT2H30M');
    expect(toISO(129_600_000)).toBe('P1DT12H');
    expect(toISO(500)).toBe('PT0.5S');
    expect(toISO(0)).toBe('PT0S');
    expect(toISO(86_400_000)).toBe('P1D');
    expect(toISO(-5000)).toBe('-PT5S');
    for (const ms of [1, 999, 61_001, 90_061_001, 9_000_000]) expect(parse(toISO(ms))).toBe(ms);
  });
});

describe('conversions and dates', () => {
  it('converts', () => {
    expect(toSeconds('15m')).toBe(900);
    expect(toMinutes('2h')).toBe(120);
    expect(toHours('1d 12h')).toBe(36);
  });

  it('fromNow / ago', () => {
    const base = new Date('2026-01-01T00:00:00Z');
    expect(fromNow('1d', base).toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(ago('2h', base).toISOString()).toBe('2025-12-31T22:00:00.000Z');
  });
});

describe('default export', () => {
  it('parses strings and formats numbers', () => {
    expect(durationly('2h 30m')).toBe(9_000_000);
    expect(durationly(9_000_000)).toBe('2h 30m');
    expect(durationly(9_000_000, { long: true })).toBe('2 hours 30 minutes');
    expect(durationly.toSeconds('1m')).toBe(60);
  });

  it('accepts runtime strings typed as string', () => {
    const fromEnv: string = '45s';
    expect(durationly(fromEnv)).toBe(45_000);
  });

  it('has precise types', () => {
    expectTypeOf(durationly('2h')).toEqualTypeOf<number>();
    expectTypeOf(durationly(1000)).toEqualTypeOf<string>();
    // @ts-expect-error - typo in unit is a compile error
    expect(() => durationly.parse('2 hourz')).toThrow();
    // @ts-expect-error - missing unit on second part
    expect(() => parse('2h 30')).toThrow();
  });
});
