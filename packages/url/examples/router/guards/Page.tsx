import App from './App';

export default () => (
  <div className="container">
    <h1>Guards</h1>
    <p>
      A <code>redirect</code> function is an entry guard: returning a path
      redirects, returning nothing admits, and <code>null</code> cedes to the
      scope's <code>none</code> Route.
    </p>
    <p>
      Signed out, both vault links land on sign-in. Signed in, known documents
      open and unknown ones get the vault's not-found page. The current screen
      holds during the check; <code>fallback</code> shows only on a cold load.
    </p>
    <App />
  </div>
);
