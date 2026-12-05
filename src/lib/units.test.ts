import { describe, expect, it } from 'vitest';
import { formatClock, formatDuration, fromDisplayWeight, parseClock, toDisplayWeight, formatVolume } from './units';
import { csvCell, parseCsv, toCsv, unguard } from './csv';

describe('units', () => {
  it('converts between kg and lb without drift', () => {
    const kg = fromDisplayWeight(225, 'lb');
    expect(toDisplayWeight(kg, 'lb')).toBe(225);
    expect(toDisplayWeight(100, 'kg')).toBe(100);
  });

  it('formats clocks and durations', () => {
    expect(formatClock(95)).toBe('1:35');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatDuration(3725)).toBe('1h 2m');
    expect(formatDuration(40)).toBe('40s');
    expect(formatVolume(12_400, 'kg')).toMatch(/12\.4k kg/);
  });

  it('parses clock input', () => {
    expect(parseClock('1:30')).toBe(90);
    expect(parseClock('45')).toBe(45);
    expect(parseClock('1:02:03')).toBe(3723);
    expect(parseClock('abc')).toBeNull();
    expect(parseClock('')).toBeNull();
  });
});

describe('csv', () => {
  it('quotes special characters and guards formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")', { text: true })).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-5)).toBe('-5');
    expect(unguard("'=SUM(A1)")).toBe('=SUM(A1)');
    expect(unguard("'plain")).toBe("'plain");
  });

  it('round-trips through the parser', () => {
    const csv = toCsv(['name', 'note'], [['Squat', 'line1\nline2, "quoted"'], ['Bench', '']], new Set([1]));
    expect(parseCsv(csv)).toEqual([['name', 'note'], ['Squat', 'line1\nline2, "quoted"'], ['Bench', '']]);
  });

  it('rejects an unclosed quote', () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/unclosed/);
  });
});
