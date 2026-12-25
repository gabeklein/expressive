import assert from 'node:assert/strict';
import { SQLiteConnection, Type, str } from '@expressive/sql';

class User extends Type {
  name = str();
}

const db = await SQLiteConnection.new([User]);
const user = await User.new({ name: 'ann' });

assert.deepEqual((await User.query({ name: 'ann' })).map((x) => x.id), [user.id]);

await db.close();

console.log('sql: sync, insert and query on node:sqlite ok');
