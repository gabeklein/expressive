import App from './App';

export default () => (
  <div className="container">
    <h1>Injection</h1>
    <p>
      An activated instance <em>is</em> an element, so you render one by putting
      it in the tree. The field holding it is the switch: assign a different
      instance and the view swaps.
    </p>
    <p>
      Type in one, switch, come back - the text is still there. The workspace
      owns both instances, and only their placement changed.
    </p>
    <App />
  </div>
);
