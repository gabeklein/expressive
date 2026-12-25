import assert from 'node:assert/strict';
import { PGLiteConnection, Type, str } from '@expressive/postgres';

class User extends Type {
  name = str();
}

const db = await PGLiteConnection.new([User]);
const user = await User.new({ name: 'ann' });

assert.deepEqual((await User.query({ name: 'ann' })).map((x) => x.id), [user.id]);

await db.close();

console.log('postgres: sync, insert and query on PGlite ok');
