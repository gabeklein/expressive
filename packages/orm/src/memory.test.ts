import { AsyncResource } from 'node:async_hooks';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RETIRE } from './Connection';
import { bool, date, json, key, num, str } from './fields';
import { Memory, memory } from './memory';
import { one } from './one';
import { Builder } from './query/Builder';
import { Query } from './query/Query';
import { now } from './query/Value';
import { Type } from './Type';
import { asc, greaterThan } from './where';

describe("Memory", () => {
  it("will refuse a bigint JavaScript can't hold", async () => {
    class Big extends Type {
      n = num({ datatype: "bigint" });
    }

    await Memory.new([Big]);
    const reason = "out of range for bigint.";
    const { id } = await Big.insert({ n: Number.MAX_SAFE_INTEGER });

    await expect(Big.insert({ n: 2 ** 60 })).rejects.toThrow(reason);
    await expect(Big.update(id, { n: 2 ** 60 })).rejects.toThrow(reason);
    expect(() => Query(where => { where(where(Big)).update({ n: 2 ** 60 }) })).toThrow(reason);
    await expect(Big.query({ n: greaterThan(2 ** 60) })).rejects.toThrow(reason);
    expect(await Big.query()).toEqual([{ id, n: Number.MAX_SAFE_INTEGER }]);
  })

  it("will bind types", async () => {
    class User extends Type {
      name = str();
    }

    const db = Memory.new([User]);
    const user = await User.new({ name: "A" });

    expect(User.connection).toBe(db);
    await expect(db.select("user", [])).resolves.toEqual([{ id: user.id, name: "A" }]);

    await db.close();
  })

  it("will create from deprecated memory()", async () => {
    const db = memory();

    expect(db).toBeInstanceOf(Memory);
  })
})

describe("clear", () => {
  it("will delete rows and restart ids", async () => {
    const db = Memory.new();

    await db.insert("user", { name: "A" });
    await db.insert("post", { title: "B" });
    await db.clear();

    await expect(db.select("user", [])).resolves.toEqual([]);
    await expect(db.select("post", [])).resolves.toEqual([]);
    await expect(db.insert("user", { name: "C" }, true)).resolves.toEqual({ id: 1, name: "C" });
  })

  it("will destroy loaded entities", async () => {
    class User extends Type {
      name = str();
    }

    const db = Memory.new([User]);
    const user = await User.new({ name: "A" });

    await db.clear();
    await vi.waitFor(() => expect(user.get(null)).toBe(true));

    await db.close();
  })

  it("will notify each delete", async () => {
    const db = Memory.new();
    const changes: unknown[] = [];

    await db.insert("user", { name: "A" });
    await db.insert("user", { name: "B" });

    db.subscribe(change => changes.push(change));
    await db.clear();

    expect(changes).toEqual([
      { table: "user", op: "delete", id: 1 },
      { table: "user", op: "delete", id: 2 }
    ]);
  })

  it("will restore on rollback", async () => {
    const db = Memory.new();

    await db.insert("user", { name: "A" });

    await expect(db.transaction(async () => {
      await db.clear();
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }]);
    await expect(db.insert("user", {}, true)).resolves.toEqual({ id: 2 });
  })
})

describe("insert", () => {
  it("will assign incrementing ids", async () => {
    const db = Memory.new();

    await expect(db.insert("user", { name: "A" }, true)).resolves.toEqual({ id: 1, name: "A" });
    await expect(db.insert("user", { name: "B" }, true)).resolves.toEqual({ id: 2, name: "B" });
  })

  it("will throw if the id is taken", async () => {
    class Pair extends Type {
      id = key(() => [this.a, this.b]);
      a = num();
      b = str();
    }

    const db = Memory.new({ Pair });

    await db.insert("user", { name: "A" });
    await db.insert("pair", { a: 1, b: "x" });

    await expect(db.insert("user", { id: 1, name: "B" })).rejects.toThrow("user already has a row with id 1.");
    await expect(db.insert("pair", { a: 1, b: "x" })).rejects.toThrow('pair already has a row with id [1,"x"].');

    await db.update("user", 1, { name: "C" });
    await expect(db.insert("user", { id: 1 })).rejects.toThrow("user already has a row with id 1.");

    await db.update("user", 1, { id: 5 });
    await db.insert("user", { id: 1, name: "D" });
    await db.insert("user", { id: 9 }, false, { on: ["id"], update: ["name"] });
    await db.insert("user", { id: 7, name: "D" }, false, { on: ["name"], update: ["id"] });
    await db.insert("user", { id: 1 });
    await db.remove("user", 5);
    await db.insert("user", { id: 5 });

    await expect(db.select("user", [])).resolves.toHaveLength(4);
  })

  it("will not return row unless asked", async () => {
    const db = Memory.new();

    await expect(db.insert("user", { name: "A" })).resolves.toBeUndefined();
    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }]);
  })

  it("will continue after explicit id", async () => {
    const db = Memory.new();

    await db.insert("user", { id: 5 });
    await db.insert("user", { id: 2 });

    await expect(db.insert("user", {}, true)).resolves.toEqual({ id: 6 });
  })

  it("will not share rows", async () => {
    const db = Memory.new();
    const row = (await db.insert("user", { name: "A" }, true))!;

    row.name = "B";

    const [got] = await db.select("user", []);

    got.name = "C";

    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }]);
  })
})

