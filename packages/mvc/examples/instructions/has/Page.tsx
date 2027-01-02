import App from './App';

export default () => (
  <div className="container">
    <h1>Owned Collections</h1>
    <p>
      <code>has(Item)</code> is a pool that spawns and owns its members. Each
      todo is its own Component, so dropping the pool into the tree is the whole
      render - no keys, no row wrapper.
    </p>
    <p>
      The pool is ready once the list activates, so <code>new()</code> adds the
      first todo. An item removes itself with <code>this.set(null)</code>, and
      the pool drops it.
    </p>
    <App />
  </div>
);
