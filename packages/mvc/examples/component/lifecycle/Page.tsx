import App from './App';

export default () => (
  <div className="container">
    <h1>Lifecycle</h1>
    <p>
      <code>new()</code> runs at construction, during server render too. An
      effect declared there waits for commit and runs only on the client - the
      place for timers, listeners and <code>window</code>. <code>ref()</code>{' '}
      fires when its element attaches.
    </p>
    <p>Toggle the probe to watch each one fire, then clean up.</p>
    <App />
  </div>
);
