import { Context, Model } from '@expressive/mvc';
import { describe, expect, it, vi } from 'vitest';

import type { Connection } from './Connection';
import { Memory } from './memory';
import { lazy, one } from './one';
import { Remote } from './remote';
import { Type } from './Type';
import { bool, date, key, num, optional, str } from './fields';
import { many } from './many';
import { asc, desc, equal, isIn, notEqual, notIn, notNull } from './where';

function caught(read: () => unknown){
  try {
    return read();
  }
  catch (thrown) {
    return thrown;
  }
}

async function rejects(pending: unknown){
  const release = Model.on({ catch(){} });

  try {
    return await Promise.resolve(pending).then(() => undefined, error => error);
  }
  finally {
    release();
  }
}

function spy<K extends "select" | "insert" | "update" | "remove">(connection: Connection, key: K) {
  void connection[key];
  return vi.spyOn(connection, key);
}

function connect(){
  return class Table extends Type {
    static connection = Memory.new();
  }
}

describe("get", () => {
  it("will eager load relation", async () => {
    class Table extends connect() {}

    class User extends Table {
      static table = "user";
      name = str();
    }

    class Post extends Table {
      static table = "post";
      title = str();
      user = one(User);
    }

    await Table.connection.insert("user", { name: "John Doe" });
    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });

    const post = await Post.get(1);

    expect(post.id).toBe(1);
    expect(post.user).toBeInstanceOf(User);
    expect(post.user.id).toBe(1);
    expect(post.user.name).toBe("John Doe");
  });

  it("will be undefined if optional", async () => {
    class User extends connect() {
      static table = "user";
      name = str();
    }

    class Post extends User {
      static table = "post";
      title = str();
      user = one(User, null);
    }

    await Post.connection.insert("post", { title: "Hello World", user_id: null });

    const post = await Post.get(1);

    expect(post.id).toBe(1);
    expect(post.user).toBeUndefined();
  });

  it("will throw if required relation is missing", async () => {
    class User extends connect() {
      name = str();
    }

    class Post extends User {
      static table = "post";
      user = one(User);
    }

    await Post.connection.insert("post", { name: "Hello World" });

    await expect(rejects(Post.get(1))).resolves.toEqual(new Error("Missing required relation: User"));
  });

  it("will annotate failed relation", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject(new Error("offline")) });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User);
    }

    await db.insert("post", { user_id: 9 });

    await expect(rejects(Post.get(1))).resolves.toEqual(new Error("Failed to load relation User for user: offline"));
  });

  it("will pass through non-error rejection", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject("offline") });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User);
    }

    await db.insert("post", { user_id: 9 });

    await expect(rejects(Post.get(1))).resolves.toBe("offline");
  });
})

describe("insert", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = User.insert({ name: "John Doe" });

  it("will insert relation by id", async () => {
    const user = await ready;
    const post = await Post.insert({ title: "Hello World", user: user.id });

    expect(post.user).toBe(user.id);
  })

  it("will insert relation by row", async () => {
    const user = await ready;
    const post = await Post.insert({ title: "Hello World", user });

    expect(post.user).toBe(user.id);
  })

  it("will insert relation by instance", async () => {
    const user = await User.get((await ready).id);
    const post = await Post.insert({ title: "Hello World", user });

    expect(post.user).toBe(user.id);
  })

  it("will throw if required relation is missing", async () => {
    // @ts-expect-error
    const post = Post.insert({ title: "Hello World" });

    await expect(post).rejects.toThrow("Missing required relation: User");
  })

  it("will throw if relation is not inserted", async () => {
    const user = User.new({ name: "Ben" });
    const post = Post.insert({ title: "Hello World", user });

    await expect(post).rejects.toThrow("Cannot assign unsaved User to user_id");
    await user;
  })

  it("will not leak a rejection checking an unsaved relation", async () => {
    const unhandled = vi.fn();
    const insert = vi.spyOn(Table.connection, "insert").mockReturnValueOnce(new Promise(() => {}));
    const user = User.new({ name: "Ben" });

    process.on("unhandledRejection", unhandled);

    await expect(Post.insert({ title: "Hello World", user })).rejects.toThrow("Cannot assign unsaved User to user_id");

    user.set(null);
    await new Promise(res => setTimeout(res));
    process.off("unhandledRejection", unhandled);
    insert.mockRestore();

    expect(unhandled).not.toHaveBeenCalled();
  })

  it("will create relation by insert object", async () => {
    const post = await Post.insert({ title: "Hello World", user: { name: "Jane Doe" } });
    const jane = await User.one({ name: "Jane Doe" });

    expect(post.user).toBe(jane.id);
  })

  it("will update relation by object", async () => {
    const user = await ready;
    const { id } = await Post.insert({ title: "Hello World", user: user.id });
    const post = await Post.get(id);

    await post.set({ user: { name: "Bob" } });

    const [row] = await Post.connection.select("post", [["id", "=", post.id]]);
    const bob = await User.one({ name: "Bob" });

    expect(row.user_id).toBe(bob.id);
  });
})

describe("nullable", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User, null);
  }

  it("will insert null relation", async () => {
    const post = await Post.insert({ title: "Hello World", user: null });

    expect(post.user).toBeUndefined();
  })
})

