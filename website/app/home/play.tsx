import { Component, ref } from '@expressive/mvc';

import { Icon } from '../icon';
import { style } from './style';

interface Session {
  file?: { name: string; html: string };
  html: string;
  length: number;
}

/** A terminal someone types in, once it is in view, below the file they have open. */
export class Play extends Component {
  of: Session = { html: '', length: 0 };
  state: 'waiting' | 'playing' | 'done' = 'waiting';
  runs = 0;

  root = ref<HTMLElement>((element) => {
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;

        this.play();
        observer.disconnect();
      },
      { threshold: 0.4 }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
      clearTimeout(this.timer);
    };
  });

  private timer?: ReturnType<typeof setTimeout>;

  play() {
    this.runs++;
    this.state = 'playing';
    this.timer = setTimeout(this.finish, this.of.length);
  }

  finish() {
    clearTimeout(this.timer);
    this.state = 'done';
  }

  render() {
    const { finish, of, play, root, runs, state } = this;
    const { file, html } = of;
    const done = state == 'done';

    return (
      <figure ref={root} data-play={state}>
        {file && (
          <div _editor key={`file ${runs}`}>
            <small>{file.name}</small>
            <pre tabIndex={0} role="group" aria-label={file.name}>
              <code innerHTML={file.html} />
            </pre>
          </div>
        )}
        <div _terminal>
          <small>Terminal</small>
          <pre
            key={`terminal ${runs}`}
            tabIndex={0}
            role="group"
            aria-label="Terminal">
            <code innerHTML={html} />
          </pre>
          <button type="button" onClick={done ? play : finish}>
            {done ? 'Replay' : 'Skip'}
            <Icon of={done ? 'restart' : 'right'} size={12} />
          </button>
        </div>
      </figure>
    );
  }
}

style(Play, ($) => ({
  _figure: {
    margin: 0,
    overflow: 'hidden',
    background: $.raised,
    edge: true,
    borderRadius: $.radius,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)'
  },
  _terminal: { position: 'relative', background: $.fill },
  _small: {
    display: 'block',
    padding: [10, 16, 0],
    fontFamily: $.mono,
    fontSize: '11px',
    color: $.soft
  },
  _pre: {
    margin: 0,
    padding: [8, 16, 14],
    overflowX: 'auto',
    ':focus-visible': { borderRadius: $.radius }
  },
  _code: {
    display: 'block',
    width: 'max-content',
    padding: 0,
    fontFamily: $.mono,
    fontSize: '12.5px',
    lineHeight: 1.5,
    background: 'none'
  },
  _b: { fontWeight: 400, color: $.soft, userSelect: 'none' },
  _button: {
    row: true,
    gap: 4,
    position: 'absolute',
    top: 6,
    right: 8,
    padding: [4, 8],
    fontSize: '11px',
    color: $.soft,
    borderRadius: 6,
    ':hover': { color: $.ink }
  }
}));
