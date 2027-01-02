import App from './App';

export default () => (
  <div className="container">
    <h1>Managed Slots</h1>
    <p>
      A callback on <code>set</code> runs on every assignment.{' '}
      <code>throw false</code> rejects the update, and a returned function is
      cleanup, run before the next change - which is all a debounce needs.
    </p>
    <p>
      Both fields are still read and written as plain properties. The rule lives
      with the field it governs.
    </p>
    <App />
  </div>
);
