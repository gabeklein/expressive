import App from './App';

export default () => (
  <div className="container">
    <h1>Reactive Map</h1>
    <p>
      <code>{'map<string, number>()'}</code> holds values you insert with{' '}
      <code>set(key, value)</code>. Adding a name again bumps its count in
      place.
    </p>
    <p>
      Changing one key notifies only what reads that entry; adding or removing a
      key notifies whatever lists them.
    </p>
    <App />
  </div>
);
