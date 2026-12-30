import { afterEach, describe, expect, it, test, vi } from 'vitest';

import { PGlite } from '@electric-sql/pglite';

import { asc, bool, date, desc, equal, greaterThan, index, isIn, isLike, isNull, join, json, key, lessThan, notEqual, notIn, notNull, now, num, one, orNull, Query, str, Type, uuid, View } from '@expressive/orm';
import type { Connection } from '@expressive/sql';

import { PGLiteConnection } from './PGLiteConnection';

const isWatchMode = process.env.VITEST_MODE === 'WATCH';

const shared = new PGlite();
let current: TestConnection | undefined;

afterEach(async () => current?.close());

class TestConnection extends PGLiteConnection {
  constructor(using: Connection.Types){
    super(using, shared);
    current = this;
  }

  async close(): Promise<void> {
    this.set(null);
    await this._unlisten;
    await shared.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  }
}

describe("raw", () => {
  it("will bind values as numbered parameters", async () => {
    class Post extends Type {
      author = str();
    }

    const { run, get, sql, all, any, list } = (await TestConnection.new([Post])).raw;

    expect(await run`INSERT INTO post (author) VALUES (${"ann"}), (${"bob"})`).toBe(2);

    const query = get`
      SELECT author FROM post
      WHERE ${all(sql`author <> ${"zed"}`, any(sql`author IN ${list(["bob", "cat"])}`))}`;

    expect(await query).toEqual([{ author: "bob" }]);
    expect(String(query).replace(/\s+/g, " ")).toContain("( author <> $1 AND (author IN ($2, $3)) )");
    expect(await get`SELECT author FROM post WHERE ${all()} AND author NOT IN ${list([])} AND NOT ${any()}`).toHaveLength(2);
  })
})

describe("session", () => {
  it("will hold statements outside a session for a transaction on its own PGlite", async () => {
    class Item extends Type {
      name = str();
    }

    const lite = new PGlite();
    const db = await PGLiteConnection.new([Item], lite);
    const log: string[] = [];
    const exec = lite.exec.bind(lite);
    const query = lite.query.bind(lite);
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);
    let entered!: () => void;
    const inside = new Promise<void>(resolve => entered = resolve);

    vi.spyOn(lite, "exec").mockImplementation(async (sql, ...rest) => {
      log.push(sql);
      return exec(sql, ...rest);
    });

    vi.spyOn(lite, "query").mockImplementation(async (sql, ...rest) => {
      log.push(sql);
      return query(sql, ...rest) as never;
    });

    const transaction = db.session(() => db.transaction(async () => {
      entered();
      await held;
    }), lite);

    await inside;

    const outside = db.prepare('SELECT 1').all();

    await new Promise(res => setTimeout(res, 20));
    release();
    await Promise.all([transaction, outside]);

    expect(log).toEqual(["BEGIN", "COMMIT", "SELECT 1"]);

    await db.close();
    await lite.close();
  })

  it("will join a transaction another connection opened on the same PGlite", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const lite = new PGlite();
    const a = await PGLiteConnection.new([A], lite);
    const b = await PGLiteConnection.new([B], lite);

    await expect(a.transaction(async () => {
      await A.new({ name: "a" });
      await B.new({ name: "b" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    expect(await A.count()).toBe(0);
    expect(await B.count()).toBe(0);

    await a.close();
    await b.close();
    await lite.close();
  })

  it("will rejoin its own PGlite's transaction from a nested session on it", async () => {
    class Item extends Type {
      name = str();
    }

    const lite = new PGlite();
    const other = new PGlite();
    const db = await PGLiteConnection.new([Item], lite);

    await other.exec(db.schema);

    await expect(db.transaction(async () => {
      const outer = db._journal();

      await db.session(() => db.session(async () => {
        expect(db._journal()).toBe(outer);
        await Item.insert({ name: "inner" });
      }, lite), other);

      throw new Error("nope");
    })).rejects.toThrow("nope");

    expect(await Item.count()).toBe(0);

    await db.close();
    await lite.close();
    await other.close();
  })

  it("will refuse a session client that isn't a PGlite", async () => {
    class User extends Type {
      name = str();
    }

    const db = PGLiteConnection.new([User], shared);
    const fn = vi.fn();

    await expect(db.session(fn, { query(){} })).rejects.toThrow("PGLiteConnection runs a session on a PGlite - this has no query() and exec().");
    await expect(db.session(fn, {})).rejects.toThrow("PGLiteConnection runs a session on a PGlite");
    expect(fn).not.toHaveBeenCalled();

    await db.close();
  })

  it("will refuse to sync inside a session with a client", async () => {
    class User extends Type {
      name = str();
    }

    const db = PGLiteConnection.new([User], shared);
    const other = new PGlite();

    await expect(db.session(() => db.sync(), other)).rejects.toThrow("PGLiteConnection can't sync inside a session - sync outside one, or from a deploy step.");
    await expect(db.session(async () => { await db }, other)).rejects.toThrow("PGLiteConnection can't sync inside a session - await it outside one, or sync from a deploy step.");

    await db.close();
    await other.close();
    await shared.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  })

  it("will refuse to sync inside a transaction on its PGlite", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const a = await TestConnection.new([A]);
    const b = PGLiteConnection.new([B], shared);

    await expect(a.transaction(() => b.sync())).rejects.toThrow("PGLiteConnection can't sync inside a transaction - sync before one, or from a deploy step.");
    await expect(a.transaction(async () => { await b })).rejects.toThrow("PGLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    expect(b.ready).toBe(false);

    await b;

    expect(await B.count()).toBe(0);

    await b.close();
    await a.close();
  })

  it("will refuse to wait inside a transaction for a sync started outside", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const a = await TestConnection.new([A]);
    const b = PGLiteConnection.new([B], shared);
    let enter!: () => void;
    let proceed!: () => void;
    const entered = new Promise<void>(res => enter = res);
    const gate = new Promise<void>(res => proceed = res);

    const transaction = a.transaction(async () => {
      enter();
      await gate;
      await b;
    });

    await entered;

    const outside = Promise.resolve(b);

    await new Promise(res => setTimeout(res));
    proceed();

    await expect(transaction).rejects.toThrow("PGLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;

    expect(b.ready).toBe(true);
    expect(await B.count()).toBe(0);

    await b.close();
    await a.close();
  })

  it("will refuse to wait for a sync started outside from a session on another PGlite inside a transaction", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const a = await TestConnection.new([A]);
    const b = PGLiteConnection.new([B], shared);
    const other = new PGlite();
    let enter!: () => void;
    let proceed!: () => void;
    const entered = new Promise<void>(res => enter = res);
    const gate = new Promise<void>(res => proceed = res);

    const transaction = a.transaction(async () => {
      enter();
      await gate;
      await b.session(async () => { await b }, other);
    });

    await entered;

    const outside = Promise.resolve(b);

    await new Promise(res => setTimeout(res));
    proceed();

    await expect(transaction).rejects.toThrow("PGLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;

    expect(b.ready).toBe(true);
    expect(await B.count()).toBe(0);

    await b.close();
    await a.close();
    await other.close();
  })

  it("will run statements on the session's PGlite", async () => {
    class User extends Type {
      name = str();
    }

    const db = await TestConnection.new([User]);
    const other = new PGlite();

    await other.exec(db.schema);
    await db.session(() => User.insert({ name: "Gabe" }), other);

    expect(await User.count()).toBe(0);
    expect(await db.session(() => User.count(), other)).toBe(1);

    await other.close();
  })
})

describe("persistence", () => {
  // Expensive so do not run in watch mode
  const it = isWatchMode ? test.skip : test;

  it('will not try to recreate database tables', async () => {
    class Users extends Type {
      name = str();
    }
    
    const pg = new PGlite();

    await PGLiteConnection.new([ Users ], pg);
    await Users.insert({ name: "Gabe" });

    Reflect.deleteProperty(Users, "connection");
    await PGLiteConnection.new([ Users ], pg);

    const user = await Users.one();

    expect(user).toEqual({ id: 1, name: "Gabe" });
  });

  it('will throw if missing table', async () => {
    class User extends Type {
      name = str();
    }
    
    class FooBar extends Type {
      name = str();
    }
    
    const pg = new PGlite();

    await PGLiteConnection.new([ User ], pg).sync(true);

    await expect((async () => {
      Reflect.deleteProperty(User, "connection");
      return PGLiteConnection.new([ User, FooBar ], pg).sync(false);
    })()).rejects.toThrow("Table foo_bar is expected but does not exist.");
  });

  it('will throw if table missing column', async () => {
    const User1 = class User extends Type {
      name = str();
    }
    
    const User2 = class User extends Type {
      name = str();
      rank = num();
    }
    
    const pg = new PGlite();

    await PGLiteConnection.new([ User1 ], pg);

    await expect(PGLiteConnection.new([ User2 ], pg).sync(false)).rejects.toThrow(
      'Column "rank" does not exist in table user'
    );

    const { rows } = await pg.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'user'`);

    expect(rows).toHaveLength(2);
  });

  it('will add missing columns', async () => {
    class Author extends Type {
      name = str();
    }

    const Before = class Post extends Type {
      title = str();
    }

    const After = class Post extends Type {
      title = str();
      note = str({ nullable: true });
      rank = num({ fallback: 3 });
      author = one(Author, { nullable: true, onDelete: "CASCADE" });
    }

    const pg = new PGlite();

    const first = await PGLiteConnection.new([ Author, Before ], pg);

    await Before.insert({ title: "Old" });
    await first.close();
    await PGLiteConnection.new([ Author, After ], pg);

    const author = await Author.insert({ name: "Gabe" });

    await After.insert({ title: "New", note: "hi", rank: 1, author: author.id });

    expect((await After.one({ id: 1 })).columns).toEqual({ id: 1, title: "Old", note: undefined, rank: 3, author: undefined });
    expect((await After.one({ id: 2 })).columns).toEqual({ id: 2, title: "New", note: "hi", rank: 1, author: 1 });

    await expect(pg.query(`INSERT INTO "post" ("title", "author_id") VALUES ('x', 99)`)).rejects.toThrow(/foreign key/);

    await pg.query(`DELETE FROM "author"`);

    expect((await pg.query(`SELECT * FROM "post"`)).rows).toHaveLength(1);
  });

  it('will report columns it cannot add and change nothing', async () => {
    class Post extends Type {
      title = str();
      note = str({ nullable: true });
      email = str();
      code = str({ unique: true, fallback: "a" });
      key = str({ nullable: true, unique: true });
      seq = num({ optional: true });
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "title" TEXT NOT NULL);');

    await expect(PGLiteConnection.new([ Post ], pg).sync()).rejects.toThrow(
      'Schema verification failed:\n' +
      'Column "email" in table post is NOT NULL without a default and cannot be added to existing rows.\n' +
      'Column "code" in table post is UNIQUE with a default and cannot be added to existing rows.'
    );

    const { rows } = await pg.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'post'`);

    expect(rows).toHaveLength(2);
  });

  it('will report a missing primary key', async () => {
    class Post extends Type {
      title = str();
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("title" TEXT NOT NULL);');

    await expect(PGLiteConnection.new([ Post ], pg).sync()).rejects.toThrow(
      'Column "id" in table post is a primary key and cannot be added to an existing table.'
    );
  });

  it('will ignore columns not on the class', async () => {
    class Post extends Type {
      title = str();
    }

    const pg = new PGlite();

    await pg.exec(`CREATE TABLE "post" ("id" INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "title" TEXT NOT NULL, "legacy" TEXT NOT NULL DEFAULT 'x');`);
    await PGLiteConnection.new([ Post ], pg);
    await Post.insert({ title: "Hi" });

    expect(await Post.one()).toEqual({ id: 1, title: "Hi" });
  });

  it('will leave an optional column absent if it cannot be added', async () => {
    class Item extends Type {
      name = str();
      note = str({ optional: true });
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "item" ("id" INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "name" TEXT NOT NULL);');
    await PGLiteConnection.new([ Item ], pg);

    expect(Item.fields.get("note")!.absent).toBe(true);
  });
  
  it('will ignore type mismatch if synonomous', async () => {
    class Item extends Type {
      name = str({ datatype: "varchar" });
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "item" ("id" INTEGER NOT NULL PRIMARY KEY, "name" VARCHAR NOT NULL);');

    await expect(PGLiteConnection.new([ Item ], pg).sync(false)).resolves.toBeDefined();
  });

  it('will reopen parameterized types', async () => {
    const define = () => class Item extends Type {
      code = str({ datatype: "char", length: 3 });
      name = str({ datatype: "varchar", length: 255 });
      price = num({ datatype: "numeric", precision: 10, scale: 2 });
      seq = num({ datatype: "bigint" });
      ratio = num({ datatype: "real" });
      score = num({ datatype: "double" });
      at = date({ precision: 3 });
    }

    const pg = new PGlite();

    await PGLiteConnection.new([ define() ], pg);
    await expect(PGLiteConnection.new([ define() ], pg).sync(false)).resolves.toBeDefined();
  });

  it('will reopen relations and composite keys', async () => {
    const define = () => {
      class Author extends Type {}

      class Pick extends Type {
        id = key(() => [this.author, this.kind]);
        author = one(Author);
        kind = str();
      }

      return [Author, Pick];
    }

    const pg = new PGlite();

    await PGLiteConnection.new(define(), pg);
    await expect(PGLiteConnection.new(define(), pg).verify()).resolves.toMatchObject({ columns: [] });
  });

  it('will ignore missing column if marked as optional', async () => {
    class Item extends Type {
      name = str();
      note = str({ optional: true });
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "item" ("id" INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "name" TEXT NOT NULL);');
    await PGLiteConnection.new([ Item ], pg).sync(false);

    const field = Item.fields.get("note")!;

    expect(field.absent).toBe(true);
    expect(field.get("x")).toBeUndefined();
  });

  it('will throw for each mismatched column', async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      title = str();
      rank = num();
      author = one(Author);
      editor = one(Author, { column: "editor_id" });
    }

    const pg = new PGlite();

    await pg.exec(`
      CREATE TABLE "author" ("other" INTEGER NOT NULL PRIMARY KEY, "name" TEXT NOT NULL);
      CREATE TABLE "post" (
        "id" INTEGER NOT NULL PRIMARY KEY,
        "title" TEXT,
        "rank" TEXT NOT NULL,
        "author_id" INTEGER NOT NULL,
        "editor_id" INTEGER NOT NULL
      );
    `);

    await expect(PGLiteConnection.new([ Post, Author ], pg).sync(false)).rejects.toThrow(
      'Schema verification failed:\n' +
      'Column "title" in table post allows NULL, but Post.title is required\n' +
      'Column "rank" in table post has type "text", expected "integer"\n' +
      'Referenced column id does not exist in table author\n' +
      'Referenced column id does not exist in table author\n' +
      'Column "id" does not exist in table author'
    );
  });

  it('will throw for a reference to another connection', async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(Author);
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "author_id" INTEGER NOT NULL);');

    await expect(PGLiteConnection.new([ Post ], pg).sync(false)).rejects.toThrow(
      'Column "author_id" in table post references a foreign connection'
    );
  });

  it('will throw for a missing referenced table', async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(Author);
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "author_id" INTEGER NOT NULL);');

    await expect(PGLiteConnection.new([ Post, Author ], pg).sync(false)).rejects.toThrow(
      'Referenced table author does not exist'
    );
  });

  it('will throw for several missing tables', async () => {
    class Foo extends Type {}
    class Bar extends Type {}

    await expect(PGLiteConnection.new([ Foo, Bar ], new PGlite()).sync(false)).rejects.toThrow(
      'Tables foo, bar are expected but do not exist.'
    );
  });

  it('will throw for a class with a schema', async () => {
    class Foo extends Type {
      static schema = "app";
    }

    await expect(PGLiteConnection.new([ Foo ], new PGlite()).sync()).rejects.toThrow(
      "static schema is not supported by PGLiteConnection."
    );
  });

  it('will throw if already active', async () => {
    class Foo extends Type {}

    const conn = await PGLiteConnection.new([ Foo ], new PGlite());

    await expect(conn.sync()).rejects.toThrow('Connection is already active.');
  });
});

