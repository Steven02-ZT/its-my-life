import { describe, expect, it } from 'vitest';
import { filterAdjustable, filterCss, isPhotoFilter, photoFilters } from './filters';

describe('photo filters', () => {
  it('scales each filter from neutral to full strength', () => {
    expect(filterCss('sepia', 0)).toBe('sepia(0)');
    expect(filterCss('sepia', 50)).toBe('sepia(0.5)');
    expect(filterCss('noir', 100)).toBe('grayscale(1) contrast(1.55) brightness(0.82)');
    expect(filterCss('sueno', 100)).toContain('blur(3px)');
    expect(filterCss('bn', 250)).toBe('grayscale(1)');
  });

  it('keeps the magazine look or removes every filter', () => {
    expect(filterCss('revista')).toBeUndefined();
    expect(filterCss('ninguno')).toBe('none');
    expect(filterAdjustable('revista')).toBe(false);
    expect(filterAdjustable('vintage')).toBe(true);
  });

  it('only accepts known filter ids', () => {
    expect(photoFilters.length).toBeGreaterThan(12);
    expect(isPhotoFilter('psicodelia')).toBe(true);
    expect(isPhotoFilter('toString')).toBe(false);
    expect(isPhotoFilter('none; background:url(x)')).toBe(false);
  });
});
