import App from './App';

export default () => (
  <div className="container">
    <h1>Counter</h1>
    <p>
      One class is both the state and the view. Fields are reactive, so{' '}
      <code>this.current++</code> is the whole update.
    </p>
    <p>
      Methods are bound to their instance, so <code>render()</code> can
      destructure them. Click the number to reset.
    </p>
    <App />
  </div>
);