describe("plan", () => {
  it("will list what sync would change", async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      title = str();
      note = str(null);
      slug = str(index);
      author = one(Author);
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "slug" TEXT NOT NULL, "author_id" INTEGER NOT NULL);');

    const conn = PGLiteConnection.new([Author, Post], pg);
    const { steps, problems } = await conn.plan();

    expect(problems).toEqual([]);
    expect(steps.map(({ action, reason }) => [action, reason])).toEqual([
      ["create table author", "Table author does not exist."],
      ["add column note to post", 'Column "note" does not exist in table post'],
      ["create index post_slug on post", "Index post_slug does not exist on post"]
    ]);

    await expect(conn.sync(false)).rejects.toThrow('Column "note" does not exist in table post');
    await conn.sync();

    const { rows } = await pg.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE indexname = 'post_slug'");

    expect(rows).toHaveLength(1);
  })

  it("will create constraints after every new table", async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(Author);
    }

    const pg = new PGlite();
    const { steps } = await PGLiteConnection.new([Post, Author], pg).plan();

    expect(steps.map(step => step.sql.length)).toEqual([1, 2]);
    expect(steps[1].sql[1]).toContain('FOREIGN KEY ("author_id")');
  })

  it("will not move a relation off its old column", async () => {
    class User extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(User);
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "user" ("id" INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "name" TEXT NOT NULL);');
    await pg.exec('CREATE TABLE "post" ("id" INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "user_id" INTEGER NOT NULL REFERENCES "user" ("id"));');

    expect((await PGLiteConnection.new([Post, User], pg).plan()).problems).toEqual([
      'Column "author_id" in table post is missing but user_id exists; add { column: "user_id" } to Post.author to keep it.'
    ]);
  })

  it("will report a missing index without fix", async () => {
    class Post extends Type {
      slug = str(index);
    }

    const pg = new PGlite();

    await pg.exec('CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "slug" TEXT NOT NULL);');
    await expect(PGLiteConnection.new([Post], pg).sync(false)).rejects.toThrow("Index post_slug does not exist on post");
  })

  it("will report a class with a schema", async () => {
    class Foo extends Type {
      static schema = "app";
    }

    expect(await PGLiteConnection.new([Foo], new PGlite()).plan()).toEqual({
      steps: [],
      problems: ["static schema is not supported by PGLiteConnection."]
    });
  })

  it("will alter drifted columns when forced", async () => {
    class Post extends Type {
      title = str();
      rank = num(null);
      note = str(null);
      size = num();
    }

    const pg = new PGlite();

    await pg.exec(`
      CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "title" TEXT, "rank" TEXT NOT NULL, "note" TEXT NOT NULL, "size" TEXT NOT NULL);
      INSERT INTO "post" VALUES (1, 'a', '42', 'n', '7');
    `);

    const conn = PGLiteConnection.new([Post], pg);

    expect((await conn.plan()).problems).toEqual([
      'Column "title" in table post allows NULL, but Post.title is required',
      'Column "rank" in table post is NOT NULL, but Post.rank is nullable',
      'Column "rank" in table post has type "text", expected "integer"',
      'Column "note" in table post is NOT NULL, but Post.note is nullable',
      'Column "size" in table post has type "text", expected "integer"'
    ]);

    await conn.sync(true, true);

    const { rows } = await pg.query<{ column_name: string, data_type: string, is_nullable: string }>(
      "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'post' ORDER BY column_name"
    );

    expect(rows).toEqual([
      { column_name: "id", data_type: "integer", is_nullable: "NO" },
      { column_name: "note", data_type: "text", is_nullable: "YES" },
      { column_name: "rank", data_type: "integer", is_nullable: "YES" },
      { column_name: "size", data_type: "integer", is_nullable: "NO" },
      { column_name: "title", data_type: "text", is_nullable: "NO" }
    ]);
    expect((await pg.query('SELECT "rank" FROM "post"')).rows).toEqual([{ rank: 42 }]);
  })

  it("will refuse NOT NULL over NULL rows", async () => {
    class Post extends Type {
      title = str();
    }

    const pg = new PGlite();

    await pg.exec(`
      CREATE TABLE "post" ("id" INTEGER NOT NULL PRIMARY KEY, "title" TEXT);
      INSERT INTO "post" VALUES (1, NULL), (2, NULL);
    `);

    const conn = PGLiteConnection.new([Post], pg);

    expect((await conn.plan(true)).problems).toEqual(['Column "title" in table post cannot be rebuilt: 2 rows are NULL.']);

    await pg.exec(`DELETE FROM "post" WHERE "id" = 2`);

    expect((await conn.plan(true)).problems).toEqual(['Column "title" in table post cannot be rebuilt: 1 row is NULL.']);
  })
})

describe("schema", () => {
  it("will create indexes", async () => {
    class Post extends Type {
      slug = str(index);
      author = num({ index: "by_author" });
      code = str({ unique: true, index: true });
    }

    await TestConnection.new([Post]);

    const { rows } = await shared.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'post' AND indexname NOT LIKE '%_pkey' AND indexname NOT LIKE '%_key' ORDER BY indexname"
    );

    expect(rows.map(row => row.indexname)).toEqual(["by_author", "post_slug"]);
  })

  it("will fill created and updated from the database", async () => {
    class Post extends Type {
      title = str();
      created = date.created();
      updated = date.updated();
    }

    await TestConnection.new([Post]);

    const before = Date.now();
    const post = await Post.insert({ title: "a" });

    expect(post.created.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(Math.abs(post.updated.getTime() - Date.now())).toBeLessThan(5000);

    await Post.update(post.id, { title: "b" });

    expect((await Post.one({ id: post.id })).created).toEqual(post.created);
  })

  it("will compare and write the database time", async () => {
    class Session extends Type {
      expires = date();
    }

    await TestConnection.new([Session]);
    await Session.insert({ expires: new Date(1) });
    await Session.insert({ expires: new Date(Date.now() + 60000) });

    expect(await Session.delete({ expires: lessThan(now) })).toBe(1);

    await Query(where => {
      const session = where(Session);

      where(session.expires).over(now);
      where(session).update({ expires: now });
    });

    expect((await Session.one()).expires.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  })

  it("will round trip a timestamp to the millisecond", async () => {
    class Event extends Type {
      at = date();
    }

    const at = new Date(1793845205641);

    await TestConnection.new([Event]);
    await Event.insert({ at });

    expect((await Event.one({ id: 1 })).at).toEqual(at);
  })

  it("will create a table", async () => {
    class Users extends Type {
      name = str();
      email = str();
      age = num();
    }
  
    await TestConnection.new([ Users ]);
  
    await Users.insert({
      name: "Gabe",
      email: "gabe@email.org",
      age: 25
    });
  })
  
  it("will insert a row of defaults", async () => {
    class Tick extends Type {
      note = str(orNull);
    }

    await TestConnection.new([Tick]);

    const first = await Tick.insert({});
    const second = await Tick.insert({});

    expect([first.id, second.id]).toEqual([1, 2]);
  })

  it("will convert camelCase names to underscore", async () => {
    class FooBar extends Type {
      fooBar = bool();
    }
  
    const conn = TestConnection.new({ FooBar });
  
    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        "foo_bar" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "foo_bar" BOOLEAN NOT NULL
        );"
    `);
  });
  
  it("will render fallbacks and foreign key actions", () => {
    class Author extends Type {
      name = str({ fallback: "it's" });
      note = str({ nullable: true, fallback: null });
    }

    class Post extends Type {
      author = one(Author, { onUpdate: "CASCADE" });
    }

    const schema = new TestConnection([Author, Post]).schema.replace(/\s+/g, " ");

    expect(schema).toContain(`"name" TEXT NOT NULL DEFAULT 'it''s'`);
    expect(schema).toContain(`"note" TEXT DEFAULT NULL`);
    expect(schema).toContain(`REFERENCES "author" ("id") ON UPDATE CASCADE;`);
  });

  it("will create FK constraints", async () => {
    class Foo extends Type {
      bar = one(Bar);
    }
  
    class Bar extends Type {
      value = num();
    }
  
    const conn = await TestConnection.new({ Foo, Bar });
  
    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        "foo" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "bar_id" INTEGER NOT NULL
        );

      CREATE TABLE
        "bar" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "value" INTEGER NOT NULL
        );

      ALTER TABLE
        "foo" ADD CONSTRAINT "foo_bar_id_fk" FOREIGN KEY ("bar_id") REFERENCES "bar" ("id");"
    `);
  });
});

describe("types", () => {
  it("will insert and retrieve a Bool", async () => {
    class Test extends Type {
      value1 = bool();
    }

    const conn = await TestConnection.new({ Test });

    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        "test" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "value1" BOOLEAN NOT NULL
        );"
    `);

    const insert = Query(where => {
      where(Test, { value1: true });
    });

    expect(String(insert)).toMatchInlineSnapshot(`
      "INSERT INTO
        "test" ("value1")
      SELECT
        TRUE"
    `);

    await insert;

    const test = await Test.one();

    expect(test).toEqual({
      id: 1, value1: true
    });
  });

  it("will insert and retrieve a Date", async () => {
    class Test extends Type {
      date = date();
    }

    const conn = await TestConnection.new([ Test ]);

    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        "test" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "date" TIMESTAMP NOT NULL
        );"
    `);

    const now = new Date();

    now.setMilliseconds(0);

    await Test.insert({ date: now })

    const value = await Test.query((foo, where) => {
      where(foo.id).equal(1);

      return foo.date;
    }).one(true);

    expect<Date>(value).toBeInstanceOf(Date);
    expect<Date>(value).toEqual(now);
  })

  it("will keep milliseconds of a timestamp", async () => {
    class Test extends Type {
      date = date();
    }

    await TestConnection.new([ Test ]);

    const at = new Date("2024-01-02T03:04:05.789Z");
    const { id } = await Test.insert({ date: at });

    const value = await Test.query((foo, where) => {
      where(foo.id).equal(id);

      return foo.date;
    }).one(true);

    expect<Date>(value).toEqual(at);
  })

  it("will insert and retrieve a time with timezone", async () => {
    class Test extends Type {
      at = date({ datatype: "time", timezone: true });
    }

    await TestConnection.new([Test]);
    await Test.insert({ at: new Date("1970-01-01T12:34:56Z") });

    const test = await Test.one({ id: 1 }, true);

    expect(test.at).toEqual(new Date("1970-01-01T12:34:56Z"));
  })

  it("will insert and retrieve json", async () => {
    class Test extends Type {
      data = json<{ tags: string[] }>();
    }

    const conn = await TestConnection.new([Test]);

    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        "test" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "data" TEXT NOT NULL
        );"
    `);

    await Test.insert({ data: { tags: ["a"] } });

    const test = await Test.one({ id: 1 }, true);

    expect(test.data).toEqual({ tags: ["a"] });
  })
})

describe("select", () => {
  class Foo extends Type {
    bar = str();
    baz = str();
  }

  async function prepare(){
    await TestConnection.new({ Foo });
    await Foo.insert({ bar: "hello", baz: "world" });
  }

  it("will select via object", async () => {
    await prepare();
    
    const query = Query(where => {
      const { bar, baz } = where(Foo);
      return { bar, baz }
    })
  
    expect(await query).toEqual([
      { bar: "hello", baz: "world" }
    ]);
  })
  
  it("will output nested object", async () => {
    await prepare();
    
    const query = Query(where => {
      const { bar, baz } = where(Foo);
  
      return {
        bar: { value: bar },
        baz: { value: baz }
      }
    })
  
    expect(await query).toEqual([{
      bar: { value: "hello" }, 
      baz: { value: "world" }
    }]);
  })
  
  it("will count rows", async () => {
    await prepare();
    await Foo.insert({ bar: "goodbye", baz: "world" });

    const all = Query(where => void where(Foo));
    const some = Query(where => {
      const foo = where(Foo);
      where(foo.bar).equal("goodbye");
    });

    expect(await all).toBe(2);
    expect(await some).toBe(1);
  })

  it("will select a field directly", async () => {
    await prepare();
    
    const query = Query(where => {
      return where(Foo).bar;
    })

    expect(await query).toEqual(["hello"]);
  })
  
  it("will select a entire entity", async () => {
    await prepare();
    
    const query = Query(where => {
      return where(Foo);
    })

    const [foo] = await query;

    expect(foo).not.toBeInstanceOf(Foo);
    expect(foo).toEqual({ id: 1, bar: "hello", baz: "world" });
    expect(Object.isFrozen(foo)).toBe(true);
  })

  it("will select without tables", async () => {
    const conn = await TestConnection.new([]);
    const query = Query(where => {
      where.connection = conn;

      return {
        foo: 5,
        bar: "hello",
      }
    });
    
    // TODO: Query has no fallback connection without tables.
    expect(await query).toEqual([{ foo: 5, bar: "hello" }]);
  })
})

describe("template", () => {
  class Foo extends Type {
    first = str();
    last = str();
    color = str();
  }

  async function prepare(){
    await TestConnection.new([Foo]);
    await Query(where => {
      where(Foo,
        { first: "John", last: "Doe",   color: "red" },
        { first: "Jane", last: "Smith", color: "blue" }
      );
    });
  }

  it("will create a template", async () => {
    await prepare();

    const query = Query(where => (color: string) => {
      const foo = where(Foo);
      where(foo.color).equal(color);
      return foo.first;
    });
  
    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        "foo"."first"
      FROM
        "foo"
      WHERE
        "foo"."color" = $1"
    `);
  
    expect(await query("red")).toEqual(["John"]);
    expect(await query("blue")).toEqual(["Jane"]);
  })
  
  it("will preserve params order", async () => {
    await prepare();

    const query = Query(where => (
      color: string, firstname: string
    ) => {
      const foo = where(Foo);
  
      // Should sorts parameters by order of
      // usage despite the order of arguments.
      where(foo.first).equal(firstname);
      where(foo.color).equal(color);
      
      return foo.last;
    });
  
    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        "foo"."last"
      FROM
        "foo"
      WHERE
        "foo"."first" = $1
        AND "foo"."color" = $2"
    `);

    const getJohn = query("red", "John");

    expect(getJohn.params).toEqual([ "John", "red"]);
  
    expect(await getJohn).toEqual(["Doe"]);

    expect(await query("blue", "Jane")).toEqual(["Smith"]);
  })
  
  it("will select a parameter value", async () => {
    const conn = await TestConnection.new([]);
    const query = Query(where => {
      where.connection = conn;
      return (color: string) => color;
    });
  
    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        $1"
    `);

    expect(await query("red")).toEqual(["red"]);
  });

  it("will select a parameter in property", async () => {
    const conn = await TestConnection.new([]);
    const query = Query(where => {
      where.connection = conn;
      return (color: string) => ({ color });
    });
  
    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        $1 AS "color""
    `);
  });
})

describe("insert", () => {
  class Foo extends Type {
    name = str();
    color = str();
  }
  
  it("will throw for bad value", async () => {
    const insert = () => Query(where => {
      // @ts-expect-error
      where(Foo, {
        name: "foobar",
        color: 3
      });
    });
  
    expect(insert).toThrowErrorMatchingInlineSnapshot(`
      [Error: Provided value for foo.color is not acceptable.
      Value must be a string.]
    `);
  })
  
  it("will throw for no value non-nullable", async () => {
    const insert = () => Query(where => {
      // @ts-expect-error
      where(Foo, { name: "foobar" });
    });
  
    expect(insert).toThrowErrorMatchingInlineSnapshot(
      `[Error: Can't assign to \`foo.color\`. A value is required but got undefined.]`);
  })
  
  it("will add index to specify error", async () => {
    const insert = () => Query(where => {
      // @ts-expect-error
      where(Foo,
        { name: "foo", color: "red" },
        { name: "bar" }
      );
    });
  
    expect(insert).toThrowErrorMatchingInlineSnapshot(`
      [Error: A provided value at \`color\` at index [1] is not acceptable.
      Can't assign to \`foo.color\`. A value is required but got undefined.]
    `);
  })

  it("will insert procedurally generated rows", async () => {
    class Users extends Type {
      name = str();
      email = str();
      age = num();
    }
    
    await TestConnection.new({ Users });
  
    const names = ["john", "jane", "bob", "alice"];
    const insert = Query(where => {
      where(Users, ...names.map((name, i) => ({
        name,
        age: i + 25,
        email: `${name.toLowerCase()}@email.org`
      })));
    });
  
    expect(String(insert)).toMatchInlineSnapshot(`
      "WITH
        "input" AS (
          SELECT
            *
          FROM
            JSON_TO_RECORDSET($1) AS x ("name" TEXT, "email" TEXT, "age" INTEGER)
        )
      INSERT INTO
        "users" ("name", "email", "age")
      SELECT
        "input"."name",
        "input"."email",
        "input"."age"
      FROM
        "input""
    `);
  
    expect<unknown>(insert.params).toEqual([
      [
        {"name": "john",  "email": "john@email.org",  "age": 25 },
        {"name": "jane",  "email": "jane@email.org",  "age": 26 },
        {"name": "bob",   "email": "bob@email.org",   "age": 27 },
        {"name": "alice", "email": "alice@email.org", "age": 28 }
      ]
    ])
  
    await insert;
  
    const results = await Users.query(() => {});

    expect(results).toEqual([
      { "id": 1, "name": "john",  "email": "john@email.org",  "age": 25 },
      { "id": 2, "name": "jane",  "email": "jane@email.org",  "age": 26 },
      { "id": 3, "name": "bob",   "email": "bob@email.org",   "age": 27 },
      { "id": 4, "name": "alice", "email": "alice@email.org", "age": 28 }
    ]);
  })
});

