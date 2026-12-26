import { Route } from "@expressive/dev";

import { enter } from "./_index";
import { total } from "./_ledger";

export default class Vault extends Route {
  shown = "";

  async run(call: () => Promise<unknown>) {
    try {
      this.shown = String(await call());
    } catch (error) {
      this.shown = (error as Error).message;
    }
  }

  render() {
    const { shown, run } = this;

    return (
      <>
        <h1>Vault</h1>
        <button onClick={() => run(enter)}>Enter</button>
        <button onClick={() => run(total)}>Total</button>
        <output>{shown}</output>
      </>
    );
  }
}
