import { describe, expect, it } from 'vitest';
import { dateFromPath } from './manualUploads';

describe('manual upload date detection', () => {
  it('prefers an exact date in the filename', () => {
    expect(dateFromPath('2026/12/2026-12-03_noche.jpg')).toEqual({
      date: '2026-12-03',
      sourceDate: 'filename',
    });
  });

  it('uses a monthly ZIP path as fallback', () => {
    expect(dateFromPath('fotos/2025/09/recuerdo.jpg')).toEqual({
      date: '2025-09-01',
      sourceDate: 'month',
    });
  });

  it('understands a flat monthly folder in a ZIP', () => {
    expect(dateFromPath('mis-fotos.zip/2025-09/recuerdo.jpg')).toEqual({
      date: '2025-09-01',
      sourceDate: 'month',
    });
  });

  it('rejects impossible dates and falls back to upload date', () => {
    expect(dateFromPath('2026-02-30.jpg', new Date('2026-04-11T12:00:00Z'))).toEqual({
      date: '2026-04-11',
      sourceDate: 'upload',
    });
  });
});
