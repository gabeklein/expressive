import { readFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';

import { card, HEIGHT, WIDTH } from './card';

const font = (name: string, weight: 500 | 800, file: string) =>
  readFile(new URL(`./fonts/${file}.ttf`, import.meta.url)).then((data) => ({
    name,
    weight,
    style: 'normal' as const,
    data
  }));

/** The card shown where the site is linked. */
export async function drawCard() {
  const svg = await satori(card() as any, {
    width: WIDTH,
    height: HEIGHT,
    fonts: await Promise.all([
      font('Nunito', 800, 'nunito-800'),
      font('DM Sans', 800, 'dm-sans-800'),
      font('IBM Plex Mono', 500, 'ibm-plex-mono-500')
    ])
  });

  return new Resvg(svg).render().asPng();
}
