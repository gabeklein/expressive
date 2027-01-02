import App from './App';

export default () => (
  <div className="container">
    <h1>Computed</h1>
    <p>
      Declare a parameter and <code>set</code> becomes a computed slot:{' '}
      <code>{'set(self => …)'}</code> re-runs whenever a field it read changes,
      where <code>{'set(() => …)'}</code> runs once and caches.
    </p>
    <p>
      Unlike a getter, it can be factored out and reused - <code>money()</code>{' '}
      builds two of these fields.
    </p>
    <App />
  </div>
);
