import './App.css';

import { Component, set } from '@expressive/mvc';

export default () => (
  <>
    <Profile />
    <Sidebar />
  </>
);

class Profile extends Component {
  fallback = <p className="pending">loading profile…</p>;

  user = set(async () => {
    return await after(700, { name: 'Ada Lovelace', role: 'Engineer' });
  });

  greeting = set(() => {
    const [first] = this.user.name.split(' ');

    return `Welcome back, ${first}`;
  });

  render() {
    const { user, greeting } = this;

    return (
      <section className="card">
        <h2>{greeting}</h2>
        <small>{user.role}</small>
      </section>
    );
  }
}

class Sidebar extends Component {
  followers = set(async () => {
    return await after(1500, 1204);
  }, false);

  render() {
    const { followers } = this;

    return (
      <p className="pending">
        {followers === undefined
          ? 'counting followers…'
          : `${followers.toLocaleString()} followers`}
      </p>
    );
  }
}

function after<T>(ms: number, value: T) {
  return new Promise<T>((resolve) => setTimeout(resolve, ms, value));
}
