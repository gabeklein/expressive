import './App.css';

import { Model, Component } from '@expressive/mvc';
import { Link, Route, Router } from '@expressive/url';

const DOCS = ['charter', 'ledger'];

class Session extends Model {
  user: string | null = null;

  toggle() {
    this.user = this.user ? null : 'Ada';
  }
}

export default class Guarded extends Component {
  session = new Session();
  router = new Router();

  async vet() {
    if (!this.session.user) return '/login';

    await new Promise((resolve) => setTimeout(resolve, 600));

    return DOCS.includes(this.router.path.split('/').pop()!) ? '' : null;
  }

  render() {
    const { vet } = this;

    return (
      <Route as={Frame}>
        <Route as={Lobby} />
        <Route to="login" as={Login} />
        <Route to="vault">
          <Route to=":doc" as={Doc} redirect={vet} fallback={<p className="gate">checking…</p>} />
          <Route none as={VaultNotFound} />
        </Route>
        <Route none as={AppNotFound} />
      </Route>
    );
  }
}

const Frame = (props: { children?: Component.Node }) => (
  <>
    <nav className="nav">
      <Link to="/">Lobby</Link>
      <Link to="/vault/charter">Charter</Link>
      <Link to="/vault/secrets">Secrets</Link>
      <Link to="/missing">Outside vault</Link>
    </nav>
    <div className="view">{props.children}</div>
  </>
);

const Lobby = () => {
  const { user, toggle } = Session.get();

  return (
    <p className="gate">
      {user ? `Signed in as ${user}` : 'Signed out'} -{' '}
      <button onClick={toggle}>{user ? 'Sign out' : 'Sign in'}</button>
    </p>
  );
};

const Login = () => (
  <p className="gate">
    The guard sent you here. Sign in from the lobby, then try the vault again.
  </p>
);

const Doc = () => {
  const { match } = Route.get();

  return <p className="doc">Reading {match?.doc}</p>;
};

const VaultNotFound = () => <p className="gate">No such document in the vault.</p>;

const AppNotFound = () => <p className="gate">No application page matches this URL.</p>;
