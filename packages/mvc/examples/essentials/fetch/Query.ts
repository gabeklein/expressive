import { Model } from '@expressive/mvc';

// Most async work has the same shape - we wait for a response, get
// something back, sometimes get an error. Query handles that scaffolding
// so any specific endpoint only plugs in the part that's actually different.

export abstract class Query<T = unknown> extends Model {
  // Three flags covering the lifecycle of a request.
  // A component reading any of these refreshes when it changes.
  response?: T = undefined;
  error?: Error = undefined;
  waiting = false;

  // Subclasses supply the actual fetch. Whatever you return
  // becomes `response`; throw to populate `error`.
  abstract request(): Promise<T>;

  // Call `run()` to kick things off. Assignments to `this` along the
  // way refresh anyone subscribed - no manual notify, no setState.
  async run() {
    this.waiting = true;
    this.error = undefined;

    try {
      this.response = await this.request();
    } catch (error) {
      this.error = error instanceof Error ? error : new Error(String(error));
    } finally {
      this.waiting = false;
    }
  }

  reset() {
    this.response = undefined;
    this.error = undefined;
  }
}