describe("query", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = (async () => {
    for (const name of ["Gabe", "Alice", "Bob"])
      await Table.connection.insert("user", { name });

    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });
    await Table.connection.insert("post", { title: "Second Post", user_id: 1 });
    await Table.connection.insert("post", { title: "Another Post", user_id: 2 });
  })();

  it("will search for relation by id", async () => {
    await ready;
    const post = await Post.one({ user: 1 });

    expect(post.columns).toEqual({ id: 2, title: "Second Post", user: 1 });
  })

  it("will search for relation by instance", async () => {
    await ready;
    const gabe = await User.get(1);
    const post = await Post.one({ user: gabe });

    expect(post.id).toBe(2);
  })

  it("will search for relation by row", async () => {
    await ready;
    const alice = await User.one({ id: 2 });
    const post = await Post.one({ user: alice });

    expect(post.id).toBe(3);
  })

  it("will search for relation by query", async () => {
    await ready;
    const post = await Post.one({ user: { name: "Alice" } });

    expect(post.id).toBe(3);
    expect(post.title).toBe("Another Post");
  })
})

describe("filter scope", () => {
  async function ready(){
    class User extends Type {
      name = str();
      role = str();
      posts = many(Post);
    }

    class Post extends Type {
      title = str();
      author = one(User, { onDelete: "cascade" });
      editor = one(User, null, { onDelete: "set null" });
    }

    Memory.new([User, Post]);

    for (const [name, role] of [["Ann", "admin"], ["Bob", "guest"], ["Cam", "admin"]])
      await User.insert({ name, role });

    for (const [title, author, editor] of [["a", 1, 1], ["b", 2, null], ["c", 2, 3]] as const)
      await Post.insert({ title, author, editor: editor! });

    return { User, Post };
  }

  type Row = { name?: string, title?: string };

  const names = (rows: Row[]) => rows.map(row => row.name || row.title);

  async function reads(type: Type.Class<any>, where: any, found: string[]){
    const batches: Row[] = [];

    for await (const batch of type.query(where, 1))
      batches.push(...batch as Row[]);

    expect(names(batches)).toEqual(found);
    expect(names(await type.query(where) as Row[])).toEqual(found);
    expect(names(await type.where(where))).toEqual(found);
    expect(names(await type.load(where))).toEqual(found);
    expect(names(await type.where(true).query(where) as Row[])).toEqual(found);
    expect(names([await type.one(where, false) || []].flat() as Row[])).toEqual(found.slice(0, 1));
    expect(await type.count(where)).toBe(found.length);
    expect(await type.where(where).count()).toBe(found.length);
  }

  it("will order by newest when the order given is of a column fixed to one value", async () => {
    const { User } = await ready();

    await reads(User, { role: ["admin", asc()] }, ["Cam", "Ann"]);
    await reads(User, { role: ["admin", desc()], name: asc() }, ["Ann", "Cam"]);

    const list = await User.where({ role: ["admin", asc()] } as any);
    const dee = await list.insert({ name: "Dee", role: "admin" });

    expect(list[0]).toBe(dee);
  })

  it("will place an insert by the order a new read has, past a fixed column", async () => {
    const { User } = await ready();

    await User.insert({ name: "Eve", role: "guest" });

    const where = { role: ["guest", asc()], name: asc() } as any;
    const list = await User.where(where);

    await list.insert({ name: "Dan", role: "guest" });

    expect(names([...list] as Row[])).toEqual(["Bob", "Dan", "Eve"]);
    await expect(User.query(where).then(rows => names(rows as Row[]))).resolves.toEqual(["Bob", "Dan", "Eve"]);
  })

  it("will resume past a column fixed to one value", async () => {
    const { User, Post } = await ready();

    for (const title of ["d", "e", "f"])
      await Post.insert({ title, author: 1 } as any);

    const where = { editor: [null, asc()] } as any;
    const batches: string[][] = [];

    for await (const batch of Post.query(where, 2))
      batches.push(names(batch as Row[]) as string[]);

    expect(batches).toEqual([["f", "e"], ["d", "b"]]);

    const [first] = await User.query({ role: ["admin", desc()], name: asc() } as any, 1);

    await expect(User.query({ role: ["admin", desc()], name: asc() } as any, 1, first)).resolves.toMatchObject([{ name: "Cam" }]);
    await expect(User.query({ id: 1 }, 1, first)).resolves.toEqual([]);
  })

  it("will order by the first of two orders on one column", async () => {
    const { User } = await ready();

    await User.insert({ name: "Bob", role: "admin" });
    await User.insert({ name: "Dee", role: "guest" });

    const all = ["Ann", "Bob", "Bob", "Cam", "Dee"];

    for (const [name, found] of [[[asc(), desc()], all], [[desc(), asc()], [...all].reverse()]] as const)
      for (const limit of [1, 2, 3]) {
        const ids = new Set<unknown>();
        const rows: Row[] = [];

        for await (const batch of User.query({ name } as any, limit))
          for (const row of batch) {
            ids.add(row.id);
            rows.push(row);
          }

        expect(ids.size).toBe(5);
        expect(names(rows)).toEqual(found);
      }

    const list = User.where({ name: asc() });

    expect(names(await list.query({ name: desc() }))).toEqual(all);
    expect(names(await User.query({ name: asc() }).query({ name: desc() }))).toEqual(all);
    expect(names(await User["fetch"]([["name", "asc", undefined], ["name", "desc", undefined]]))).toEqual(all);

    const both = await User.where({ name: [asc(), desc()] } as any);

    await both.insert({ name: "Bea", role: "guest" });

    expect(names([...both])).toEqual(["Ann", "Bea", "Bob", "Bob", "Cam", "Dee"]);
  })

  it("will take the newest by a created column, whatever undefined the filter holds", async () => {
    class Memo extends Type {
      id = key({ datatype: "text" });
      made = date.created();
      text = str();
    }

    Memory.new([Memo]);

    await Memo.insert({ id: "z", text: "old", made: new Date(1000) } as any);
    await Memo.insert({ id: "a", text: "new", made: new Date(2000) } as any);

    for (const where of [{ id: undefined }, { made: undefined }, { id: undefined, made: undefined }, { text: undefined, id: undefined }, {}])
      await expect(Memo.one(where)).resolves.toMatchObject({ id: "a" });
  })

  it("will throw for an entity with more than columns given as the filter", async () => {
    class Person extends Type {
      name = str();

      get label(){
        return this.name;
      }
    }

    Memory.new([Person]);

    const ann = await Person.new({ name: "Ann" } as any) as any;
    const message = "Person.label isn't a column, so a filter can't name it. To match an entity, give its id.";

    await expect(Person.query(ann)).rejects.toThrow(message);
    await expect(Person.where(ann)).rejects.toThrow(message);
    await expect(Person.where(ann).count()).rejects.toThrow(message);
    await expect(Person.count(ann)).rejects.toThrow(message);
    await expect(Person.delete(ann)).rejects.toThrow(message);
  })

  it("will throw for a property named as an object's own", async () => {
    const { User } = await ready();

    for (const name of ["toString", "constructor", "__proto__"]) {
      const where = JSON.parse(`{ "${name}": 1 }`);
      const message = `User.${name} isn't a column`;

      await expect(User.query(where)).rejects.toThrow(message);
      await expect(User.where(where).count()).rejects.toThrow(message);
      await expect(User.delete(where)).rejects.toThrow(message);
    }
  })

  const nobody = { name: "Nobody" };

  it.each<[string, any, string[]]>([
    ["equal", equal(nobody), []],
    ["a plain object", nobody, []],
    ["isIn", isIn([nobody]), []],
    ["isIn beside one that exists", isIn([nobody, 1]), ["a"]],
    ["notEqual", notEqual(nobody), []],
    ["notIn", notIn([nobody]), []],
    ["notIn beside one that exists", notIn([nobody, 1]), []]
  ])("will not match by a related row that doesn't exist, given %s", async (_, value, found) => {
    const { Post } = await ready();

    for (const where of [{ author: value }, { editor: value }]) {
      await reads(Post, where, found);
      await expect(Post.update(where, { title: "a" })).resolves.toBe(found.length);
    }

    await expect(Post.query({ id: asc() }).then(names)).resolves.toEqual(["a", "b", "c"]);
    await expect(Post.delete({ editor: value })).resolves.toBe(found.length);
    await expect(Post.count()).resolves.toBe(3 - found.length);
  })

  it("will still match by a related row that does", async () => {
    const { Post } = await ready();

    await reads(Post, { author: { name: "Bob" } }, ["c", "b"]);
    await reads(Post, { author: notEqual({ name: "Bob" }) }, ["a"]);
    await reads(Post, { author: notIn([{ name: "Ann" }]) }, ["c", "b"]);
    await reads(Post, { editor: null }, ["b"]);
  })

  it.each<[string, any]>([
    ["alone", { nope: 1 }],
    ["beside a column", { title: "a", nope: 1 }],
    ["undefined", { nope: undefined }],
    ["ordered", { nope: asc() }],
    ["an object", { nope: { id: 1 } }],
    ["a list, which has no column", { posts: 1 }]
  ])("will throw for a property which isn't a column, %s", async (_, where) => {
    const { Post, User } = await ready();
    const key = "posts" in where ? "posts" : "nope";
    const message = `Post.${key} isn't a column, so a filter can't name it.`;
    const list = Post.where(where);

    await expect(Post.query(where)).rejects.toThrow(message);
    await expect(Post.query(where, 1, await Post.query({}, 1).then(rows => rows[0]))).rejects.toThrow(message);
    await expect(list).rejects.toThrow(message);
    await expect(list.count()).rejects.toThrow(message);
    await expect(list.insert({ title: "d", author: 1 } as any)).rejects.toThrow(message);
    await expect(Post.one(where)).rejects.toThrow(message);
    await expect(Post.load(where)).rejects.toThrow(message);
    await expect(Post.count(where)).rejects.toThrow(message);
    await expect(Post.update({ id: 1, ...where }, { title: "z" })).rejects.toThrow(message);
    await expect(Post.delete({ id: 1, ...where })).rejects.toThrow(message);
    await expect(Post.query({ author: { name: "Ann", nmae: "Ann" } } as any)).rejects.toThrow("User.nmae isn't a column");
    await expect(User.count()).resolves.toBe(3);
    await expect(Post.count({ title: "z" })).resolves.toBe(0);
    await expect(Post.count()).resolves.toBe(3);
  })
})

