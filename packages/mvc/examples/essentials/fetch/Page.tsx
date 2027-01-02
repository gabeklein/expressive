import App from './App';

export default () => (
  <div className="container">
    <h1>Fetch</h1>
    <p>
      <code>Query</code> does the bookkeeping: waiting, errors, <code>run</code>{' '}
      and <code>reset</code>. <code>HelloQuery</code> extends it and supplies
      only <code>request()</code>, the work specific to this endpoint.
    </p>
    <p>
      <code>HelloQuery.get()</code> reads the instance provided above, and
      destructuring subscribes to those fields.
    </p>
    <App />
  </div>
);
