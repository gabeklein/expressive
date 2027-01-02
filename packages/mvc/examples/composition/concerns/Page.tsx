import App from './App';

export default () => (
  <div className="container">
    <h1>Separation of Concerns</h1>
    <p>
      This screen has three concerns - what is asked for, what there is to show,
      and what the reader picked - so it has three classes, and the screen owns
      one of each.
    </p>
    <p>
      Only <code>Results</code> needs all three. The filter bar cannot reach the
      selection and the detail pane cannot see the query, because neither asked
      for it.
    </p>
    <App />
  </div>
);
