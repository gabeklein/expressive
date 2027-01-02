import App from './App';

export default () => (
  <div className="container">
    <h1>Presence</h1>
    <p>
      Click a name to select it; click a status dot to cycle it. The room owns
      its people, keyed by id, and <code>people.set(id)</code> runs the factory
      that creates each one.
    </p>
    <p>
      The detail reads <code>people.get(selected)</code>, which subscribes to
      that key alone.
    </p>
    <App />
  </div>
);
