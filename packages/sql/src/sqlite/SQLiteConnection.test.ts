import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { asc, bool, date, desc, equal, greaterThan, index, isIn, isLike, isNull, join as joined, json, key, lessThan, notEqual, notIn, notNull, now, num, one, orNull, Query, str, Type, uuid, View } from '@expressive/orm';
import { Builder } from '@expressive/orm/driver';

import { spy } from '../../test.setup';

import type { Connection } from '../connection/Connection';
import { createEngine, type Engine } from './engine';
import { SQLiteConnection } from './SQLiteConnection';
import { TestConnection } from './TestConnection';

describe("schema", () => {
  it("will create a table", async () => {
    class Users extends Type {
      name = str();
      email = str();
      age = num();
    }

    await TestConnection.new([ Users ]);

    const user = await Users.insert({
      name: "Gabe",
      email: "gabe@email.org",
      age: 25
    });

    expect(user.id).toBe(1);
  })

  it("will convert camelCase names to underscore", async () => {
    class FooBar extends Type {
      fooBar = bool();
    }

    const sql = TestConnection.new({ FooBar });

    expect(String(sql.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        foo_bar (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          foo_bar INTEGER NOT NULL
        );"
    `);
  });

  it("will render json as text", async () => {
    class Doc extends Type {
      data = json<{ a: number }>();
    }

    const sql = TestConnection.new({ Doc });

    expect(String(sql.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        doc (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          data TEXT NOT NULL
        );"
    `);
  });

  it("will refuse a datatype it can't store", async () => {
    class Doc extends Type {
      blob = json({ datatype: "blob" });
    }

    expect(() => SQLiteConnection.new({ Doc })).toThrow("SQLiteConnection can't store json type 'blob' (Doc.blob).");
    expect(Doc.hasOwnProperty("connection")).toBe(false);
  });

  it("will create FK constraints", async () => {
    class Foo extends Type {
      bar = one(Bar);
    }

    class Bar extends Type {
      value = num();
    }

    const sql = TestConnection.new({ Foo, Bar });

    expect(String(sql.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        foo (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          bar_id INTEGER NOT NULL REFERENCES bar (id)
        );

      CREATE TABLE
        bar (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          value INTEGER NOT NULL
        );"
    `);
  });

  it("will create FK actions", async () => {
    class Foo extends Type {
      bar = one(Bar, { onDelete: "CASCADE", onUpdate: "SET NULL" });
    }

    class Bar extends Type {}

    const sql = TestConnection.new({ Foo, Bar });

    expect(String(sql.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        foo (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          bar_id INTEGER NOT NULL REFERENCES bar (id) ON DELETE CASCADE ON UPDATE
          SET
            NULL
        );

      CREATE TABLE
        bar (id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT);"
    `);
  });

  it("will create defaults and keys", async () => {
    class Foo extends Type {
      id = str({ primary: true });
      name = str({ fallback: "it's" });
      rank = num({ fallback: 3, unique: true });
      note = str({ nullable: true, fallback: null });
      created = date({ fallback: "NOW" });
    }

    const sql = TestConnection.new({ Foo });

    expect(String(sql.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        foo (
          id TEXT NOT NULL PRIMARY KEY,
          name TEXT NOT NULL DEFAULT 'it''s',
          rank INTEGER NOT NULL UNIQUE DEFAULT 3,
          note TEXT DEFAULT NULL,
          created INTEGER NOT NULL DEFAULT (
            CAST(
              ROUND((JULIANDAY('now') - 2440587.5) * 86400000) AS INTEGER
            )
          )
        );"
    `);
  });
});

describe("types", () => {
  it("will insert and retrieve a Bool", async () => {
    class Test extends Type {
      value1 = bool();
    }

    const conn = await TestConnection.new([Test]);

    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        test (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          value1 INTEGER NOT NULL
        );"
    `);

    const insert = Query(where => {
      where(Test, { value1: true });
    });

    expect(String(insert)).toMatchInlineSnapshot(`
      "INSERT INTO
        test (value1)
      SELECT
        true"
    `);

    await insert;

    const test = await Test.one();

    expect(test).toEqual({
      id: 1, value1: true
    });

    const other = await Test.insert({ value1: false });

    expect(await Test.one({ id: other.id })).toMatchObject({ value1: false });
  });

  it("will insert and retrieve a Date", async () => {
    class Test extends Type {
      date = date();
    }

    const conn = await TestConnection.new([ Test ]);

    expect(String(conn.schema)).toMatchInlineSnapshot(`
      "CREATE TABLE
        test (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          date INTEGER NOT NULL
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
})

describe("select", () => {
  class Foo extends Type {
    bar = str();
    baz = str();
  }

  const db = TestConnection.new({ Foo }, async () => {
    await Foo.insert({ bar: "hello", baz: "world" });
  });

  it("will select via object", async () => {
    const query = Query(where => {
      const { bar, baz } = where(Foo);
      return { bar, baz }
    })

    expect(await query).toEqual([
      { bar: "hello", baz: "world" }
    ]);
  })

  it("will output nested object", async () => {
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

  it("will select a field directly", async () => {
    const query = Query(where => {
      const { bar } = where(Foo);
      return bar;
    })

    expect(await query).toEqual(["hello"]);
  })

  it("will select a entire entity", async () => {
    const query = Query(where => {
      return where(Foo);
    })

    const [foo] = await query;

    expect(foo).not.toBeInstanceOf(Foo);
    expect(foo).toEqual({ id: 1, bar: "hello", baz: "world" });
    expect(Object.isFrozen(foo)).toBe(true);
  })

  it("will count rows", async () => {
    await Foo.insert({ bar: "goodbye", baz: "world" });

    const all = Query(where => void where(Foo));
    const some = Query(where => {
      const foo = where(Foo);
      where(foo.bar).equal("goodbye");
    });

    expect(await all).toBe(2);
    expect(await some).toBe(1);
  })

  it("will alias a table joined twice", async () => {
    class User extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(User);
      editor = one(User, { column: "editor_id" });
    }

    await TestConnection.new([User, Post]);

    const a = await User.insert({ name: "A" });
    const b = await User.insert({ name: "B" });

    await Post.insert({ author: a.id, editor: b.id });

    const query = Query(where => {
      const post = where(Post);
      return { author: post.author.name, editor: post.editor.name };
    });

    expect(await query).toEqual([{ author: "A", editor: "B" }]);
  })

  it("will select without tables", async () => {
    const query = Query(where => {
      where.connection = db;

      return {
        foo: 5,
        bar: "hello",
      }
    });

    expect(await query).toEqual([{ foo: 5, bar: "hello" }]);
  })
})

describe("template", () => {
  class Foo extends Type {
    first = str();
    last = str();
    color = str();
  }

  TestConnection.new([Foo], async () => {
    await Query(where => {
      where(Foo,
        { first: "John", last: "Doe",   color: "red" },
        { first: "Jane", last: "Smith", color: "blue" }
      );
    });
  });

  it("will create a template", async () => {
    const template = Query(where => (color: string) => {
      const foo = where(Foo);
      where(foo.color).equal(color);
      return foo.first;
    });

    const query = template("red");

    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        foo.first
      FROM
        foo
      WHERE
        foo.color = ?"
    `);

    expect(await query).toEqual(["John"]);
    expect(await template("blue")).toEqual(["Jane"]);
  })

  it("will preserve params order", async () => {
    const template = Query(where => (
      color: string, firstname: string
    ) => {
      const foo = where(Foo);

      where(foo.first).equal(firstname);
      where(foo.color).equal(color);

      return foo.last;
    });

    const query = template("red", "John");

    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        foo.last
      FROM
        foo
      WHERE
        foo.first = ?
        AND foo.color = ?"
    `);

    expect(await template("red", "John")).toEqual(["Doe"]);
    expect(await template("blue", "Jane")).toEqual(["Smith"]);
  })

  it("will select a parameter value", async () => {
    const conn = await TestConnection.new([]);
    const template = Query(where => {
      where.connection = conn;
      return (color: string) => color;
    });

    const query = template("red");

    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        ?"
    `);

    expect(await template("red")).toEqual(["red"]);
  });

  it("will select a parameter in property", async () => {
    const conn = await TestConnection.new([]);
    const template = Query(where => {
      where.connection = conn;
      return (color: string) => ({ color })
    });

    const query = template("red");

    expect(String(query)).toMatchInlineSnapshot(`
      "SELECT
        ? AS "color""
    `);

    expect(await query).toEqual([{ color: "red" }]);
  });
})

describe("insert", () => {
  class Foo extends Type {
    name = str();
    color = str();
  }

  it("will insert a row of defaults", async () => {
    class Tick extends Type {
      note = str(orNull);
    }

    await TestConnection.new([Tick]);

    const first = await Tick.insert({});
    const second = await Tick.insert({});

    expect([first.id, second.id]).toEqual([1, 2]);
    await expect(Query(where => void where(Tick))).resolves.toBe(2);
  })

  it("will not insert defaults per joined row", async () => {
    class Tick extends Type {
      note = str(orNull);
    }

    await TestConnection.new([Foo, Tick]);
    await Foo.insert({ name: "a", color: "red" });

    const query = () => Query(where => {
      where(Foo);
      where(Tick, {});
    });

    expect(query).toThrow("Insert into tick for each joined row needs at least one value.");
  })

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

    await TestConnection.new([Users]);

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
        input AS (
          SELECT
            value ->> 0 name,
            value ->> 1 email,
            value ->> 2 age
          FROM
            JSON_EACH(?)
        )
      INSERT INTO
        users (name, email, age)
      SELECT
        input.name,
        input.email,
        input.age
      FROM
        input"
    `);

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

it("will update from data", async () => {
  class User extends Type {
    name = str();
    age = num();
  }

  interface Data {
    name: string;
    age: number;
  }

  const data: Data[] = [
    { name: "John", age: 30 },
    { name: "Jane", age: 25 },
  ];

  await TestConnection.new([User]);

  await Query(where => {
    where(User,
      { name: "John", age: 0 },
      { name: "Jane", age: 0 },
      { name: "Joe", age: 0 },
    );
  });

  const query = Query(where => {
    const { name, age } = where(data);
    const user = where(User);

    where(user.name).equal(name);
    where(user).update({ age });
  });

  expect(String(query)).toMatchInlineSnapshot(`
    "WITH
      input AS (
        SELECT
          value ->> 0 name,
          value ->> 1 age
        FROM
          JSON_EACH(?)
      )
    UPDATE
      user
    SET
      age = input.age
    FROM
      input
    WHERE
      user.name = input.name"
  `)

  expect(await query).toBe(2);

  const results = await User.query(() => {});

  expect(results).toEqual([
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
    author = one(Author);
    title = str();
    views = num({ fallback: 0 });
    draft = bool();
    published = date({ nullable: true });
  }

  it("will round trip entities", async () => {
    await TestConnection.new([Author, Post]);

    const gabe = await Author.insert({ name: "Gabe" });
    const first = await Post.insert({ author: gabe, title: "First", draft: false, published: new Date("2024-01-01T00:00:00Z") });
    const second = await Post.insert({ author: gabe.id, title: "Second", draft: true });

    expect(first).toEqual({ id: 1, author: 1, title: "First", views: 0, draft: false, published: new Date("2024-01-01T00:00:00Z") });
    expect(second).toEqual({ id: 2, author: 1, title: "Second", views: 0, draft: true, published: undefined });
    expect(Object.isFrozen(second)).toBe(true);

    const drafts = await Post.query({ draft: true });

    expect(drafts).toEqual([second]);

    const filter = {
      title: [isLike("%s%"), notNull()],
      views: greaterThan(-1),
      id: [isIn([1, 2]), asc()]
    };
    const [row] = await Post.query(filter, 1);
    const found = await Post.query(filter, 1, row);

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
  })

  it("will match an empty list", async () => {
    await TestConnection.new([Author]);

    const gabe = await Author.insert({ name: "Gabe" });

    expect(await Author.query({ id: isIn([]) })).toEqual([]);
    expect(await Author.query({ id: notIn([]) })).toEqual([gabe]);
  })

  it("will resolve a class bound by assignment", async () => {
    class User extends Type {
      name = str();
    }

    const db = await TestConnection.new([]);

    await (await (db as any).db()).exec("CREATE TABLE user (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)");

    User.connection = db;

    await expect(User.query()).resolves.toEqual([]);

    const user = await User.insert({ name: "Gabe" });

    await expect(User.query()).resolves.toEqual([user]);
    await User.delete(user.id);
    await expect(User.query()).resolves.toEqual([]);
  })

  it("will update by id", async () => {
    await TestConnection.new([Author]);

    const author = await Author.insert({ name: "Gabe" });

    await Author.update(author.id, { name: "Bob" });

    const [renamed] = await Query(where => where(Author).name);

    expect(renamed).toBe("Bob");
  })

  it("will settle a loaded entity on update by id", async () => {
    await TestConnection.new([Author]);

    const { id } = await Author.insert({ name: "Gabe" });
    const author = await Author.get(id);

    await expect(Author.update(id, { name: "Bob" })).resolves.toBeUndefined();

    expect(author.name).toBe("Bob");
  })

  it("will evict and destroy a loaded entity on delete by id", async () => {
    await TestConnection.new([Author]);

    const { id } = await Author.insert({ name: "Gabe" });
    const author = await Author.get(id);
    const destroyed = vi.fn();

    author.set(null, destroyed);
    await Author.delete(id);

    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(Author.loaded.has(id)).toBe(false);
    await expect(Author.query()).resolves.toEqual([]);
  })

  it("will create an entity with new", async () => {
    await TestConnection.new([Author, Post]);

    const gabe = await Author.new({ name: "Gabe" });
    const post = await Post.new({ author: gabe, title: "Hello", draft: false });

    expect(post.columns).toEqual({ id: 1, author: gabe.id, title: "Hello", views: 0, draft: false, published: undefined });
    expect(post.author).toBe(gabe);
    expect(Post.get(post.id)).toBe(post);

    await post.set({ title: "Bye", views: 2 });

    expect(post.title).toBe("Bye");
    await expect(Post.one({ id: post.id })).resolves.toMatchObject({ title: "Bye", views: 2 });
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
      await expect(tag).rejects.toThrow(/UNIQUE/);
    }
    finally {
      release();
    }

    expect(tag.get(null)).toBe(true);
    expect(didCatch).toHaveBeenCalledWith(expect.any(Error), "setup", undefined);
    await expect(Tag.query()).resolves.toHaveLength(1);
  })

  it("will close the engine", async () => {
    class Foo extends Type {}

    class Bar extends Type {}

    const db = SQLiteConnection.new([Foo]);
    const idle = SQLiteConnection.new([Bar]);

    await db;
    await db.close();
    await idle.close();

    expect(Foo.connection).not.toBe(db);
    expect(Bar.connection).not.toBe(idle);
  })
})

describe("renamed key column", () => {
  it("will round trip a numeric key", async () => {
    class User extends Type {
      id = num({ column: "user_id", primary: true });
      name = str();
    }

    const db = await TestConnection.new([User]);

    await expect(User.insert({ name: "Gabe" })).resolves.toEqual({ id: 1, name: "Gabe" });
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
})

describe("conflict", () => {
  class Asset extends Type {
    id = str({ primary: true });
    file = str({ unique: true });
    made = num();
  }

  function statements(db: Connection.Ready<SQLiteConnection>){
    const prepare = spy(db, "prepare");

    return () => prepare.mock.results.map(result => String(result.value));
  }

  it("will update a conflicting row", async () => {
    const db = await TestConnection.new([Asset]);
    const sql = statements(db);

    await Asset.insert({ id: "a", file: "one", made: 1 });
    await expect(Asset.insert({ id: "a", file: "two", made: 2 }, { conflict: "update", keep: ["made"] }))
      .resolves.toEqual({ id: "a", file: "two", made: 1 });
    await expect(db.select("asset", [])).resolves.toEqual([{ id: "a", file: "two", made: 1 }]);

    expect(sql()[1]).toMatchInlineSnapshot(`
      "INSERT INTO
        asset (id, file, made)
      SELECT
        ?,
        ?,
        ? ON CONFLICT (id) DO
      UPDATE
      SET
        file = excluded.file RETURNING asset.id AS "id",
        asset.file AS "file",
        asset.made AS "made""
    `);
  })

  it("will ignore a conflicting row", async () => {
    const db = await TestConnection.new([Asset]);
    const sql = statements(db);

    await Asset.insert({ id: "a", file: "one", made: 1 });
    await expect(Asset.insert({ id: "b", file: "one", made: 2 }, { conflict: "ignore", on: "file" }))
      .resolves.toBeUndefined();
    await expect(db.select("asset", [])).resolves.toEqual([{ id: "a", file: "one", made: 1 }]);

    expect(sql()[1]).toMatchInlineSnapshot(`
      "INSERT INTO
        asset (id, file, made)
      SELECT
        ?,
        ?,
        ? ON CONFLICT (file) DO NOTHING RETURNING asset.id AS "id",
        asset.file AS "file",
        asset.made AS "made""
    `);
  })

  it("will return the row with nothing left to update", async () => {
    const db = await TestConnection.new([Asset]);
    const sql = statements(db);

    await Asset.insert({ id: "a", file: "one", made: 1 });
    await expect(Asset.insert({ id: "a", file: "two", made: 2 }, { conflict: "update", keep: ["file", "made"] }))
      .resolves.toEqual({ id: "a", file: "one", made: 1 });

    expect(sql()[1]).toMatchInlineSnapshot(`
      "INSERT INTO
        asset (id, file, made)
      SELECT
        ?,
        ?,
        ? ON CONFLICT (id) DO
      UPDATE
      SET
        id = excluded.id RETURNING asset.id AS "id",
        asset.file AS "file",
        asset.made AS "made""
    `);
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
        account (
          id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL
        );

      CREATE TABLE
        pick (
          account_id INTEGER NOT NULL REFERENCES account (id),
          kind TEXT NOT NULL,
          note TEXT,
          PRIMARY KEY (account_id, kind)
        );"
    `);
  })

  it("will round trip by tuple", async () => {
    const db = await TestConnection.new([Account, Pick]);

    await Account.insert({ name: "Gabe" });
    await expect(Pick.insert({ account: 1, kind: "a", note: "first" }))
      .resolves.toEqual({ id: '[1,"a"]', account: 1, kind: "a", note: "first" });
    await Pick.insert({ account: 1, kind: "b" });

    const pick = await Pick.get([1, "a"]);

    await pick.set({ note: "second" });
    await Pick.update([1, "b"], { note: "third" });
    await expect(db.select("pick", [])).resolves.toEqual([
      { account_id: 1, kind: "a", note: "second" },
      { account_id: 1, kind: "b", note: "third" }
    ]);

    await pick.delete();
    await Pick.delete([1, "b"]);
    await expect(db.select("pick", [])).resolves.toEqual([]);
  })

  it("will upsert on the composite key", async () => {
    await TestConnection.new([Account, Pick]);
    await Account.insert({ name: "Gabe" });
    await Pick.insert({ account: 1, kind: "a", note: "first" });

    await expect(Pick.insert({ account: 1, kind: "a", note: "second" }, { conflict: "update" }))
      .resolves.toMatchObject({ note: "second" });
    await expect(Pick.insert({ account: 1, kind: "a" }, { conflict: "ignore" }))
      .resolves.toBeUndefined();
  })

  it("will adopt an existing table", async () => {
    const db = SQLiteConnection.new([Account, Pick]);
    const engine = await db["db"]();

    await engine.exec(`
      CREATE TABLE account (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
      CREATE TABLE pick (account_id INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT, PRIMARY KEY (account_id, kind));
      INSERT INTO pick VALUES (1, 'a', 'kept');
    `);

    await db;
    await expect(Pick.get([1, "a"])).resolves.toMatchObject({ note: "kept" });
    await db.close();
  })

  it("will adopt key parts not declared NOT NULL", async () => {
    const db = SQLiteConnection.new([Account, Pick]);
    const engine = await db["db"]();

    await engine.exec(`
      CREATE TABLE account (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
      CREATE TABLE pick (account_id INTEGER, kind TEXT, note TEXT, PRIMARY KEY (account_id, kind));
    `);

    await expect(db.then()).resolves.toBeUndefined();
    await db.close();
  })
})