describe("paging", () => {
  const SHAPES: [string, any][] = [
    ["ascending", { nick: asc() }],
    ["descending", { nick: desc() }],
    ["by two columns", { nick: asc(), rank: desc() }],
    ["by two columns the other way", { rank: desc(), nick: asc() }],
    ["by a relation", { team: asc(), id: desc() }],
    ["by a column the database fills", { code: desc() }],
    ["within a filter", { nick: desc(), rank: 1 }],
    ["past a condition on the column", { nick: [asc(), notNull()] }],
    ["where every value is missing", { nick: [null, asc()], rank: desc() }]
  ];

  async function ready(){
    class Team extends Type {
      name = str();
    }

    class User extends Type {
      nick = str(null);
      rank = num(null);
      code = num(optional);
      team = one(Team, null);
    }

    await Memory.new([Team, User]);

    for (const name of ["a", "b"])
      await Team.insert({ name });

    for (const [nick, rank, code, team] of [[null, 1, 2, 1], ["b", null, null, 2], [null, null, null, null], ["a", 2, 1, null], ["b", 1, 2, 1], [null, 1, null, 2]] as const)
      await User.connection.insert("user", { nick, rank, code, team_id: team });

    return User;
  }

  const ids = (rows: { id: unknown }[]) => rows.map(row => row.id);

  it.each<[string, any]>(SHAPES)("will read every row once by a column with missing values, %s", async (_, where) => {
    const User = await ready();
    const all = await User.query(where, 100);

    expect(all).toHaveLength(await User.count(where));

    for (const limit of [1, 2, 3, 4, 6]) {
      const found: unknown[] = [];

      for await (const batch of User.query(where, limit))
        found.push(...ids(batch));

      expect(found).toEqual(ids(all));
    }

    for (const [index, row] of all.entries()) {
      const after = JSON.parse(JSON.stringify(row));

      expect(ids(await User.query(where, 2, after))).toEqual(ids(all).slice(index + 1, index + 3));
      expect(ids(await User.query(where, undefined, after))).toEqual(ids(all).slice(index + 1));
      expect(ids(await User.where(where).query({}, 2, after))).toEqual(ids(all).slice(index + 1, index + 3));
    }
  })

  it.each<[string, any]>(SHAPES)("will read every row while deleting what it reads, %s", async (_, where) => {
    for (const limit of [1, 2, 3, 4, 6]) {
      const User = await ready();
      const all = ids(await User.query(where, 100));
      const found: unknown[] = [];

      for await (const batch of User.query(where, limit)) {
        found.push(...ids(batch));

        for (const { id } of batch)
          await User.delete(id);
      }

      expect(found).toEqual(all);
    }
  })

  it.each<[string, any]>(SHAPES)("will resume after a row since deleted, with every row before it, %s", async (_, where) => {
    const User = await ready();
    const all = await User.query(where, 100);

    for (const [index, row] of all.entries()) {
      await User.delete(row.id);

      expect(ids(await User.query(where, 2, row))).toEqual(ids(all).slice(index + 1, index + 3));
      expect(ids(await User.query(where, undefined, row))).toEqual(ids(all).slice(index + 1));
    }
  })

  it("will resume the same in a session and a transaction", async () => {
    const User = await ready();
    const db = User.connection as any;
    const all = ids(await User.query({ nick: asc() }, 100));

    const drain = async () => {
      const found: unknown[] = [];

      for await (const batch of User.query({ nick: asc() }, 2)) {
        found.push(...ids(batch));

        for (const { id } of batch)
          await User.delete(id);
      }

      return found;
    };

    await expect(db.transaction(async () => {
      expect(await drain()).toEqual(all);
      throw new Error("Back.");
    })).rejects.toThrow("Back.");

    await expect(db.session(drain)).resolves.toEqual(all);
  })

  it("will read every row by a column of any type while deleting", async () => {
    const TYPES = {
      text: [() => str(null), "a", "b"],
      uuid: [() => str({ datatype: "uuid" }, null), "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"],
      whole: [() => num(null), 1, 2],
      real: [() => num({ datatype: "double" }, null), 1.5, 2.5],
      decimal: [() => num({ datatype: "decimal", precision: 6, scale: 2 }, null), 1.25, 2.25],
      flag: [() => bool(null), false, true],
      at: [() => date(null), new Date(1000), new Date(2000)],
      day: [() => date({ datatype: "date" }, null), new Date("2020-01-01"), new Date("2020-01-02")]
    } as const;

    for (const [name, [column, low, high]] of Object.entries(TYPES))
      for (const [order, limit] of [[asc, 1], [asc, 2], [desc, 1], [desc, 2]] as const) {
        class Item extends Type {
          static table = `item_${name}`;
          value = column() as any;
        }

        await Memory.new([Item]);

        for (const value of [null, high, null, low])
          await Item.insert({ value } as any);

        const all = ids(await Item.query({ value: order() } as any, 100));
        const found: unknown[] = [];

        for await (const batch of Item.query({ value: order() } as any, limit)) {
          found.push(...ids(batch));

          for (const { id } of batch)
            await Item.delete(id);
        }

        expect(found).toEqual(all);
        expect(found).toHaveLength(4);
      }
  })

  it.each([["ascending", asc], ["descending", desc]])("will place an insert among missing values as a read does, %s", async (_, order) => {
    const User = await ready();
    const where = { nick: order() };
    const list = await User.where(where, 100);

    for (const nick of [null, "aa", null, "z", "0"]) {
      await list.insert({ nick } as any);

      expect(ids([...list])).toEqual(ids(await User.query(where, 100)));
    }
  })

  it.each([["ascending", asc], ["descending", desc]])("will read every row on a page, %s", async (_, order) => {
    const User = await ready();

    class Local extends Type {
      static table = "user";
      nick = str(null);
      rank = num(null);
    }

    const db = await Memory.new({ Local: class Local extends Type {
      static read = () => true as const;
      static write = () => true as const;
      nick = str(null);
      rank = num(null);
    } });

    for (const { nick, rank } of await User.query({ id: asc() }))
      await db.insert("local", { nick: nick ?? null, rank: rank ?? null });

    const serve = Remote.handle(db);

    await Remote.new({ Local }, async request => JSON.parse(JSON.stringify(await serve(JSON.parse(JSON.stringify(request))) ?? null)));

    const found: unknown[] = [];

    for await (const batch of Local.query({ nick: order() }, 2))
      found.push(...ids(batch));

    expect(found).toEqual(ids(await Local.query({ nick: order() }, 100)));
    expect(found).toHaveLength(6);

    const drained: unknown[] = [];

    for await (const batch of Local.query({ nick: order() }, 3)) {
      drained.push(...ids(batch));

      for (const { id } of batch)
        await Local.delete(id);
    }

    expect(drained).toEqual(found);
  })

  describe("through a Remote", () => {
    async function remote(nicks: (string | null)[]){
      class Local extends Type {
        nick = str(null);
      }

      const db = await Memory.new({ Local: class Local extends Type {
        static read = () => true as const;
        static write = () => true as const;
        nick = str(null);
      } });

      for (const nick of nicks)
        await db.insert("local", { nick });

      const serve = Remote.handle(db);
      const send = vi.fn(async (request: any) => JSON.parse(JSON.stringify(await serve(JSON.parse(JSON.stringify(request))) ?? null)));
      const connection = await Remote.new({ Local }, send);

      return { Local, send, connection };
    }

    it.each([
      ["missing", null, 2, 6],
      ["missing", null, 4, 4],
      ["given", "x", 2, 7],
      ["given", "x", 4, 5]
    ])("will not repeat a lookup on every page of a loop where each value is %s", async (_, nick, limit, requests) => {
      const { Local, send } = await remote(Array(6).fill(nick));
      const found: unknown[] = [];

      for await (const batch of Local.query({ nick: asc() }, limit))
        found.push(...ids(batch));

      expect(found).toEqual([1, 2, 3, 4, 5, 6]);
      expect(send).toHaveBeenCalledTimes(requests);
    })

    it.each([["ascending", asc], ["descending", desc]])("will look up a place in a list only among missing and given values, %s", async (_, order) => {
      const { Local, send } = await remote([null, null]);
      const where = { nick: order() };
      const list = await Local.where(where, 100);
      const spent: number[] = [];

      for (const nick of [null, "b", null, "c"]) {
        const item = await Local.new({ nick } as any);

        send.mockClear();
        await list.insert(item);
        spent.push(send.mock.calls.length);

        expect(ids([...list])).toEqual(ids(await Local.query(where, 100)));
      }

      expect(spent).toEqual([0, 1, 0, 0]);
    })
  })

  it("will order by a key's own columns as given, limited or not", async () => {
    class Pair extends Type {
      id = key(() => [this.a, this.b]);
      a = num();
      b = num();
    }

    await Memory.new([Pair]);

    for (const a of [1, 2])
      for (const b of [1, 2])
        await Pair.insert({ a, b });

    const pairs = async (where: any, limit?: number) => (await Pair.query(where, limit)).map(({ a, b }) => `${a}${b}`);

    for (const limit of [undefined, 4]) {
      await expect(pairs({ a: asc(), b: desc() }, limit)).resolves.toEqual(["12", "11", "22", "21"]);
      await expect(pairs({ b: desc(), a: asc() }, limit)).resolves.toEqual(["12", "22", "11", "21"]);
      await expect(pairs({ b: desc(), id: asc() }, limit)).resolves.toEqual(["12", "22", "11", "21"]);
      await expect(pairs({ id: desc(), a: asc() }, limit)).resolves.toEqual(["22", "21", "12", "11"]);
    }

    await expect(pairs({ a: asc(), b: desc() }, 2)).resolves.toEqual(["12", "11"]);
  })
})