describe("query", () => {
  class User extends Type {
    name = str();
  }

  it("will insert a single row", async () => {
    await TestConnection.new([User]);
    
    const query = Query(where => {
      return where(User, { name: "John" }).id;
    });

    expect(String(query)).toMatchInlineSnapshot(`
      "INSERT INTO
        "user" ("name")
      SELECT
        'John'
      RETURNING
        "user"."id""
    `);

    expect(await query).toEqual([1]);
  });

  it.skip("will chain inserts", async () => {
    class Info extends Type {
      user = one(User);
      color = str();
    }

    await TestConnection.new([User, Info]);
    
    const query = Query(where => {
      const user = where(User, { name: "John" });
      const info = where(Info, { user: user.id, color: "blue" });

      return {
        user: user.id,
        info: info.id
      }
    });

    expect(String(query)).toMatchInlineSnapshot(`
      WITH new_user AS (
        INSERT INTO "user" ("name")
        VALUES ('John')
        RETURNING "id"
      ),
      new_info AS (
        INSERT INTO "info" ("user_id", "color")
        SELECT "id", 'blue'
        FROM new_user
        RETURNING "id"
      )
      SELECT 
        new_user.id AS "user",
        new_info.id AS "info"
      FROM new_user, new_info;
    `);
  });
  
  it("will insert", async () => {
    class Info extends Type {
      user = one(User);
      color = str();
    }
  
    await TestConnection.new([User, Info]);
  
    await Query(where => {
      where(User, { name: "John" }, { name: "Jane" }, { name: "Joe" });
    });

    const query = Query(where => {
      const user = where(User);
      const info = where(Info, {
        user: user.id,
        color: "blue",
      });
  
      return info.id;
    });
  
    expect(String(query)).toMatchInlineSnapshot(`
      "INSERT INTO
        "info" ("user_id", "color")
      SELECT
        "user"."id",
        'blue'
      FROM
        "user"
      RETURNING
        "info"."id""
    `);

    expect(await query).toEqual([1, 2, 3]);
  });

  it("will insert iterable data", async () => {
    await TestConnection.new([User]);
  
    const data = [
      { name: "John" },
      { name: "Jane" },
      { name: "Joe" },
    ]
  
    const query = Query(where => {
      where(User, ...data);
    });

    expect(String(query)).toMatchInlineSnapshot(`
      "WITH
        "input" AS (
          SELECT
            *
          FROM
            JSON_TO_RECORDSET($1) AS x ("name" TEXT)
        )
      INSERT INTO
        "user" ("name")
      SELECT
        "input"."name"
      FROM
        "input""
    `);

    expect(await query).toBe(3);

    const users = await User.query(() => {});

    expect(users).toEqual([
      { id: 1, name: "John" },
      { id: 2, name: "Jane" },
      { id: 3, name: "Joe" },
    ]);
  });
})

it("will update from data", async () => {
  class Users extends Type {
    name = str();
    age = num();
  }

  await TestConnection.new([Users]);

  await Query(where => {
    where(Users,
      { name: "John", age: 0 },
      { name: "Jane", age: 0 },
      { name: "Joe", age: 0 },
    );
  });

  const data = [
    { name: "John", age: 30 },
    { name: "Jane", age: 25 },
  ];

  const query = Query(where => {
    const { age, name } = where(data);
    const user = where(Users);

    where(user.name).equal(name);
    where(user).update({ age });
  });

  expect(String(query)).toMatchInlineSnapshot(`
    "WITH
      "input" AS (
        SELECT
          *
        FROM
          JSON_TO_RECORDSET($1) AS x ("age" INTEGER, "name" TEXT)
      )
    UPDATE
      "users"
    SET
      "age" = "input"."age"
    FROM
      "input"
    WHERE
      "users"."name" = "input"."name""
  `);

  expect(await query).toBe(2);
  const users = await Users.query({ id: asc() });

  expect(users).toEqual([
    { id: 1, name: "John", age: 30 },
    { id: 2, name: "Jane", age: 25 },
    { id: 3, name: "Joe", age: 0 },
  ]);
})

describe("floor", () => {
  class Author extends Type {
    name = str();
  }

  class Post extends Type {
    author = one(Author, { onDelete: "CASCADE" });
    title = str();
    views = num({ fallback: 0 });
    draft = bool();
    published = date({ nullable: true, timezone: true });
  }

  it("will match an empty list", async () => {
    await TestConnection.new([Author]);

    const gabe = await Author.insert({ name: "Gabe" });

    expect(await Author.query({ id: isIn([]) })).toEqual([]);
    expect(await Author.query({ id: notIn([]) })).toEqual([gabe]);
  })

  it("will round trip entities", async () => {
    await TestConnection.new([Author, Post]);

    const gabe = await Author.insert({ name: "Gabe" });
    const first = await Post.insert({ author: gabe, title: "First", draft: false, published: new Date("2024-01-01T00:00:00Z") });
    const second = await Post.insert({ author: gabe.id, title: "Second", draft: true });

    expect(first).toEqual({ id: 1, author: 1, title: "First", views: 0, draft: false, published: new Date("2024-01-01T00:00:00Z") });
    expect(second).toEqual({ id: 2, author: 1, title: "Second", views: 0, draft: true, published: undefined });
    expect(Object.isFrozen(second)).toBe(true);

    expect(await Post.query({ draft: true })).toEqual([second]);

    const found = await Post.query({
      title: [isLike("%S%"), notNull()],
      views: greaterThan(-1),
      id: [isIn([1, 2]), asc()]
    }, 1);

    expect(found).toEqual([second]);
    expect(await Post.query({ published: isNull() })).toEqual([second]);

    const [newest] = await Post.query({ id: desc() }, 1);

    expect(await Post.query({ id: desc() }, undefined, newest)).toEqual([first]);
    expect((await Post.one({ id: 1 })).columns).toEqual(first);

    const post = await Post.get(2);

    await post.set({ title: "Second!", draft: false, views: 10 });

    const titles = await Post.query((post, where) => {
      where(post.views).over(5);

      return { title: post.title, author: post.author.name };
    });

    expect(titles).toEqual([{ title: "Second!", author: "Gabe" }]);

    await post.set({ published: new Date("2024-02-01T00:00:00Z") });

    const [reloaded] = await Post.query((post, where) => {
      where(post.id).equal(2);

      return { published: post.published, draft: post.draft };
    });

    expect(reloaded).toEqual({ published: new Date("2024-02-01T00:00:00Z"), draft: false });

    await Post.delete(first.id);

    expect(await Post.query()).toEqual([post.columns]);
    expect(await Post.one({ id: 1 }, false)).toBeUndefined();

    await Author.update(gabe.id, { name: "Bob" });

    const [renamed] = await Query(where => where(Author).name);

    expect(renamed).toBe("Bob");
  })

  it("will create an entity with new", async () => {
    await TestConnection.new([Author, Post]);

    const gabe = await Author.new({ name: "Gabe" });
    const post = await Post.new({ author: gabe, title: "Hello", draft: false });

    expect(post.columns).toEqual({ id: 1, author: gabe.id, title: "Hello", views: 0, draft: false, published: undefined });
    expect(post.author).toBe(gabe);
    expect(Post.get(post.id)).toBe(post);
  })

  it("will reject new on a constraint violation", async () => {
    class Tag extends Type {
      name = str({ unique: true });
    }

    await TestConnection.new([Tag]);
    await Tag.insert({ name: "a" });

    const didCatch = vi.fn();
    const release = Tag.on({ catch: didCatch });
    const tag = Tag.new({ name: "a" });

    try {
      await expect(tag).rejects.toThrow(/unique/);
    }
    finally {
      release();
    }

    expect(tag.get(null)).toBe(true);
    expect(didCatch).toHaveBeenCalledWith(expect.any(Error), "setup", undefined);
    await expect(Tag.query()).resolves.toHaveLength(1);
  })
})

describe("live rows", () => {
  it("will update a loaded entity", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe" });
    const names: string[] = [];

    user.get(current => {
      names.push(current.name);
    });

    await shared.query(`UPDATE "user" SET name = 'Bob' WHERE id = $1`, [user.id]);
    await vi.waitFor(() => expect(user.name).toBe("Bob"));

    expect(names).toEqual(["Gabe", "Bob"]);
  })

  it("will include an added column", async () => {
    class User extends Type {
      name = str();
      age = num({ nullable: true });
    }

    await shared.exec('CREATE TABLE "user" ("id" INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "name" TEXT NOT NULL);');
    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe" });

    await shared.query(`UPDATE "user" SET age = 30 WHERE id = $1`, [user.id]);
    await vi.waitFor(() => expect(user.age).toBe(30));
  })

  it("will destroy a deleted entity", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe" });

    await shared.query(`DELETE FROM "user" WHERE id = $1`, [user.id]);
    await vi.waitFor(() => expect(user.get(null)).toBe(true));

    expect(User.loaded.has(user.id)).toBe(false);
  })

  it("will settle every changed field", async () => {
    class User extends Type {
      name = str();
      age = num();
    }

    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe", age: 1 });

    await shared.query(`UPDATE "user" SET name = 'Remote', age = 30 WHERE id = $1`, [user.id]);
    await vi.waitFor(() => expect(user.age).toBe(30));

    expect(user.name).toBe("Remote");
  })

  it("will notify set once beside its live update", async () => {
    class Event extends Type {
      name = str();
      at = date();
    }

    await TestConnection.new([Event]);

    const event = await Event.new({ name: "Launch", at: new Date("2024-01-01T00:00:00Z") });
    const effect = vi.fn();

    event.get($ => void effect($.name, $.at));

    await event.set({ name: "Landing", at: new Date("2024-06-01T00:00:00Z") });
    await new Promise(res => setTimeout(res, 50));

    expect(effect).toHaveBeenCalledTimes(2);
    expect(effect).toHaveBeenLastCalledWith("Landing", new Date("2024-06-01T00:00:00Z"));
  })

  it("will decode a timestamp", async () => {
    class Event extends Type {
      at = date();
    }

    await TestConnection.new([Event]);

    const event = await Event.new({ at: new Date("2024-01-01T00:00:00Z") });

    await shared.query(`UPDATE "event" SET at = '2024-06-01 12:00:00' WHERE id = $1`, [event.id]);
    await vi.waitFor(() => expect(event.at).toEqual(new Date("2024-06-01T12:00:00Z")));
  })

  it("will reload a row too large to notify", async () => {
    class Doc extends Type {
      body = str();
    }

    await TestConnection.new([Doc]);

    const doc = await Doc.new({ body: "short" });
    const body = "x".repeat(9000);

    await shared.query(`UPDATE "doc" SET body = $1 WHERE id = $2`, [body, doc.id]);
    await vi.waitFor(() => expect(doc.body).toBe(body));
  })

  it("will follow a renamed key column", async () => {
    class User extends Type {
      id = num({ column: "user_id", primary: true });
      name = str();
    }

    await TestConnection.new([User]);

    await User.insert({ id: 7, name: "Gabe" });

    const user = await User.get(7);

    await shared.query(`UPDATE "user" SET name = 'Bob' WHERE user_id = 7`);
    await vi.waitFor(() => expect(user.name).toBe("Bob"));
  })

  it("will settle a loaded entity on update by id", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe" });
    const names: string[] = [];

    user.get(current => {
      names.push(current.name);
    });

    await User.update(user.id, { name: "Bob" });

    expect(user.name).toBe("Bob");

    await new Promise(res => setTimeout(res, 50));

    expect(names).toEqual(["Gabe", "Bob"]);
  })

  it("will evict and destroy a loaded entity on delete by id", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);

    const user = await User.new({ name: "Gabe" });
    const destroyed = vi.fn();

    user.set(null, destroyed);
    await User.delete(user.id);
    await new Promise(res => setTimeout(res, 50));

    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(User.loaded.has(user.id)).toBe(false);
    await expect(User.query()).resolves.toEqual([]);
  })

  it("will not listen with live off", async () => {
    class User extends Type {
      name = str();
    }

    const pglite = new PGlite();
    const listen = vi.spyOn(pglite, "listen");
    const db = await PGLiteConnection.new([User], pglite, { live: false });

    expect(db.subscribe).toBeUndefined();

    const user = await User.new({ name: "Gabe" });

    await pglite.query(`UPDATE "user" SET name = 'Bob' WHERE id = $1`, [user.id]);
    await new Promise(res => setTimeout(res, 50));

    expect(user.name).toBe("Gabe");
    expect(listen).not.toHaveBeenCalled();

    await db.close();
    await pglite.close();
  })

  it("will pass PGlite options through without live", async () => {
    class User extends Type {
      name = str();
    }

    const db = await PGLiteConnection.new([User], undefined, { live: false, debug: 0 });

    await User.insert({ name: "Gabe" });
    expect(await User.count()).toBe(1);

    await db.close();
  })

  it("will ignore tables not used", async () => {
    class User extends Type {
      name = str();
    }

    const db = await TestConnection.new([User]);
    const listener = vi.fn();
    const stop = db.subscribe!(listener);

    await shared.query(`SELECT pg_notify('expressive_orm', '{"table":"other","op":"delete","id":1}')`);
    await shared.query(`SELECT pg_notify('expressive_orm', '{"table":"user","op":"delete","id":1}')`);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));

    stop();

    expect(listener).toHaveBeenCalledWith({ table: "user", op: "delete", id: 1 });
  })
})

describe("conflict", () => {
  class Asset extends Type {
    id = str({ primary: true });
    file = str({ unique: true });
    made = num();
  }

  it("will update a conflicting row", async () => {
    const db = await TestConnection.new([Asset]);
    void db.prepare;
    const prepare = vi.spyOn(db, "prepare");

    await Asset.insert({ id: "a", file: "one", made: 1 });
    await expect(Asset.insert({ id: "a", file: "two", made: 2 }, { conflict: "update", keep: ["made"] }))
      .resolves.toEqual({ id: "a", file: "two", made: 1 });

    expect(String(prepare.mock.results[1].value)).toMatchInlineSnapshot(`
      "INSERT INTO
        "asset" ("id", "file", "made")
      SELECT
        $1,
        $2,
        $3 ON CONFLICT ("id")
      DO
      UPDATE
      SET
        "file" = excluded."file"
      RETURNING
        "asset"."id" AS "id",
        "asset"."file" AS "file",
        "asset"."made" AS "made""
    `);
  })

  it("will ignore a conflicting row", async () => {
    await TestConnection.new([Asset]);
    await Asset.insert({ id: "a", file: "one", made: 1 });

    await expect(Asset.insert({ id: "b", file: "one", made: 2 }, { conflict: "ignore", on: "file" }))
      .resolves.toBeUndefined();
    await expect(Asset.query()).resolves.toEqual([{ id: "a", file: "one", made: 1 }]);
  })
})

