import { Css } from '@expressive/web';

/**
 * The `Css` pack of `Prose` and `Docs`, to style pieces that match them.
 *
 * Use it as is, or extend it with names of your own. Its variables are `--mdx-*` in CSS, for a site to set.
 * Their values come with either, and colors follow the page's `color-scheme`.
 */
export class Theme extends Css {
  readonly $ink = '--mdx-ink';
  readonly $soft = '--mdx-soft';
  /** The page `Docs` fills. */
  readonly $paper = '--mdx-paper';
  /** The link to the page, or heading, shown. */
  readonly $accent = '--mdx-accent';
  /** Behind code, tables and the sidebar. */
  readonly $raised = '--mdx-raised';
  /** Behind inline code, table heads and a control under the pointer. */
  readonly $fill = '--mdx-fill';
  readonly $line = '--mdx-line';
  readonly $mono = '--mdx-mono';
  readonly $radius = '--mdx-radius';
  /** Between blocks. */
  readonly $gap = '--mdx-gap';
  /** Left above a heading a link scrolls to. */
  readonly $offset = '--mdx-offset';

  /** No room beside the page for its contents. */
  readonly $medium = '@media (max-width: 1279px)';
  /** Nor for the sidebar. */
  readonly $narrow = '@media (max-width: 767px)';

  row(gap?: number) {
    return { display: 'flex', alignItems: 'center', gap };
  }

  /** A line around, or along one side. */
  edge(side: '' | 'Top' | 'Bottom' | 'InlineStart' | 'InlineEnd' = '') {
    return { [`border${side}`]: ['1px', 'solid', 'var(--mdx-line)'] };
  }

  /** A button without the browser's look. */
  bare() {
    return {
      font: 'inherit',
      color: 'inherit',
      background: 'none',
      border: 0,
      padding: 0,
      cursor: 'pointer'
    };
  }
}

class Own extends Theme {
  /** Room beside the page for its contents. */
  readonly $wide = '@media (min-width: 1280px)';
  /** Room for the sidebar beside the page. */
  readonly $roomy = '@media (min-width: 768px)';

  heading(fontSize: string) {
    return {
      fontSize,
      fontWeight: 600,
      lineHeight: 1.33,
      color: 'var(--mdx-ink)',
      scrollMarginTop: 'var(--mdx-offset)'
    };
  }

  /** What stays in view as the page passes under it, fading out below a line. */
  shelf() {
    return {
      background: 'var(--mdx-paper)',
      '::before': {
        content: "''",
        position: 'absolute',
        inset: ['100%', 0, 'auto'],
        height: 28,
        background: 'linear-gradient(var(--mdx-paper) 8px, transparent)',
        pointerEvents: 'none'
      },
      '::after': {
        content: "''",
        position: 'absolute',
        inset: ['auto', 10, 0],
        height: 2,
        borderRadius: 2,
        background: 'var(--mdx-line)'
      }
    };
  }

  /** Text beside the page. */
  aside() {
    return { fontSize: '0.875rem', lineHeight: '20px' };
  }

  /** The link to what is shown. */
  current() {
    return { fontWeight: 500, color: 'var(--mdx-accent)' };
  }
}

export const style = Own.use({
  $ink: 'light-dark(#121316, #ebebeb)',
  $soft: 'light-dark(#646973, #b0b0b0)',
  $paper: 'light-dark(#fafafa, #121212)',
  $accent: 'light-dark(#3457d5, #93a7ff)',
  $raised: 'light-dark(#f3f4f6, #191919)',
  $fill: 'light-dark(#eaecef, #262626)',
  $line: 'light-dark(rgb(176 181 191 / 0.45), rgb(102 102 102 / 0.4))',
  $mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  $radius: '12px',
  $gap: '20px',
  $offset: '28px',
  _summary: {
    cursor: 'pointer',
    listStyle: 'none',
    '::-webkit-details-marker': { display: 'none' }
  }
});
