import './App.css';

import { Component } from '@expressive/mvc';

import { Query } from './Query';

class HelloQuery extends Query<string> {
  async request() {
    const res = await fetch('https://randomuser.me/api?nat=us&results=1');
    const { first, last } = (await res.json()).results[0].name;
    return `Hello ${first} ${last}`;
  }
}

const Example = () => {
  const { response, error, waiting, reset, run } = HelloQuery.get();

  if (response) 
    return (
      <p className="fetch-result">
        <span>Server said: {response}</span>
        <button onClick={reset}>Reset</button>
      </p>
    )

  if (error) 
    return (
      <p className="fetch-result">
        <span>Error: {error.message}</span>
        <button onClick={reset}>Reset</button>
      </p>
    )

  if (waiting) 
    return <p className="fetch-status">Sent. Waiting on response...</p>

  return (
    <button className="fetch-action" onClick={run}>Say hello to server</button>
  )
};

export default () => (
  <Component for={HelloQuery}>
    <Example />
  </Component>
);
