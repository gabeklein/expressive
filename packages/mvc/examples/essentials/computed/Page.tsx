import App from './App';

export default () => (
  <div className="container">
    <h1>Computed</h1>
    <p>
      A getter is a computed property. It tracks whatever it reads and
      recomputes only when those inputs change - no <code>useMemo</code>, no
      dependency array.
    </p>
    <p>
      Getters may read other getters: <code>total</code> depends on{' '}
      <code>tip</code>.
    </p>
    <App />
  </div>
);