describe("transaction", () => {
  class Item extends Type {
    label = str();
  }

  it("will commit", async () => {
    const db = await TestConnection.new([Item]);
    const old = await Item.new({ label: "old" });

    const result = await db.transaction(async () => {
      await Item.insert({ label: "one" });
      await old.delete();

      expect(old.get(null)).toBe(false);

      return "done";
    });

    expect(result).toBe("done");
    expect(old.get(null)).toBe(true);
    await expect(Item.query()).resolves.toEqual([{ id: 2, label: "one" }]);
  })

  it("will roll back and restore instances", async () => {
    const db = await TestConnection.new([Item]);
    const kept = await Item.new({ label: "kept" });
    const gone = await Item.new({ label: "gone" });
    let created!: Item;

    const failed = db.transaction(async () => {
      await kept.set({ label: "first" });
      await kept.set({ label: "changed" });
      await gone.delete();
      created = await Item.new({ label: "new" });

      expect(kept.label).toBe("changed");
      expect(await Item.query()).toHaveLength(2);

      throw new Error("nope");
    });

    await expect(failed).rejects.toThrow("nope");

    expect(kept.label).toBe("kept");
    expect(gone.get(null)).toBe(false);
    expect(created.get(null)).toBe(true);
    await expect(Item.query()).resolves.toEqual([
      { id: 2, label: "gone" },
      { id: 1, label: "kept" }
    ]);
  })

  it("will join an open transaction", async () => {
    const db = await TestConnection.new([Item]);

    await expect(db.transaction(async () => {
      await Item.insert({ label: "outer" });
      await db.transaction(() => Item.insert({ label: "inner" }));
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await expect(Item.query()).resolves.toEqual([]);
  })

  it("will keep a caught nested failure's writes", async () => {
    const db = await TestConnection.new([Item]);

    await db.transaction(async () => {
      await db.transaction(async () => {
        await Item.insert({ label: "inner" });
        throw new Error("nope");
      }).catch(() => {});

      await Item.insert({ label: "outer" });
    });

    await expect(Item.query()).resolves.toHaveLength(2);
  })

  it("will hold other statements until it ends", async () => {
    const db = await TestConnection.new([Item]);
    const order: string[] = [];
    let resume!: () => void;

    const open = db.transaction(async () => {
      await Item.insert({ label: "inside" });
      await new Promise<void>(resolve => resume = resolve);
      order.push("commit");
    });

    await vi.waitFor(() => expect(resume).toBeDefined());

    const outside = Item.query().then(rows => order.push(`read ${rows.length}`));

    await new Promise(resolve => setTimeout(resolve, 10));
    expect(order).toEqual([]);

    resume();
    await Promise.all([open, outside]);

    expect(order).toEqual(["commit", "read 1"]);
  })

  it("will queue transactions", async () => {
    const db = await TestConnection.new([Item]);
    const order: string[] = [];

    await Promise.all(["a", "b"].map(label => db.transaction(async () => {
      order.push(`${label} begin`);
      await Item.insert({ label });
      order.push(`${label} end`);
    })));

    expect(order).toEqual(["a begin", "a end", "b begin", "b end"]);
  })

  it("will keep connections apart", async () => {
    class Note extends Type {
      text = str();
    }

    const items = await TestConnection.new([Item]);
    const notes = await TestConnection.new([Note]);

    await expect(items.transaction(async () => {
      await Item.insert({ label: "one" });
      await notes.transaction(() => Note.insert({ text: "kept" }));
      await Item.insert({ label: "two" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await expect(Item.query()).resolves.toEqual([]);
    await expect(Note.query()).resolves.toHaveLength(1);
  })
})

describe("hooks", () => {
  function uploads(){
    return class Upload extends Type {
      path = str();
    };
  }

  it("will gate and follow deletes by id", async () => {
    const Upload = uploads();

    await TestConnection.new([Upload]);
    const calls: unknown[] = [];

    for (const path of ["a.png", "b.png", "locked.png", "d.txt"])
      await Upload.insert({ path });

    Upload.on({
      delete(row){
        calls.push(["before", row]);

        if (row.path == "locked.png")
          throw new Error("locked");
      }
    });

    Upload.on({ delete: row => () => { calls.push(["after", row]) } });

    const [loaded] = await Upload.load({ id: 1 });

    await loaded.delete();
    await Upload.delete(2);
    await expect(Upload.delete(3)).rejects.toThrow("locked");
    await Upload.delete({ path: "d.txt" });

    expect(calls).toEqual([
      ["before", { id: 1, path: "a.png" }],
      ["after", { id: 1, path: "a.png" }],
      ["before", { id: 2, path: "b.png" }],
      ["after", { id: 2, path: "b.png" }],
      ["before", { id: 3, path: "locked.png" }]
    ]);
    await expect(Upload.query()).resolves.toEqual([{ id: 3, path: "locked.png" }]);
  })

  it("will roll back when a gate throws, and follow only a commit", async () => {
    const Upload = uploads();
    const db = await TestConnection.new([Upload]);
    const didDelete = vi.fn();

    await Upload.insert({ path: "a.png" });
    await Upload.insert({ path: "locked.png" });

    Upload.on({
      delete(row){
        if (row.path == "locked.png")
          throw new Error("locked");
      }
    });

    Upload.on({ delete: row => () => didDelete(row) });

    await expect(db.transaction(async () => {
      await Upload.delete(1);
      await Upload.delete(2);
    })).rejects.toThrow("locked");

    expect(didDelete).not.toHaveBeenCalled();
    await expect(Upload.count()).resolves.toBe(2);

    await db.transaction(async () => {
      await Upload.delete(1);
      expect(didDelete).not.toHaveBeenCalled();
    });

    expect(didDelete).toHaveBeenCalledWith({ id: 1, path: "a.png" });
    await expect(Upload.query()).resolves.toEqual([{ id: 2, path: "locked.png" }]);
  })
})

describe("sync", () => {
  it("will reopen a file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "expressive-sql-"));
    const file = join(dir, "test.db");

    class Author extends Type {
      name = str();
      meta = json<{ tags: string[] }>();
    }

    class Post extends Type {
      author = one(Author);
      title = str({ nullable: true });
    }

    try {
      const first = await SQLiteConnection.new([Author, Post], file);
      const author = await Author.insert({ name: "Gabe", meta: { tags: ["a"] } });

      await Post.insert({ author: author.id });
      await first.close();

      const second = await SQLiteConnection.new([Author, Post], file);
      const { columns: post } = await Post.one();

      expect(post).toEqual({ id: 1, author: 1, title: undefined });
      expect((await Author.get(post.author)).name).toBe("Gabe");
      expect((await Author.one({ id: 1 })).meta).toEqual({ tags: ["a"] });

      await second.close();
    }
    finally {
      rmSync(dir, { recursive: true });
    }
  })

  it("will add missing columns to a reopened file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "expressive-sql-"));
    const file = join(dir, "test.db");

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
      author = one(Author, { nullable: true });
    }

    try {
      const first = await SQLiteConnection.new([Author, Before], file);

      await Before.insert({ title: "Old" });
      await first.close();

      const second = await SQLiteConnection.new([Author, After], file);
      const author = await Author.insert({ name: "Gabe" });

      await After.insert({ title: "New", note: "hi", rank: 1, author: author.id });

      expect((await After.one({ id: 1 })).columns).toEqual({ id: 1, title: "Old", note: undefined, rank: 3, author: undefined });
      expect((await After.one({ id: 2 })).columns).toEqual({ id: 2, title: "New", note: "hi", rank: 1, author: 1 });

      await second.close();
    }
    finally {
      rmSync(dir, { recursive: true });
    }
  })

  it("will report columns it cannot add and change nothing", async () => {
    class Post extends Type {
      title = str();
      note = str({ nullable: true });
      email = str();
      code = str({ nullable: true, unique: true });
      at = date({ fallback: "NOW" });
    }

    const conn = SQLiteConnection.new([Post]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL)");

    await expect(conn.sync()).rejects.toThrow(
      "Column email in table post is NOT NULL without a default and cannot be added to existing rows.\n" +
      "Column code in table post is UNIQUE and cannot be added by SQLite.\n" +
      "Column at in table post defaults to the current time and cannot be added by SQLite."
    );

    expect((await db.all("PRAGMA table_info(post)")).map(col => col.name)).toEqual(["id", "title"]);
    await conn.close();
  })

  it("will report a missing primary key", async () => {
    class Post extends Type {
      title = str();
    }

    const conn = SQLiteConnection.new([Post]);

    await (await conn["db"]()).exec("CREATE TABLE post (title TEXT NOT NULL)");
    await expect(conn.sync()).rejects.toThrow(
      "Column id in table post is a primary key and cannot be added to an existing table."
    );
    await conn.close();
  })

  it("will report missing columns without fix", async () => {
    class Post extends Type {
      title = str();
      note = str({ nullable: true });
    }

    const conn = SQLiteConnection.new([Post]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL)");
    await expect(conn.sync(false)).rejects.toThrow("Column note does not exist in table post");

    expect((await db.all("PRAGMA table_info(post)")).map(col => col.name)).toEqual(["id", "title"]);
    await conn.close();
  })

  it("will ignore columns not on the class", async () => {
    class Post extends Type {
      title = str();
    }

    const conn = SQLiteConnection.new([Post]);

    await (await conn["db"]()).exec(
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL, legacy TEXT NOT NULL DEFAULT 'x')"
    );
    await conn.sync();
    await Post.insert({ title: "Hi" });

    expect(await Post.one()).toEqual({ id: 1, title: "Hi" });
    await conn.close();
  })

  it("will throw for a missing table without fix", async () => {
    class Foo extends Type {}

    const conn = SQLiteConnection.new([Foo]);

    await expect(conn.sync(false)).rejects.toThrow("Table foo does not exist.");
    await conn.close();
  })

  it("will throw for a class with a schema", async () => {
    class Foo extends Type {
      static schema = "app";
    }

    const conn = SQLiteConnection.new([Foo]);

    await expect(conn.sync()).rejects.toThrow("static schema is not supported by SQLiteConnection.");
    await conn.close();
  })

  it("will throw if already active", async () => {
    class Foo extends Type {}

    const conn = await TestConnection.new([Foo]);

    await expect(conn.sync()).rejects.toThrow("Connection is already active.");
  })
})

describe("index", () => {
  async function indexes(conn: object, table: string){
    const db = await (conn as SQLiteConnection)["db"]();
    const list: { name: string }[] = await db.all(`PRAGMA index_list(${table})`);

    return list.map(({ name }) => name).filter(name => !name.startsWith("sqlite_")).sort();
  }

  it("will create indexes with a new table", async () => {
    class Post extends Type {
      slug = str(index);
      author = num({ index: "by_author" });
      code = str({ unique: true, index: true });
    }

    const conn = await TestConnection.new([Post]);

    expect(conn.schema).toContain("CREATE INDEX IF NOT EXISTS by_author ON post (author);");
    expect(await indexes(conn, "post")).toEqual(["by_author", "post_slug"]);
  })

  it("will add missing indexes to an existing table", async () => {
    class Post extends Type {
      slug = str(index);
      title = str(index);
    }

    const conn = SQLiteConnection.new([Post]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, slug TEXT NOT NULL, title TEXT NOT NULL)");
    await db.exec("CREATE INDEX existing ON post (title)");
    await db.exec("CREATE INDEX pair ON post (slug, title)");
    await conn.sync();

    expect(await indexes(conn, "post")).toEqual(["existing", "pair", "post_slug"]);

    await conn.close();
  })
})

describe("timestamps", () => {
  it("will fill created and updated from the database", async () => {
    class Post extends Type {
      title = str();
      created = date.created();
      updated = date.updated();
    }

    await TestConnection.new([Post]);
    const before = Date.now();
    const post = await Post.insert({ title: "a" });

    expect(post.created.getTime()).toBeGreaterThanOrEqual(before);
    expect(post.created.getTime()).toBeLessThanOrEqual(Date.now());

    await Post.update(post.id, { title: "b" });

    const after = await Post.one({ id: post.id });

    expect(after.created).toEqual(post.created);
    expect(after.updated.getTime()).toBeGreaterThanOrEqual(post.updated.getTime());
  })

  it("will fill defaults an existing table lacks", async () => {
    class Image extends Type {
      status = str(null, { fallback: "done" });
      created = date.created(null);
      legacy = date(null, { fallback: "NOW" });
    }

    const conn = SQLiteConnection.new([Image]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE image (id INTEGER NOT NULL PRIMARY KEY, status TEXT, created INTEGER, legacy INTEGER)");
    await conn.sync();

    const image = await Image.insert({});

    expect(image.status).toBe("done");
    expect(image.created).toBeInstanceOf(Date);
    expect(image.legacy).toBeInstanceOf(Date);
    await conn.close();
  })

  it("will keep created on replace", async () => {
    class Image extends Type {
      id = key({ datatype: "text", column: "name" });
      prompt = str(null);
      created = date.created();
      mtime = date.updated();
    }

    await TestConnection.new([Image]);

    const first = await Image.insert({ id: "a", prompt: "p", created: new Date(1) });
    const second = await Image.insert({ id: "a" }, { conflict: "replace" });

    expect(second.created).toEqual(new Date(1));
    expect(second.prompt).toBeUndefined();
    expect(second.mtime.getTime()).toBeGreaterThanOrEqual(first.mtime.getTime());
  })

  it("will compare and write the database time", async () => {
    class Session extends Type {
      id = key({ datatype: "text" });
      expires = date();
    }

    await TestConnection.new([Session]);
    await Session.insert({ id: "old", expires: new Date(1) });
    await Session.insert({ id: "new", expires: new Date(Date.now() + 60000) });

    expect(await Session.delete({ expires: lessThan(now) })).toBe(1);
    expect(await Session.count()).toBe(1);

    await Query(where => {
      const session = where(Session);

      where(session.expires).over(now);
      where(session).update({ expires: now });
    });

    expect((await Session.one({ id: "new" })).expires.getTime()).toBeLessThanOrEqual(Date.now());
  })

  it("will add a nullable column defaulting to now", async () => {
    class Post extends Type {
      title = str();
      at = date.created(null);
    }

    const conn = SQLiteConnection.new([Post]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL); INSERT INTO post (title) VALUES ('old');");
    await conn.sync();
    await Post.insert({ title: "new" });

    const [old, post] = await Post.query({ id: asc() });

    expect(old.at).toBeUndefined();
    expect(post.at).toBeInstanceOf(Date);
    await conn.close();
  })

  it("will not add a column defaulting to now", async () => {
    class Post extends Type {
      title = str();
      at = date.created();
    }

    const conn = SQLiteConnection.new([Post]);
    const db = await conn["db"]();

    await db.exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL)");
    await expect(conn.sync()).rejects.toThrow("Column at in table post defaults to the current time and cannot be added by SQLite.");
    await conn.close();
  })

  describe("storage", () => {
    class Session extends Type {
      id = key({ datatype: "text" });
      created = date.created();
      expires = date();
    }

    async function open(options?: SQLiteConnection.Options, ddl?: string){
      const conn = SQLiteConnection.new([Session], options);
      const db = await conn["db"]();

      if (ddl)
        await db.exec(ddl);

      return { conn, db, raw: () => db.all("SELECT id, created, expires FROM session ORDER BY id") };
    }

    it("will store epoch milliseconds by default", async () => {
      const { conn, raw } = await open();
      const expires = new Date(1793845205641);
      const before = Date.now();

      await conn;
      await Session.insert({ id: "a", expires });

      const [row] = await raw();

      expect(conn.schema).toContain("expires INTEGER NOT NULL");
      expect(row.expires).toBe(1793845205641);
      expect(row.created).toBeGreaterThanOrEqual(before);
      expect(row.created).toBeLessThanOrEqual(Date.now());
      expect((await Session.one({ id: "a" })).expires).toEqual(expires);
      await conn.close();
    })

    it("will store epoch seconds", async () => {
      const { conn, raw } = await open({ timestamps: "seconds" });
      const before = Math.floor(Date.now() / 1000);

      await conn;
      await Session.insert({ id: "a", expires: new Date(1793845205641) });

      const [row] = await raw();

      expect(row.expires).toBe(1793845205);
      expect(row.created).toBeGreaterThanOrEqual(before);
      expect(row.created).toBeLessThanOrEqual(Date.now() / 1000);
      expect((await Session.one({ id: "a" })).expires).toEqual(new Date(1793845205000));
      await conn.close();
    })

    it("will store ISO 8601 text", async () => {
      const { conn, raw } = await open({ timestamps: "iso" });
      const expires = new Date(1793845205641);

      await conn;
      await Session.insert({ id: "a", expires });

      expect(conn.schema.replace(/\s+/g, " ")).toContain("created TEXT NOT NULL DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'))");
      expect((await raw())[0].expires).toBe(expires.toISOString());
      expect((await raw())[0].created).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      expect((await Session.one({ id: "a" })).expires).toEqual(expires);
      await conn.close();
    })

    it.each(["ms", "seconds", "iso"] as const)("will compare and write now as %s", async timestamps => {
      const { conn, raw } = await open({ timestamps });

      await conn;
      await Session.insert({ id: "old", expires: new Date(Date.now() - 5000) });
      await Session.insert({ id: "new", expires: new Date(Date.now() + 5000) });

      expect(await Session.delete({ expires: lessThan(now) })).toBe(1);

      const before = Date.now();

      await Query(where => {
        const session = where(Session);

        where(session).update({ expires: now });
      });

      const [row] = await raw();
      const { expires } = await Session.one({ id: "new" });

      expect(typeof row.expires).toBe(timestamps == "iso" ? "string" : "number");
      expect(expires.getTime()).toBeGreaterThanOrEqual(timestamps == "seconds" ? before - 1000 : before);
      expect(expires.getTime()).toBeLessThanOrEqual(Date.now());
      await conn.close();
    })

    it("will read text an epoch column already holds", async () => {
      const { conn } = await open(undefined, "CREATE TABLE session (id TEXT NOT NULL PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL); INSERT INTO session VALUES ('a', 0, '2026-01-02T03:04:05.006Z');");

      await conn;

      expect((await Session.one({ id: "a" })).expires).toEqual(new Date("2026-01-02T03:04:05.006Z"));
      await conn.close();
    })

    it("will refuse epoch columns under text storage", async () => {
      const { conn } = await open({ timestamps: "iso" }, "CREATE TABLE session (id TEXT NOT NULL PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL)");
      const message = `Column expires in table session holds timestamps as INTEGER, but this connection stores them as ISO 8601 TEXT. Pass { timestamps: "ms" } or { timestamps: "seconds" } to SQLiteConnection.new to keep them, or migrate the column.`;

      expect((await conn.plan(true)).problems).toContain(message);
      await expect(conn.sync(true, true)).rejects.toThrow(message);
      await expect(conn.valid(Session)).rejects.toThrow("Column created in table session holds timestamps as INTEGER");
      await conn.close();
    })

    it("will refuse text columns under epoch storage", async () => {
      const { conn } = await open({ timestamps: "seconds" }, "CREATE TABLE session (id TEXT NOT NULL PRIMARY KEY, created TEXT NOT NULL, expires TEXT NOT NULL)");

      await expect(conn.sync(true, true)).rejects.toThrow(
        `Column created in table session holds timestamps as TEXT, but this connection stores them as INTEGER epoch seconds. Pass { timestamps: "iso" } to SQLiteConnection.new to keep them, or migrate the column.`
      );
      await conn.close();
    })

    it("will treat other timestamp types as drift", async () => {
      const { conn } = await open(undefined, "CREATE TABLE session (id TEXT NOT NULL PRIMARY KEY, created DATETIME NOT NULL, expires INTEGER NOT NULL)");

      expect((await conn.plan()).problems).toEqual(["Column created in table session has type DATETIME, expected INTEGER"]);
      await conn.close();
    })
  })
})

describe("query writes", () => {
  class Asset extends Type {
    kind = str();
    file = str();
    loras = json<{ file: string }[]>(null);
  }

  it("will match, update and delete by columns", async () => {
    await TestConnection.new([Asset]);
    await Asset.insert({ kind: "loras", file: "a", loras: [{ file: "x" }] });
    await Asset.insert({ kind: "loras", file: "b", loras: [{ file: "y" }] });
    await Asset.insert({ kind: "models", file: "a" });

    expect(await Asset.count({ kind: "loras", file: "a" })).toBe(1);
    expect(await Asset.count({ loras: isLike('%"x"%') })).toBe(1);
    expect(await Asset.update({ kind: "loras", file: "a" }, { file: "c" })).toBe(1);
    expect((await Asset.query({ loras: isLike('%"y"%') })).map(asset => asset.file)).toEqual(["b"]);
    expect(await Asset.delete({ file: "a" })).toBe(1);
    expect(await Query(where => {
      const asset = where(Asset);

      where(asset).match({ kind: "loras", file: "c" });
    })).toBe(1);
  })

  it("will settle a date into every loaded instance", async () => {
    class Event extends Type {
      kind = str();
      at = date();
    }

    await TestConnection.new([Event]);

    const { id: first } = await Event.insert({ kind: "a", at: new Date(5) });
    const { id: second } = await Event.insert({ kind: "a", at: new Date(1) });
    const loaded = [await Event.get(first), await Event.get(second)];

    await Event.update({ kind: "a" }, { at: new Date(5) });

    expect(loaded.map(event => event.at)).toEqual([new Date(5), new Date(5)]);
  })
})

describe("plan", () => {
  async function open(types: Type.Class[], ddl?: string){
    const conn = SQLiteConnection.new(types);
    const db = await conn["db"]();

    if (ddl)
      await db.exec(ddl);

    return { conn, db };
  }

  it("will list what sync would change", async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      title = str();
      note = str(null);
      slug = str(index);
    }

    const { conn } = await open([Author, Post], "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL)");
    const { steps, problems } = await conn.plan();

    expect(problems).toEqual([]);
    expect(steps.map(({ table, column, action, reason }) => ({ table, column, action, reason }))).toEqual([
      { table: "author", column: undefined, action: "create table author", reason: "Table author does not exist." },
      { table: "post", column: "note", action: "add column note to post", reason: "Column note does not exist in table post" },
      { table: "post", column: "slug", action: "create index post_slug on post", reason: "Index post_slug does not exist on post" }
    ]);

    await expect(conn.sync(false)).rejects.toThrow(
      "Table author does not exist.\n" +
      "Column note does not exist in table post\n" +
      "Index post_slug does not exist on post"
    );

    await conn.close();
  })

  it("will accept a reference to a table it creates", async () => {
    class Author extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(Author);
    }

    const { conn } = await open([Post, Author], "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, author_id INTEGER NOT NULL)");

    expect((await conn.plan()).problems).toEqual([]);
    await expect(conn.valid(Post)).rejects.toThrow("Referenced table author does not exist");
    await conn.close();
  })

  it("will throw for a column without a datatype", async () => {
    class Foo extends Type {
      bar = str({ datatype: "" as "text" });
    }

    await expect(open([Foo])).rejects.toThrow("SQLiteConnection can't store str type '' (Foo.bar).");
  })

  it("will not move a relation off its old column", async () => {
    class User extends Type {
      name = str();
    }

    class Post extends Type {
      author = one(User);
    }

    const { conn } = await open([Post, User],
      "CREATE TABLE user (id INTEGER NOT NULL PRIMARY KEY, name TEXT NOT NULL);" +
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES user (id));"
    );

    expect((await conn.plan()).problems).toEqual([
      'Column author_id in table post is missing but user_id exists; add { column: "user_id" } to Post.author to keep it.'
    ]);
    await conn.close();
  })

  it("will report a class with a schema", async () => {
    class Foo extends Type {
      static schema = "app";
    }

    const { conn } = await open([Foo]);

    expect(await conn.plan()).toEqual({ steps: [], problems: ["static schema is not supported by SQLiteConnection."] });
    await conn.close();
  })

  it("will report drift unless forced", async () => {
    class Post extends Type {
      title = str();
    }

    const { conn } = await open([Post], "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT)");

    expect((await conn.plan()).problems).toEqual(["Column title in table post allows NULL, but Post.title is required"]);
    expect((await conn.plan(true)).steps.map(step => [step.action, step.reason])).toEqual([
      ["rebuild table post", "Column title in table post allows NULL, but Post.title is required"]
    ]);

    await conn.close();
  })

  it("will name a NOT NULL column whose field is nullable", async () => {
    class Post extends Type {
      title = str(null);
    }

    const { conn } = await open([Post], "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT NOT NULL)");

    expect((await conn.plan()).problems).toEqual(["Column title in table post is NOT NULL, but Post.title is nullable"]);

    await conn.close();
  })

  it("will rebuild drifted columns and keep the rest", async () => {
    class Post extends Type {
      title = str();
      rank = num(null);
      score = num({ datatype: "real", nullable: true });
      note = str(null);
    }

    const { conn, db } = await open([Post],
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT, rank TEXT, score TEXT, legacy TEXT NOT NULL DEFAULT 'x', extra INTEGER);" +
      "CREATE INDEX post_legacy ON post (legacy);" +
      "CREATE TRIGGER post_seen AFTER UPDATE ON post BEGIN SELECT 1; END;" +
      "INSERT INTO post (title, rank, score, legacy, extra) VALUES ('a', ' 42', '1.5', 'kept', NULL), ('b', '7', NULL, 'y', 3);"
    );

    await conn.sync(true, true);

    expect(await db.all("SELECT * FROM post ORDER BY id")).toEqual([
      { id: 1, title: "a", rank: 42, score: 1.5, note: null, legacy: "kept", extra: null },
      { id: 2, title: "b", rank: 7, score: null, note: null, legacy: "y", extra: 3 }
    ]);
    expect(await db.all("PRAGMA index_list(post)")).toEqual([expect.objectContaining({ name: "post_legacy" })]);
    expect(await db.all("SELECT name FROM sqlite_master WHERE type = 'trigger'")).toEqual([{ name: "post_seen" }]);
    expect(await conn.valid(Post)).toEqual([]);

    await conn.close();
  })

  it("will rebuild a composite-keyed table", async () => {
    class Tag extends Type {
      id = key(() => [this.post, this.name]);
      post = num();
      name = str();
    }

    const { conn, db } = await open([Tag],
      "CREATE TABLE tag (post TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (post, name));" +
      "INSERT INTO tag VALUES ('1', 'a');"
    );

    await conn.sync(true, true);

    expect(await db.all("SELECT post, typeof(post) AS kind FROM tag")).toEqual([{ post: 1, kind: "integer" }]);
    await conn.close();
  })

  it("will rebuild a referenced table without touching its children", async () => {
    class Author extends Type {
      rank = num();
    }

    const { conn, db } = await open([Author],
      "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, rank TEXT NOT NULL);" +
      "CREATE TABLE post (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES author (id) ON DELETE CASCADE);" +
      "INSERT INTO author (rank) VALUES ('1');" +
      "INSERT INTO post (author_id) VALUES (1), (1);"
    );

    await conn.sync(true, true);

    expect(await db.all("SELECT id, author_id FROM post")).toEqual([{ id: 1, author_id: 1 }, { id: 2, author_id: 1 }]);
    expect(await db.get("PRAGMA foreign_keys")).toEqual({ foreign_keys: 1 });
    await conn.close();
  })

  it("will not rebuild over a broken reference", async () => {
    class Author extends Type {
      rank = num();
    }

    const { conn, db } = await open([Author],
      "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, rank TEXT NOT NULL);" +
      "CREATE TABLE post (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES author (id));" +
      "PRAGMA foreign_keys = OFF;" +
      "INSERT INTO post (author_id) VALUES (9), (8);" +
      "PRAGMA foreign_keys = ON;"
    );

    await expect(conn.sync(true, true)).rejects.toThrow("Cannot rebuild: post has references to missing rows (2).");
    expect(await db.all("PRAGMA table_info(author)")).toContainEqual(expect.objectContaining({ name: "rank", type: "TEXT" }));
    await conn.close();
  })

  it("will refuse to rebuild rows that do not fit", async () => {
    class Post extends Type {
      title = str();
      rank = num(null);
      score = num({ datatype: "real", nullable: true });
    }

    const { conn, db } = await open([Post],
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title TEXT, rank TEXT, score TEXT);" +
      "INSERT INTO post (title, rank, score) VALUES (NULL, '1.5', 'x'), (NULL, 'abc', '2'), ('c', '3.0', ''), " +
      "('d', '-', '.'), ('e', '1-2', 'e'), ('f', '1e3', '-'), ('g', ' 7 ', '1e3');"
    );

    expect((await conn.plan(true)).problems).toEqual([
      "Column title in table post cannot be rebuilt: 2 rows are NULL.",
      "Column rank in table post cannot be rebuilt: 5 rows are not INTEGER.",
      "Column score in table post cannot be rebuilt: 5 rows are not REAL."
    ]);

    await db.exec("DELETE FROM post WHERE id <> 3");

    expect((await conn.plan(true)).problems).toEqual([
      "Column score in table post cannot be rebuilt: 1 row is not REAL."
    ]);

    await conn.close();
  })

  it("will not alter a text column's values", async () => {
    class Post extends Type {
      title = str();
    }

    const { conn, db } = await open([Post],
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, title INTEGER NOT NULL);" +
      "INSERT INTO post (title) VALUES (5);"
    );

    await conn.sync(true, true);

    expect(await db.all("SELECT title, typeof(title) AS kind FROM post")).toEqual([{ title: "5", kind: "text" }]);
    await conn.close();
  })

  it("will apply nothing if a step fails", async () => {
    class Post extends Type {
      title = str();
    }

    const { conn, db } = await open([Post]);

    spy(conn, "plan").mockResolvedValue({
      steps: [{ table: "post", action: "create table post", reason: "", sql: ["CREATE TABLE post (id INTEGER);", "NOT SQL;"] }],
      problems: []
    });

    await expect(conn.sync()).rejects.toThrow();
    expect(await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).toEqual([]);

    await conn.close();
  })
})

