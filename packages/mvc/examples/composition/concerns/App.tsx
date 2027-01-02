import './App.css';

import { Model, Component } from '@expressive/mvc';

const TAGS = ['all', 'math', 'code'];

class Query extends Model {
  text = '';
  tag = 'all';
}

class Catalog extends Model {
  books = [
    { title: 'Analysis I', tag: 'math' },
    { title: 'Structure and Interpretation', tag: 'code' },
    { title: 'Concrete Mathematics', tag: 'math' },
    { title: 'The Art of Computer Programming', tag: 'code' }
  ];

  find(text: string, tag: string) {
    const match = text.trim().toLowerCase();

    return this.books.filter(
      (book) =>
        (tag === 'all' || book.tag === tag) &&
        book.title.toLowerCase().includes(match)
    );
  }
}

class Selection extends Model {
  title: string | null = null;
}

export default class Screen extends Component {
  query = new Query();
  catalog = new Catalog();
  selection = new Selection();

  render() {
    return (
      <section className="screen">
        <Filters />
        <Results />
        <Detail />
      </section>
    );
  }
}

const Filters = () => {
  const {
    is: query,
    text,
    tag: current
  } = Query.get();

  return (
    <div className="filters">
      <input
        value={text}
        placeholder="Search titles"
        onInput={(e) => (query.text = e.currentTarget.value)}
      />
      <div className="tags">
        {TAGS.map((tag) => (
          <button
            key={tag}
            className={tag === current ? 'tag on' : 'tag'}
            onClick={() => (query.tag = tag)}>
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
};

const Results = () => {
  const { text, tag } = Query.get();
  const { find } = Catalog.get();
  const { is: selection, title: selected } = Selection.get();

  const found = find(text, tag);

  return (
    <ul className="results">
      {found.map(({ title }) => (
        <li
          key={title}
          className={title === selected ? 'hit on' : 'hit'}
          onClick={() => (selection.title = title)}>
          {title}
        </li>
      ))}
      {!found.length && <li className="empty">nothing matches</li>}
    </ul>
  );
};

const Detail = () => {
  const { title } = Selection.get();

  return <footer className="detail">{title ?? 'no book selected'}</footer>;
};
