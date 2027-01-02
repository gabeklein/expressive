import App from './App';

export default () => (
  <div className="container">
    <h1>Transitions</h1>
    <p>
      Each wing takes 700ms to unlock. Navigation is non-urgent, so the current
      screen holds until the next is ready, then address and page swap together.{' '}
      <code>Router.navigate</code> returns a promise that settles once the new
      page shows, which drives <code>navigating</code> and the bar.
    </p>
    <p>
      Untick the box to commit urgently instead: the address jumps at once, and
      the wing shows its fallback while it unlocks. A cold load always shows it,
      with no previous screen to hold.
    </p>
    <App />
  </div>
);
