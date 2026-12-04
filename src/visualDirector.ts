import type { Memory } from './data/memories';

const directions = [
  { style: 'crimson', layout: 'lead', name: 'Fuego lento', line: 'Lo que arde no se olvida.' },
  { style: 'silver', layout: 'reverse', name: 'Grano de plata', line: 'El silencio también deja huella.' },
  { style: 'amber', layout: 'split', name: 'Última luz', line: 'La noche todavía es joven.' },
  { style: 'violet', layout: 'offset', name: 'Ruido nocturno', line: 'Recuerdos a todo volumen.' },
] as const;

const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function directionForMonth(month: string) {
  const ordinal = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  return directions[ordinal % directions.length];
}

export function monthlyIssues(memories: Memory[]) {
  const groups = new Map<string, Memory[]>();
  for (const memory of [...memories].sort((a, b) => b.date.localeCompare(a.date))) {
    const month = memory.date.slice(0, 7);
    const items = groups.get(month);
    if (items) items.push(memory);
    else groups.set(month, [memory]);
  }
  return [...groups].map(([month, items]) => ({
    month,
    label: monthFormat.format(new Date(`${month}-01T00:00:00Z`)),
    direction: directionForMonth(month),
    items,
  }));
}
