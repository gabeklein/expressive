import assert from 'node:assert/strict';
import { Job } from '@expressive/job';

class Order extends Job {
  log = [];

  async run(item) {
    this.reserve(item);

    await this;

    return this.log.join(', ');
  }

  async reserve(item) {
    this.log = [...this.log, `reserve ${item}`];
    this.pay();
  }

  async pay() {
    this.log = [...this.log, 'pay'];
  }
}

const order = Order.new();

assert.equal(await order.run('a'), 'reserve a, pay');
assert.equal(order.then.status, 'idle');
assert.equal(order.then.runs, 1);

console.log('job: run + await this ok');
