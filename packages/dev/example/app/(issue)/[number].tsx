import { Route } from "@expressive/dev";

export default class Issue extends Route {
  number = 0;

  render() {
    const { number } = this;

    return <h1>Issue {number} is a {typeof number}</h1>;
  }
}