describe("composite key", () => {
  class Account extends Type {
    name = str();
  }

  class Pick extends Type {
    id = key(() => [this.account, this.kind]);
    account = one(Account);
    kind = str();
    note = str(orNull);
  }

  it("will create a composite primary key", () => {
    const db = TestConnection.new([Account, Pick]);

    expect(db.schema).toMatchInlineSnapshot(`
      "CREATE TABLE
        "account" (
          "id" INTEGER NOT NULL GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          "name" TEXT NOT NULL
        );

      CREATE TABLE
        "pick" (
          "account_id" INTEGER NOT NULL,
          "kind" TEXT NOT NULL,
          "note" TEXT,
          PRIMARY KEY ("account_id", "kind")
        );

      ALTER TABLE
        "pick" ADD CONSTRAINT "pick_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "account" ("id");"
    `);
  })

  it("will round trip by tuple", async () => {
    await TestConnection.new([Account, Pick]);
    await Account.insert({ name: "Gabe" });
    await Pick.insert({ account: 1, kind: "a", note: "first" });

    const pick = await Pick.get([1, "a"]);

    await pick.set({ note: "second" });
    await expect(Pick.query({ id: pick.id })).resolves.toEqual([{ id: '[1,"a"]', account: 1, kind: "a", note: "second" }]);

    await expect(Pick.insert({ account: 1, kind: "a", note: "third" }, { conflict: "update" }))
      .resolves.toMatchObject({ note: "third" });
    expect(pick.note).toBe("third");

    await pick.delete();
    await expect(Pick.query()).resolves.toEqual([]);
  })

  it("will settle a live change", async () => {
    await TestConnection.new([Account, Pick]);
    await Account.insert({ name: "Gabe" });
    await Pick.insert({ account: 1, kind: "a" });

    const pick = await Pick.get([1, "a"]);

    await shared.query(`UPDATE "pick" SET note = 'remote' WHERE account_id = 1 AND kind = 'a'`);
    await vi.waitFor(() => expect(pick.note).toBe("remote"));

    const note = "x".repeat(9000);

    await shared.query(`UPDATE "pick" SET note = $1 WHERE account_id = 1 AND kind = 'a'`, [note]);
    await vi.waitFor(() => expect(pick.note).toBe(note));

    await shared.query(`DELETE FROM "pick" WHERE account_id = 1 AND kind = 'a'`);
    await vi.waitFor(() => expect(pick.get(null)).toBe(true));
  })
})

describe("transaction", () => {
  class Item extends Type {
    label = str();
  }

  it("will commit and notify live rows", async () => {
    const db = await TestConnection.new([Item]);
    const item = await Item.new({ label: "one" });

    await db.transaction(async () => {
      await Item.insert({ label: "two" });
      await shared.query(`UPDATE "item" SET label = 'remote' WHERE id = $1`, [item.id]);
    });

    await vi.waitFor(() => expect(item.label).toBe("remote"));
    await expect(Item.query()).resolves.toHaveLength(2);
  })

  it("will roll back and restore instances", async () => {
    const db = await TestConnection.new([Item]);
    const item = await Item.new({ label: "one" });

    await expect(db.transaction(async () => {
      await item.set({ label: "changed" });
      await Item.insert({ label: "two" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    expect(item.label).toBe("one");
    await expect(Item.query()).resolves.toEqual([{ id: item.id, label: "one" }]);
  })
})

describe("renamed key column", () => {
  it("will round trip a numeric key", async () => {
    class User extends Type {
      id = num({ column: "user_id", primary: true });
      name = str();
    }

    const db = await TestConnection.new([User]);
    await expect(User.insert({ id: 1, name: "Gabe" })).resolves.toEqual({ id: 1, name: "Gabe" });
    await expect(db.select("user", [])).resolves.toEqual([{ user_id: 1, name: "Gabe" }]);
    await expect(User.one({ id: 1 })).resolves.toEqual({ id: 1, name: "Gabe" });

    const user = await User.get(1);

    await user.set({ name: "Bob" });
    await User.update(1, { name: "Ann" });
    await expect(db.select("user", [])).resolves.toEqual([{ user_id: 1, name: "Ann" }]);
    expect(user.name).toBe("Ann");

    await user.delete();
    await expect(db.select("user", [])).resolves.toEqual([]);
  })

  it("will round trip a string key", async () => {
    class Doc extends Type {
      id = uuid({ column: "doc_id", primary: true });
      title = str();
    }

    const db = await TestConnection.new([Doc]);
    await Doc.insert({ id: "a1", title: "Hello" });
    await expect(Doc.one({ id: "a1" })).resolves.toEqual({ id: "a1", title: "Hello" });

    const doc = await Doc.get("a1");

    await doc.set({ title: "Bye" });
    await expect(db.select("doc", [])).resolves.toEqual([{ doc_id: "a1", title: "Bye" }]);

    await doc.delete();
    await expect(Doc.one({ id: "a1" }, false)).resolves.toBeUndefined();
  })

  it("will accept an explicit generated id", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);

    const user = await User.insert({ id: 5, name: "Gabe" });

    expect(user).toEqual({ id: 5, name: "Gabe" });
    await expect(User.one({ id: 5 })).resolves.toEqual(user);
  })
})

it.todo("will prevent reserved words as table names", () => {});
it.todo("will handle type synonyms", () => {});

describe("arguments", () => {
  class Item extends Type {
    code = num();
    rank = num();
  }

  class Copy extends Type {
    code = num();
  }

  async function seed(){
    await TestConnection.new([Item, Copy]);

    for (const code of [1, 2, 3])
      await Item.insert({ code, rank: code * 10 });
  }

  const ranks = () => Query(where => {
    const { code, rank } = where(Item);

    where(code).asc();

    return rank;
  });

  it("will bind a condition beside a data table", async () => {
    await seed();

    const template = Query(where => (code: number) => {
      const data = where([{ code: 1 }, { code: 2 }]);
      const item = where(Item);

      where(item.code).under(code);

      where(item.code).equal(data.code);

      return item.code;
    });

    expect(await template(3)).toEqual([1, 2]);
    expect(await template(2)).toEqual([1]);
  })

  it("will bind an update through a data table", async () => {
    await seed();

    const template = Query(where => (code: number) => {
      const data = where([{ code: 1 }, { code: 2 }]);
      const item = where(Item);

      where(item.code).over(code);

      where(item.code).equal(data.code);
      where(item).update({ rank: 0 });
    });

    expect(await template(1)).toBe(1);
    expect(await ranks()).toEqual([10, 0, 30]);
  })

  it("will bind an insert through a data table", async () => {
    await seed();

    const template = Query(where => (code: number) => {
      const data = where([{ code: 1 }, { code: 2 }]);
      const item = where(Item);

      where(item.code).over(code);

      where(item.code).equal(data.code);
      where(Copy, { code: item.code });
    });

    expect(await template(1)).toBe(1);
    expect(await Query(where => where(Copy).code)).toEqual([2]);
  })

  it("will bind conditions grouped after another", async () => {
    await seed();

    const matching = (then: (where: Query.Where, item: Query.From<Item>) => void) =>
      Query(where => (code: number, rank: number, other: number) => {
        const item = where(Item);
        const first = where(item.code).equal(code);

        where(item.rank).under(rank);
        where(first, where(item.code).equal(other));
        then(where, item);
      });

    const update = matching((where, item) => where(item).update({ rank: 0 }));
    const remove = matching((where, item) => where(item).delete());

    expect(await update(1, 30, 3)).toBe(1);
    expect(await ranks()).toEqual([0, 20, 30]);
    expect(await remove(2, 30, 3)).toBe(1);
    expect(await ranks()).toEqual([0, 30]);
  })

  it("will bind a selected argument after a condition", async () => {
    await seed();

    const template = Query(where => (code: number, tag: number) => {
      const item = where(Item);

      where(item.code).equal(code);

      return { tag, rank: item.rank };
    });

    expect(await template(2, 7)).toEqual([{ tag: "7", rank: 20 }]);
  })
})

describe("argument values", () => {
  class User extends Type {
    name = str();
  }

  class Vote extends Type {
    item = num();
    kind = str();
    score = num();
    price = num(null, { datatype: "decimal", precision: 6, scale: 2 });
    at = date(null);
    day = date(null, { datatype: "date" });
    on = bool(null);
    meta = json<{}>(null);
    total = num(null, { datatype: "bigint" });
    by = one(User, null);
  }

  const scores = async () => (await Vote.query({ id: asc() })).map(vote => vote.score);

  async function seedVotes(){
    await TestConnection.new([User, Vote]);

    await User.insert({ name: "Ann" });

    for (const [i, kind] of ["a", "b", "c"].entries())
      await Vote.insert({ item: i + 1, kind, score: i + 1, price: 1.25 });
  }

  it("will use an argument in math", async () => {
    await seedVotes();

    const bump = Query((where, { add }) => (kind: string, by: number) => {
      const vote = where(Vote);

      where(vote).update({ score: add(vote.score, by) });
      where(vote.kind).equal(kind);
    });

    expect(await bump("b", 5)).toBe(1);
    expect(await scores()).toEqual([1, 7, 3]);

    const above = Query((where, { add, mul }) => (by: number, times: number) => {
      const vote = where(Vote);

      where(vote.score).over(add(vote.item, by));
      where(vote.score).over(mul(vote.item, times));
      where(vote.score).asc();

      return vote.kind;
    });

    expect(await above(2, 1.5)).toEqual(["b"]);
    expect(await above(-1, .5)).toEqual(["a", "c", "b"]);
  })

  it("will use only arguments in math", async () => {
    await seedVotes();

    const equal = Query((where, { add, neg }) => (a: number, b: number) => {
      const vote = where(Vote);

      where(vote.score).equal(add(neg(a), b));

      return vote.kind;
    });

    expect(await equal(1, 3)).toEqual(["b"]);
  })

  it("will select math over an argument", async () => {
    await seedVotes();

    const select = Query((where, { add, div, mod, bit }) => (a: number, b: number, c: number, d: number, e: number, f: number) => {
      const vote = where(Vote);

      where(vote.kind).equal("c");

      return {
        sum: add(vote.score, a),
        part: div(vote.score, b),
        price: add(vote.price!, c),
        turn: mod(add(vote.score, d), e),
        flip: bit.not(f)
      };
    });

    expect(await select(.5, 2, 1, 4, 5, 1)).toEqual([{ sum: 3.5, part: 1.5, price: 2.25, turn: 2, flip: -2 }]);

    const one = Query((where, { mul }) => (n: number) => {
      const vote = where(Vote);

      where(vote.kind).equal("c");

      return mul(vote.score, n);
    });

    expect(await one(1.5)).toEqual([4.5]);
  })

  it("will run with math left unused", async () => {
    await seedVotes();

    const query = Query((where, { add }) => (by: number) => {
      const vote = where(Vote);

      add(vote.score, by);
      where(vote.kind).equal("a");

      return vote.score;
    });

    expect(await query(1)).toEqual([1]);
  })

  it("will treat null in math as missing", async () => {
    await seedVotes();

    const set = Query((where, { add }) => (by: number) => {
      const vote = where(Vote);

      where(vote.kind).equal("c");
      where(vote).update({ price: add(vote.price!, by) });
    });

    expect(await set(null as any)).toBe(1);
    expect((await Vote.one({ kind: "c" })).price).toBeUndefined();
    expect(() => set("1" as any)).toThrow("Got '1' but an argument in math must be a number.");
    expect(() => set(undefined as any)).toThrow("Got 'undefined' but an argument in math must be a number.");
  })

  it("will update with arguments", async () => {
    await seedVotes();

    const at = new Date(1.7e12);
    const update = Query(where => (score: number, at: Date | null, day: Date, on: boolean, meta: {}, by: number, kind: string) => {
      const vote = where(Vote);

      where(vote).update({ score, at, day, on, meta, by });
      where(vote.kind).equal(kind);
    });

    expect(await update(8, at, new Date(2024, 1, 3), true, { tags: [1] }, 1, "b")).toBe(1);
    expect(await scores()).toEqual([1, 8, 3]);

    const [row] = await Vote.query({ kind: "b" }, 1);

    expect(row).toMatchObject({ score: 8, at, day: new Date(2024, 1, 3), on: true, meta: { tags: [1] }, by: 1 });

    expect(await update(8, null, new Date(), false, {}, 1, "b")).toBe(1);
    expect((await Vote.one({ kind: "b" })).at).toBeUndefined();
  })

  it("will check an argument assigned to a column", async () => {
    await seedVotes();

    const update = Query(where => (score: any, at: any) => {
      where(where(Vote)).update({ score, at });
    });

    expect(() => update("x", null)).toThrow("Provided value for vote.score is not acceptable.\nGot 'x' but value must be a number.");
    expect(() => update(null, null)).toThrow("Column vote.score is not nullable.");
    expect(() => update(1, undefined)).toThrow("Can't assign an undefined argument to `vote.at`.");
    expect(await scores()).toEqual([1, 2, 3]);
  })

  it("will insert arguments", async () => {
    await seedVotes();

    const at = new Date(1.7e12);
    const insert = Query(where => (score: number, kind: string, at: Date) => {
      where(Vote, { kind, at, item: 9, score });
    });

    expect(await insert(4, "d", at)).toBe(1);
    expect(await Vote.one({ kind: "d" })).toMatchObject({ item: 9, score: 4, at });

    const each = Query(where => (score: number, name: string) => {
      const user = where(User);

      where(Vote, { kind: user.name, item: 7, score });
      where(user.name).equal(name);
    });

    expect(await each(6, "Ann")).toBe(1);
    expect(await Vote.one({ kind: "Ann" })).toMatchObject({ item: 7, score: 6 });
  })

  it("will throw for a circular JSON value", async () => {
    await seedVotes();

    const meta: any = {};

    meta.self = meta;

    expect(() => Query(where => {
      where(where(Vote)).update({ meta });
    })).toThrow("Converting circular structure to JSON");
  })

  it("will keep a whole number exact past 2^53", async () => {
    await seedVotes();

    await shared.exec("UPDATE vote SET total = 9007199254740000003");

    const totals = async () => (await shared.query<any>("SELECT DISTINCT total::text FROM vote")).rows.map(row => row.total);

    const bump = Query((where, { add }) => (by: number) => {
      const vote = where(Vote);

      where(vote).update({ total: add(vote.total!, by) });
    });

    const equal = Query((where, { add }) => (by: number) => {
      const vote = where(Vote);

      where(vote.total!).equal(add(vote.total!, by));
    });

    expect(await bump(1)).toBe(3);
    expect(await totals()).toEqual(["9007199254740000004"]);
    expect(await equal(1)).toBe(0);
    expect(await equal(0)).toBe(3);
  })

  it("will divide what an argument was added to", async () => {
    await seedVotes();

    const half = Query((where, { add, div }) => (by: number, into: number) => {
      const vote = where(Vote);

      where(vote.kind).equal("b");

      return { a: div(add(vote.score, by), 2), b: div(vote.score, into) };
    });

    expect(await half(3, 4)).toEqual([{ a: 2.5, b: .5 }]);
  })

  it("will take a fraction inside a remainder", async () => {
    await seedVotes();

    const turn = Query((where, { mod, mul }) => (by: number, into: number) => {
      const vote = where(Vote);

      where(vote.kind).equal("b");

      return mod(mul(vote.score, by), into);
    });

    expect(await turn(3.5, 4)).toEqual([3]);
  })

  it("will throw for math, a column or now in in-memory rows", async () => {
    await seedVotes();

    const plain = "In-memory rows take plain values, not a column, math or now.";
    const row = { kind: "x", item: 1, score: 1 };

    expect(() => Query((where, { add }) => (by: number) => {
      where(Vote, { ...row, score: add(1, by) }, row);
    })).toThrow("A Query argument stands for one value");
    expect(() => Query((where, { add }) => (by: number) => {
      where(where(Vote).score).equal(where([{ score: add(1, by) }]).score as any);
    })).toThrow("A Query argument stands for one value");
    expect(() => Query((where, { add }) => {
      where(Vote, { ...row, score: add(1, 2) }, row);
    })).toThrow(plain);
    expect(() => Query(where => {
      where(Vote, { ...row, at: now }, row);
    })).toThrow(plain);
    expect(() => Query(where => {
      const vote = where(Vote);

      where(vote.score).equal(where([{ score: vote.item }]).score as any);
    })).toThrow(plain);
    expect(await scores()).toEqual([1, 2, 3]);
  })

  it("will match and list arguments", async () => {
    await seedVotes();

    const match = Query(where => (score: number, kind: string) => {
      const vote = where(Vote);

      where(vote).match({ kind, score });

      return vote.item;
    });

    expect(await match(2, "b")).toEqual([2]);
    expect(await match(1, "b")).toEqual([]);

    const list = Query((where, { add }) => (a: number, b: number, c: number) => {
      const vote = where(Vote);

      where(vote.score).in([a, 1, add(b, c)]);
      where(vote.score).asc();

      return vote.kind;
    });

    expect(await list(9, 1, 2)).toEqual(["a", "c"]);
    expect(() => list("x" as any, 1, 2)).toThrow("Got 'x' but value must be a number.");
  })

  it("will cast an argument in math", async () => {
    await seedVotes();

    const query = Query((where, { add, mod, bit }) => (a: number, b: number, c: number, d: number, e: number, f: number) => {
      const vote = where(Vote);

      where(vote.score).over(add(vote.item, a));
      where(vote.score).equal(mod(vote.item, b));

      return { sum: add(vote.score, c), turn: mod(add(vote.item, 1), d), odd: bit.and(add(vote.item, e), f) };
    });

    const sql = String(query).replace(/\s+/g, " ");

    expect(sql).toContain(`"vote"."item" + $1::NUMERIC`);
    expect(sql).toContain(`"vote"."item" % $2::NUMERIC`);
    expect(sql).toContain(`("vote"."score" + $3::NUMERIC)::float8 AS "sum"`);
    expect(sql).toContain(`"vote"."item" + $5 & $6 AS "odd"`);
    expect(await query(-1, 9, 1, 2, 0, 1)).toEqual([
      { sum: 2, turn: 0, odd: 1 },
      { sum: 3, turn: 1, odd: 0 },
      { sum: 4, turn: 0, odd: 1 }
    ]);
  })
})

describe("column conditions", () => {
  class Item extends Type {
    code = num();
    a = num(null);
    b = num(null);
  }

  class Part extends Type {
    item = num();
    x = num();
    y = num();
  }

  class Copy extends Type {
    item = num();
  }

  async function seed(){
    await TestConnection.new([Item, Part, Copy]);

    for (const [code, a, b] of [[1, 1, 1], [2, 1, 2], [3]])
      await Item.insert({ code, a, b });

    for (const [item, x, y] of [[1, 1, 1], [1, 1, 2], [2, 1, 2]])
      await Part.insert({ item, x, y });
  }

  it("will filter the first table", async () => {
    await seed();

    const first = (then?: (where: Query.Where, item: Query.From<Item>) => void) => Query(where => {
      const item = where(Item);

      where(item.a).equal(item.b);
      then?.(where, item);
    });

    expect(await first()).toBe(1);
    expect(await first((where, item) => where(Copy, { item: item.code }))).toBe(1);
    expect(await Copy.query({})).toEqual([{ id: 1, item: 1 }]);
    expect(await first((where, item) => where(item).update({ a: 9, b: 9 }))).toBe(1);
    expect(await Item.count({ a: 9 })).toBe(1);
    expect(await first((where, item) => where(item).delete())).toBe(1);
    expect((await Item.query({ id: asc() })).map(item => item.id)).toEqual([2, 3]);
  })

  it("will filter the first table against a joined one", async () => {
    await seed();

    const pairs = (optional?: true) => Query(where => {
      const item = where(Item);
      const part = where(Part, optional as true);

      where(part.item!).equal(item.code);
      where(item.b).equal(part.y!);
      where(item.id).asc();

      return { item: item.code, part: part.id! };
    });

    expect(await pairs()).toEqual([{ item: 1, part: 1 }, { item: 2, part: 3 }]);
    expect(await pairs(true)).toEqual([{ item: 1, part: 1 }, { item: 2, part: 3 }, { item: 3, part: undefined }]);
  })

  it("will filter a joined table", async () => {
    await seed();

    const pairs = (optional?: true) => Query(where => {
      const item = where(Item);
      const part = where(Part, optional as true);

      where(part.item!).equal(item.code);
      where(part.x!).equal(part.y!);
      where(item.id).asc();

      return { item: item.code, part: part.id! };
    });

    expect(await pairs()).toEqual([{ item: 1, part: 1 }]);
    expect(await pairs(true)).toEqual([{ item: 1, part: 1 }, { item: 2, part: undefined }, { item: 3, part: undefined }]);

    expect(await Query(where => {
      const item = where(Item);
      const part = where(Part);

      where(part.item).equal(item.code);
      where(part.x).equal(part.y);
      where(Copy, { item: item.code });
    })).toBe(1);
  })

  it("will join by a condition naming a later table", async () => {
    await seed();
    await Copy.insert({ item: 1 });

    const count = (linked: boolean) => Query(where => {
      const item = where(Item);
      const part = where(Part);
      const copy = where(Copy);

      where(part.x).equal(copy.item);
      where(linked ? copy.item : part.item).equal(item.code);
    });

    expect(await count(false)).toBe(3);
    expect(await count(true)).toBe(3);
  })

  it("will match nothing by an empty argument", async () => {
    await seed();

    const equal = Query(where => (a: number | undefined) => {
      where(where(Item).a).equal(a);
    });

    expect(await equal(1)).toBe(2);
    expect(await equal(null as any)).toBe(0);
  })

  it("will write to the rows a left join matched", async () => {
    await seed();

    const write = (then: (where: Query.Where, part: Query.Join<Part>) => void) => Query(where => {
      const item = where(Item);
      const part = where(Part, true);

      where(part.item!).equal(item.code);
      then(where, part);
    });

    expect(await write((where, part) => where(part).update({ y: 9 }))).toBe(3);
    expect(await Part.count({ y: 9 })).toBe(3);
  })

  it("will update through a join", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);
      const part = where(Part);

      where(where(item.a).equal(1), where(item.b).equal(1));
      where(item.b).equal(2);
      where(part.item).equal(item.code);
      where(item.b).equal(part.y);
      where(item).update({ a: 7 });
    })).toBe(1);

    expect((await Item.query({ id: asc() })).map(item => item.a)).toEqual([1, 7, undefined]);
  })

  it("will keep an OR group within the other conditions", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);

      where(where(item.a).equal(1), where(item.b).equal(2));
      where(item.b).equal(1);
      where(item).delete();
    })).toBe(1);

    expect(await Item.count({})).toBe(2);
  })

  it("will throw for an unjoined update", async () => {
    await seed();

    expect(() => Query(where => {
      where(Part);
      where(where(Item)).update({ a: 7 });
    })).toThrow("Table part has no joins.");
  })
})

