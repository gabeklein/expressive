import App from './App';

export default () => (
  <div className="container">
    <h1>Nested Model</h1>
    <p>
      A field holding <code>new Doc()</code> is state the parent <em>owns</em>:
      built with it, destroyed with it. It joins the parent's context too, so
      the toolbar two levels down finds both the doc and the history.
    </p>
    <p>
      Close the editor and both go with it: reopen to an empty sheet and no
      history.
    </p>
    <App />
  </div>
);
