import { Model } from '@expressive/mvc';

export abstract class Query<T = unknown> extends Model {
  response?: T = undefined;
  error?: Error = undefined;
  waiting = false;

  abstract request(): Promise<T>;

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
