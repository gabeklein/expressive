import App from './App';

export default () => (
  <div className="container">
    <h1>Params</h1>
    <p>
      A <code>:page</code> segment captures whatever sits in that position, and
      the page reads it back off its own route. Handing <code>go</code> an
      object swaps a param in place instead of composing a path.
    </p>
    <p>
      The page instance stays the same while you switch pages, and changes only
      when you leave the section and come back.
    </p>
    <App />
  </div>
);