describe("valid", () => {
  const Author = class Author extends Type {
    name = str();
    rank = num({ nullable: true });
  }

  async function check(type: Type.Class, ddl: string){
    const conn = SQLiteConnection.new([type]);

    await (await conn["db"]()).exec(ddl);

    return conn.valid(type).finally(() => conn.close());
  }

  it("will be false for a missing table", async () => {
    const conn = SQLiteConnection.new([Author]);

    expect(await conn.valid(Author)).toBe(false);
    await conn.close();
  })

  it("will list a missing column", async () => {
    const absent = await check(Author, "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, name TEXT NOT NULL)");

    expect(absent).toEqual([Author.fields.get("rank")]);
  })

  it("will throw for a mismatched type", async () => {
    await expect(check(Author, "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, name INTEGER NOT NULL, rank INTEGER)"))
      .rejects.toThrow("Column name in table author has type INTEGER, expected TEXT");
  })

  it("will accept a primary key not declared NOT NULL", async () => {
    await expect(check(Author, "CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT NOT NULL, rank INTEGER)"))
      .resolves.toEqual([]);
  })

  it("will throw for a mismatched nullable", async () => {
    await expect(check(Author, "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, name TEXT, rank INTEGER)"))
      .rejects.toThrow("Column name in table author allows NULL, but Author.name is required");
  })

  it("will throw for a reference on another connection", async () => {
    class Post extends Type {
      author = one(Author);
    }

    const other = SQLiteConnection.new([Author]);

    await expect(check(Post, "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, author_id INTEGER NOT NULL)"))
      .rejects.toThrow("Foreign key author.id cannot be checked by another connection");

    await other.close();
  })

  it("will throw for a missing referenced table", async () => {
    class Post extends Type {
      author = one(Author);
    }

    const conn = SQLiteConnection.new([Author, Post]);

    await (await conn["db"]()).exec("CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, author_id INTEGER NOT NULL)");
    await expect(conn.valid(Post)).rejects.toThrow("Referenced table author does not exist");
    await conn.close();
  })

  it("will throw for a missing referenced column", async () => {
    class Post extends Type {
      author = one(Author);
    }

    const conn = SQLiteConnection.new([Author, Post]);

    await (await conn["db"]()).exec(
      "CREATE TABLE author (other INTEGER NOT NULL PRIMARY KEY);" +
      "CREATE TABLE post (id INTEGER NOT NULL PRIMARY KEY, author_id INTEGER NOT NULL)"
    );
    await expect(conn.valid(Post)).rejects.toThrow("Referenced column id does not exist in table author");
    await conn.close();
  })
})