describe("paging without in-memory rows", () => {
  class Plain extends Memory {}

  Object.defineProperty(Plain.prototype, "prepare", { value: undefined });

  class Refusing extends Memory {
    prepare(): never {
      throw new Error("No in-memory rows.");
    }
  }

  class Ignoring extends Memory {
    prepare(){
      return { all: async () => [], run: async () => 0 };
    }
  }

  async function ready(Driver: typeof Memory, nicks: (string | null)[]){
    class User extends Type {
      nick = str(null);
      rank = num(null);
    }

    const db = Driver.new([User]);
    const select = vi.fn(db.select.bind(db));

    Object.assign(db, { select });

    for (const nick of nicks)
      await User.insert({ nick, rank: 1 });

    return { User, select };
  }

  const names = (rows: { nick?: string }[]) => rows.map(({ nick }) => nick || null);
  const message = "User.query() can't tell whether rows without nick come first or last here - read without a limit, or order by another column.";

  it.each<[string, typeof Memory, any, (string | null)[]]>([
    ["with no prepare, ascending", Plain, asc, [null, null, "x", "y"]],
    ["with no prepare, descending", Plain, desc, ["y", "x", null, null]],
    ["whose prepare ignores them, ascending", Ignoring, asc, [null, null, "x", "y"]],
    ["whose prepare throws, ascending", Refusing, asc, [null, null, "x", "y"]],
    ["whose prepare throws, descending", Refusing, desc, ["y", "x", null, null]]
  ])("will read every row while deleting, on a driver %s", async (_, Driver, order, all) => {
    const { User } = await ready(Driver, [null, "x", null, "y"]);
    const found: unknown[] = [];

    for await (const batch of User.query({ nick: order() }, 2)) {
      found.push(...names(batch));

      for (const { id } of batch)
        await User.delete(id);
    }

    expect(found).toEqual(all);
  })

  it("will learn once for every read of the connection", async () => {
    const { User, select } = await ready(Plain, [null, "x", null, "y"]);
    const count = async () => {
      select.mockClear();

      for await (const _ of User.query({ nick: asc() }, 3));

      return select.mock.calls.length;
    };

    const first = await count();

    await expect(count()).resolves.toBe(first - 1);
  })

  it("will throw rather than guess when no row can tell", async () => {
    const { User } = await ready(Plain, [null, "x"]);
    const [missing, given] = await User.query({ nick: asc() });

    await User.delete(1);
    await expect(User.query({ nick: asc() }, 2, missing)).rejects.toThrow(message);
    await expect(User.query({ nick: asc() }, 2, { ...given, nick: "z" })).resolves.toEqual([]);

    await User.insert({ nick: null });
    await User.delete(2);
    await expect(User.query({ nick: desc() }, 2, given)).rejects.toThrow(message);
    await expect(User.query({ nick: desc() }, 2, { ...missing, id: 0 })).resolves.toEqual([]);
  })

  it("will learn again for a class bound to another connection", async () => {
    class Last extends Plain {
      async select(name: string, where: Type.Constraint[], limit?: number, offset = 0){
        const rows = await super.select(name, where);

        if (where.some(([key, op]) => key == "nick" && op == "asc"))
          rows.sort((a, b) => Number(a.nick == null) - Number(b.nick == null));

        return rows.slice(offset, limit ? offset + limit : undefined);
      }
    }

    class User extends Type {
      nick = str(null);
    }

    for (const [Driver, all] of [[Last, ["x", "y", null, null]], [Memory, [null, null, "x", "y"]]] as const) {
      const db = await Driver.new([User]);

      for (const nick of [null, "x", null, "y"])
        await User.insert({ nick });

      const found: unknown[] = [];

      for await (const batch of User.query({ nick: asc() }, 2))
        found.push(...names(batch));

      expect(found).toEqual(all);
      await db.close();
    }
  })

  it("will leave out rows sorted before the one resumed after", async () => {
    const { User } = await ready(Plain, [null, "x", "y"]);

    await expect(User.query({ nick: asc() }, 5, { id: 2, nick: "x" } as any).then(names)).resolves.toEqual(["y"]);
  })

  it("will throw if a row to compare is gone", async () => {
    const { User, select } = await ready(Plain, [null, "x", "y"]);
    const read = select.getMockImplementation()!;

    select.mockImplementation(async (...args) => {
      const rows = await read(...args);
      return args[1].some(([, op]) => op == "IN") ? rows.slice(1) : rows;
    });

    await expect(User.query({ nick: asc() }, 5, { id: 2, nick: "x" } as any)).rejects.toThrow(message);
  })

  it("will tell apart classes sorted differently behind one connection", async () => {
    class Mixed extends Plain {
      async select(name: string, where: Type.Constraint[], limit?: number, offset = 0){
        const rows = await super.select(name, where);

        if (name == "last" && where.some(([key, op]) => key == "nick" && op == "asc"))
          rows.sort((a, b) => Number(a.nick == null) - Number(b.nick == null));

        return rows.slice(offset, limit ? offset + limit : undefined);
      }
    }

    class First extends Type {
      nick = str(null);
    }

    class Last extends Type {
      nick = str(null);
    }

    Mixed.new([First, Last]);

    for (const [Class, all] of [[First, [null, null, "x", "y"]], [Last, ["x", "y", null, null]]] as const) {
      for (const nick of [null, "x", null, "y"])
        await Class.insert({ nick });

      const found: unknown[] = [];

      for await (const batch of Class.query({ nick: asc() }, 2)) {
        found.push(...names(batch));

        for (const { id } of batch)
          await Class.delete(id);
      }

      expect(found).toEqual(all);
    }
  })

  it("will not fail an insert when the lookup does", async () => {
    const { User, select } = await ready(Plain, ["x"]);
    const list = await User.where({ nick: asc() }, 10);

    select.mockRejectedValue(new Error("Offline."));

    await expect(list.insert({ rank: 1 })).resolves.toMatchObject({ rank: 1 });
    expect(names([...list])).toEqual(["x", null]);
  })

  it("will not guess by rows with a composite key", async () => {
    class Pair extends Type {
      id = key(() => [this.a, this.b]);
      a = num();
      b = num();
      nick = str(null);
    }

    Plain.new([Pair]);

    await Pair.insert({ a: 1, b: 1, nick: "x" });
    await Pair.insert({ a: 1, b: 2, nick: null });

    const list = await Pair.where({ nick: desc() }, 10);

    await list.insert({ a: 1, b: 3, nick: null });

    expect(list.map(({ nick }) => nick || null)).toEqual(["x", null, null]);
  })
})

