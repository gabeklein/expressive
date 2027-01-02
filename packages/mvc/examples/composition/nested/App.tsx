import './App.css';

import { Model, Component, get, has } from '@expressive/mvc';

export default () => (
  <div className="container">
    <h1>Nested Model</h1>
    <p>
      A state-typed field is state the parent <em>owns</em>: built with it,
      destroyed with it. <code>new Doc()</code> is the ownership form -{' '}
      <code>Doc.new()</code> would make a private instance with no context at all.
    </p>
    <p>
      Ownership also places it. Nothing here provides a Doc or a History, yet the
      toolbar two levels down finds both - a child joins whatever context its
      parent belongs to, so providing the parent provides its children. Siblings
      find each other the same way: the history writes to its Doc.
    </p>
    <Workspace />
    <small>
      Close the editor and both go with it: reopen to an empty sheet and no
      history. Neither child had to unregister or clean up after itself - their
      lifetime was their owner's all along.
    </small>
  </div>
);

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

class Workspace extends Component {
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