describe("prepare", () => {
  it("will report a failed statement", async () => {
    class Foo extends Type {
      name = str();
    }

    const conn = SQLiteConnection.new([Foo]);

    await expect(Foo.query({})).rejects.toThrow(/^Error running SQL: no such table: foo\nSELECT/);
    await conn.close();
  })

  it("will not format a long failed statement", async () => {
    class Foo extends Type {
      num = num();
    }

    const conn = await SQLiteConnection.new([Foo]);
    const values = Array.from({ length: 40000 }, (_, i) => i);

    await expect(Foo.query({ num: isIn(values) })).rejects.toThrow(/\.\.\.$/);
    await conn.close();
  })

  it("will report raw SQL it cannot format", async () => {
    class Foo extends Type {
      name = str();
    }

    await TestConnection.new([Foo]);

    const query = Query((where, sql) => {
      where(Foo);

      return sql("'oops");
    });

    await expect(query).rejects.toThrow(/^Error running SQL: unrecognized token: "'oops.*\nSELECT 'oops FROM `foo`$/);
    expect(String(query)).toBe("SELECT 'oops FROM `foo`");
  })

  it("will run without parameters", async () => {
    class Foo extends Type {
      name = str();
    }

    const conn = await TestConnection.new([Foo]);
    const builder = new Builder();

    builder.use(Foo);

    expect(await conn.prepare(builder).all()).toEqual([{ "COUNT(*)": 0 }]);
  })

  it("will run raw SQL", async () => {
    class Foo extends Type {
      name = str();
    }

    const conn = await TestConnection.new([Foo]);

    expect(await conn.prepare("INSERT INTO foo (name) VALUES (?), (?)").run(["a", "b"])).toBe(2);
    expect(await conn.prepare("SELECT name FROM foo WHERE id = ?1 OR name = ?1").all(["b"])).toEqual([{ name: "b" }]);
    expect(String(conn.prepare("select name from foo"))).toBe("SELECT\n  name\nFROM\n  foo");
  })

  it("will bind raw parameters as the connection stores them", async () => {
    const date = new Date("2026-01-02T03:04:05.678Z");
    const bound = async (timestamps: "ms" | "seconds" | "iso") => {
      const conn = SQLiteConnection.new([], { timestamps });
      const [row] = await conn.prepare("SELECT ? AS date, ? AS flag, ? AS data, ? AS empty").all([date, true, { a: 1 }, null]);

      await conn.close();

      return row;
    };

    expect(await bound("ms")).toEqual({ date: 1767323045678, flag: 1, data: '{"a":1}', empty: null });
    expect(await bound("seconds")).toMatchObject({ date: 1767323045 });
    expect(await bound("iso")).toMatchObject({ date: "2026-01-02T03:04:05.678Z" });
  })

  it("will run raw SQL in the current session and transaction", async () => {
    class Foo extends Type {
      name = str();
    }

    const db = await SQLiteConnection.new([Foo]);
    const other = await createEngine(":memory:");
    const count = () => db.prepare("SELECT count(*) AS n FROM foo").all();

    await other.exec(db.schema);
    await db.session(() => db.prepare("INSERT INTO foo (name) VALUES (?)").run(["a"]), other);

    expect(await count()).toEqual([{ n: 0 }]);
    expect(await db.session(count, other)).toEqual([{ n: 1 }]);

    await expect(db.transaction(async () => {
      await db.prepare("INSERT INTO foo (name) VALUES (?)").run(["b"]);
      expect(await count()).toEqual([{ n: 1 }]);
      throw new Error("undo");
    })).rejects.toThrow("undo");

    expect(await count()).toEqual([{ n: 0 }]);
    await other.close();
    await db.close();
  })

  it("will report failed raw SQL", async () => {
    const conn = await TestConnection.new([]);

    await expect(conn.prepare("SELECT * FROM missing").all()).rejects.toThrow(/^Error running SQL: no such table: missing\nSELECT/);
  })

  it("will rethrow a non-error", async () => {
    class Foo extends Type {
      name = str();
    }

    const conn = SQLiteConnection.new([Foo]);

    spy(conn as any, "db").mockResolvedValue({
      all: () => Promise.reject("nope")
    });

    await expect(Foo.query({})).rejects.toBe("nope");
    await conn.close();
  })

  it("will throw for an unjoined update", () => {
    class Foo extends Type {
      name = str();
    }

    class Bar extends Type {}

    TestConnection.new([Foo, Bar]);

    expect(() => Query(where => {
      const foo = where(Foo);

      where(Bar);
      where(foo).update({ name: "x" });
    })).toThrow("Table bar has no joins.");
  })
})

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
      const item = where(Item);

      where(item.code).under(code);

      const data = where([{ code: 1 }, { code: 2 }]);

      where(item.code).equal(data.code);

      return item.code;
    });

    expect(await template(3)).toEqual([1, 2]);
    expect(await template(2)).toEqual([1]);
  })

  it("will bind an update through a data table", async () => {
    await seed();

    const template = Query(where => (code: number) => {
      const item = where(Item);

      where(item.code).over(code);

      const data = where([{ code: 1 }, { code: 2 }]);

      where(item.code).equal(data.code);
      where(item).update({ rank: 0 });
    });

    expect(await template(1)).toBe(1);
    expect(await ranks()).toEqual([10, 0, 30]);
  })

  it("will bind an insert through a data table", async () => {
    await seed();

    const template = Query(where => (code: number) => {
      const item = where(Item);

      where(item.code).over(code);

      const data = where([{ code: 1 }, { code: 2 }]);

      where(item.code).equal(data.code);
      where(Copy, { code: item.code });
    });

    expect(await template(1)).toBe(1);
    expect(await Query(where => where(Copy).code)).toEqual([2]);
  })

  it("will bind an argument an insert returns", async () => {
    await seed();

    const template = Query(where => (tag: number, code: number) => {
      const item = where(Item);
      const copy = where(Copy, { code: item.code });

      where(item.code).equal(code);

      return { tag, code: copy.code };
    });

    expect(await template(7, 2)).toEqual([{ tag: 7, code: 2 }]);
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

    expect(await template(2, 7)).toEqual([{ tag: 7, rank: 20 }]);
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

    await Vote.connection!.prepare!("UPDATE vote SET total = 9007199254740000003" as any).run();

    const totals = async () => (await Vote.connection!.prepare!("SELECT DISTINCT CAST(total AS TEXT) total FROM vote" as any).all()).map(row => row.total);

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

  it("will divide by an argument an engine binds as an integer", async () => {
    const engine = await createEngine(":memory:");
    const whole = (params: any[] = []) => params.map(value => Number.isInteger(value) ? BigInt(value) : value);
    const db = await SQLiteConnection.new([User, Vote], {
      source: {
        ...engine,
        all: (sql, params) => engine.all(sql, whole(params)),
        get: (sql, params) => engine.get(sql, whole(params)),
        run: (sql, params) => engine.run(sql, whole(params))
      }
    });

    await Vote.insert({ item: 1, kind: "a", score: 5 });

    const half = Query((where, { div }) => (by: number) => div(where(Vote).score, by));

    expect(await half(2)).toEqual([2.5]);

    await db.close();
    await engine.close();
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

  class Blank extends Type {
    item = num();
    gone = num(null);
  }

  async function seed(){
    await TestConnection.new([Item, Part, Copy, Blank]);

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

  it("will left join a class whose read rule matches an empty column", async () => {
    await seed();

    const on = { address: "/api/item", gates: ["/api"] };

    for (const [type, rule] of [[Item, true], [Part, true], [Blank, { gone: null }]] as [any, unknown][]) {
      type.read = () => rule;
      type.server(on);
    }

    await Blank.insert({ item: 1 });
    await Blank.insert({ item: 2, gone: 5 });

    const joins = (table: number) => ({ l: [table, "item"], o: "=", r: { f: [0, "code"] } });

    expect(await (Item as any).server(on)({
      v: 1,
      op: "query",
      args: [],
      tree: {
        tables: [{ type: "Item" }, { type: "Blank", optional: true }, { type: "Part" }],
        where: [joins(1), joins(2)],
        order: [[[2, "id"], "asc"]],
        returns: { m: [["part", { f: [2, "id"] }], ["blank", { f: [1, "id"] }]], n: [] }
      }
    })).toEqual({ data: [{ part: 1, blank: 1 }, { part: 2, blank: 1 }, { part: 3, blank: undefined }] });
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

  it("will keep a client's OR group within a read rule", async () => {
    await seed();
    Object.assign(Item, { read: () => ({ b: 1 }) });
    (Item as any).server({ address: "/api/item", gates: ["/api"] });

    const condition = (key: string, v: number) => ({ l: [0, key], o: "=", r: { v } });

    expect(await (Item as any).server({ address: "/api/item", gates: ["/api"] })({
      v: 1,
      op: "query",
      args: [],
      tree: {
        tables: [{ type: "Item" }],
        where: [{ g: [condition("a", 1), condition("b", 2)] }],
        order: [],
        returns: { o: { f: [0, "id"] } }
      }
    })).toEqual({ data: [1] });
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

describe("engine", () => {
  it("will run on a given engine", async () => {
    class Foo extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const all = vi.spyOn(engine, "all");
    const close = vi.spyOn(engine, "close");
    const conn = await SQLiteConnection.new([Foo], { source: engine });

    await Foo.insert({ name: "bar" });

    await expect(Foo.query({})).resolves.toMatchObject([{ name: "bar" }]);
    expect(all).toHaveBeenCalled();

    await conn.close();

    expect(close).not.toHaveBeenCalled();
    await engine.close();
  })

  it("will name what it refuses in place of options", async () => {
    const object = "pass an Engine as { source }.";
    const engine = await createEngine(":memory:");

    // @ts-expect-error
    expect(() => SQLiteConnection.new([], { execute: () => {} })).toThrow(`SQLiteConnection options take source and timestamps, not execute - ${object}`);
    // @ts-expect-error
    expect(() => SQLiteConnection.new([], { timestamps: "iso", filename: "app.db" })).toThrow(`SQLiteConnection options take source and timestamps, not filename - ${object}`);
    // @ts-expect-error
    expect(() => SQLiteConnection.new([], engine)).toThrow("SQLiteConnection options take source and timestamps, not all, get, run, exec");
    // @ts-expect-error
    expect(() => SQLiteConnection.new([], new (class { prepare(){} })())).toThrow(`SQLiteConnection options are a plain object - ${object}`);
    // @ts-expect-error
    expect(() => SQLiteConnection.new([], null)).toThrow("SQLiteConnection options can't be null - pass a filename, or { source, timestamps }.");
    // @ts-expect-error
    expect(() => SQLiteConnection.new([], undefined, { timestamps: "iso" })).toThrow("SQLiteConnection takes (types, options) - put timestamps beside the source: { source, timestamps }.");

    await engine.close();
  })

  it("will open a filename given as source", async () => {
    class Stamp extends Type {
      at = date();
    }

    const dir = mkdtempSync(join(tmpdir(), "source-"));
    const file = join(dir, "app.db");

    try {
      const first = await SQLiteConnection.new([Stamp], { source: file, timestamps: "seconds" });

      await Stamp.insert({ at: new Date(1700000000123) });
      await first.close();

      const engine = await createEngine(file);

      expect(await engine.all(`SELECT at FROM stamp`)).toEqual([{ at: 1700000000 }]);
      await engine.close();
    }
    finally {
      rmSync(dir, { recursive: true, force: true });
    }
  })

  it("will take a source and timestamps together", async () => {
    class Stamp extends Type {
      at = date();
    }

    const engine = await createEngine(":memory:");
    const conn = await SQLiteConnection.new([Stamp], { source: engine, timestamps: "iso" });
    const at = new Date("2024-01-02T03:04:05.006Z");

    await Stamp.insert({ at });

    expect(await engine.all(`SELECT at FROM stamp`)).toEqual([{ at: "2024-01-02T03:04:05.006Z" }]);

    await conn.close();
    await engine.close();
  })

  it.each([
    ["an unknown object", {}],
    ["null", null]
  ])("will throw on sync for %s", async (_, source) => {
    class Foo extends Type {
      name = str();
    }

    const conn = SQLiteConnection.new([Foo], { source: source as Engine });

    await expect(conn).rejects.toThrow("Unknown SQLite source - expected an Engine.");
    await conn.close();

    expect(Foo.hasOwnProperty("connection")).toBe(false);
  })

  it("will unbind on close when the engine failed to open", async () => {
    class Foo extends Type {
      name = str();
    }

    const conn = SQLiteConnection.new([Foo], join(tmpdir(), "missing-dir", "nope", "app.db"));

    await expect(conn).rejects.toThrow();
    await conn.close();

    expect(Foo.hasOwnProperty("connection")).toBe(false);
  })

  async function hosted(){
    const engine: Engine = await createEngine(":memory:");

    engine.batch = vi.fn(async (sql: string[]) => {
      await engine.exec("BEGIN");

      try {
        for (const statement of sql)
          await engine.exec(statement);

        await engine.exec("COMMIT");
      }
      catch (error) {
        await engine.exec("ROLLBACK");
        throw error;
      }
    });

    engine.transaction = vi.fn(async () => {
      await engine.exec("BEGIN");

      return {
        all: vi.fn(engine.all),
        get: vi.fn(engine.get),
        run: vi.fn(engine.run),
        exec: vi.fn(engine.exec),
        commit: vi.fn(() => engine.exec("COMMIT")),
        rollback: vi.fn(() => engine.exec("ROLLBACK"))
      };
    });

    return engine;
  }

  it("will run a transaction on an engine session", async () => {
    class Foo extends Type {
      name = str();
    }

    const engine = await hosted();
    const conn = await SQLiteConnection.new([Foo], { source: engine });

    await conn.transaction(async () => {
      await Foo.insert({ name: "kept" });
    });

    await expect(conn.transaction(async () => {
      await Foo.insert({ name: "gone" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    const [first, second] = await vi.mocked(engine.transaction!).mock.results.map(result => result.value);
    const session = await first;

    expect(session.all).toHaveBeenCalledOnce();
    expect(session.commit).toHaveBeenCalledOnce();
    expect((await second).rollback).toHaveBeenCalledOnce();
    await expect(Foo.query({})).resolves.toMatchObject([{ name: "kept" }]);

    await conn.close();
    await engine.close();
  })

  it("will throw the original error if rollback fails", async () => {
    class Foo extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const conn = await SQLiteConnection.new([Foo], { source: engine });

    engine.transaction = async () => ({
      ...engine,
      commit: () => Promise.reject(new Error("commit failed")),
      rollback: () => Promise.reject(new Error("already closed"))
    });

    await expect(conn.transaction(async () => {
      await Foo.insert({ name: "a" });
    })).rejects.toThrow("commit failed");

    await conn.close();
    await engine.close();
  })

  it("will refuse a transaction where the engine has none", async () => {
    class Foo extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const conn = await SQLiteConnection.new([Foo], { source: engine });
    const fn = vi.fn(() => Foo.insert({ name: "a" }));

    engine.transaction = () => Promise.reject(new Error("No interactive transactions."));

    await expect(conn.transaction(fn)).rejects.toThrow("No interactive transactions.");
    expect(fn).not.toHaveBeenCalled();

    await Foo.insert({ name: "b" });
    await expect(Foo.query({})).resolves.toMatchObject([{ name: "b" }]);

    await conn.close();
    await engine.close();
  })

  it("will sync through a batch", async () => {
    class Foo extends Type {
      name = str({ index: true });
    }

    const engine = await hosted();
    const conn = await SQLiteConnection.new([Foo], { source: engine });

    expect(engine.batch).toHaveBeenCalledWith([
      expect.stringMatching(/^CREATE TABLE foo \(.*\);$/),
      "CREATE INDEX IF NOT EXISTS `foo_name` ON foo (`name`);"
    ]);

    await conn.close();
    await engine.close();
  })

  it("will batch a rebuild of a referenced table", async () => {
    class Author extends Type {
      rank = num();
    }

    const engine = await hosted();

    await engine.exec(
      "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, rank TEXT NOT NULL);" +
      "CREATE TABLE post (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES author (id) ON DELETE CASCADE);" +
      "INSERT INTO author (rank) VALUES ('1');" +
      "INSERT INTO post (author_id) VALUES (1), (1);"
    );

    const conn = SQLiteConnection.new([Author], { source: engine });

    await conn.sync(true, true);

    expect(engine.batch).toHaveBeenCalledOnce();
    expect(await engine.get("PRAGMA foreign_keys")).toEqual({ foreign_keys: 1 });
    expect(await engine.all("SELECT id, author_id FROM post")).toEqual([{ id: 1, author_id: 1 }, { id: 2, author_id: 1 }]);
    expect(await engine.all("PRAGMA table_info(author)")).toContainEqual(expect.objectContaining({ name: "rank", type: "INTEGER" }));

    await conn.close();
    await engine.close();
  })

  it("will not batch a rebuild over a broken reference", async () => {
    class Author extends Type {
      rank = num();
    }

    const engine = await hosted();

    await engine.exec(
      "CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, rank TEXT NOT NULL);" +
      "CREATE TABLE post (id INTEGER PRIMARY KEY, author_id INTEGER REFERENCES author (id));" +
      "PRAGMA foreign_keys = OFF;" +
      "INSERT INTO post (author_id) VALUES (9);" +
      "PRAGMA foreign_keys = ON;"
    );

    const conn = SQLiteConnection.new([Author], { source: engine });

    await expect(conn.sync(true, true)).rejects.toThrow("Cannot rebuild: post has references to missing rows (1).");
    expect(engine.batch).not.toHaveBeenCalled();

    await conn.close();
    await engine.close();
  })

  it("will not batch a rebuild where foreign keys stay on", async () => {
    class Author extends Type {
      rank = num();
    }

    const engine = await hosted();
    const exec = engine.exec;

    await exec("CREATE TABLE author (id INTEGER NOT NULL PRIMARY KEY, rank TEXT NOT NULL);");

    engine.exec = sql => sql.includes("foreign_keys") ? Promise.reject(new Error("not authorized")) : exec(sql);

    const conn = SQLiteConnection.new([Author], { source: engine });

    await expect(conn.sync(true, true)).rejects.toThrow("Cannot rebuild: this engine keeps foreign keys on");
    expect(engine.batch).not.toHaveBeenCalled();

    await conn.close();
    await exec("SELECT 1");
    await engine.close();
  })
})

describe("raw", () => {
  class Post extends Type {
    author = str();
    draft = bool();
  }

  const flat = (sql: unknown) => String(sql).replace(/\s+/g, " ");

  it("will give the same builders each time", async () => {
    const db = await TestConnection.new([Post]);

    expect(db.raw).toBe(db.raw);
  })

  it("will run a statement for the rows it changed", async () => {
    const db = await TestConnection.new([Post]);
    const { run } = db.raw;

    const added = await run`
      INSERT INTO post (author, draft)
      VALUES (${"ann"}, ${true}), (${"bob"}, ${false})`;

    added satisfies number;

    expect(added).toBe(2);
    expect(await db.raw`DELETE FROM post WHERE draft = ${false}`).toBe(1);
  })

  it("will get rows and nest fragments", async () => {
    const { run, get, sql } = (await TestConnection.new([Post])).raw;

    await run`INSERT INTO post (author, draft) VALUES (${"ann"}, ${true}), (${"bob"}, ${false})`;

    const drafts = (draft: boolean) => sql`AND draft = ${draft}`;
    const query = get<{ author: string }>`
      SELECT author FROM post
      WHERE author <> ${"zed"} ${drafts(true)}`;

    expect(await query).toEqual([{ author: "ann" }]);
    expect(String(query)).toBe("SELECT\n  author\nFROM\n  post\nWHERE\n  author <> ?\n  AND draft = ?");
    expect(flat(drafts(false))).toBe("AND draft = ?");
    expect(await get`SELECT ${[1, 2]} AS list`).toEqual([{ list: "[1,2]" }]);
    expect("then" in sql`1`).toBe(false);
  })

  it("will join conditions with all and any", async () => {
    const { run, get, sql, all, any } = (await TestConnection.new([Post])).raw;

    await run`INSERT INTO post (author, draft) VALUES (${"ann"}, ${true}), (${"bob"}, ${false}), (${"cat"}, ${true})`;

    const authors = (where: unknown) => get<{ author: string }>`SELECT author FROM post WHERE ${where} ORDER BY author`;
    const name = (author: string) => sql`author = ${author}`;
    const none = "";

    expect(await authors(all(sql`draft = ${true}`, false, null, any(name("ann"), name("bob"), undefined)))).toEqual([{ author: "ann" }]);
    expect(flat(all(sql`draft = ${true}`, any(name("ann"), name("bob"))))).toBe("(draft = ? AND (author = ? OR author = ?))");
    expect(await authors(all(none && name("ann"), [].length && name("bob")))).toHaveLength(3);
    expect(await authors(any())).toEqual([]);
    expect(flat(all(name("ann")))).toBe("(author = ?)");
  })

  it("will not join anything but fragments", async () => {
    const { all, any } = (await TestConnection.new([Post])).raw;

    expect(() => all("draft = 1" as never)).toThrow("all and any take sql fragments - got string.");
    expect(() => any(1 as never)).toThrow("all and any take sql fragments - got number.");
  })

  it("will render a list for IN and NOT IN", async () => {
    const { run, get, sql, list } = (await TestConnection.new([Post])).raw;

    await run`INSERT INTO post (author, draft) VALUES (${"ann"}, ${true}), (${"bob"}, ${false})`;

    const count = async (where: unknown) => (await get<{ n: number }>`SELECT count(*) AS n FROM post WHERE ${where}`)[0].n;

    expect(await count(sql`author IN ${list(["ann", "zed"])}`)).toBe(1);
    expect(flat(sql`author IN ${list(["ann", "bob", "cat"])}`)).toBe("author IN (?, ?, ?)");
    expect(await count(sql`author IN ${list([])}`)).toBe(0);
    expect(await count(sql`author NOT IN ${list([])}`)).toBe(2);
    expect(() => list("ann" as never)).toThrow("list takes an array.");
  })

  it("will not nest a statement or a function", async () => {
    const { get } = (await TestConnection.new([Post])).raw;

    expect(() => String(get`SELECT ${get`SELECT 1`}`)).toThrow("A statement can't nest in raw SQL - nest a sql fragment instead.");
    expect(() => String(get`SELECT ${() => 1}`)).toThrow("A function can't be a raw SQL value.");
  })

  it("will not nest a fragment from another connection", async () => {
    const a = await SQLiteConnection.new([]);
    const b = await SQLiteConnection.new([]);

    expect(() => String(a.raw.get`SELECT ${b.raw.sql`1`}`)).toThrow("A raw SQL fragment can only nest in one from the same connection.");
    await a.close();
    await b.close();
  })

  it("will run in the current transaction", async () => {
    const db = await TestConnection.new([Post]);
    const { run, get } = db.raw;

    await expect(db.transaction(async () => {
      await run`INSERT INTO post (author, draft) VALUES (${"ann"}, ${false})`;
      expect(await get`SELECT count(*) AS n FROM post`).toEqual([{ n: 1 }]);
      throw new Error("undo");
    })).rejects.toThrow("undo");

    expect(await get`SELECT count(*) AS n FROM post`).toEqual([{ n: 0 }]);
  })

  it("will reject as a promise", async () => {
    const { get } = (await TestConnection.new([Post])).raw;
    const done = vi.fn();

    expect(await get`SELECT * FROM missing`.catch((error: Error) => error.message)).toMatch(/^Error running SQL: no such table: missing/);
    await expect(get`SELECT * FROM missing`.finally(done)).rejects.toThrow("no such table");
    expect(done).toHaveBeenCalledOnce();
  })
})

describe("session", () => {
  it("will run statements on the session's engine", async () => {
    class User extends Type {
      name = str();
    }

    const db = await SQLiteConnection.new([User]);
    const other = await createEngine(":memory:");
    const close = vi.spyOn(other, "close");

    await other.exec(db.schema);
    await db.session(() => db.transaction(() => User.insert({ name: "Gabe" })), other);

    expect(await User.count()).toBe(0);
    expect(await db.session(() => User.count(), other)).toBe(1);
    expect(await other.all(`SELECT name FROM user`)).toEqual([{ name: "Gabe" }]);

    await db.close();

    expect(close).not.toHaveBeenCalled();
    await other.close();
  })

  it("will hold statements outside a session for its transaction on the same engine", async () => {
    class User extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const db = await SQLiteConnection.new([User], { source: engine });
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);
    let entered!: () => void;
    const inside = new Promise<void>(resolve => entered = resolve);

    const failed = db.session(() => db.transaction(async () => {
      await User.insert({ name: "Gabe" });
      entered();
      await held;
      throw new Error("nope");
    }), engine);

    await inside;

    const outside = User.insert({ name: "Bob" });
    let done = false;

    outside.then(() => done = true);
    await new Promise(res => setTimeout(res, 20));
    expect(done).toBe(false);

    release();
    await expect(failed).rejects.toThrow("nope");
    await outside;

    expect((await User.query()).map(row => row.name)).toEqual(["Bob"]);

    await db.close();
    await engine.close();
  })

  it("will refuse to sync inside a session with a source", async () => {
    class User extends Type {
      name = str();
    }

    const db = SQLiteConnection.new([User]);
    const other = await createEngine(":memory:");

    await expect(db.session(() => db.sync(), other)).rejects.toThrow("SQLiteConnection can't sync inside a session - sync outside one, or from a deploy step.");
    await expect(db.session(async () => { await db }, other)).rejects.toThrow("SQLiteConnection can't sync inside a session - await it outside one, or sync from a deploy step.");
    expect(await other.all(`SELECT name FROM sqlite_master WHERE name = 'user'`)).toEqual([]);

    await db;

    expect(db.ready).toBe(true);
    expect(await User.count()).toBe(0);

    await db.close();
    await other.close();
  })

  it("will join a transaction another connection opened on the same engine", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const a = await SQLiteConnection.new([A], { source: engine });
    const b = await SQLiteConnection.new([B], { source: engine });

    await expect(a.transaction(async () => {
      await A.insert({ name: "a" });
      await B.insert({ name: "b" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    expect(await A.count()).toBe(0);
    expect(await B.count()).toBe(0);

    await a.transaction(async () => {
      await A.insert({ name: "a" });
      return B.count();
    });

    expect(await A.count()).toBe(1);

    await a.close();
    await b.close();
    await engine.close();
  })

  it("will refuse to sync inside a transaction on its engine", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const a = await SQLiteConnection.new([A], { source: engine });
    const b = SQLiteConnection.new([B], { source: engine });

    await expect(a.transaction(() => b.sync())).rejects.toThrow("SQLiteConnection can't sync inside a transaction - sync before one, or from a deploy step.");
    await expect(a.transaction(async () => { await b })).rejects.toThrow("SQLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    expect(b.ready).toBe(false);

    await b;

    expect(await B.count()).toBe(0);

    await a.close();
    await b.close();
    await engine.close();
  })

  it("will refuse to wait inside a transaction for a sync started outside", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const a = await SQLiteConnection.new([A], { source: engine });
    const b = SQLiteConnection.new([B], { source: engine });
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

    await expect(transaction).rejects.toThrow("SQLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;

    expect(b.ready).toBe(true);
    expect(await B.count()).toBe(0);

    await a.close();
    await b.close();
    await engine.close();
  })

  it("will refuse to wait for a sync started outside from a session on another source inside a transaction", async () => {
    class A extends Type {
      name = str();
    }

    class B extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const other = await createEngine(":memory:");
    const a = await SQLiteConnection.new([A], { source: engine });
    const b = SQLiteConnection.new([B], { source: engine });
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

    await expect(transaction).rejects.toThrow("SQLiteConnection can't sync inside a transaction - await it before one, or sync from a deploy step.");
    await outside;

    expect(b.ready).toBe(true);
    expect(await B.count()).toBe(0);

    await a.close();
    await b.close();
    await engine.close();
    await other.close();
  })

  it("will sync in a session on its own source", async () => {
    class User extends Type {
      name = str();
    }

    const engine = await createEngine(":memory:");
    const db = SQLiteConnection.new([User], { source: engine });

    await db.session(async () => { await db }, engine);

    expect(db.ready).toBe(true);
    expect(await engine.all(`SELECT name FROM sqlite_master WHERE name = 'user'`)).toEqual([{ name: "user" }]);

    await db.close();
    await engine.close();
  })

  it("will refuse an unknown source before fn runs", async () => {
    class User extends Type {
      name = str();
    }

    const db = await SQLiteConnection.new([User]);
    const fn = vi.fn();

    await expect(db.session(fn, {})).rejects.toThrow("Unknown SQLite source - expected an Engine.");
    expect(fn).not.toHaveBeenCalled();

    await db.close();
  })

  it("will say a connection without a source needs a session where SQLite can't load", async () => {
    const drivers = ["bun:sqlite", "node:sqlite", "better-sqlite3", "sqlite3"];

    vi.resetModules();

    for (const name of drivers)
      vi.doMock(name, () => { throw new Error(`Cannot find module '${name}'`) });

    try {
      const { SQLiteConnection } = await import('./SQLiteConnection');
      const { Type, str } = await import('@expressive/orm');

      class User extends Type {
        name = str();
      }

      class Post extends Type {
        title = str();
      }

      const bare = SQLiteConnection.new([User]);
      const named = SQLiteConnection.new([Post], "app.db");

      await expect(User.count()).rejects.toThrow("SQLiteConnection has no source, and no SQLite loads in this runtime - run statements inside db.session(fn, source), or pass a source.");
      await expect(Post.count()).rejects.toThrow("No compatible SQLite driver found.");

      await bare.close();
      await named.close();
    }
    finally {
      for (const name of drivers)
        vi.doUnmock(name);

      vi.resetModules();
    }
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
    expect((await Item.load({ id: desc() }, undefined, 1)).map(x => x.id)).toEqual(["d", "c", "b", "a"]);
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
    #user = joined(User);
    name = this.#user.name;
    bio = this.#user.bio;
  }

  class PostCard extends View {
    #post = joined(Post, (post, where) => {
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
    #card = joined(PostCard);
    #tag = joined(Tag, (tag, where) => {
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
      #post = joined(Post, (post, where) => { where(post.editor.name!).equal(post.title); });
      title = this.#post.title;
    }

    class Authored extends View {
      #user = joined(User);
      #post = joined(Post, (post, where) => { where(post.author.id).equal(this.#user.id); });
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
      #post = joined(Post);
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

  it("will bind the values it filters by", async () => {
    await seed();

    const odd = "a\0b' OR '1'='1";

    await User.update(1, { name: odd });
    await expect(PublicUser.query({ name: odd })).resolves.toEqual([{ id: 1, name: odd, bio: "hi" }]);
    await expect(PublicUser.query({ name: isIn([odd, "\\' OR 1=1 --"]) })).resolves.toHaveLength(1);
    await expect(PublicUser.query({ name: isLike("x' OR '1'='1") })).resolves.toEqual([]);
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
      where(user.age).equal(where("(SELECT MAX(age) - 20 FROM user)") as any);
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
      #user = joined(Mine);
      #post = joined(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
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
        #user = joined(type);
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
      #post = joined(Post);
      title = this.#post.title;
      author = this.#post.author.name;
    }

    class Edited extends View {
      #post = joined(Post);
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
      #by = joined(ByName);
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
        #user = joined(Broken);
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
      #user = joined(User);
      #post = joined(Post, (post, where) => {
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
      #user = joined(User, (user, where) => {
        where(user.org).equal(org as number);

        if (names)
          where(user.name).in(names);
      });
      name = this.#user.name;
    }

    class Titled extends View {
      #user = joined(Within);
      #post = joined(Post, (post, where) => { where(post.owner).equal(this.#user.id as number); });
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
      #user = joined(User);
      #post = joined(Post, (post, where) => {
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
      #user = joined(User, org === undefined ? undefined : (user, where) => {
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
