import { Component } from '@expressive/mvc';

import { style } from '../home/style';

const PACKAGES = [
  {
    name: 'web',
    command: 'dev',
    help: 'Run the app - Vite with HMR. Use `dev build` for production.'
  },
  {
    name: 'env',
    command: 'env',
    help: 'Set up env.d.ts, then check, list and edit .env files without printing secrets.'
  },
  {
    name: 'sql',
    command: 'sql',
    help: 'Check or sync a database schema against your entities.'
  }
];

/** Packages to install, and what `npx expressive` then lists. */
export class Grows extends Component {
  web = true;
  sql = false;

  toggle(name: string) {
    if (name == 'sql') this.sql = !this.sql;
    else this.web = !this.web;
  }

  render() {
    const { sql, toggle, web } = this;
    const installed = PACKAGES.filter(({ name }) =>
      name == 'sql' ? sql : web
    );

    return (
      <div _both>
        <div _packages>
          {(
            [
              ['web', web],
              ['sql', sql]
            ] as const
          ).map(([name, on]) => (
            <button
              _package
              _on={on}
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(name)}>
              @expressive/{name}
            </button>
          ))}
        </div>
        <div _shell aria-live="polite">
          <div>
            <b>$ </b>npx expressive
          </div>
          {installed.length ? (
            <dl>
              {installed.map(({ command, help }) => (
                <div _command key={command}>
                  <dt>{command}</dt>
                  <dd>{help}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p _none>Install one to have the command.</p>
          )}
        </div>
      </div>
    );
  }
}

style(Grows, ($) => ({
  _both: {
    overflow: 'hidden',
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _packages: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    padding: 20
  },
  _package: {
    padding: [6, 14],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '20px',
    color: $.soft,
    background: $.paper,
    edge: true,
    borderRadius: 99,
    $coarse: { minHeight: 44 },
    transition: { background: 150, color: 150 },
    ':hover': { background: $.fill }
  },
  _on: {
    color: $.paper,
    background: $.ink,
    ':hover': { background: $.ink }
  },
  _shell: {
    minHeight: 216,
    padding: [14, 20, 18],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: 1.6,
    background: $.fill,
    edge: 'Top',
    _b: { color: $.accent },
    _dl: { margin: [8, 0, 0] },
    _dd: { margin: 0, color: $.soft }
  },
  _command: {
    display: 'grid',
    gridTemplateColumns: '48px 1fr',
    marginTop: 8
  },
  _none: { margin: [8, 0, 0], color: $.soft }
}));