describe("relation conditions", () => {
  class Team extends Type {
    name = str();
  }

  class User extends Type {
    name = str();
    rank = num();
    team = one(Team);
    boss = one(User, null);
  }

  class Post extends Type {
    rank = num();
    title = str();
    author = one(User);
    editor = one(User, null);
  }

  class Copy extends Type {
    title = str();
  }

  async function seed(){
    await TestConnection.new([Team, User, Post, Copy]);

    for (const name of ["Core", "Ops"])
      await Team.insert({ name });

    for (const [name, team, boss] of [["Ann", 1], ["Bob", 2, 1], ["Cat", 1]] as [string, number, number?][])
      await User.insert({ name, team, boss, rank: await User.count({}) + 1 });

    for (const [title, author, editor] of [["Bob", 1, 2], ["b", 2], ["c", 1, 1]] as [string, number, number?][])
      await Post.insert({ title, author, editor, rank: await Post.count({}) + 1 });
  }

  it("will join a table by a relation read after it", async () => {
    await seed();

    const pairs = (by: (post: Query.From<Post>) => Query.From<User>["id"] | undefined, optional?: true) => Query(where => {
      const post = where(Post);
      const user = where(User, optional as true);

      where(user.id!).equal(by(post)!);
      where(post.id).asc();

      return { post: post.id, user: user.name!, author: post.author.team.name, editor: post.editor.team!.name };
    });

    const one = { post: 1, user: "Bob", author: "Core", editor: "Ops" };
    const two = { post: 2, user: undefined, author: "Ops", editor: undefined };
    const three = { post: 3, user: "Ann", author: "Core", editor: "Core" };

    expect(await pairs(post => post.editor.id)).toEqual([one, three]);
    expect(await pairs(post => post.editor.id, true)).toEqual([one, two, three]);
    expect(await pairs(post => post.editor.boss!.id)).toEqual([{ ...one, user: "Ann" }]);
  })

  it("will filter by a relation's column", async () => {
    await seed();

    const posts = (by: (where: Query.Where, post: Query.From<Post>) => void) => Query(where => {
      const post = where(Post);

      by(where, post);

      return post.id;
    });

    expect(await posts((where, post) => where(post.title).equal(post.editor.name!))).toEqual([1]);
    expect(await posts((where, post) => where(post.editor.name).equal(post.title))).toEqual([1]);
    expect(await posts((where, post) => where(post.editor.id).equal(post.author.id))).toEqual([3]);
    expect(await posts((where, post) => {
      const user = where(User);

      where(post.editor.name).equal(user.name);
      where(user.name).equal("Ann");
    })).toEqual([3]);
    expect(await Query((where, { add }) => {
      const post = where(Post);
      const user = where(User);
      const team = where(Team);

      where(user.rank).equal(add(post.rank, 1));
      where(team.name).equal(user.team.name);
      where(post.id).asc();

      return { post: post.id, team: team.name };
    })).toEqual([{ post: 1, team: "Ops" }, { post: 2, team: "Core" }]);
    expect(await Query(where => {
      const data = where([{ name: "Bob" }]);
      const post = where(Post);

      where(post.editor.name).equal(data.name);

      return post.id;
    })).toEqual([1]);
  })

  it("will write only rows a relation matched", async () => {
    await seed();

    const write = (then: (where: Query.Where, tables: { post: Query.From<Post>, user: Query.From<User> }) => void) => Query(where => {
      const post = where(Post);
      const user = where(User);

      where(user.id).equal(post.editor.id!);
      then(where, { post, user });
    });

    expect(await write((where, { user }) => where(Copy, { title: user.name }))).toBe(2);

    expect(await write((where, { post }) => where(post).update({ title: "z" }))).toBe(2);

    expect(await Query(where => {
      const post = where(Post);
      const user = where(User);

      where(user.id).equal(post.author.id);
      where(user.name).equal("Bob");
      where(post).update({ title: user.name });
    })).toBe(1);
    expect((await Post.query({ id: asc() })).map(post => post.title)).toEqual(["z", "Bob", "z"]);
  })
})

describe("joined writes", () => {
  class User extends Type {
    id = key();
    name = str();
    nick = str(null);
    boss = one(User, null);
  }

  class Item extends Type {
    id = key();
    title = str();
    by = one(User, null);
  }

  class Vote extends Type {
    item = num();
    kind = str();
    score = num();
    note = str(null);
    id = key(() => [this.item, this.kind]);
  }

  async function seed(){
    await TestConnection.new([User, Item, Vote]);

    for (const [name, boss] of [["Ann"], ["Bob", 1]] as [string, number?][])
      await User.insert({ name, boss, nick: boss ? null : "A" });

    for (const [title, by] of [["a", 1], ["b", 2], ["c"], ["d", 1]] as [string, number?][])
      await Item.insert({ title, by });

    for (const [item, kind, score] of [[1, "up", 1], [1, "down", 2], [2, "up", 3], [3, "up", 4]] as [number, string, number][])
      await Vote.insert({ item, kind, score, note: item == 2 ? null : "n" });
  }

  const items = async () => (await Item.query({ id: asc() })).map(item => item.title).join("");
  const votes = async () => (await Vote.query({ score: asc() })).map(vote => vote.score);

  it("will delete by a relation's column", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);

      where(item.by.name).equal("Ann");
      where(item).delete();
    })).toBe(2);
    expect(await items()).toBe("bc");
    expect(await User.count({})).toBe(2);
  })

  it("will delete through a join once per row", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);
      const vote = where(Vote);

      where(vote.item).equal(item.id);
      where(where(item.title).equal("a"), where(vote.score).equal(4));
      where(item).delete();
    })).toBe(2);
    expect(await items()).toBe("bd");
  })

  it("will delete rows a left join did not match", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);
      const vote = where(Vote, true);

      where(vote.item!).equal(item.id);
      where(vote.note!).equal(null);
      where(item).delete();
    })).toBe(2);
    expect(await items()).toBe("ac");
  })

  it("will delete a left-joined table's rows", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);
      const vote = where(Vote, true);

      where(vote.item!).equal(item.id);
      where(item.by.name).equal("Ann");
      where(vote).delete();
    })).toBe(2);
    expect(await votes()).toEqual([3, 4]);
  })

  it("will delete by a composite key", async () => {
    await seed();

    const remove = (kind: string, optional?: true) => Query(where => {
      const vote = where(Vote);
      const item = where(Item, optional as true);

      where(item.id!).equal(vote.item);
      where(item.title!).equal("a");
      where(vote.kind).equal(kind);
      where(vote).delete();
    });

    expect(await remove("up")).toBe(1);
    expect(await votes()).toEqual([2, 3, 4]);
    expect(await remove("down", true)).toBe(1);
    expect(await votes()).toEqual([3, 4]);
  })

  it("will write to the second of two tables of one class", async () => {
    await seed();

    const second = (optional: boolean, then: (where: Query.Where, item: Query.From<Item>) => void) => Query(where => {
      const first = where(Item);
      const item = where(Item);

      where(item.by.id).equal(first.by.id!);
      where(first.title).equal("a");
      where(item.title).not("a");

      if (optional)
        where(where(User, true).id!).equal(first.id);

      then(where, item);
    });

    expect(await second(false, (where, item) => where(item).update({ title: "x" }))).toBe(1);
    expect(await items()).toBe("abcx");
    expect(await second(true, (where, item) => where(item).update({ title: "y" }))).toBe(1);
    expect(await items()).toBe("abcy");
    expect(await second(false, (where, item) => where(item).delete())).toBe(1);
    expect(await items()).toBe("abc");
  })

  it("will delete by in-memory rows", async () => {
    await seed();

    expect(await Query(where => {
      const vote = where(Vote);
      const data = where([{ item: 1, kind: "down" }, { item: 3, kind: "up" }]);

      where(vote.item).equal(data.item);
      where(vote.kind).equal(data.kind);
      where(vote).delete();
    })).toBe(2);
    expect(await votes()).toEqual([1, 3]);

    expect(await Query(where => {
      const data = where([{ title: "a" }, { title: "b" }]);
      const item = where(Item);

      where(item.title).equal(data.title);
      where(item.by.name).equal("Bob");
      where(item).delete();
    })).toBe(1);
    expect(await items()).toBe("acd");
  })

  it("will delete by a template's arguments", async () => {
    await seed();

    const remove = Query(where => (name: string, title: string) => {
      const item = where(Item);

      where(item.by.name).equal(name);
      where(item.title).equal(title);
      where(item).delete();
    });

    expect(await remove("Ann", "b")).toBe(0);
    expect(await remove("Ann", "d")).toBe(1);
    expect(await items()).toBe("abc");
  })

  it("will update through a left join", async () => {
    await seed();

    const update = (title: string, name?: string) => Query(where => {
      const item = where(Item);

      if (name)
        where(item.by.name).equal(name);
      else
        where(where(item.by.nick).equal(null), where(item.by.name).equal("Bob"));

      where(item).update({ title });
    });

    expect(await update("x", "Ann")).toBe(2);
    expect(await items()).toBe("xbcx");
    expect(await update("y")).toBe(2);
    expect(await items()).toBe("xyyx");

    expect(await Query(where => {
      const item = where(Item);

      where(item).update({ title: item.by.name });
      where(item.by.boss!.name!).equal("Ann");
    })).toBe(1);
    expect(await items()).toBe("xBobyx");

    expect(await Query(where => {
      const item = where(Item);
      const user = where(User, true);

      where(user.id!).equal(item.id);
      where(item).update({ title: "z" });
    })).toBe(4);
    expect(await items()).toBe("zzzz");
  })

  it("will update a composite-keyed table through a left join", async () => {
    await seed();

    expect(await Query(where => {
      const vote = where(Vote);
      const item = where(Item, true);

      where(item.id!).equal(vote.item);
      where(item.title!).equal("a");
      where(vote.kind).equal("down");
      where(vote).update({ score: 9 });
    })).toBe(1);
    expect(await votes()).toEqual([1, 3, 4, 9]);
  })

  it("will join in-memory rows added after a table", async () => {
    await seed();

    expect(await Query(where => {
      const item = where(Item);
      const data = where([{ title: "b", rank: 5 }, { title: "z", rank: 6 }]);

      where(item.title).equal(data.title);
      where(where(Vote).item).equal(item.id);

      return item.title;
    })).toEqual(["b"]);
  })

  it("will match a relation to a table", async () => {
    await seed();

    const pairs = (optional?: true) => Query(where => {
      const item = where(Item);
      const user = where(User, optional as true);

      where(item).match({ by: user });
      where(item.id).asc();

      return { item: item.title, user: user.name! };
    });

    const some = [{ item: "a", user: "Ann" }, { item: "b", user: "Bob" }, { item: "d", user: "Ann" }];

    expect(await pairs()).toEqual(some);
    expect(await pairs(true)).toEqual([...some.slice(0, 2), { item: "c", user: undefined }, some[2]]);
  })

  it("will throw for a second write", async () => {
    await seed();

    const both = (then: (where: Query.Where, item: Query.From<Item>, vote: Query.From<Vote>) => void) => () => Query(where => {
      const item = where(Item);
      const vote = where(Vote);

      where(vote.item).equal(item.id);
      then(where, item, vote);
    });

    expect(both((where, item, vote) => {
      where(item).delete();
      where(vote).delete();
    })).toThrow("A query can write to only one table.");
    expect(both((where, item, vote) => {
      where(item).update({ title: "x" });
      where(vote).delete();
    })).toThrow("A query can write to only one table.");
  })

  it("will bind several arguments", async () => {
    await seed();

    const matching = (left: boolean, then: (where: Query.Where, item: Query.From<Item>) => void) =>
      Query(where => (title: string, score: number, below: number, other: number) => {
        const item = where(Item);

        where(item.title).not(title);

        const data = where([{ kind: "up" }, { kind: "down" }]);
        const vote = where(Vote);

        where(vote.item).equal(item.id);
        where(vote.kind).equal(data.kind);

        const first = where(vote.score).equal(score);

        where(item.id).under(below);
        where(first, where(vote.score).equal(other));

        if (left)
          where(item.by.name).not("Cat");

        then(where, item);
      });

    for (const left of [true, false]) {
      const update = matching(left, (where, item) => where(item).update({ title: left ? "x" : "y" }));

      expect(await update("b", 4, 3, 2)).toBe(1);
      expect(await items()).toBe(left ? "xbcd" : "ybcd");
    }

    expect(await matching(true, (where, item) => where(item).delete())("b", 4, 3, 2)).toBe(1);
    expect(await items()).toBe("bcd");
    expect(await matching(false, (where, item) => where(item).delete())("c", 3, 3, 4)).toBe(1);
    expect(await items()).toBe("cd");
  })

  it("will throw for a table without a single id as a value", async () => {
    await seed();

    expect(() => Query(where => {
      where(where(Item).id).equal(where(Vote) as any);
    })).toThrow("Can't compare item.id to vote, which has no single id.");
    expect(() => Query(where => {
      where(where(Item)).match({ by: where([{ x: 1 }]) as any });
    })).toThrow("Can't compare item.by_id to input, which has no single id.");
  })

  it("will throw for a limited or ordered write", async () => {
    await seed();

    for (const verb of ["update", "delete"] as const)
      for (const limited of [true, false])
        expect(() => Query(where => {
          const item = where(Item);

          limited ? where(1) : where(item.id).asc();
          where(item)[verb]({ title: "x" });
        })).toThrow("An update or delete can't be limited or ordered.");
  })
})

