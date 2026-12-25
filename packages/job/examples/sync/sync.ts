import { get, has, Model, set } from '@expressive/mvc';
import { Job } from '@expressive/job';

import { api, type Item } from './services';

export class Feed extends Model {
  items = has<Item>();

  // Feed does not extend Job, so a plain method - a step calls it inline, outside callers too
  known(id: string) {
    return this.items.any((item) => item.id == id);
  }
}

// Sync already extends Feed, so it cannot extend Job - it holds a Job as a field, owned like any child Model
export class Sync extends Feed {
  token = set<string>();                  // pending until assigned - a step reading it waits
  pull = new Pull();                      // `sync.pull.run()` runs it; `await sync.pull` starts or joins
}

export class Pull extends Job {
  sync = get(Sync);                       // the owner, found upstream
  cursor = '';
  acked = '';

  async run() {
    this.page();

    // the tail runs on every outcome - a failed pull starts over
    try {
      await this;
    } catch (error) {
      this.cursor = '';
      throw error;
    }
  }

  protected async page() {
    const { sync } = this;
    const page = await api.page(this.cursor, { token: sync.token, signal: this.then.signal });
    let more = page.next !== undefined;

    // the owner is another Model: a write to it is unmanaged, so an unwind leaves it
    sync.items.push(...page.items.filter((item) => !sync.known(item.id)));
    this.cursor = page.next || this.cursor;

    if (more)
      this.page();                        // a step scheduling itself - loops until the last page
    else
      this.ack();
  }

  protected async ack() {
    await api.ack(this.cursor, { signal: this.then.signal });
    this.acked = this.cursor;
  }

  // run returns nothing - the run resolves with undefined; the data is in fields
}
