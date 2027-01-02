import App from './App';

export default () => (
  <div className="container">
    <h1>Private fields</h1>
    <p>
      Sign in, then load your notes. The session token is <code>#token</code>, a
      JavaScript private field: only the class's own methods reach it, and it is
      never rendered, exported by <code>get()</code>, or set from outside.
    </p>
    <p>
      Use <code>#</code> fields from methods. Getters and <code>render()</code>{' '}
      run against a tracking proxy, which cannot read them.
    </p>
    <App />
  </div>
);