describe("quoting", () => {
  const values = ["it's", 'say "hi"', "back\\slash \\'", "x\\' OR 1=1 --"];

  it("will round trip quotes and backslashes", async () => {
    class User extends Type {
      name = str();
      note = str({ nullable: true });
    }

    await TestConnection.new([User]);

    for (const name of values)
      await Query(where => void where(User, { name }));

    await Query(where => {
      const user = where(User);

      where(user.id).equal(1);
      where(user).update({ note: values[2] });
    });

    for (const name of values) {
      const found = await Query(where => {
        const user = where(User);

        where(user.name).equal(name);

        return user.name;
      });

      expect(found).toEqual([name]);
    }

    const [note] = await Query(where => {
      const user = where(User);

      where(user.id).equal(1);

      return user.note;
    });

    expect(note).toBe(values[2]);
  })

  it("will not inject through a string literal", async () => {
    class User extends Type {
      name = str();
    }

    await TestConnection.new([User]);
    await User.insert({ name: "Gabe" });

    const found = await Query(where => {
      const user = where(User);

      where(user.name).equal("x\\' OR 1=1 --");

      return user.name;
    });

    expect(found).toEqual([]);
  })
})

describe("prepare", () => {
  it("will report a syntax error with the query", async () => {
    const conn = await TestConnection.new([]);

    await expect(conn.prepare("SELEC 1").all()).rejects.toThrow("Syntax error in query: SELEC 1");
  })

  it("will rethrow other errors", async () => {
    const conn = await TestConnection.new([]);

    await expect(conn.prepare("SELECT * FROM missing").run()).rejects.toThrow('relation "missing" does not exist');
  })
})

describe("close", () => {
  it("will not close a borrowed PGlite", async () => {
    class Foo extends Type {}

    const pg = new PGlite();
    const conn = await PGLiteConnection.new([Foo], pg);

    await conn.close();

    expect(pg.closed).toBe(false);
    await pg.close();
  })

  it("will report a PGlite that fails to load", async () => {
    class Item extends Type {}

    vi.doMock('@electric-sql/pglite', () => ({ get PGlite(){ throw new Error("no wasm"); } }));

    try {
      await expect(new PGLiteConnection([Item]).query("SELECT 1")).rejects.toThrow("Failed to load PGlite: no wasm");
    }
    finally {
      vi.doUnmock('@electric-sql/pglite');
    }
  })

  it("will close a PGlite it created", async () => {
    class Foo extends Type {}

    const conn = await PGLiteConnection.new([Foo]);
    const pg = await (conn as any).engine as PGlite;

    await conn.close();

    expect(pg.closed).toBe(true);
  })
})

describe("null", () => {
  function define() {
    class NullRef extends Type {
      name = str();
    }

    class NullRow extends Type {
      s = str(orNull);
      n = num(orNull);
      b = bool(orNull);
      d = date(orNull);
      u = uuid(orNull);
      j = json<{ a: number }>(orNull);
      o = one(NullRef, orNull);
    }

    return { NullRef, NullRow };
  }

  const empty = { s: undefined, n: undefined, b: undefined, d: undefined, u: undefined, j: undefined, o: undefined };

  it("will read null as undefined", async () => {
    const { NullRef, NullRow } = define();
    await TestConnection.new([NullRef, NullRow]);

    const omitted = await NullRow.insert({ s: null });
    const nulls = await NullRow.insert({ s: null, n: null, b: null, d: null, u: null, j: null, o: null });

    expect(omitted).toEqual({ id: omitted.id, ...empty });
    expect(nulls).toEqual({ id: nulls.id, ...empty });
    expect(Object.values(nulls).filter(x => x === null)).toEqual([]);
    expect(Object.values(await NullRow.one({ id: nulls.id })).filter(x => x === null)).toEqual([]);
    expect(await NullRow.query()).toEqual([{ id: nulls.id, ...empty }, { id: omitted.id, ...empty }]);

    const entity = await NullRow.get(nulls.id);

    expect(entity.columns).toEqual({ id: nulls.id, ...empty });
    expect(Object.values(entity.get()).filter(x => x === null)).toEqual([]);

    const [projected] = await Query(where => {
      const row = where(NullRow);

      where(row.id).equal(nulls.id);

      return { n: row.n, s: row.s, row };
    });

    expect(projected).toEqual({ n: undefined, s: undefined, row: { id: nulls.id, ...empty } });
    await expect(Query(where => where(NullRow).n)).resolves.toEqual([undefined, undefined]);
  })

  it("will write null to clear each column", async () => {
    const { NullRef, NullRow } = define();
    await TestConnection.new([NullRef, NullRow]);

    const ref = await NullRef.new({ name: "Ref" });
    const entity = await NullRow.new({ s: "a", n: 2, b: true, d: new Date(0), u: "x1", j: { a: 1 }, o: ref });

    expect(entity.columns).toEqual({ id: entity.id, s: "a", n: 2, b: true, d: new Date(0), u: "x1", j: { a: 1 }, o: ref.id });

    await entity.set({ s: null, n: null, b: null, d: null, u: null, j: null, o: null });

    expect(entity.columns).toEqual({ id: entity.id, ...empty });
    expect(Object.values(entity.get()).filter(x => x === null)).toEqual([]);
    await expect(NullRow.one({ id: entity.id })).resolves.toEqual({ id: entity.id, ...empty });

    await NullRow.update(entity.id, { n: 3 });
    await NullRow.update(entity.id, { n: null });

    expect(entity.n).toBeUndefined();
    await expect(NullRow.one({ id: entity.id })).resolves.toEqual({ id: entity.id, ...empty });
  })
})

describe("recency", () => {
  it("will take the newest by a created column", async () => {
    class Note extends Type {
      id = key({ datatype: "uuid" });
      text = str();
      made = date.created();
    }

    await TestConnection.new([Note]);

    for (const [text, at] of [["b", 2], ["c", 3], ["a", 1]] as const)
      await Note.insert({ text, made: new Date(at) });

    const newest = await Note.one();

    expect(newest).toBeInstanceOf(Note);
    expect(newest.text).toBe("c");
    expect(Note.get(newest.id)).toBe(newest);
    expect((await Note.query()).map(x => x.text)).toEqual(["c", "b", "a"]);
    expect((await Note.query({ made: asc() })).map(x => x.text)).toEqual(["a", "b", "c"]);
    await expect(Note.one({ text: "a" })).resolves.toMatchObject({ text: "a" });
  })

  it("will read a filter in batches, newest first", async () => {
    class Item extends Type {
      id = key({ datatype: "text" });
      group = num();
      made = date.created();
    }

    await TestConnection.new([Item]);

    for (const [id, at] of [["b", 1], ["a", 2], ["d", 2], ["c", 3], ["e", 4]] as const)
      await Item.insert({ id, group: 1, made: new Date(at) });

    const batches: string[][] = [];

    for await (const batch of Item.query({ group: 1 }, 2))
      batches.push(batch.map(x => x.id));

    expect(batches).toEqual([["e", "c"], ["d", "a"], ["b"]]);

    const [first] = await Item.query({ group: 1 }, 1);

    expect((await Item.query({ group: 1 }, 2, first)).map(x => x.id)).toEqual(["c", "d"]);
  })
})

describe("view", () => {
  class Team extends Type {
    name = str();
  }

  class User extends Type {
    name = str();
    bio = str(null);
    hash = str({ fallback: "none" });
    team = one(Team);
  }

  class Post extends Type {
    title = str();
    draft = bool({ fallback: false });
    made = date();
    author = one(User);
    editor = one(User, null);
  }

  class Tag extends Type {
    label = str();
    post = num();
    first = num();
  }

  class PublicUser extends View {
    #user = join(User);
    name = this.#user.name;
    bio = this.#user.bio;
  }

  class PostCard extends View {
    #post = join(Post, (post, where) => {
      where(post.draft).equal(false);
      where(where(post.title).equal("One"), where(post.title).equal("Two"), where(post.title).equal("Three"));
    });

    title = this.#post.title;
    made = this.#post.made;
    by = this.#post.author.name;
    team = this.#post.author.team.name;
    editor = this.#post.editor.name;
    editors = this.#post.editor.team.name;
  }

  class PostTag extends View {
    #card = join(PostCard);
    #tag = join(Tag, (tag, where) => {
      where(tag.post).equal(this.#card.id as number);
      where(tag.post).equal(tag.first);
    });

    id = this.#tag.id;
    title = this.#card.title;
    label = this.#tag.label;
  }

  const made = new Date(1e12);
  const ONE = { id: 1, title: "One", made, by: "Ann", team: "Core", editor: "Bob", editors: "Core" };
  const TWO = { id: 2, title: "Two", made, by: "Bob", team: "Core", editor: undefined, editors: undefined };

  async function seed(){
    await TestConnection.new({ Team, User, Post, Tag });
    await Team.insert({ name: "Core" });
    await User.insert({ name: "Ann", bio: "hi", team: 1 });
    await User.insert({ name: "Bob", team: 1 });
    await Post.insert({ title: "One", made, author: 1, editor: 2 });
    await Post.insert({ title: "Two", made, author: 2 });
    await Post.insert({ title: "Three", made, author: 1, draft: true });
    await Tag.insert({ label: "a", post: 1, first: 1 });
    await Tag.insert({ label: "b", post: 1, first: 1 });
    await Tag.insert({ label: "c", post: 2, first: 1 });
  }

  it("will read a join", async () => {
    await seed();

    await expect(PostCard.query({ id: asc() })).resolves.toEqual([ONE, TWO]);
    await expect(PostCard.query({ made, team: "Core", editor: isNull() })).resolves.toEqual([TWO]);
    await expect(PostCard.count({ title: isLike("T%") })).resolves.toBe(1);
    await expect(PostCard.query({ id: asc() }, 1)).resolves.toEqual([ONE]);
    expect((await PostCard.get(1)).columns).toEqual(ONE);

    await expect(PostTag.query({ id: asc() })).resolves.toEqual([
      { id: 1, title: "One", label: "a" },
      { id: 2, title: "One", label: "b" }
    ]);
  })

  it("will filter by a relation's column", async () => {
    class Titled extends View {
      #post = join(Post, (post, where) => { where(post.editor.name!).equal(post.title); });
      title = this.#post.title;
    }

    class Authored extends View {
      #user = join(User);
      #post = join(Post, (post, where) => { where(post.author.id).equal(this.#user.id); });
      id = this.#post.id;
      name = this.#user.name;
    }

    await seed();
    await expect(Titled.query()).resolves.toEqual([]);
    await expect(Authored.query({ id: asc() })).resolves.toEqual([{ id: 1, name: "Ann" }, { id: 2, name: "Bob" }, { id: 3, name: "Ann" }]);
  })

  it("will join in a Query", async () => {
    await seed();

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);

      where(card.id).equal(tag.post);
      where(where(card.by).equal("Bob"), where(tag.label).equal("b"));
      where(tag.id).asc();

      return { label: tag.label, card };
    })).resolves.toEqual([{ label: "b", card: ONE }, { label: "c", card: TWO }]);

    await expect(Query(where => {
      const card = where(PostCard);
      where(card.by).equal(card.editor!);
    })).resolves.toBe(0);

    await expect(Query(where => {
      const user = where(PublicUser);
      const card = where(PostCard);
      where(card.editor!).equal(user.name);
      return card;
    })).resolves.toEqual([ONE]);
  })

  it("will bind the values it filters by", async () => {
    await seed();

    const odd = "a\\' OR '1'='1";

    await User.update(1, { name: odd });
    await expect(PublicUser.query({ name: odd })).resolves.toMatchObject([{ id: 1, name: odd }]);
    await expect(PublicUser.query({ id: isIn([1, 99]), name: isLike("a%") })).resolves.toHaveLength(1);
    await expect(PublicUser.query({ name: isLike("x' OR '1'='1") })).resolves.toEqual([]);
  })

  it("will write to rows matched through a View", async () => {
    await seed();

    await expect(Query(where => {
      const user = where(User);
      const card = where(PostCard);
      where(card.by).equal(user.name);
      where(card.title).equal("One");
      where(user).update({ bio: "wrote" });
    })).resolves.toBe(1);

    const wrote = await User.query({ bio: "wrote" });
    expect(wrote.map(user => user.name)).toEqual(["Ann"]);

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);
      where(tag.post).equal(card as any);
      where(card.title).equal("One");
      where(tag).delete();
    })).resolves.toBe(2);

    expect((await Tag.query()).map(tag => tag.label)).toEqual(["c"]);
  })

  it("will select a composite key", async () => {
    class Pair extends View {
      #post = join(Post);
      id = key(() => [this.post, this.author]);
      post = this.#post.id;
      author = this.#post.author.id;
      name = this.#post.author.name;
      title = this.#post.title;
    }

    await seed();

    const pair = { id: "[1,1]", post: 1, author: 1, name: "Ann", title: "One" };

    await expect(Query(where => where(Pair))).resolves.toContainEqual(pair);
    await expect(Query(where => {
      const pair = where(Pair);
      where(pair.post).equal(1);
      return { pair };
    })).resolves.toEqual([{ pair }]);
  })

  it("will keep to reads", async () => {
    await seed();

    const user = await PublicUser.get(1);

    await User.update(1, { name: "Anna" });
    expect(user.name).toBe("Ann");
    await expect(PublicUser.query({ id: 1 })).resolves.toEqual([{ id: 1, name: "Anna", bio: "hi" }]);

    await expect(user.set({ name: "x" })).rejects.toThrow("read-only");
    await expect(user.delete()).rejects.toThrow("read-only");
    expect(() => Query(where => { where(where(PublicUser)).delete(); })).toThrow("read-only");
    await expect(User.query({ id: 1 })).resolves.toMatchObject([{ name: "Anna" }]);
  })
})

