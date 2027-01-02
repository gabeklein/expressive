import App from './App';

export default () => (
  <div className="container">
    <h1>Query</h1>
    <p>
      <code>query</code> is a reactive map of the search params. Reading a key
      subscribes to that key alone; writing or deleting one navigates, pushing a
      history entry as <code>go</code> would.
    </p>
    <p>
      The URL is the only source of truth, so Back walks the sort and filter
      changes in order.
    </p>
    <App />
  </div>
);
