import App from './App';

export default () => (
  <div className="container">
    <h1>Factories</h1>
    <p>
      A function without parameters runs on first access and caches its result.
      An async one suspends while it pends, showing the component's{' '}
      <code>fallback</code>. <code>greeting</code> waits too, because it reads
      the pending <code>user</code>.
    </p>
    <p>
      Pass <code>false</code> and the field reads <code>undefined</code> until
      it resolves, as the follower count does. The fallback belongs on the
      component that owns the pending value; a boundary above would rebuild it
      on every retry.
    </p>
    <App />
  </div>
);