describe("subset", () => {
  const born = new Date(1000);

  async function ready(){
    class Team extends Type {
      name = str();
    }

    class User extends Type {
      name = str();
      role = str();
      age = num();
      born = date();
      team = one(Team, null);
    }

    class Admin extends User {
      static subset = { role: "admin" };
    }

    class Post extends Type {
      title = str();
      author = one(Admin);
      editor = one(Admin, null);
    }

    await TestConnection.new([Team, User, Post]);

    const team = await Team.insert({ name: "Core" });

    await User.insert({ name: "Ann", role: "admin", age: 40, born, team: team.id });
    await User.insert({ name: "Bob", role: "user", age: 40, born: new Date(2000) });
    await User.insert({ name: "Cam", role: "admin", age: 20, born: new Date(3000) });

    await Post.insert({ title: "One", author: 1, editor: 2 });
    await Post.insert({ title: "Two", author: 3, editor: 1 });
    await Post.insert({ title: "Three", author: 2 });

    const users = async () => (await User.query({ id: asc() })).map(({ name, role, age }) => `${name} ${role} ${age}`);

    return { Team, User, Admin, Post, users };
  }

  it("will scope a select and a count", async () => {
    const { Admin } = await ready();

    const names = Query(where => {
      const admin = where(Admin);
      where(admin.id).asc();
      return admin.name;
    });

    await expect(names).resolves.toEqual(["Ann", "Cam"]);
    await expect(Query(where => void where(Admin))).resolves.toBe(2);
    await expect(Admin.query(({ age }, where) => void where(age).equal(40))).resolves.toMatchObject([{ name: "Ann" }]);
    await expect(Admin.query(admin => admin.name).one()).resolves.toBe("Ann");
    await expect(Admin.count()).resolves.toBe(2);
    await expect(Query(where => {
      const admin = where(Admin);
      where(admin.id).desc();
      where(1);
      return admin.name;
    })).resolves.toEqual(["Cam"]);
  })

  it("will not widen by a group or another condition on its column", async () => {
    const { Admin } = await ready();

    await expect(Query(where => {
      const admin = where(Admin);
      where(where(admin.age).equal(40), where(admin.role).equal("user"));
      return admin.name;
    })).resolves.toEqual(["Ann"]);

    await expect(Query(where => {
      const admin = where(Admin);
      where(admin.role).equal("user");
      return admin.name;
    })).resolves.toEqual([]);
  })

  it("will scope a template", async () => {
    const { Admin } = await ready();

    const aged = Query(where => (age: number) => {
      const admin = where(Admin);
      where(admin.age).equal(age);
      return admin.name;
    });

    await expect(aged(40)).resolves.toEqual(["Ann"]);
    await expect(aged(20)).resolves.toEqual(["Cam"]);
  })

  it("will scope an update", async () => {
    const { Admin, users } = await ready();

    await expect(Query(where => {
      where(where(Admin)).update({ age: 9 });
    })).resolves.toBe(2);

    expect(await users()).toEqual(["Ann admin 9", "Bob user 40", "Cam admin 9"]);
  })

  it("will let an update write its column, as the static does", async () => {
    const { Admin, users } = await ready();

    await expect(Query(where => {
      const admin = where(Admin);
      where(admin.age).equal(40);
      where(admin).update({ role: "user" });
    })).resolves.toBe(1);

    await expect(Admin.update({ age: 20 }, { role: "user" })).resolves.toBe(1);

    expect(await users()).toEqual(["Ann user 40", "Bob user 40", "Cam user 20"]);
  })

  it("will scope a delete", async () => {
    const { Admin, Post, users } = await ready();
    await Post.delete({ title: isLike("%") });

    await expect(Query(where => {
      where(where(Admin)).delete();
    })).resolves.toBe(2);

    expect(await users()).toEqual(["Bob user 40"]);
  })

  it("will scope a joined table", async () => {
    const { User, Admin } = await ready();

    await expect(Query(where => {
      const user = where(User);
      const admin = where(Admin);

      where(admin.age).equal(user.age);
      where(user.id).asc();

      return { user: user.name, admin: admin.name };
    })).resolves.toEqual([
      { user: "Ann", admin: "Ann" },
      { user: "Bob", admin: "Ann" },
      { user: "Cam", admin: "Cam" }
    ]);

    await expect(Query(where => {
      const a = where(Admin);
      const b = where(Admin);

      where(b.born).over(a.born);

      return { a: a.name, b: b.name };
    })).resolves.toEqual([{ a: "Ann", b: "Cam" }]);
  })

  it("will scope a left join in its join", async () => {
    const { User, Admin } = await ready();

    await expect(Query(where => {
      const user = where(User);
      const admin = where(Admin, true);

      where(admin.id).equal(user.id);
      where(user.id).asc();

      return { user: user.name, admin: admin.name };
    })).resolves.toEqual([
      { user: "Ann", admin: "Ann" },
      { user: "Bob", admin: undefined },
      { user: "Cam", admin: "Cam" }
    ]);
  })

  it("will scope a write through a join", async () => {
    const { User, Admin, Post, users } = await ready();

    await expect(Query(where => {
      const user = where(User);
      const admin = where(Admin);

      where(admin.id).equal(user.id);
      where(user).update({ age: 1 });
    })).resolves.toBe(2);

    await expect(Query(where => {
      const user = where(User);
      const admin = where(Admin, true);

      where(admin.id).equal(user.id);
      where(admin).update({ age: 2 });
    })).resolves.toBe(2);

    expect(await users()).toEqual(["Ann admin 2", "Bob user 40", "Cam admin 2"]);

    await Post.delete({ title: isLike("%") });

    await expect(Query(where => {
      const user = where(User);
      const admin = where(Admin, true);

      where(admin.id).equal(user.id);
      where(admin).delete();
    })).resolves.toBe(2);

    expect(await users()).toEqual(["Bob user 40"]);
  })

  it("will treat a related row outside it as missing", async () => {
    const { Post } = await ready();

    await expect(Query(where => {
      const post = where(Post);

      where(post.id).asc();

      return { title: post.title, by: post.author.name, editor: post.editor.name };
    })).resolves.toEqual([
      { title: "One", by: "Ann", editor: undefined },
      { title: "Two", by: "Cam", editor: "Ann" }
    ]);

    await expect(Query(where => where(Post).title)).resolves.toHaveLength(3);
  })

  it("will load a related row outside it as missing", async () => {
    const { Admin, Post } = await ready();
    const [one, , three] = await Post.where({ id: asc() });

    expect(one.author).toBeInstanceOf(Admin);
    expect(one.editor).toBeUndefined();
    expect(three.author).toBeUndefined();
  })

  it("will fill an insert", async () => {
    const { Admin, users } = await ready();

    await Query(where => {
      where(Admin, { name: "Dee", role: "user", age: 1, born });
    });

    await Query(where => {
      where(Admin, { name: "Eli", role: "user", age: 2, born }, { name: "Fay", role: "user", age: 3, born });
    });

    expect((await users()).slice(3)).toEqual(["Dee admin 1", "Eli admin 2", "Fay admin 3"]);
  })

  it("will encode its values", async () => {
    const { Team, User } = await ready();

    const team = await Team.get(1);
    const named = (subset: Record<string, unknown>) => {
      class Some extends User {
        static subset = subset;
      }

      return Query(where => {
        const some = where(Some);
        where(some.id).asc();
        return some.name;
      });
    };

    await expect(named({ born })).resolves.toEqual(["Ann"]);
    await expect(named({ team })).resolves.toEqual(["Ann"]);
    await expect(named({ team: 1 })).resolves.toEqual(["Ann"]);
    await expect(named({ team: null })).resolves.toEqual(["Bob", "Cam"]);
    await expect(named({ team: isNull() })).resolves.toEqual(["Bob", "Cam"]);
    await expect(named({ team: [notNull(), asc()] })).resolves.toEqual(["Ann"]);
    await expect(named({ born: greaterThan(born) })).resolves.toEqual(["Bob", "Cam"]);
    await expect(named({ born: lessThan(now) })).resolves.toEqual(["Ann", "Bob", "Cam"]);
    await expect(named({ born: isIn([born, new Date(3000)]), age: 20 })).resolves.toEqual(["Cam"]);
    await expect(named({ role: notEqual("admin") })).resolves.toEqual(["Bob"]);
    await expect(named({ name: isLike("%m") })).resolves.toEqual(["Cam"]);
  })

  it("will refuse a subset which can't scope", async () => {
    const { User, users } = await ready();
    const before = await users();
    const row = { name: "Dee", role: "user", age: 1, born };

    for (const subset of [{ role: undefined }, { role: equal(undefined) }, { role: [] }, { rank: 1 }] as Record<string, unknown>[]) {
      class Some extends User {
        static subset = subset;
      }

      const message = `Some.subset.${Object.keys(subset)[0]} needs a column and a value.`;

      expect(() => Query(where => where(Some).name)).toThrow(message);
      expect(() => Query(where => void where(Some, row))).toThrow(message);
      expect(() => Some.query(some => some.name)).toThrow(message);
      expect(() => Some.get(1)).toThrow(message);
      expect(() => Some.new(row)).toThrow(message);

      for (const run of [
        () => Some.query(),
        () => Some.query({ age: 40 }, 1, { id: 1 } as any),
        () => Some.where(true),
        () => Some.load(),
        () => Some.one(),
        () => Some.count(),
        () => Some.update({ age: 40 }, { age: 1 }),
        () => Some.delete({ age: 40 }),
        () => Some.insert(row),
        () => Some.insert({ ...row, id: 1 } as any, { conflict: "update" })
      ])
        await expect((async () => await run())()).rejects.toThrow(message);
    }

    expect(await users()).toEqual(before);
  })

  it("will refuse an insert for a subset holding a condition", async () => {
    const { User, users } = await ready();
    const row = { name: "Dee", role: "user", age: 1, born };

    class Some extends User {
      static subset: Record<string, unknown> = { team: notEqual(2) };
    }

    const message = "Some.subset.team is a condition - an insert needs a value.";

    expect(() => Query(where => void where(Some, row))).toThrow(message);
    expect(() => Some.new(row)).toThrow(message);
    await expect(Some.insert(row)).rejects.toThrow(message);
    await expect(Some.query()).resolves.toMatchObject([{ name: "Ann" }]);

    expect(await users()).toHaveLength(3);
  })

  it("will refuse a relation matched by other fields", async () => {
    const { Team, User, users } = await ready();
    const row = { name: "Dee", role: "user", age: 1, born };

    for (const team of [{ name: "Core" }, { name: undefined }, { id: undefined, name: "Core" }, notEqual({ name: "Core" }), isIn([1, { name: "Core" }])]) {
      class Some extends User {
        static subset = { team };
      }

      const message = "Some.subset.team is a relation - it needs an id or an entity, not other fields to match.";

      expect(() => Query(where => where(Some).name)).toThrow(message);
      await expect(Some.query()).rejects.toThrow(message);
      await expect(Some.count()).rejects.toThrow(message);
      await expect(Some.delete({ age: 40 })).rejects.toThrow(message);

      if ("name" in team) {
        expect(() => Query(where => void where(Some, row))).toThrow(message);
        await expect(Some.insert(row)).rejects.toThrow(message);
      }
    }

    await expect(Team.count()).resolves.toBe(1);
    expect(await users()).toHaveLength(3);
  })

  it("will read a subset again for each run", async () => {
    const { User } = await ready();
    let role = "admin";

    class Mine extends User {
      static get subset(){
        return { role };
      }
    }

    const as = <T>(next: string, run: () => T) => {
      role = next;
      return run();
    };

    const names = Query(where => {
      const mine = where(Mine);
      where(mine.id).asc();
      return mine.name;
    });

    const aged = Query(where => (age: number) => {
      const mine = where(Mine);
      where(mine.age).equal(age);
      return mine.name;
    });

    const inner = Query(where => (age: number) => {
      const user = where(User);
      const mine = where(Mine);

      where(mine.id).equal(user.id);
      where(user.age).equal(age);

      return mine.name;
    });

    const left = Query(where => (age: number) => {
      const user = where(User);
      const mine = where(Mine, true);

      where(mine.id).equal(user.id);
      where(user.age).equal(age);
      where(user.id).asc();

      return { mine: mine.name };
    });

    await expect(as("admin", () => names.get())).resolves.toEqual(["Ann", "Cam"]);
    await expect(as("user", () => names.get())).resolves.toEqual(["Bob"]);
    await expect(as("none", () => names)).resolves.toEqual([]);

    const runs = [
      as("admin", () => aged(40).get()),
      as("user", () => aged(40).get()),
      as("admin", () => inner(40).get()),
      as("user", () => inner(40).get()),
      as("admin", () => left(40).get()),
      as("user", () => left(40).get()),
      as("none", () => aged(40).get())
    ];

    await expect(Promise.all(runs)).resolves.toEqual([
      ["Ann"], ["Bob"],
      ["Ann"], ["Bob"],
      [{ mine: "Ann" }, { mine: undefined }], [{ mine: undefined }, { mine: "Bob" }],
      []
    ]);
  })

  it("will write by the subset as each run finds it", async () => {
    const { User, users } = await ready();
    let role = "admin";

    class Mine extends User {
      static get subset(){
        return { role };
      }
    }

    const grow = Query(where => (age: number) => {
      const mine = where(Mine);
      where(mine.age).over(age);
      where(mine).update({ age: 1 });
    });

    const add = Query(where => (name: string) => {
      const mine = where(Mine);
      where(mine.name).equal(name);
      where(Mine, { name: "New", role: "x", age: 2, born });
    });

    role = "user";
    await expect(grow(0)).resolves.toBe(1);
    await expect(add("Bob")).resolves.toBe(1);
    await expect(add("Ann")).resolves.toBe(0);

    expect(await users()).toEqual(["Ann admin 40", "Bob user 1", "Cam admin 20", "New user 2"]);
  })

  it("will take arguments beside a subset", async () => {
    const { User, users } = await ready();
    let role = "admin";

    class Mine extends User {
      static get subset(){
        return { role };
      }
    }

    const find = Query((where, { add, div }) => (over: number, a: number, b: number, name: string) => {
      const user = where(User);
      const mine = where(Mine, true);

      where(mine.id).equal(user.id);
      where(user.age).over(div(over, 2));
      where(user.age).in([a, add(b, 1)]);
      where(user.name).not(name);
      where(user.id).asc();

      return { user: user.name, mine: mine.name };
    });

    const found = find(79, 40, 19, "Cam");

    await expect(found).resolves.toEqual([{ user: "Ann", mine: "Ann" }, { user: "Bob", mine: undefined }]);

    role = "user";

    await expect(found).resolves.toEqual([{ user: "Ann", mine: undefined }, { user: "Bob", mine: "Bob" }]);
    expect(() => find("x" as any, 40, 19, "Cam")).toThrow("an argument in math must be a number");

    const grow = Query((where, { add, mul }) => (by: number, half: number, name: string) => {
      const mine = where(Mine);

      where(mine.age).under(mul(half, 2), true);
      where(mine).match({ name });
      where(mine).update({ age: add(mine.age, by) });
    });

    await expect(grow(2, 20, "Ann")).resolves.toBe(0);
    await expect(grow(2, 20, "Bob")).resolves.toBe(1);

    expect(await users()).toEqual(["Ann admin 40", "Bob user 42", "Cam admin 20"]);
  })

  it("will insert its own value over an argument", async () => {
    const { User, users } = await ready();
    let role = "admin";

    class Mine extends User {
      static get subset(){
        return { role };
      }
    }

    const add = Query((where, { add }) => (name: string, role: string, age: number) => {
      where(Mine, { name, role, age: add(age, 1), born });
    });

    expect(add("Dee", "other", 1).params).toHaveLength(3);
    await expect(add("Dee", "other", 1)).resolves.toBe(1);

    role = "user";
    await expect(add("Eli", "other", 2)).resolves.toBe(1);

    expect((await users()).slice(3)).toEqual(["Dee admin 2", "Eli user 3"]);
  })

  it("will keep raw SQL beside an argument within its condition", async () => {
    const { Admin } = await ready();

    const find = Query((where, { add }) => (age: number, name: string) => {
      const admin = where(Admin);

      where(admin.age).equal(add(age, where("0 OR 1 = 1") as any));
      where(admin.name).not(name);

      return admin.name;
    });

    await expect(find(0, "Ann")).resolves.toEqual(["Cam"]);
    await expect(find(0, "Cam")).resolves.toEqual(["Ann"]);
  })

  it("will read the subset of a relation again for each run", async () => {
    let role = "admin";

    class Person extends Type {
      name = str();
      role = str();
    }

    class Mine extends Person {
      static get subset(){
        return { role };
      }
    }

    class Page extends Type {
      owner = one(Mine);
      editor = one(Mine, null);
    }

    await TestConnection.new([Person, Page]);

    await Person.insert({ name: "Ann", role: "admin" });
    await Person.insert({ name: "Bob", role: "user" });
    await Page.insert({ owner: 1, editor: 2 });
    await Page.insert({ owner: 2, editor: 1 });
    await Page.insert({ owner: 1, editor: 1 });

    const pages = Query(where => {
      const page = where(Page);
      where(page.id).asc();
      return { owner: page.owner.name, editor: page.editor.name };
    });

    const admin = pages.get();

    role = "user";

    const user = pages.get();

    await expect(admin).resolves.toEqual([{ owner: "Ann", editor: undefined }, { owner: "Ann", editor: "Ann" }]);
    await expect(user).resolves.toEqual([{ owner: "Bob", editor: undefined }]);
  })

  it("will refuse to run when a subset's conditions differ", async () => {
    const { User } = await ready();
    const forms = [{ age: 40 }, { age: 40, name: "Ann" }, { name: "Ann" }, { age: greaterThan(1) }, { team: null }, { team: 1 }, { age: isIn([40]) }, { age: isIn([40, 20]) }, { born: lessThan(now) }, {}];
    let subset: Record<string, unknown> = {};

    class Mine extends User {
      static get subset(){
        return subset;
      }
    }

    for (const built of forms) {
      subset = built;

      const names = Query(where => where(Mine).name);

      await expect(names).resolves.toBeInstanceOf(Array);

      for (const other of forms.filter(form => form !== built)) {
        subset = other;
        await expect(names).rejects.toThrow("Mine.subset has other conditions than when this query was built - build it again.");
      }

      subset = { age: undefined };
      await expect(names).rejects.toThrow("Mine.subset.age needs a column and a value.");
    }
  })

  it("will keep raw SQL within its condition", async () => {
    const { Admin, users } = await ready();

    await expect(Query(where => {
      const admin = where(Admin);
      where(admin.age).equal(where("0 OR 1 = 1") as any);
      where(admin.name).equal("Cam");
      return admin.name;
    })).resolves.toEqual(["Cam"]);

    await expect(Query((where, { add }) => {
      const admin = where(Admin);
      where(admin.age).equal(add(1, where("0 OR 1 = 1") as any));
      where(admin).update({ age: 9 });
    })).resolves.toBe(2);

    expect(await users()).toEqual(["Ann admin 9", "Bob user 40", "Cam admin 9"]);
  })

  it("will leave raw SQL elsewhere as written", async () => {
    const { User } = await ready();

    const query = Query(where => {
      const user = where(User);
      where(user.id).in([where("SELECT id FROM team UNION SELECT 3") as any]);
      where(user.age).equal(where("(SELECT MAX(age) - 20 FROM \"user\")") as any);
      return { name: user.name, two: where("1 + 1") };
    });

    await expect(query).resolves.toEqual([{ name: "Cam", two: 2 }]);
  })
})

