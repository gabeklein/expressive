import './App.css';

import { Route, Router } from '@expressive/url';

const BOOKS = [
  { title: 'Analysis I', year: 2016, tag: 'math' },
  { title: 'Concrete Mathematics', year: 1994, tag: 'math' },
  { title: 'Structure and Interpretation', year: 1985, tag: 'code' }
];

export default () => (
  <Router>
    <Route as={Catalog} />
  </Router>
);

const Catalog = () => {
  const { query } = Route.get();
  const { url, back } = Router.get();

  const tag = query.get('tag');
  const sort = query.get('sort') ?? 'title';

  const books = BOOKS.filter((book) => !tag || book.tag === tag).sort((a, b) =>
    sort === 'year' ? a.year - b.year : a.title.localeCompare(b.title)
  );

  return (
    <section className="catalog">
      <div className="controls">
        <button onClick={() => query.set('sort', 'title')}>Sort title</button>
        <button onClick={() => query.set('sort', 'year')}>Sort year</button>
        <button onClick={() => query.set('tag', 'math')}>Only math</button>
        <button onClick={() => query.delete('tag')}>Clear tag</button>
      </div>

      <ul className="books">
        {books.map(({ title, year }) => (
          <li key={title}>
            {title} <small>{year}</small>
          </li>
        ))}
      </ul>

      <footer>
        <code>{url}</code>
        <button onClick={() => back()}>Back</button>
      </footer>
    </section>
  );
};
