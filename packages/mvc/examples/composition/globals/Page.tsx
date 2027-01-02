import App from './App';

export default () => (
  <div className="container">
    <h1>App-wide state</h1>
    <p>
      The app's top component owns three states and provides them with itself,
      so anything inside reaches each by type.
    </p>
    <p>
      Each card calls <code>.get()</code> and subscribes only to the fields it
      reads - resize the window and just the first one moves.
    </p>
    <App />
  </div>
);
