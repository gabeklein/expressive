import { Component, set } from '@expressive/mvc';

class Profile extends Component {
  fallback = <p>Loading...</p>;

  user = set(async () => {
    const res = await fetch('/api/user/1');

    if (!res.ok)
      throw new Error('Could not find the user.');

    const { first, last } = await res.json();

    return first + " " + last;
  });

  async catch(error: Error) {
    this.fallback = <p>{error.message}</p>;
    await new Promise(() => {}); // the message stays up
  }

  render() {
    return <h1>Hello {this.user}!</h1>;
  }
}

const App = () => <Profile />;
