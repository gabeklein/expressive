import './App.css';

import { Component, has } from '@expressive/mvc';

export default class TodoList extends Component {
  todos = has(Item);
  draft = '';

  protected new() {
    this.add('Learn Expressive');
  }

  add(text: string = this.draft.trim()) {
    if (!text) return;
    this.todos.add({ text });
    this.draft = '';
  }

  clearDone() {
    for (const item of [...this.todos])
      if (item.done) this.todos.delete(item);
  }

  get remaining() {
    return this.todos.filter((item) => !item.done).length;
  }

  render() {
    const { todos, draft, remaining, clearDone } = this;

    return (
      <div className="card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            this.add();
          }}>
          <input
            value={draft}
            placeholder="Add a task…"
            onInput={(e) => (this.draft = e.currentTarget.value)}
          />
          <button type="submit" aria-label="add">+</button>
        </form>

        <ul>{todos}</ul>

        <footer>
          <small>{remaining} of {todos.size} left</small>
          <button className="ghost" onClick={clearDone}>
            Clear done
          </button>
        </footer>
      </div>
    );
  }
}

class Item extends Component {
  text = '';
  done = false;

  toggle() {
    this.done = !this.done;
  }

  remove() {
    this.set(null);
  }

  render() {
    const { text, done, toggle, remove } = this;

    return (
      <li className={done ? 'done' : ''}>
        <button className="check" onClick={toggle} aria-label="toggle" />
        <span onClick={toggle}>{text}</span>
        <button className="remove" onClick={remove} aria-label="remove">×</button>
      </li>
    );
  }
}
