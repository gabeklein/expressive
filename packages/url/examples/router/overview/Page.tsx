import App from './App';

export default () => (
  <div className="container">
    <h1>Router</h1>
    <p>
      Routes are nested Components. The first matching sibling wins, so{' '}
      <code>user/new</code> sits before <code>user/:name</code>, and the final{' '}
      <code>none</code> route handles everything else.
    </p>
    <p>
      <code>Router</code> keeps navigation in memory. Use{' '}
      <code>BrowserRouter</code> when the address bar participates.
    </p>
    <App />
  </div>
);
