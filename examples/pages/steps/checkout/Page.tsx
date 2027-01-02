import App from './App';

export default () => (
  <div className="container">
    <h1>Checkout</h1>
    <p>
      Each method of a <code>Steps</code> model is a step. <code>pay</code>{' '}
      waits on{' '}
      <code>this.then(this.approve, this.decline, this.timeout())</code>, and
      while it does, <code>approve</code> and <code>decline</code> are callable
      - so their buttons come and go with it. Approving ships and mails the
      receipt in parallel.
    </p>
    <p>
      A decline throws, which runs the undo <code>pay</code> registered and
      restores its fields while the hold stays; <code>declined</code> then waits
      for another card. Stop unwinds everything. The journal is filled by the{' '}
      <code>after</code> hook.
    </p>
    <App />
  </div>
);
