import App from './App';

export default () => (
  <div className="container">
    <h1>Downstream</h1>
    <p>
      A <code>true</code> flips the lookup around:{' '}
      <code>get(Candidate, true)</code> collects every candidate mounted inside,
      and tracks arrivals and departures on its own.
    </p>
    <p>
      A callback vets each arrival. Write-ins return <code>false</code> from it,
      so they render and can be chosen, but never join the roster.
    </p>
    <App />
  </div>
);
