import type { Component } from '@expressive/mvc';

import { fade } from '../style';
import { Reveal } from './reveal';
import { style } from './style';

/** In pixels a second. */
const SPEEDS = [30, 27, 33];

/** About how wide a row is, by its letters and the space around each name. */
const lengthOf = (row: string) => row.length * 8.4 + row.split(' ').length * 34;

/** Everything a kind of app asks for, going by. */
export function Complicated({
  title,
  wrap,
  of,
  children
}: {
  title: string;
  /** Too long for one line on a phone. */
  wrap?: boolean;
  /** Rows of names, each split by spaces. */
  of: string[];
  children?: Component.Node;
}) {
  return (
    <section>
      <Reveal _head>
        <h2 _wrap={wrap}>
          {title}
          <span>.</span>
        </h2>
      </Reveal>
      <div _rows>
        {of.map((row, i) => (
          <div _row key={i}>
            <div
              _track
              style={{
                animationDuration: `${lengthOf(row) / SPEEDS[i % SPEEDS.length]}s`,
                animationDirection: i % 2 ? 'reverse' : 'normal'
              }}>
              {`${row} ${row}`.split(' ').map((name, i) => (
                <span _hook key={i}>
                  {name}
                </span>
              ))}
            </div>
          </div>
        ))}
        <div _veil />
      </div>
      <Reveal _foot>
        <p _lead>{children}</p>
      </Reveal>
    </section>
  );
}

style(Complicated, ($) => {
  const band = `color-mix(in srgb, ${$.ink} 4%, ${$.paper})`;
  const clear = fade(band, 0);

  return {
    _section: { overflow: 'hidden' },
    _head: {
      padding: [48, 24, 0],
      textAlign: 'center',
      $md: { padding: [80, 24, 0] }
    },
    _h2: {
      fontSize: 'clamp(1.4rem, 6vw, 3rem)',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      $md: { fontSize: 'clamp(1.4rem, 6vw, 3rem)' }
    },
    _wrap: { whiteSpace: 'normal', textWrap: 'balance' },
    _rows: {
      position: 'relative',
      display: 'grid',
      gap: 12,
      margin: [24, 0],
      padding: [20, 0],
      background: fade($.ink, 4),
      $md: { gap: 16, margin: [40, 0], padding: [32, 0] }
    },
    _row: {
      overflow: 'hidden',
      contentVisibility: 'auto',
      containIntrinsicHeight: 34
    },
    /** Fades the ends of each row, where a mask would cost every frame. */
    _veil: {
      position: 'absolute',
      inset: 0,
      pointerEvents: 'none',
      background: `linear-gradient(to right, ${band}, ${clear} 12% 88%, ${band})`
    },
    _track: {
      display: 'flex',
      gap: 12,
      width: 'max-content',
      animation: 'marquee 34s linear infinite',
      $still: { animation: 'none' }
    },
    _hook: {
      padding: [6, 14],
      fontFamily: $.mono,
      fontSize: '0.875rem',
      lineHeight: '20px',
      color: $.soft,
      background: fade($.paper, 60),
      edge: true,
      borderRadius: 99
    },
    _foot: {
      maxWidth: 720,
      margin: [0, 'auto'],
      padding: [0, 24, 48],
      textAlign: 'center',
      _lead: { textWrap: 'balance' },
      $md: { paddingBottom: 80 }
    }
  };
});