describe("select", () => {
  const db = Memory.new();
  const ready = (async () => {
    for (const [name, age] of [["Gabe", 30], ["Alice", 25], ["Bob", null], ["alex", 25]] as const)
      await db.insert("user", { name, age });
  })();

  async function ids(...constraints: [string, string, any?][]){
    await ready;
    const rows = await db.select("user", constraints);
    return rows.map(row => row.id);
  }

  it("will return empty for unknown table", async () => {
    await expect(db.select("nope", [])).resolves.toEqual([]);
  })

  it.each([
    ["=", 25, [2, 4]],
    ["!=", 25, [1]],
    [">", 25, [1]],
    ["<", 30, [2, 4]],
    [">=", 25, [1, 2, 4]],
    ["<=", 25, [2, 4]],
    ["IN", [30, null], [1]],
    ["NOT IN", [30], [2, 4]],
    ["IS NULL", undefined, [3]],
    ["IS NOT NULL", undefined, [1, 2, 4]]
  ])("will match %s", async (op, value, expected) => {
    await expect(ids(["age", op, value])).resolves.toEqual(expected);
  })

  it("will match LIKE", async () => {
    await expect(ids(["name", "LIKE", "A%"])).resolves.toEqual([2]);
    await expect(ids(["name", "LIKE", "_ob"])).resolves.toEqual([3]);
    await expect(ids(["name", "LIKE", "%.%"])).resolves.toEqual([]);
  })

  it("will combine constraints", async () => {
    await expect(ids(["age", "=", 25], ["name", "LIKE", "a%"])).resolves.toEqual([4]);
  })

  it("will sort", async () => {
    await expect(ids(["id", "desc"])).resolves.toEqual([4, 3, 2, 1]);
    await expect(ids(["name", "asc"])).resolves.toEqual([2, 3, 1, 4]);
  })

  it("will sort by many fields", async () => {
    await expect(ids(["age", "IS NOT NULL"], ["age", "asc"], ["id", "desc"])).resolves.toEqual([4, 2, 1]);
  })

  it("will sort null last ascending, first descending", async () => {
    await expect(ids(["age", "asc"], ["id", "asc"])).resolves.toEqual([2, 4, 1, 3]);
    await expect(ids(["age", "desc"], ["id", "asc"])).resolves.toEqual([3, 1, 2, 4]);
  })

  it("will keep order of ties", async () => {
    await expect(ids(["age", "=", 25], ["age", "asc"])).resolves.toEqual([2, 4]);
  })

  it("will limit and offset", async () => {
    await ready;

    const page = await db.select("user", [["id", "asc"]], 2, 1);
    const rest = await db.select("user", [["id", "asc"]], undefined, 3);

    expect(page.map(row => row.id)).toEqual([2, 3]);
    expect(rest.map(row => row.id)).toEqual([4]);
  })

  it("will throw on unsupported operator", async () => {
    await expect(ids(["age", "~", 1])).rejects.toThrow("Unsupported operator: ~");
  })
})

describe("update", () => {
  it("will update row by id", async () => {
    const db = Memory.new();

    await db.insert("user", { name: "A" });
    await db.insert("user", { name: "B" });
    await db.update("user", 2, { name: "C" });

    await expect(db.select("user", [])).resolves.toEqual([
      { id: 1, name: "A" },
      { id: 2, name: "C" }
    ]);
  })
})