describe("filter by a relation's fields", () => {
  async function ready(){
    class User extends Type {
      name = str();
      nick = str(null);
    }

    class Post extends Type {
      title = str();
      author = one(User);
    }

    Memory.new([User, Post]);

    await User.insert({ name: "Ann" });
    await User.insert({ name: "Bob" });

    for (const [title, author] of [["a", 1], ["b", 2], ["c", 2]] as const)
      await Post.insert({ title, author });

    return { Post };
  }

  it.each<[string, any]>([
    ["undefined", { name: undefined }],
    ["an undefined id", { id: undefined }],
    ["a skipped operator", { name: equal(undefined) }],
    ["an empty object", {}],
    ["only an order", { name: asc() }],
    ["only an inherited property", Object.create({ name: "Ann" })],
    ["an operator", notEqual({ name: undefined })],
    ["a list", isIn([1, { name: undefined }])]
  ])("will throw when it matches by nothing, given %s", async (_, author) => {
    const { Post } = await ready();
    const where = { title: isIn(["a", "b", "c"]), author };
    const message = "Relation User for author needs an id, an entity or a value to match by.";

    await expect(Post.query(where)).rejects.toThrow(message);
    await expect(Post.where(where)).rejects.toThrow(message);
    await expect(Post.one(where)).rejects.toThrow(message);
    await expect(Post.count(where)).rejects.toThrow(message);
    await expect(Post.update(where, { title: "z" })).rejects.toThrow(message);
    await expect(Post.delete(where)).rejects.toThrow(message);
    await expect(Post.count({ title: "z" })).resolves.toBe(0);
    await expect(Post.count()).resolves.toBe(3);
  })

  it("will match by the values given beside an undefined one", async () => {
    const { Post } = await ready();
    const where = { author: { name: "Ann", nick: undefined } };

    await expect(Post.query(where)).resolves.toMatchObject([{ title: "a" }]);
    await expect(Post.query({ author: { nick: undefined, name: "Bob" } })).resolves.toHaveLength(2);
    await expect(Post.count(where)).resolves.toBe(1);
    await expect(Post.delete(where)).resolves.toBe(1);
  })

  it("will fill a list's insert only by what it matches", async () => {
    const { Post } = await ready();
    const list = Post.where(Object.create({ title: "a" }));

    await expect(list.query()).resolves.toHaveLength(3);
    await expect(list.query({ author: 2 })).resolves.toHaveLength(2);
    await expect(list.insert({ title: "d", author: 1 })).resolves.toMatchObject({ title: "d" });
  })

  it("will not write by a filter of only undefined values", async () => {
    const { Post } = await ready();

    for (const where of [{ title: undefined }, { title: equal(undefined), id: undefined }, { author: undefined }, {}, Object.create({ title: "a" })]) {
      const message = "Post needs a condition to write by query.";

      await expect(Post.update(where, { title: "z" })).rejects.toThrow(message);
      await expect(Post.delete(where)).rejects.toThrow(message);
    }

    await expect(Post.query({ id: asc() })).resolves.toMatchObject([{ title: "a" }, { title: "b" }, { title: "c" }]);
    await expect(Post.delete({ title: "b" })).resolves.toBe(1);
  })
})

