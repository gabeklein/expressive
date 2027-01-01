import assert from 'node:assert/strict';
import { Memory, Type, str } from '@expressive/orm';
import { Builder } from '@expressive/orm/driver';

class User extends Type {
  name = str();
}

const db = Memory.new([User]);
const user = await User.new({ name: 'ann' });

await user.set({ name: 'bea' });

assert.deepEqual((await User.query({ name: 'bea' })).map((x) => x.id), [user.id]);
assert.equal(await db.transaction(() => User.count()), 1);
assert.equal((await db.transaction(async () => { await null; return User.query(); })).length, 1);
assert.equal(typeof Builder, 'function');

db.close();

console.log(`orm: insert, update, query and transaction in memory on ${typeof Bun == 'undefined' ? 'node' : 'bun'} ok`);