describe("remove", () => {
  it("will remove row by id", async () => {
    const db = Memory.new();

    await db.insert("user", { name: "A" });
    await db.insert("user", { name: "B" });
    await db.remove("user", 1);

    await expect(db.select("user", [])).resolves.toEqual([{ id: 2, name: "B" }]);
  })
})

describe("prepare", () => {
  class User extends Type {
    static table = "user";
    static connection = Memory.new();
    name = str();
  }

  it("will render intent as its string", () => {
    let builder!: Builder;

    const query = Query(function(where){
      builder = this;
      where(where(User).name).equal("Gabe");
    });

    expect(String(User.connection.prepare!(builder))).toBe(String(builder));
    expect(String(query)).toMatchInlineSnapshot(`
      "from user
      where user.name = "Gabe"
      select count"
    `);
  })

  it("will fill defaults a query insert leaves out", async () => {
    class Post extends Type {
      static connection = Memory.new();
      title = str();
      note = str(null, { fallback: "none" });
      draft = bool({ fallback: false });
      created = date.created();
    }

    await Query(where => {
      where(Post, { title: "a", note: null });
      where(Post, { title: "b", draft: true });
    });

    expect(await Post.query({ id: asc() })).toEqual([
      { id: 1, title: "a", note: undefined, draft: false, created: expect.any(Date) },
      { id: 2, title: "b", note: "none", draft: true, created: expect.any(Date) }
    ]);
  })

  it("will refuse templates", async () => {
    await User.insert({ name: "Gabe" });

    const query = Query((where, fn) => {
      const user = where(User);
      where(user.name).equal(fn(`upper('gabe')`) as any);
    });

    await expect(query).rejects.toThrow("Query templates are not supported by this connection.");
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

  let db: Memory;

  afterEach(() => db.close());

  async function seed(){
    db = Memory.new([Item, Part, Copy]);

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
    expect(await write((where, part) => where(part).delete())).toBe(3);
    expect(await Part.count({})).toBe(0);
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

  let db: Memory;

  afterEach(() => db.close());

  async function seed(){
    db = Memory.new([Team, User, Post, Copy]);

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
    expect(await Post.count({ title: "z" })).toBe(2);
    expect(await write((where, { post }) => where(post).delete())).toBe(2);
    expect((await Post.query({})).map(post => post.id)).toEqual([2]);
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

  let db: Memory;

  afterEach(() => db.close());

  async function seed(){
    db = Memory.new([User, Item, Vote]);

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
})

describe("argument values", () => {
  let db: Memory;

  afterEach(() => db.close());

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
    db = Memory.new([User, Vote]);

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
})

describe("subscribe", () => {
  it("will resolve what set changed when its notification lands first", async () => {
    class Slow extends Memory {
      async update(name: string, id: number, data: {}){
        await super.update(name, id, { ...data, name: "Bob" });
        await new Promise(res => setTimeout(res, 5));
      }
    }

    class User extends Type {
      static connection = Slow.new();
      name = str();
      age = num(null);
      edited = date.updated();

      get label(){
        return [this.name, this.age];
      }
    }

    const user = await User.new({ name: "Gabe", edited: new Date(5) });

    user.get($ => void $.label);

    expect(await user.set({ age: 4 })).toEqual(["age", "edited"]);
    expect(user.name).toBe("Bob");
  })

  class User extends Type {
    static table = "user";
    static connection = Memory.new();
    name = str();
  }

  it("will report writes", async () => {
    const db = Memory.new();
    const changes: unknown[] = [];
    const stop = db.subscribe!(change => changes.push(change));

    await db.insert("user", { name: "A" });
    await db.update("user", 1, { name: "B" });
    await db.update("user", 2, { name: "C" });
    await db.remove("user", 1);

    stop();
    await db.insert("user", { name: "D" });

    expect(changes).toEqual([
      { table: "user", op: "insert", id: 1, row: { id: 1, name: "A" } },
      { table: "user", op: "update", id: 1, row: { name: "B" } },
      { table: "user", op: "delete", id: 1 }
    ]);
  })

  it("will report writes by query", async () => {
    const changes: unknown[] = [];

    User.connection.subscribe!(change => changes.push(change));

    await Query(where => void where(User, { name: "A" }));
    await Query(where => {
      const user = where(User);
      where(user).update({ name: "B" });
    });
    await Query(where => {
      where(where(User)).delete();
    });

    expect(changes).toEqual([
      { table: "user", op: "insert", id: 1, row: { id: 1, name: "A" } },
      { table: "user", op: "update", id: 1, row: { name: "B" } },
      { table: "user", op: "delete", id: 1 }
    ]);
  })
})

describe("transaction", () => {
  it("will take in a query made inside and begun where the runtime lost track", async () => {
    class User extends Type {
      name = str();
    }

    const db = Memory.new([User]);
    const lost = new AsyncResource("lost");

    await db.transaction(async () => {
      await User.insert({ name: "A" });

      const query = User.query();

      await expect(lost.runInAsyncScope(() => query.then())).resolves.toMatchObject([{ name: "A" }]);
    });
  })

  it("will run one at a time across session clients", async () => {
    class User extends Type {
      name = str();
    }

    const db = Memory.new([User]);
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);
    let entered!: () => void;
    const inside = new Promise<void>(resolve => entered = resolve);

    const failed = db.session(() => db.transaction(async () => {
      await User.insert({ name: "A" });
      entered();
      await held;
      throw new Error("nope");
    }), {});

    await inside;

    const committed = db.session(() => db.transaction(() => User.insert({ name: "B" })), {});

    await new Promise(res => setTimeout(res));
    release();

    await expect(failed).rejects.toThrow("nope");
    await committed;

    expect((await User.query()).map(user => user.name)).toEqual(["B"]);

    await db.close();
  })

  it("will count inside a transaction", async () => {
    class User extends Type {
      name = str();
    }

    const db = Memory.new([User]);

    await expect(db.transaction(async () => {
      await User.insert({ name: "A" });
      return User.count();
    })).resolves.toBe(1);
  })

  it("will commit writes and report them after", async () => {
    const db = Memory.new();
    const changes: unknown[] = [];

    db.subscribe!(change => changes.push(change));

    const result = await db.transaction(async () => {
      await db.insert("user", { name: "A" });
      await db.update("user", 1, { name: "B" });

      expect(changes).toEqual([]);

      return "done";
    });

    expect(result).toBe("done");
    expect(changes).toEqual([
      { table: "user", op: "insert", id: 1, row: { id: 1, name: "A" } },
      { table: "user", op: "update", id: 1, row: { name: "B" } }
    ]);
    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "B" }]);
  })

  it("will roll back rows and ids", async () => {
    const db = Memory.new();
    const changes: unknown[] = [];

    class Post extends Type {
      static connection = db;
      title = str();
    }

    await db.insert("user", { name: "A" });
    await db.insert("user", { name: "B" });

    db.subscribe!(change => changes.push(change));

    const failed = db.transaction(async () => {
      await db.insert("user", { name: "C" });
      await db.insert("post", { title: "D" });
      await db.update("user", 1, { name: "changed" });
      await db.remove("user", 2);
      await Query(where => {
        where(where(Post)).delete();
      });

      throw new Error("nope");
    });

    await expect(failed).rejects.toThrow("nope");
    expect(changes).toEqual([]);
    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }, { id: 2, name: "B" }]);
    await expect(db.select("post", [])).resolves.toEqual([]);
    await expect(db.insert("user", { name: "E" }, true)).resolves.toEqual({ id: 3, name: "E" });
  })

  it("will join an outer transaction", async () => {
    const db = Memory.new();

    await expect(db.transaction(async () => {
      await db.insert("user", { name: "outer" });
      await db.transaction(() => db.insert("user", { name: "inner" }));
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await expect(db.select("user", [])).resolves.toEqual([]);
  })

  it("will hold other statements until it ends", async () => {
    const db = Memory.new();
    const order: string[] = [];
    let finish!: () => void;
    const held = new Promise<void>(resolve => finish = resolve);

    const failed = db.transaction(async () => {
      await db.insert("user", { name: "inside" });
      await held;
      order.push("rollback");
      throw new Error("nope");
    });

    await new Promise(resolve => setTimeout(resolve));

    const outside = db.insert("user", { name: "outside" }).then(() => order.push("outside"));

    await new Promise(resolve => setTimeout(resolve));
    finish();

    await expect(failed).rejects.toThrow("nope");
    await outside;

    expect(order).toEqual(["rollback", "outside"]);
    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "outside" }]);
  })

  it("will run transactions one at a time", async () => {
    const db = Memory.new();
    const order: string[] = [];

    const run = (name: string) => db.transaction(async () => {
      order.push(`${name} start`);
      await new Promise(resolve => setTimeout(resolve));
      await db.insert("user", { name });
      order.push(`${name} end`);
    });

    await Promise.all([run("a"), run("b")]);

    expect(order).toEqual(["a start", "a end", "b start", "b end"]);
  })

  it("will restore an entity rolled back", async () => {
    const db = Memory.new();

    class Note extends Type {
      static connection = db;
      text = str();
    }

    const note = await Note.new({ text: "A" });

    await expect(db.transaction(async () => {
      await note.set({ text: "B" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    expect(note.text).toBe("A");
    await expect(db.select("note", [])).resolves.toEqual([{ id: 1, text: "A" }]);
  })
})

function adapter(tables?: Memory.Snapshot) {
  const saved: Memory.Snapshot[] = [];
  const persist: Memory.Adapter = {
    load: () => tables,
    save: vi.fn((changes: Memory.Snapshot) => {
      saved.push(changes);
    })
  };

  return { persist, saved };
}

describe("retire", () => {
  it("will give its rows to the next, and take them from no store", async () => {
    class User extends Type {
      name = str();
    }

    const first = Memory.new([User]);

    await User.insert({ name: "A" });

    const give = first[RETIRE]()!;
    const next = Memory.new([User]);
    const stored = Memory.new([], adapter().persist);

    give(next);
    give(stored);

    await User.insert({ name: "B" });
    await expect(next.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }, { id: 2, name: "B" }]);
    await expect(stored.select("user", [])).resolves.toEqual([]);
  })

  it("will give rows from before a column was declared its fallback", async () => {
    class User extends Type {
      name = str();
    }

    const first = Memory.new([User]);

    await User.insert({ name: "A" });

    const give = first[RETIRE]()!;
    const Next = { User: class extends Type {
      name = str();
      mood = str({ fallback: "calm" });
      since = date({ fallback: now });
      seen = date({ fallback: "NOW" });
      note = str({ optional: true });
    } };

    const next = Memory.new({ User: Next.User });

    give(next);

    const rows = [{ id: 1, name: "A", mood: "calm", since: expect.any(Date), seen: expect.any(Date) }];

    await expect(next.select("user", [])).resolves.toEqual(rows);

    const { persist, saved } = adapter({ user: { rows: [{ id: 1, name: "A" }, { id: 2, name: "B", mood: "glad" }], next: 3 }, "app.log": { rows: [{ id: 1 }], next: 2 } });

    await next.close();

    class Log extends Type {
      static schema = "app";
      level = str({ fallback: "info" });
    }

    Memory.new({ User: Next.User, Log }, persist);
    await expect(Log.query()).resolves.toEqual([{ id: 1, level: "info" }]);
    await vi.waitFor(() => expect(saved.flatMap(Object.keys).sort()).toEqual(["app.log", "user"]));
    await expect(Next.User.query()).resolves.toMatchObject([{ name: "B", mood: "glad" }, { name: "A", mood: "calm" }]);
  })

  it("will give rows their fallbacks as a class joins later, and again after a rollback", async () => {
    const db = Memory.new();

    await db.insert("user", { name: "A" });

    class User extends Type {
      name = str();
      mood = str({ fallback: "calm" });
    }

    await expect(db.transaction(async () => {
      await expect(User.query({ mood: "calm" })).resolves.toHaveLength(1);
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await expect(User.query({ mood: "calm" })).resolves.toHaveLength(1);
  })

  it("will fill by a set which reads the connection, and throw what one throws until it does not", async () => {
    let broken = true;

    class Mood extends Type {
      name = str();
    }

    class User extends Type {
      name = str();
      mood = str({ fallback: "calm", set: async (value: string) => `${value} ${(await Mood.query()).length}` } as {}) as string;
      note = str({ fallback: "none", set: (value: string) => {
        if (broken)
          throw new Error("Not yet.");

        return value;
      } });
    }

    const db = Memory.new();

    await db.insert("user", { name: "A" });
    await expect(User.query()).rejects.toThrow("Not yet.");
    await expect(User.query()).rejects.toThrow("Not yet.");

    broken = false;
    await expect(User.query()).resolves.toEqual([{ id: 1, name: "A", mood: "calm 0", note: "none" }]);
  })

  it("will save before the next loads", async () => {
    class User extends Type {
      name = str();
    }

    let tables: Memory.Snapshot = {};
    const store = {
      load: () => tables,
      save: async (changes: Memory.Snapshot) => {
        await new Promise(resolve => setTimeout(resolve, 5));
        tables = changes;
      }
    };

    const first = Memory.new({ User }, store);

    await User.insert({ name: "A" });
    first[RETIRE]()!;

    Memory.new({ User }, { ...store });
    await expect(User.query()).resolves.toMatchObject([{ name: "A" }]);
  })

  it("will fail a transaction still open and those behind it, and what its function runs on after, on the next connection too", async () => {
    class User extends Type {
      name = str();
    }

    const { persist, saved } = adapter({ user: { rows: [{ id: 1, name: "A" }], next: 2 } });

    for (const source of [undefined, persist]) {
      const db = Memory.new({ User }, source);

      if (!source)
        await db.insert("user", { name: "A" });

      let release!: () => void;
      let late!: Promise<unknown>;

      const open = db.transaction(async () => {
        await db.insert("user", { name: "B" });
        await new Promise<void>(resolve => release = resolve);
        await (late = Promise.all([User.insert({ name: "C" }), db.insert("user", { name: "C" })].map(each => expect(each).rejects.toThrow("replaced by an edit"))));
      });
      const queued = db.transaction(() => db.insert("user", { name: "D" }));
      const behind = db.insert("user", { name: "E" });

      await vi.waitFor(() => release());

      const give = db[RETIRE]()!;
      const next = Memory.new({ User }, source);

      give(next);

      for (const each of [open, queued, behind])
        await expect(each).rejects.toThrow("replaced by an edit");

      await expect(User.query()).resolves.toMatchObject([{ name: "A" }]);
      await vi.waitFor(() => expect(late).toBeDefined());
      await late;

      await User.insert({ name: "F" });
      await next.close();
    }

    expect(saved.at(-1)!.user.rows.map(row => row.name)).toEqual(["A", "F"]);
  })

  it("will save a file through one adapter, whichever connection wrote", async () => {
    class User extends Type {
      name = str();
    }

    class Post extends Type {
      title = str();
    }

    const dir = await mkdtemp(join(tmpdir(), "memory-"));
    const file = join(dir, "db.json");

    let db = Memory.new({ User, Post }, file);

    await User.insert({ name: "A" });

    for (const title of ["1", "2"]) {
      await Post.insert({ title });

      const give = db[RETIRE]()!;

      give(db = Memory.new({ User, Post }, file));
      await User.insert({ name: title });
    }

    await db.close();

    const { user, post } = JSON.parse(await readFile(file, "utf8"));

    expect(user.rows).toHaveLength(3);
    expect(post.rows).toHaveLength(2);
    await rm(dir, { recursive: true });
  })

  it("will load again where the last one failed to", async () => {
    const store = {
      load: vi.fn().mockRejectedValueOnce(new Error("locked")).mockResolvedValue({ user: { rows: [{ id: 1 }], next: 2 } }),
      save: () => {}
    };
    const first = Memory.new([], store);

    await expect(first.select("user", [])).rejects.toThrow("locked");

    const give = first[RETIRE]()!;
    const next = Memory.new([], store);

    give(next);
    await expect(next.select("user", [])).resolves.toEqual([{ id: 1 }]);
  })
})

describe("persist", () => {
  let error: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  })

  afterEach(() => {
    error.mockRestore();
  })

  it("will load tables and continue ids", async () => {
    const { persist } = adapter({ user: { rows: [{ id: 3, name: "A" }], next: 7 } });
    const db = Memory.new([], persist);

    await expect(db.insert("user", { name: "B" }, true)).resolves.toEqual({ id: 7, name: "B" });
    await expect(db.select("user", [])).resolves.toEqual([
      { id: 3, name: "A" },
      { id: 7, name: "B" }
    ]);
  })

  it("will wait for load", async () => {
    let finish!: (tables: Memory.Snapshot) => void;
    const db = Memory.new([], {
      load: () => new Promise(resolve => finish = resolve),
      save: () => {}
    });

    const rows = db.select("user", []);

    finish({ user: { rows: [{ id: 1 }], next: 2 } });

    await expect(rows).resolves.toEqual([{ id: 1 }]);
  })

  it("will save a clear", async () => {
    const { persist, saved } = adapter({ user: { rows: [{ id: 1, name: "A" }], next: 2 } });
    const db = Memory.new([], persist);

    await db.clear();
    await db.close();

    expect(saved).toEqual([{ user: { rows: [], next: 1 } }]);
  })

  it("will start empty", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await expect(db.select("user", [])).resolves.toEqual([]);
    await db.close();

    expect(saved).toEqual([]);
  })

  it("will save writes of a tick together", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await db.insert("user", { name: "A" });
    await db.insert("post", { title: "B" });
    await db.update("user", 1, { name: "C" });
    await db.close();

    expect(saved).toEqual([{
      user: { rows: [{ id: 1, name: "C" }], next: 2 },
      post: { rows: [{ id: 1, title: "B" }], next: 2 }
    }]);
  })

  it("will save every kind of write", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await db.insert("user", { name: "A" });
    await db.insert("user", { name: "B" });
    await db.update("user", 1, { name: "C" });
    await db.remove("user", 2);
    await db.insert("user", { id: 1, name: "D" }, false, { on: ["id"], update: ["name"] });
    await db.close();

    expect(saved).toEqual([{ user: { rows: [{ id: 1, name: "D" }], next: 3 } }]);
  })

  it("will save writes made while saving", async () => {
    let release!: () => void;
    const saved: Memory.Snapshot[] = [];
    const db = Memory.new([], {
      load: () => undefined,
      save: changes => {
        saved.push(changes);

        if (saved.length == 1)
          return new Promise<void>(resolve => release = resolve);
      }
    });

    await db.insert("user", { name: "A" });
    await vi.waitFor(() => expect(release).toBeDefined());
    await db.insert("user", { name: "B" });

    release();
    await db.close();

    expect(saved).toEqual([
      { user: { rows: [{ id: 1, name: "A" }], next: 2 } },
      { user: { rows: [{ id: 1, name: "A" }, { id: 2, name: "B" }], next: 3 } }
    ]);
  })

  it("will not share rows with adapter", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await db.insert("user", { name: "A" });
    await db.close();

    saved[0].user.rows[0].name = "B";

    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "A" }]);
  })

  it("will retry a failed save on close", async () => {
    const save = vi.fn()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValue(undefined);

    const db = Memory.new([], { load: () => undefined, save });

    await db.insert("user", { name: "A" });
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(new Error("disk full")));
    await db.close();

    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ user: { rows: [{ id: 1, name: "A" }], next: 2 } });
  })

  it("will not share loaded rows with adapter", async () => {
    const tables = { user: { rows: [{ id: 1, name: "A" }], next: 2 } };
    const db = Memory.new([], { load: () => tables, save: () => {} });

    await db.update("user", 1, { name: "B" });
    await db.close();

    expect(tables.user.rows).toEqual([{ id: 1, name: "A" }]);
  })

  it("will throw on close if save fails", async () => {
    const db = Memory.new([], {
      load: () => undefined,
      save: () => Promise.reject(new Error("disk full"))
    });

    await db.insert("user", { name: "A" });
    await expect(db.close()).rejects.toThrow("disk full");

    expect(db.get(null)).toBe(true);
  })

  it("will throw if load fails", async () => {
    const db = Memory.new([], {
      load: () => Promise.reject(new Error("corrupt")),
      save: () => {}
    });

    await expect(db.select("user", [])).rejects.toThrow("corrupt");
    await expect(db.transaction(() => {})).rejects.toThrow("corrupt");
  })

  it("will close after a failed load", async () => {
    const save = vi.fn();
    const db = Memory.new([], { load: () => Promise.reject(new Error("corrupt")), save });

    await expect(db.close()).resolves.toBeUndefined();

    expect(db.get(null)).toBe(true);
    expect(save).not.toHaveBeenCalled();
  })

  it("will save writes by query", async () => {
    const { persist, saved } = adapter({ user: { rows: [{ id: 1, name: "A" }], next: 2 } });

    class User extends Type {
      static table = "user";
      name = str();
    }

    Memory.new({ User }, persist);

    await Query(where => {
      const user = where(User);
      where(user).update({ name: "B" });
    });

    await User.connection.close();

    expect(saved).toEqual([{ user: { rows: [{ id: 1, name: "B" }], next: 2 } }]);
  })

  it("will save once per commit", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await db.transaction(async () => {
      await db.insert("user", { name: "A" });
      await new Promise(resolve => setTimeout(resolve, 5));
      await db.insert("user", { name: "B" });
      await new Promise(resolve => setTimeout(resolve, 5));

      expect(saved).toEqual([]);
    });

    await db.close();

    expect(saved).toEqual([{
      user: { rows: [{ id: 1, name: "A" }, { id: 2, name: "B" }], next: 3 }
    }]);
  })

  it("will not save a transaction still open", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);
    let resume!: () => void;

    await db.insert("user", { name: "A" });

    const open = db.transaction(async () => {
      await db.insert("user", { name: "B" });
      await new Promise<void>(resolve => resume = resolve);
    });

    await vi.waitFor(() => expect(resume).toBeDefined());
    await new Promise(resolve => setTimeout(resolve, 5));

    expect(saved).toEqual([]);

    resume();
    await open;
    await db.close();

    expect(saved).toEqual([
      { user: { rows: [{ id: 1, name: "A" }, { id: 2, name: "B" }], next: 3 } }
    ]);
  })

  it("will not save a rolled back state", async () => {
    const { persist, saved } = adapter({ user: { rows: [{ id: 1, name: "A" }], next: 2 } });
    const db = Memory.new([], persist);

    await db.insert("post", { title: "X" });

    await expect(db.transaction(async () => {
      await db.update("user", 1, { name: "B" });
      await db.insert("user", { name: "C" });
      await db.insert("post", { title: "Y" });
      throw new Error("nope");
    })).rejects.toThrow("nope");

    await db.close();

    expect(saved).toEqual([{ post: { rows: [{ id: 1, title: "X" }], next: 2 } }]);
  })

  it("will close after an open transaction ends", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);
    let resume!: () => void;

    const open = db.transaction(async () => {
      await db.insert("user", { name: "A" });
      await new Promise<void>(resolve => resume = resolve);
    });

    await vi.waitFor(() => expect(resume).toBeDefined());

    const closed = db.close();

    await new Promise(resolve => setTimeout(resolve, 5));
    expect(saved).toEqual([]);

    resume();
    await open;
    await closed;

    expect(saved).toEqual([{ user: { rows: [{ id: 1, name: "A" }], next: 2 } }]);
  })

  it("will throw if closed inside its own transaction", async () => {
    const { persist, saved } = adapter();
    const db = Memory.new([], persist);

    await expect(db.transaction(async () => {
      await db.insert("user", { name: "A" });
      await db.close();
    })).rejects.toThrow("Cannot close a connection inside its own transaction.");

    await db.close();

    expect(saved).toEqual([]);
  })
})