describe("lazy", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User, lazy);
  }

  async function seed(){
    await Table.connection.insert("user", { name: "Gabe" });
    await Table.connection.insert("post", { title: "Hello World", user_id: 1 });
  }

  const ready = seed();

  it("will suspend until loaded", async () => {
    await ready;
    const post = await Post.get(1);
    const get = spy(Table.connection, "select");

    expect(get).not.toHaveBeenCalled();

    const pending = caught(() => post.user);

    expect(pending).toBeInstanceOf(Promise);
    expect(pending).toMatchObject({
      name: "Suspense",
      message: `${post}.user is not yet available.`
    });

    expect(() => post.user).toThrow(expect.any(Promise));

    const user = await pending;

    expect(get).toHaveBeenCalledTimes(1);

    expect(user).toBeInstanceOf(User);
    expect(post.user).toBe(user);
    expect(post.user.name).toBe("Gabe");

    get.mockRestore();
  })

  it("will notify observers when loaded", async () => {
    await ready;
    const post = await Post.get(1);
    const effect = vi.fn((state: Post) => {
      return void state.user.name;
    });

    User.loaded.clear();
    await post.set({ user: 1 });
    post.get(effect);

    expect(effect).toHaveBeenCalledTimes(1);

    await expect.poll(() => effect.mock.calls.length).toBe(2);
    expect(post.user.name).toBe("Gabe");
  })

  it("will resolve async effect when loaded", async () => {
    await ready;
    const post = await Post.get(1);

    const get = spy(Table.connection, "select");

    User.loaded.clear();
    await post.set({ user: 1 });

    const user = await post.get(async ($) => $.user);

    expect(get).toHaveBeenCalledTimes(1);
    expect(user).toBeInstanceOf(User);
    expect(user.is).toBe(post.user);
    expect(user.name).toBe("Gabe");

    get.mockRestore();
  })

  it("will resolve from identity map", async () => {
    await ready;
    const user = await User.get(1);

    Post.loaded.clear();

    const post = await Post.get(1);

    expect(post.user).toBe(user);
  })

  it("will be undefined if row is missing", async () => {
    await ready;
    const post = await Post.new({ title: "Orphan", user: 1 });

    await post.set({ user: 9 });

    await caught(() => post.user);

    expect(post.user).toBeUndefined();
  })

  it("will discard load superseded by assignment", async () => {
    await ready;
    const post = await Post.new({ title: "Draft", user: 1 });

    User.loaded.clear();

    const other = await User.new({ name: "Other" });
    const { connection } = Table;
    const select = connection.select.bind(connection);
    const held = spy(connection, "select");
    let release!: () => void;

    held.mockImplementationOnce(async (...args) => {
      await new Promise<void>(res => release = res);
      return select(...args);
    });

    await post.set({ user: 1 });

    const pending = caught(() => post.user);

    await post.set({ user: other });
    release();

    await expect(pending).resolves.toBe(other);
    await new Promise(res => setTimeout(res));

    expect(post.user).toBe(other);

    held.mockRestore();
  })

  it("will throw on read if load fails", async () => {
    const db = Memory.new();

    class User extends Type {
      static connection = Object.assign(Memory.new(), { select: () => Promise.reject(new Error("offline")) });
      static table = "user";
      name = str();
    }

    class Post extends Type {
      static connection = db;
      static table = "post";
      user = one(User, lazy);
    }

    await db.insert("post", { user_id: 9 });

    const post = await Post.get(1);

    await caught(() => post.user);

    expect(() => post.user).toThrow(`Failed to load relation ${User.name} for user: offline`);

    await post.set({ user: 9 });

    const pending = caught(() => post.user);

    expect(pending).toBeInstanceOf(Promise);

    await caught(() => post.user);
    await new Promise(res => setTimeout(res));

    expect(() => post.user).toThrow(`Failed to load relation ${User.name} for user: offline`);

    const user = await User.new({ name: "Bob" });

    await post.set({ user });

    expect(post.user).toBe(user);
  })

  it("will reject pending read if destroyed", async () => {
    await ready;
    const user = await Table.connection.insert("user", { name: "Ann" }, true);
    const row = await Table.connection.insert("post", { title: "Gone", user_id: user!.id }, true);
    const post = await Post.get(row!.id as number);
    const pending = caught(() => post.user);

    post.set(null);

    await expect(pending).rejects.toThrow(`${post} is destroyed.`);
    expect(post.user).toBeUndefined();
  })
})

