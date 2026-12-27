import { Css, type style as Style } from '@expressive/dom';

/** The tokens of `global.css`, and what the shell repeats. */
class Tokens extends Css {
  readonly $bg = '--bg';
  readonly $surface = '--surface';
  readonly $hover = '--surface-2';
  readonly $fg = '--fg';
  readonly $soft = '--fg-soft';
  readonly $muted = '--muted';
  readonly $line = '--border';
  readonly $rule = '--border-2';
  readonly $accent = '--accent';
  readonly $tint = '--accent-soft';
  readonly $mono = '--font-mono';

  /** Example above its source, which starts hidden. */
  readonly $narrow = '@media (max-width: 1000px)';
  /** Navigation above the example. */
  readonly $small = '@media (max-width: 560px)';

  edge(side: '' | 'Top' | 'Bottom' | 'Left' = '') {
    return { [`border${side}`]: '1px solid var(--border)' };
  }
}

const plain: Style.Map<Tokens> = { _svg: { flex: 'none' } };

export const style = Tokens.use(plain);
