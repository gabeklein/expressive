import { Component, get } from '@expressive/mvc';

class Session extends Component {
  user = 'Ann';
}

class Greeting extends Component {
  session = get(Session);

  render() {
    return <p>Hello, {this.session.user}</p>;
  }
}

const App = () => (
  <Session>
    <Greeting />
    {/* The rest of the app goes here.
        Anything inside finds this Session. */}
  </Session>
);
