import { Component } from '@expressive/mvc';

import { style } from '../home/style';

type Values = Record<string, string>;

const show = (value: unknown) => JSON.stringify(value);

/** A page, and the commands that reach it - which answer as the inspector does, less ids and times. */
export class Terminal extends Component {
  draft = 'Hello';
  status = 'idle';
  command = '';
  answer: string[] = [];
  busy = false;

  async submit() {
    const frames: Values[] = [];
    const write = (values: Partial<Pick<this, 'draft' | 'status'>>) => {
      Object.assign(this, values);
      frames.push(values as Values);
    };

    write({ status: 'sending' });
    await new Promise((done) => setTimeout(done, 600));
    write({ draft: '', status: 'sent' });

    return frames;
  }

  async ask(command: string, answer: () => unknown) {
    if (this.busy) return;

    this.busy = true;
    this.command = command;
    this.answer = [];

    const result = await answer();

    this.answer = Array.isArray(result) ? result : [show(result)];
    this.busy = false;
  }

  read() {
    const { draft, status } = this;

    return this.ask('["get", "Composer"]', () => ({ draft, status }));
  }

  write() {
    return this.ask('["set", "Composer.draft", "Hi, Ann"]', () => {
      this.draft = 'Hi, Ann';
      return null;
    });
  }

  act() {
    return this.ask('["act", ["call", "Composer.submit"]]', async () => {
      const frames = await this.submit();

      return frames.map(
        (frame, i) => `frame ${i + 1}  ${show(frame)}`
      );
    });
  }

  render() {
    const { act, answer, busy, command, draft, is, read, status, write } = this;

    return (
      <div _both>
        <div _page>
          <input
            _draft
            aria-label="Draft"
            value={draft}
            onInput={(event) => (is.draft = event.currentTarget.value)}
          />
          <span _status>{status}</span>
        </div>
        <div _asks>
          {([['get', read], ['set', write], ['act', act]] as const).map(
            ([label, run]) => (
              <button
                _ask
                key={label}
                type="button"
                disabled={busy}
                onClick={run}>
                {label}
              </button>
            )
          )}
        </div>
        <div _shell aria-live="polite">
          <div>
            <b>$ </b>curl localhost:8080/__inspect
            {command && ` -d '${command}'`}
          </div>
          {command ? (
            answer.map((line, i) => (
              <div _line key={i}>
                {line}
              </div>
            ))
          ) : (
            <div _line>{'[{"id":"ni9yeg","url":"http://localhost:8080/"}]'}</div>
          )}
        </div>
      </div>
    );
  }
}

style(Terminal, ($) => ({
  _both: {
    overflow: 'hidden',
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _page: {
    row: 12,
    justifyContent: 'space-between',
    margin: [20, 20, 16],
    padding: [10, 16, 10, 10],
    background: $.paper,
    edge: true,
    borderRadius: 12
  },
  _draft: {
    flex: 1,
    minWidth: 0,
    padding: [6, 10],
    font: 'inherit',
    color: 'inherit',
    background: $.raised,
    edge: true,
    borderRadius: 8
  },
  _status: { minWidth: 64, textAlign: 'end', color: $.soft },
  _asks: { display: 'flex', gap: 6, padding: [0, 20, 16] },
  _ask: {
    padding: [6, 14],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '20px',
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150 },
    ':hover': { background: $.fill }
  },
  _shell: {
    minHeight: 136,
    padding: [14, 20, 18],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: 1.6,
    overflowWrap: 'anywhere',
    background: $.fill,
    edge: 'Top',
    _b: { color: $.accent }
  },
  _line: { marginTop: 4, color: $.soft }
}));