describe("references", () => {
  class Table extends connect() {}

  class User extends Table {
    static table = "user";
    name = str();
  }

  class Post extends Table {
    static table = "post";
    title = str();
    user = one(User);
  }

  const ready = (async () => {
    await Table.connection.insert("user", { name: "Gabe" });
    await Table.connection.insert("post", { title: "First", user_id: 1 });
    await Table.connection.insert("post", { title: "Second", user_id: 1 });
  })();

  it("will share one instance between parents", async () => {
    await ready;
    const [first, second] = await Promise.all([Post.get(1), Post.get(2)]);

    expect(first.user).toBeInstanceOf(User);
    expect(first.user).toBe(second.user);
  })

  it("will not destroy related entity with parent", async () => {
    await ready;
    const user = await User.get(1);
    const first = await Post.new({ title: "Third", user });
    const second = await Post.new({ title: "Fourth", user });
    const destroyed = vi.fn();

    user.set(null, destroyed);
    first.set(null);

    expect(destroyed).not.toHaveBeenCalled();
    expect(second.user).toBe(user);

    await expect(user.set({ name: "Bob" })).resolves.toEqual(["name"]);
  })

  it("will not join parent context", async () => {
    await ready;
    const user = await User.get(1);
    const post = await Post.new({ title: "Fifth", user });
    const context = new Context({ post });

    await post.set({ user });

    expect(post.user).toBe(user);
    expect(context.get(User, false)).toBeUndefined();
    expect(Context.get(user)).toBe(Context.root);

    context.pop();
  })

  it("will not dispatch for same relation", async () => {
    await ready;
    const post = await Post.get(1);
    const user = post.user;

    await expect(post.set({ user })).resolves.toEqual([]);
  })

  it("will dispatch when relation changes", async () => {
    await ready;
    const post = await Post.get(1);
    const other = await User.new({ name: "Other" });

    await expect(post.set({ user: other })).resolves.toEqual(["user"]);
  })

  it("will update relation in place", async () => {
    await ready;
    const post = await Post.get(2);

    await post.set({ user: { name: "Carol" } });

    expect(post.user).toBeInstanceOf(User);
    expect(post.user.name).toBe("Carol");
  })
})

describe("config", () => {
  it("will name the column after the property", () => {
    class User extends connect() {}

    class Post extends connect() {
      author = one(User);
      editor = one(User, null);
    }

    expect([Post.fields.get("author")!.column, Post.fields.get("editor")!.column]).toEqual(["author_id", "editor_id"]);
  })

  it("will throw if two fields use one column", () => {
    class User extends connect() {}

    class Post extends connect() {
      author = one(User);
      writer = one(User, { column: "author_id" });
    }

    expect(() => Post.fields).toThrow("Post.author and Post.writer both use column author_id.");
  })

  it("will record referential actions", () => {
    class User extends connect() {}

    class Post extends connect() {
      user = one(User, { onDelete: "cascade", onUpdate: "restrict", column: "author" });
    }

    expect(Post.fields.get("user")).toMatchObject({
      column: "author",
      onDelete: "cascade",
      onUpdate: "restrict",
      nullable: false
    });
  })

  it("will apply lazy after defaults", () => {
    class User extends connect() {}

    class Post extends connect() {
      user = one(User, lazy);
    }

    expect(Post.fields.get("user")).toMatchObject({ lazy: true });
  })
})
