import './App.css';

import { Model, Component, get, map } from '@expressive/mvc';

const COLS = ['A', 'B', 'C', 'D'];
const ROWS = [1, 2, 3, 4, 5];

export default class Sheet extends Component {
  cells = map(() => new Cell());
  editing = '';

  edit(id: string, input: string) {
    if (!this.cells.has(id)) this.cells.set(id);
    this.cells.get(id)!.input = input;
  }

  render() {
    return (
      <div className="container sheet">
        <h1>Spreadsheet</h1>
        <p>
          Enter a number, text, or a formula like <code>=A1*2+B1</code>.
          Editing a cell recomputes only the cells that reference it.
        </p>

        <table>
          <thead>
            <tr>
              <th />
              {COLS.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r}>
                <th>{r}</th>
                {COLS.map((c) => (
                  <CellView key={c + r} id={c + r} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
}

class Cell extends Model {
  sheet = get(Sheet);
  input = '';

  get value(): number | string {
    const raw = this.input.trim();

    if (!raw) return '';

    if (!raw.startsWith('=')) {
      const n = Number(raw);
      return isNaN(n) ? raw : n;
    }

    // Swap refs for their values. What is left is digits and operators only,
    // checked before it runs.
    const expr = raw.slice(1).replace(/[A-Za-z]+\d+/g, (ref) => {
      const cell = this.sheet.cells.get(ref.toUpperCase()); // subscribes
      const val = cell ? cell.value : 0;
      return typeof val === 'number' && isFinite(val) ? String(val) : '0';
    });

    if (!/^[\d+\-*/(). ]+$/.test(expr)) return '#ERR';

    try {
      const result = Function(`"use strict"; return (${expr})`)();
      if (typeof result !== 'number' || !isFinite(result)) return '#ERR';
      return Math.round(result * 1e4) / 1e4;
    } catch {
      return '#ERR';
    }
  }
}

const CellView = ({ id }: { id: string }) => {
  const sheet = Sheet.get();
  const cell = sheet.cells.get(id);

  return (
    <td>
      {sheet.editing === id ? (
        <input
          autoFocus
          value={cell ? cell.input : ''}
          onInput={(e) => sheet.edit(id, e.currentTarget.value)}
          onBlur={() => (sheet.editing = '')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') sheet.editing = '';
          }}
        />
      ) : (
        <div className="cell" onClick={() => (sheet.editing = id)}>
          {cell ? cell.value : ''}
        </div>
      )}
    </td>
  )
};
