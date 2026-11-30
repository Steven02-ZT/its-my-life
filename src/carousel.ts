import type { Memory } from './data/memories';
import { site } from './data/memories';
import { formatDate, memoryUrl } from './utils';

const WIDTH = 1080;
const HEIGHT = 1350;

function canvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas no está disponible en este navegador.');
  return context;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo cargar la imagen del carrusel.'));
    image.src = src;
  });
}

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, memory: Memory): void {
  const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  ctx.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
  const gradient = ctx.createLinearGradient(0, 350, 0, HEIGHT);
  gradient.addColorStop(0, 'rgba(8,8,9,0)');
  gradient.addColorStop(1, 'rgba(8,8,9,.94)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ef4b35';
  ctx.fillRect(72, 96, 180, 13);
  text(ctx, formatDate(memory.date).toUpperCase(), 72, 150, 25, '#efece4', '500 25px "DM Mono", monospace');
  text(ctx, memory.title.toUpperCase(), 72, 1040, 110, '#efece4', '600 110px Oswald, sans-serif', 920, 0);
  text(ctx, '01 / 03', 72, 1210, 24, '#efece4', '400 24px "DM Mono", monospace');
  brand(ctx, 1210);
}

function text(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number, lineHeight: number,
  color: string, font: string, maxWidth = 936, spacing = 4,
): void {
  ctx.fillStyle = color;
  ctx.font = font;
  wrapText(ctx, value, x, y, maxWidth, lineHeight).forEach((line, index) => {
    if (spacing) ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(line, x, y + index * lineHeight);
  });
  ctx.letterSpacing = '0px';
}

function wrapText(ctx: CanvasRenderingContext2D, value: string, _x: number, _y: number, maxWidth: number, _lineHeight: number): string[] {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  words.forEach(word => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  });
  if (line) lines.push(line);
  return lines;
}

function brand(ctx: CanvasRenderingContext2D, y: number, color = '#ef4b35'): void {
  ctx.textAlign = 'right';
  text(ctx, `${site.title.toUpperCase()} · ${site.names.toUpperCase()}`, 1008, y, 24, color, '500 21px "DM Mono", monospace', 600, 2);
  ctx.textAlign = 'left';
}

function drawStory(canvas: HTMLCanvasElement, memory: Memory): void {
  const ctx = canvasContext(canvas);
  ctx.fillStyle = '#0a0909';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = '#ef4b35';
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, WIDTH - 108, HEIGHT - 108);
  text(ctx, 'MEMORIA / 02', 92, 150, 32, '#ef4b35', '500 24px "DM Mono", monospace');
  text(ctx, memory.title, 92, 285, 120, '#efece4', '600 96px Oswald, sans-serif', 896, 0);
  ctx.fillStyle = '#ef4b35';
  ctx.fillRect(92, 570, 76, 10);
  text(ctx, memory.caption, 92, 665, 65, '#b8b2a7', '400 42px "DM Mono", monospace', 850, 0);
  text(ctx, `${formatDate(memory.date)} · ${memory.location}`, 92, 1150, 32, '#efece4', '400 23px "DM Mono", monospace', 900);
  brand(ctx, 1230);
}

function drawLink(canvas: HTMLCanvasElement, memory: Memory): void {
  const ctx = canvasContext(canvas);
  ctx.fillStyle = '#ef4b35';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  text(ctx, 'NO ES SOLO UNA FOTO.', 72, 160, 70, '#0a0909', '600 68px Oswald, sans-serif', 900, 2);
  text(ctx, 'Es nuestro pequeño archivo contra el olvido.', 72, 350, 118, '#0a0909', '600 98px Oswald, sans-serif', 920, 0);
  text(ctx, 'LEER ESTA MEMORIA', 72, 850, 30, '#0a0909', '500 26px "DM Mono", monospace');
  text(ctx, memoryUrl(memory), 72, 925, 38, '#0a0909', '400 25px "DM Mono", monospace', 900, 0);
  text(ctx, '03 / 03', 72, 1210, 24, '#0a0909', '500 24px "DM Mono", monospace');
  brand(ctx, 1210, '#0a0909');
}

async function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error('No se pudo generar el PNG.')), 'image/png'));
}

export async function generateCarousel(memory: Memory): Promise<Blob[]> {
  await document.fonts.ready;
  const image = await loadImage(memory.image);
  const slides: Blob[] = [];
  for (let index = 0; index < 3; index++) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    if (index === 0) drawCover(canvasContext(canvas), image, memory);
    if (index === 1) drawStory(canvas, memory);
    if (index === 2) drawLink(canvas, memory);
    slides.push(await toBlob(canvas));
  }
  return slides;
}
