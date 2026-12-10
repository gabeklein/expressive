import { Route } from "@expressive/dev";

export default class Issue extends Route {
  params = { number: 0 };

  render() {
    const { number } = this.params;

    return <h1>Issue {number} is a {typeof number}</h1>;
  }
}
