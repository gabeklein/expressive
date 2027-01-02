import './App.css';

import { Component, get, has } from '@expressive/mvc';

export default class Board extends Component {
  cards = has(Card);
  columns = has(Column);

  // Where a drop would land: a card's key (insert before it) or a column id (append).
  over = '';

  protected new() {
    const { columns } = this;

    columns.add({ id: "todo", label: "To Do", accent: "#6366f1" });
    columns.add({ id: "doing", label: "In Progress", accent: "#f59e0b" });
    columns.add({ id: "review", label: "In Review", accent: "#06b6d4" });
    columns.add({ id: "done", label: "Done", accent: "#10b981" });

    this.add('Ship map + has', 'done');
    this.add('Wire drag and drop', 'doing');
    this.add('Write the migration guide', 'todo');
    this.add('Router guards', 'review');
    this.add('Retire hot (#263)', 'done');
  }

  add(title: string, column: string) {
    this.cards.add({ title, column, order: this.next() });
  }

  // From the current max, not the count: drops insert fractional orders.
  next() {
    return Math.max(0, ...this.cards.map((c) => c.order)) + 1;
  }

  drop(key: string, column: string, target?: Card) {
    this.over = '';

    const card = [...this.cards].find((c) => c.key === key);

    if (!card) return;

    // Clear here, not in onDragEnd: the drop reparents the card's node into
    // another column, and a moved node may never fire dragend.
    card.dragging = false;

    if (card === target) return;

    if (target) {
      const siblings = ordered(this.cards, column).filter((c) => c !== card);
      const prev = siblings[siblings.indexOf(target) - 1];
      card.order = prev ? (prev.order + target.order) / 2 : target.order - 1;
    } else {
      card.order = this.next();
    }

    card.column = column;
  }

  render() {
    return (
      <div className="container kanban">
        <h1>Kanban</h1>
        <p>Drag cards between columns; double-click a card to rename.</p>
        <div className="board">{this.columns}</div>
      </div>
    );
  }
}

// A function, not a method: called with a render proxy's cards, it also
// subscribes that component to their moves.
const ordered = (cards: has.Pool<Card>, column: string) =>
  cards.filter((card) => card.column === column).sort((a, b) => a.order - b.order);

class Card extends Component {
  board = get(Board);

  title = '';
  column = 'todo';
  order = 0;
  editing = false;
  dragging = false;

  rename(title: string) {
    title = title.trim();
    if (title) this.title = title;
    this.editing = false;
  }

  remove() {
    this.set(null);
  }

  render() {
    const { title, editing, dragging, board } = this;
    const over = board.over === this.key && !dragging;

    return (
      <li
        className={`card${dragging ? ' dragging' : ''}${over ? ' over' : ''}`}
        draggable={!editing}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', this.key);
          this.dragging = true;
        }}
        onDragEnd={() => {
          this.dragging = false;
          board.over = '';
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          board.over = this.key;
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          board.drop(e.dataTransfer.getData('text/plain'), this.column, this);
        }}>
        {editing ? (
          <input
            autoFocus
            defaultValue={title}
            onBlur={(e) => this.rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') this.rename(e.currentTarget.value);
              if (e.key === 'Escape') this.editing = false;
            }}
          />
        ) : (
          <>
            <span onDoubleClick={() => (this.editing = true)}>{title}</span>
            <button className="remove" onClick={this.remove} aria-label="delete">
              ×
            </button>
          </>
        )}
      </li>
    );
  }
}

class Column extends Component {
  board = get(Board);

  id = '';
  label = '';
  accent = '';
  draft = '';

  get cards() {
    return ordered(this.board.cards, this.id);
  }

  add() {
    const title = this.draft.trim();
    if (!title) return;

    this.draft = '';
    this.board.cards.add({
      title,
      column: this.id,
      order: this.board.next()
    });
  }

  render() {
    const { cards, label, accent, draft, board } = this;
    const over = board.over === this.id;

    return (
      <section
        className={over ? 'column over-end' : 'column'}
        style={{ '--accent': accent } as any}
        onDragOver={(e) => {
          e.preventDefault();
          board.over = this.id;
        }}
        onDrop={(e) => board.drop(e.dataTransfer.getData('text/plain'), this.id)}>
        <header>
          <h2>{label}</h2>
          <span className="count">{cards.length}</span>
        </header>
        <ul className="cards">{cards}</ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            this.add();
          }}>
          <input
            value={draft}
            placeholder="+ Add a card"
            onInput={(e) => (this.draft = e.currentTarget.value)}
          />
        </form>
      </section>
    );
  }
}