describe("naming the tables it saves", () => {
  const refused = "can't name its table in a Memory that saves its rows";
  const { persist } = adapter();

  it("will refuse a list of classes, showing the keyed form, before binding any", () => {
    class Named extends Type { static table = "fixed"; }
    class Note extends Type {}

    expect(() => Memory.new([Named, Note, class extends Type {}], persist)).toThrow(`Note ${refused} - a minified build renames classes, and the next would not find them. Bind it by key: Memory.new({ Named, Note, User }, source), or give it \`static table\`.`);
    expect(() => Memory.new([class extends Type {}], persist)).toThrow(`A class ${refused}`);
    expect(() => Memory.new({ Named, Note }, persist)).not.toThrow();
  });

  it("will take a list of classes with tables of their own, or to save nowhere", () => {
    class Named extends Type { static table = "named_own"; }
    class Kind extends Named {}
    class Plain extends Type {}

    expect(() => Memory.new([Kind], persist)).not.toThrow();
    expect(() => Memory.new([Plain])).not.toThrow();
  });

  it("will refuse a class that joins or is assigned, and take a view of a keyed one", async () => {
    class User extends Type { name = str(); }
    class Shown extends User {}
    class Joined extends Type { name = str(); }

    const db = Memory.new({ User }, persist);
    class Assigned extends Type { static connection = db; name = str(); }

    await expect((async () => Joined.insert({ name: "A" }))()).rejects.toThrow(`Joined ${refused}`);
    await expect((async () => Assigned.query())()).rejects.toThrow(`Assigned ${refused}`);

    class Own extends Type { static table = "own"; name = str(); }

    await expect(Own.query()).resolves.toEqual([]);
    await User.insert({ name: "A" });
    await expect(Shown.query()).resolves.toMatchObject([{ name: "A" }]);
  });
});
