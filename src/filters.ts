/**
 * Photo filters a section can pick in Backstage, built only from CSS filter
 * functions. Shared by the site and the server (which validates the id).
 * Each step goes from its neutral value (intensity 0) to `full` (intensity 100).
 */
type Step = [fn: string, neutral: number, full: number, unit?: string];

interface FilterDef { name: string; steps: Step[] }

const defs = {
  revista: { name: 'Revista', steps: [] },
  ninguno: { name: 'Sin filtro', steps: [] },
  bn: { name: 'Blanco y negro', steps: [['grayscale', 0, 1]] },
  noir: { name: 'Noir', steps: [['grayscale', 0, 1], ['contrast', 1, 1.55], ['brightness', 1, .82]] },
  sepia: { name: 'Sepia', steps: [['sepia', 0, 1]] },
  vintage: { name: 'Vintage', steps: [['sepia', 0, .55], ['contrast', 1, 1.1], ['saturate', 1, 1.35], ['brightness', 1, .94], ['hue-rotate', 0, -10, 'deg']] },
  calido: { name: 'Cálido', steps: [['sepia', 0, .32], ['saturate', 1, 1.45], ['hue-rotate', 0, -12, 'deg']] },
  frio: { name: 'Frío', steps: [['saturate', 1, .72], ['hue-rotate', 0, 14, 'deg'], ['brightness', 1, 1.05], ['contrast', 1, 1.06]] },
  vivo: { name: 'Saturado', steps: [['saturate', 1, 2.1], ['contrast', 1, 1.15]] },
  lavado: { name: 'Lavado', steps: [['contrast', 1, .72], ['brightness', 1, 1.14], ['saturate', 1, .65]] },
  contraste: { name: 'Contraste', steps: [['contrast', 1, 1.8], ['saturate', 1, 1.1]] },
  sangre: { name: 'Rojo sangre', steps: [['grayscale', 0, 1], ['sepia', 0, 1], ['saturate', 1, 4.5], ['hue-rotate', 0, -38, 'deg'], ['contrast', 1, 1.1]] },
  psicodelia: { name: 'Psicodelia', steps: [['hue-rotate', 0, 180, 'deg'], ['saturate', 1, 1.9]] },
  negativo: { name: 'Negativo', steps: [['invert', 0, 1]] },
  rayos: { name: 'Rayos X', steps: [['grayscale', 0, 1], ['invert', 0, 1], ['contrast', 1, 1.25]] },
  sueno: { name: 'Sueño', steps: [['blur', 0, 3, 'px'], ['brightness', 1, 1.12], ['saturate', 1, 1.25]] },
} satisfies Record<string, FilterDef>;

export type PhotoFilter = keyof typeof defs;
export const photoFilters = Object.keys(defs) as PhotoFilter[];
export const defaultFilter: PhotoFilter = 'revista';
export const defaultFilterAmount = 70;

export const isPhotoFilter = (value: unknown): value is PhotoFilter =>
  typeof value === 'string' && Object.hasOwn(defs, value);

export const filterName = (filter: PhotoFilter) => defs[filter].name;

/** Whether the filter has an intensity to adjust. */
export const filterAdjustable = (filter: PhotoFilter) => defs[filter].steps.length > 0;

/**
 * The CSS `filter` value for a filter at an intensity of 0–100. Returns
 * undefined for "revista", which keeps the edition's own palette treatment.
 */
export function filterCss(filter: PhotoFilter, amount = defaultFilterAmount): string | undefined {
  if (filter === 'revista') return undefined;
  if (filter === 'ninguno') return 'none';
  const t = Math.min(100, Math.max(0, amount)) / 100;
  const value = defs[filter].steps
    .map(([fn, neutral, full, unit = '']) => `${fn}(${+(neutral + (full - neutral) * t).toFixed(3)}${unit})`)
    .join(' ');
  return value || 'none';
}