describe("view subset", () => {
  async function ready(){
    class User extends Type {
      name = str();
      role = str();
      org = num();
    }

    let org = 1;

    class Admin extends User {
      static subset = { role: "admin" };
    }

    class Other extends User {
      static subset = { role: notEqual("admin") } as {};
    }

    class Mine extends User {
      static get subset(){
        return { org };
      }
    }

    class Listed extends User {
      static get subset(){
        return { org: isIn([org, 99]) } as {};
      }
    }

    class Post extends Type {
      title = str();
      owner = num();
      author = one(Admin);
      editor = one(Mine, null);
    }

    class MinePost extends View {
      #user = join(Mine);
      #post = join(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
      id = this.#post.id;
      title = this.#post.title;
      name = this.#user.name;
      org = this.#user.org;
    }

    await TestConnection.new([User, Post]);

    await User.insert({ name: "Ann", role: "admin", org: 1 });
    await User.insert({ name: "Bob", role: "user", org: 1 });
    await User.insert({ name: "Cam", role: "admin", org: 2 });
    await Post.insert({ title: "One", owner: 1, author: 1, editor: 1 });
    await Post.insert({ title: "Two", owner: 2, author: 2, editor: 3 });
    await Post.insert({ title: "Three", owner: 3, author: 3 });

    return { User, Admin, Other, Mine, Listed, Post, MinePost, as: (to: number) => { org = to; } };
  }

  it("will scope a joined class, by a value, an operator and a getter", async () => {
    const { Admin, Other, Mine, Listed, as } = await ready();

    const named = (type: Type.Class<any>) => {
      class Named extends View {
        #user = join(type);
        name = (this.#user as any).name as string;
      }

      return async () => (await Named.query({ id: asc() })).map(row => row.name);
    };

    const mine = named(Mine);
    const listed = named(Listed);

    await expect(named(Admin)()).resolves.toEqual(["Ann", "Cam"]);
    await expect(named(Other)()).resolves.toEqual(["Bob"]);
    await expect(mine()).resolves.toEqual(["Ann", "Bob"]);
    await expect(listed()).resolves.toEqual(["Ann", "Bob"]);

    as(2);
    await expect(mine()).resolves.toEqual(["Cam"]);
    await expect(listed()).resolves.toEqual(["Cam"]);
  })

  it("will follow a joined class's subset on every run of a template", async () => {
    const { MinePost, as } = await ready();

    const titled = Query(where => (title: string, id: number) => {
      const post = where(MinePost);
      where(post.title).not(title);
      where(post.id).over(id);
      where(post.id).asc();
      return post.title;
    });

    await expect(titled("Two", 0)).resolves.toEqual(["One"]);

    as(2);
    await expect(titled("Two", 0)).resolves.toEqual(["Three"]);

    const second = titled("x", 0).then(rows => rows);
    as(1);
    const first = titled("x", 0).then(rows => rows);
    as(3);
    const none = titled("x", 0).then(rows => rows);

    await expect(Promise.all([first, second, none])).resolves.toEqual([["One", "Two"], ["Three"], []]);
  })

  it("will scope a relation, inner or empty", async () => {
    const { Post, as } = await ready();

    class Card extends View {
      #post = join(Post);
      title = this.#post.title;
      author = this.#post.author.name;
    }

    class Edited extends View {
      #post = join(Post);
      title = this.#post.title;
      editor = this.#post.editor.name;
    }

    await expect(Card.query({ id: asc() })).resolves.toEqual([
      { id: 1, title: "One", author: "Ann" },
      { id: 3, title: "Three", author: "Cam" }
    ]);

    const edited = async () => (await Edited.query({ id: asc() })).map(row => row.editor);

    await expect(edited()).resolves.toEqual(["Ann", undefined, undefined]);
    as(2);
    await expect(edited()).resolves.toEqual([undefined, "Cam", undefined]);
  })

  it("will keep to a subset of its own", async () => {
    const { MinePost, as } = await ready();
    let name = "Ann";

    class ByName extends MinePost {
      static get subset(){
        return { name };
      }
    }

    class Outer extends View {
      #by = join(ByName);
      title = this.#by.title;
    }

    const titles = Query(where => (id: number) => {
      const post = where(ByName);
      where(post.id).over(id);
      return post.title;
    });

    await expect(MinePost.count()).resolves.toBe(2);
    await expect(ByName.count()).resolves.toBe(1);
    await expect(ByName.query()).resolves.toMatchObject([{ title: "One" }]);
    await expect(Outer.query()).resolves.toEqual([{ id: 1, title: "One" }]);
    await expect(titles(0)).resolves.toEqual(["One"]);
    await expect(ByName.query(post => post.title)).resolves.toEqual(["One"]);

    await MinePost.get(2);
    await expect(Promise.resolve(ByName.get(2))).rejects.toThrow("No ByName found");

    name = "Cam";
    await expect(titles(0)).resolves.toEqual([]);
    as(2);
    await expect(titles(0)).resolves.toEqual(["Three"]);
    await expect(Outer.query()).resolves.toEqual([{ id: 3, title: "Three" }]);
  })

  it("will throw for a subset which can't scope", async () => {
    const { User, MinePost } = await ready();

    for (const subset of [{ role: undefined }, { role: [] }, { nope: 1 }] as {}[]) {
      class Broken extends User {
        static subset = subset;
      }

      class Joined extends View {
        #user = join(Broken);
        name = this.#user.name;
      }

      class Own extends MinePost {
        static subset = subset;
      }

      const message = "needs a column and a value";

      await expect(Joined.query()).rejects.toThrow(message);
      await expect(Joined.count()).rejects.toThrow(message);
      expect(() => Query(where => where(Joined))).toThrow(message);
      await expect((async () => Own.query())()).rejects.toThrow(message);
      expect(() => Query(where => where(Own))).toThrow(message);
    }
  })

  it("will take an argument against its columns, and in math on them", async () => {
    const { MinePost } = await ready();

    const query = Query((where, fn) => (org: number, add: number, ids: number) => {
      const post = where(MinePost);
      where(post.org).equal(org);
      where(post.id).in([ids, 2]);
      where(post.id).under(fn.add(post.org, add), true);
      where(post.id).asc();
      return { title: post.title, sum: fn.add(post.id, 10) };
    });

    await expect(query(1, 1, 1)).resolves.toEqual([{ title: "One", sum: 11 }, { title: "Two", sum: 12 }]);
    await expect(query(1, 0, 1)).resolves.toEqual([{ title: "One", sum: 11 }]);
    await expect((async () => query(1, "x" as any, 1))()).rejects.toThrow("an argument in math must be a number");
    await expect((async () => query("x" as any, 1, 1))()).rejects.toThrow("must be a number");
    expect(() => Query(where => (ids: any) => {
      where(where(MinePost).id).in(ids);
    })).toThrow("A Query argument stands for one value");
  })

  it("will not take a join by its own relation as matching one row", async () => {
    const { User, Post } = await ready();

    class Loose extends View {
      #user = join(User);
      #post = join(Post, (post, where) => {
        where(post.owner).over(this.#user.org);
        where(post.id).equal(post.author.id);
      });
      title = this.#post.title;
    }

    await expect(Loose.query()).rejects.toThrow("Loose can repeat a row for each Post");
  })

  it("will read what a join compares to again on every run", async () => {
    const { User, Post } = await ready();
    let org: number | undefined = 1;
    let names: string[] | undefined = ["Ann", "Bob"];

    class Within extends View {
      #user = join(User, (user, where) => {
        where(user.org).equal(org as number);

        if (names)
          where(user.name).in(names);
      });
      name = this.#user.name;
    }

    class Titled extends View {
      #user = join(Within);
      #post = join(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
      id = this.#post.id;
      title = this.#post.title;
    }

    const query = Query(where => (id: number) => {
      const user = where(Within);
      where(user.id).over(id);
      where(user.id).asc();
      return user.name;
    });
    const titles = Query(where => {
      const post = where(Titled);
      where(post.id).asc();
      return post.title;
    });

    await expect(query(0)).resolves.toEqual(["Ann", "Bob"]);
    await expect(query(1)).resolves.toEqual(["Bob"]);
    await expect(titles).resolves.toEqual(["One", "Two"]);

    names = ["Cam", "Bob"];
    const first = query(0).then(rows => rows);
    org = 2;
    const second = query(0).then(rows => rows);
    const third = titles.then(rows => rows);
    org = 3;
    await expect(Promise.all([first, second, third])).resolves.toEqual([["Bob"], ["Cam"], ["Three"]]);
    await expect(query(0)).resolves.toEqual([]);
    await expect(Within.query()).resolves.toEqual([]);

    const changed = "Within joins by other conditions than when this query was built - build it again.";
    const run = async () => query(0);

    org = undefined;
    await expect(run()).rejects.toThrow(changed);

    org = 1;
    names = ["Ann"];
    await expect(run()).rejects.toThrow(changed);

    names = undefined;
    await expect(run()).rejects.toThrow(changed);
    await expect((async () => titles)()).rejects.toThrow(changed);

    names = ["Ann", "Bob"];
    await expect(run()).resolves.toEqual(["Ann", "Bob"]);
  })

  it("will not take a join by math on its own column as matching one row", async () => {
    const { User, Post } = await ready();
    const { add, sub } = Query.fn;

    const loose = (right: (post: any, user: any) => unknown) => class Loose extends View {
      #user = join(User);
      #post = join(Post, (post, where) => {
        where(post.owner).over(this.#user.org, true);
        where(post.owner).equal(this.#user.id as number);
        where(post.id).equal(right(post, this.#user) as any);
      });
      title = this.#post.title;
    };

    const tight = loose((_, user) => sub(add(user.id, 1), 1));
    const message = "Loose can repeat a row for each Post";

    await expect(loose(post => add(post.id, 0)).query()).rejects.toThrow(message);
    await expect(loose((post, user) => add(add(user.id, 0), post.owner)).query()).rejects.toThrow(message);
    await expect(tight.query({ id: asc() })).resolves.toEqual([
      { id: 1, title: "One" },
      { id: 2, title: "Two" },
      { id: 3, title: "Three" }
    ]);
  })

  it("will follow a join's callback given only at times", async () => {
    const { User } = await ready();
    let org: number | undefined;
    let more = 0;

    class Within extends View {
      #user = join(User, org === undefined ? undefined : (user, where) => {
        where(user.org).equal(org as number);
        where(user.id).over(Query.fn.add(user.org, more - 9));
      });
      name = this.#user.name;
    }

    const names = () => Query(where => {
      const user = where(Within);
      where(user.id).asc();
      return user.name;
    });

    const open = names();
    await expect(open).resolves.toEqual(["Ann", "Bob", "Cam"]);

    org = 1;
    const kept = names();
    await expect(kept).resolves.toEqual(["Ann", "Bob"]);
    await expect((async () => open)()).rejects.toThrow("build it again");

    org = 2;
    await expect(kept).resolves.toEqual(["Cam"]);

    more = 1;
    await expect((async () => kept)()).rejects.toThrow("build it again");
  })
})
