import './App.css';

import { Model, Component, get, has } from '@expressive/mvc';

class Doc extends Model {
  text = '';

  get words() {
    const words = this.text.trim();

    return words ? words.split(/\s+/).length : 0;
  }
}

class History extends Model {
  doc = get(Doc);
  entries = has<string>();

  write(text: string) {
    this.entries.push(this.doc.text);
    this.doc.text = text;
  }

  undo() {
    const previous = this.entries.pop();

    if (previous !== undefined) this.doc.text = previous;
  }
}

export default class Workspace extends Component {
  open = true;

  render() {
    const { open } = this;

    return (
      <>
        {open && <Editor />}

        <button onClick={() => (this.open = !open)}>
          {open ? 'Close' : 'Open'} editor
        </button>
      </>
    );
  }
}

class Editor extends Component {
  doc = new Doc();
  history = new History();

  render() {
    return (
      <section className="editor">
        <Toolbar />
        <Sheet />
      </section>
    );
  }
}

const Toolbar = () => (
  <header className="toolbar">
    <Undo />
    <Words />
  </header>
);

const Undo = () => {
  const {
    undo,
    entries: { size }
  } = History.get();

  return (
    <button disabled={!size} onClick={undo}>
      Undo {size || ''}
    </button>
  );
};

const Words = () => {
  const { words } = Doc.get();

  return <small>{words} words</small>;
};

const Sheet = () => {
  const { text } = Doc.get();
  const { write } = History.get();

  return (
    <textarea
      rows={3}
      value={text}
      placeholder="Write something, then undo it…"
      onInput={(e) => write(e.currentTarget.value)}
    />
  );
};
