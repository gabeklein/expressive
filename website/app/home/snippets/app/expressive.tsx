// api/notes.ts
import { SQLiteConnection, Type, bool, date, str } from '@expressive/sql';

export class Note extends Type {
  text = str();
  done = bool({ fallback: false });
  added = date.created();

  protected static read() {
    return true; // anyone - return a filter before deploying
  }

  protected static write() {
    return true; // same
  }
}

await SQLiteConnection.new({ Note }, 'notes.db');

// app/index.tsx
import { Component, has } from '@expressive/mvc';
import { asc } from '@expressive/sql';

import { Note } from '../api/notes';

export default class Notes extends Component {
  notes = has<Note>();
  draft = '';

  protected async new() {
    this.notes.push(...(await Note.load({ added: asc() })));
  }

  async add() {
    const { id } = await Note.insert({ text: this.draft });

    this.notes.push(await Note.one({ id }));
    this.draft = '';
  }

  render() {
    const { notes, draft, add, is } = this;

    return (
      <main>
        <input
          value={draft}
          onInput={(e) => (is.draft = e.currentTarget.value)}
        />
        <button onClick={add}>Add</button>
        <ul>
          {notes.map((note) => (
            <Item key={note.id} note={note} />
          ))}
        </ul>
      </main>
    );
  }
}

const Item = ({ note }: { note: Note }) => (
  <li>
    <label>
      <input
        type="checkbox"
        checked={note.done}
        onChange={() => note.set({ done: !note.done })}
      />
      {note.text}
    </label>
  </li>
);
