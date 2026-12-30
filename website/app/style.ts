import type { style as Style } from '@expressive/web';
import { Theme } from '@expressive/mdx';

/** A color let through to what is behind it. */
export const fade = (color: string, percent: number) =>
  `color-mix(in oklab, ${color} ${percent}%, transparent)`;

export class Site extends Theme {
  readonly $purple = '--purple';

  readonly $sm = '@media (min-width: 640px)';
  readonly $md = '@media (min-width: 768px)';
  readonly $lg = '@media (min-width: 1024px)';
  readonly $xl = '@media (min-width: 1280px)';
  /** A finger, not a mouse. */
  readonly $coarse = '@media (pointer: coarse)';
  readonly $still = '@media (prefers-reduced-motion: reduce)';

  pill([block, inline]: [number, number]) {
    return {
      row: true,
      justifyContent: 'center',
      padding: [block, inline],
      borderRadius: 99,
      whiteSpace: 'nowrap'
    };
  }

  /** The display face, tight. */
  face(fontSize: number | string) {
    return {
      fontFamily: 'Rubik, sans-serif',
      fontSize,
      fontWeight: 700,
      lineHeight: 1.2,
      letterSpacing: '-0.025em'
    };
  }
}

/** What elements start from, in place of the browser's look. */
export const plain: Style.Map<Site> = {
  _button: { bare: true },
  _h1: { margin: 0 },
  _h2: { margin: 0 },
  _h3: { margin: 0 },
  _p: { margin: 0 },
  _svg: { flex: 'none' }
};

export const style = Site.use(plain);
