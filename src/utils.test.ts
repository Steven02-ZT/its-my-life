import { describe, expect, it } from 'vitest';
import { daysSince, daysTogether, formatDate, metadataPackage, parseLocalDate } from './utils';
import { earliestMemory } from './data/memories';
import type { Memory } from './data/memories';

const memory = (date: string, id = date): Memory => ({
  id, date, title: id, caption: '', chapter: 'inicio',
  image: '', alt: '', location: '', demo: true,
});

describe('date utilities', () => {
  it('parses dates locally without UTC drift', () => {
    const date = parseLocalDate('2021-05-14');
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2021, 4, 14]);
  });

  it('formats Spanish dates', () => {
    expect(formatDate('2021-05-14')).toContain('mayo');
  });

  it('derives the count from the earliest memory', () => {
    expect(daysTogether([memory('2021-05-16'), memory('2021-05-14')], new Date(2021, 4, 17))).toBe(3);
  });

  it('never returns a negative count', () => {
    expect(daysTogether([memory('2030-01-01')], new Date(2021, 0, 1))).toBe(0);
  });

  it('finds the earliest imported photo without mutating input', () => {
    const input = [memory('2022-01-01'), memory('2020-01-01')];
    expect(earliestMemory(input).date).toBe('2020-01-01');
    expect(input[0].date).toBe('2022-01-01');
  });
});

describe('export utilities', () => {
  it('creates a reproducible metadata package', async () => {
    const blob = metadataPackage([{ id: 'one' }], new Date('2026-01-01T00:00:00Z'));
    const value = JSON.parse(await blob.text());
    expect(value.generatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(value.items).toEqual([{ id: 'one' }]);
  });
});

describe('daysSince', () => {
  it('counts whole days from a fixed date and never goes negative', () => {
    expect(daysSince('2026-11-22', new Date(2026, 11, 3, 23, 30))).toBe(11);
    expect(daysSince('2027-01-01', new Date(2026, 11, 3))).toBe(0);
  });
});
