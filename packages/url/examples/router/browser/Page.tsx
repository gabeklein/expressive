import App from './App';

export default () => (
  <div className="container">
    <h1>Browser history</h1>
    <p>
      <code>BrowserRouter</code> binds the router to the address bar, so Back
      and Forward walk these pages. The projects layout persists across every
      page under <code>/projects</code>.
    </p>
    <p>
      A nested <code>none</code> Route catches misses inside its section; the
      root one catches the rest.
    </p>
    <App />
  </div>
);
