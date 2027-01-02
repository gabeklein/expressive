import App from './App';

export default () => (
  <div className="container">
    <h1>Unmanaged fields</h1>
    <p>
      Type, then pause - the draft saves itself. A <code>_</code> prefix opts a
      field out of state, so <code>_timer</code> can be replaced or cleared
      without a render.
    </p>
    <p>
      <code>delay</code> stays state, but the effect reads it through{' '}
      <code>is</code>, a silent read. Moving the slider sets the next save's
      delay without restarting a pending one.
    </p>
    <App />
  </div>
);
