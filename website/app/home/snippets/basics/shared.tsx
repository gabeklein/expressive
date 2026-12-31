import { Component, Model } from '@expressive/mvc';

class Session extends Model {
  user: string | null = null;

  login() {
    this.user = 'Ada';
  }
}

// One component at the top owns what the whole app shares.
class Global extends Component {
  session = new Session();
}

export default () => (
  <Global>
    <Status />
  </Global>
);

// Owned children are provided with their owner - reach by type.
function Status() {
  const { user, login } = Session.get();

  return user
    ? <p>Signed in as {user}</p>
    : <button onClick={login}>Log in</button>;
}
