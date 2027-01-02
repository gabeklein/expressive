import App from './App';

export default () => (
  <div className="container">
    <h1>Owned List</h1>
    <p>
      <code>{'has<string>()'}</code> is an ordered list of plain values,
      addressed by position. Push to append, pop to undo.
    </p>
    <p>
      Reads track precisely: <code>get(-1)</code> updates on a new last entry,{' '}
      <code>size</code> on length.
    </p>
    <App />
  </div>
);
