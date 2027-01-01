import { describe, expect, it } from 'vitest';

import { internal, key, num, str } from '../fields';
import { Memory } from '../memory';
import { one } from '../one';
import { Type } from '../Type';
import { isIn, notNull } from '../where';

const AT = { address: "/api/x" };

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

type Any = any;

function world(){
  class Author extends Ruled {
    name = str();
    org = num(null);
    hash = str(null, internal);
  }

  class Post extends Ruled {
    author = one(Author);
    editor = one(Author, null);
    ghost = one(Author, null, internal);
    title = str();
    tag = str(null);
    views = num({ fallback: 0 });
    note = str(null, internal);
  }

  const db = Memory.new({ Author, Post });
  const ask = (tree: Any, args: Any = []) => (Post as Any)["server"](AT)({
    v: 1,
    op: "query",
    args,
    tree: tree && typeof tree == "object" && !Array.isArray(tree) ? { tables: [{ type: "Post" }], where: [], order: [], ...tree } : tree
  }) as Promise<Any>;

  return { db, ask, Author, Post };
}

async function seeded(){
  const made = world();
  const { db, Author, Post } = made;

  Author.read = () => true;
  Post.read = () => true;

  await db.insert("author", { name: "Ann", org: 1, hash: "a" });
  await db.insert("author", { name: "Ben", hash: "b" });
  await db.insert("post", { author_id: 1, editor_id: 2, ghost_id: 1, title: "One", views: 5, note: "x", tag: "t" });
  await db.insert("post", { author_id: 2, title: "Two", views: 9, note: "y" });

  return made;
}

const title = { o: { f: [0, "title"] } };

describe("query", () => {
  it("will not read a write-only property a caller names, or send it in a table selected whole", async () => {
    class Org extends Ruled {
      title = str();
    }

    class User extends Ruled {
      name = str();
      pin = str({ read: false });
      boss = one(Org, null, { read: false });
    }

    Memory.new({ Org, User });
    User.read = () => true;
    Org.read = () => true;

    await User.insert({ name: "Ann", pin: "1234" });

    const ask = (tree: Any) => User["server"](AT)({ v: 1, op: "query", args: [], tree: { tables: [{ type: "User" }], where: [], order: [], ...tree } });
    const denied = { error: { code: "denied", message: "User.pin can't be read." } };

    await expect(ask({ returns: { o: { f: [0, "pin"] } } })).resolves.toEqual(denied);
    await expect(ask({ where: [{ l: [0, "pin"], o: "=", r: { v: "1234" } }] })).resolves.toEqual(denied);
    await expect(ask({ order: [[[0, "pin"], "asc"]], returns: { o: { f: [0, "id"] } } })).resolves.toEqual(denied);
    await expect(ask({ tables: [{ type: "User" }, { from: [0, "boss"] }] })).resolves.toEqual({ error: { code: "denied", message: "User.boss can't be read." } });
    await expect(ask({ returns: { t: 0 } })).resolves.toEqual({ data: [{ id: 1, name: "Ann" }] });
    expect((await User["server"](AT)({ v: 1, op: "schema" }) as Any).data.related).toEqual({});
  })

  it("will run a tree, each value bound", async () => {
    const { ask } = await seeded();

    await expect(ask({ returns: title, order: [[[0, "id"], "desc"]] })).resolves.toEqual({ data: ["Two", "One"] });
    await expect(ask({})).resolves.toEqual({ data: 2 });
    await expect(ask({ limit: 1 })).resolves.toEqual({ error: { code: "invalid", message: "A count takes no limit or offset." } });
    await expect(ask({ offset: 1 })).resolves.toMatchObject({ error: { code: "invalid" } });
    await expect(ask({ where: [{ l: [0, "views"], o: "IN", r: Array(1000).fill({ v: 1 }) }] })).resolves.toEqual({ data: expect.any(Number) });
    await expect(ask({ where: [{ l: [0, "title"], o: "=", r: { p: 0 } }], returns: title }, ["Two"])).resolves.toEqual({ data: ["Two"] });
    await expect(ask({ where: [{ l: [0, "title"], o: "=", r: { v: "x' OR '1'='1" } }], returns: title })).resolves.toEqual({ data: [] });

    await expect(ask({
      tables: [{ type: "Post" }, { from: [0, "editor"] }, { type: "Author" }],
      where: [{ l: [2, "id"], o: "=", r: { f: [0, "id"] } }],
      order: [[[0, "id"], "asc"]],
      returns: { m: [["a.title", { f: [0, "title"] }], ["a.n", { x: ["+", { f: [0, "views"] }, { v: 1 }] }], ["one", { v: 1 }]], n: [["a.editor", 1], ["other", 2], ["post", 0]] }
    })).resolves.toEqual({
      data: [
        { a: { title: "One", n: 6, editor: { id: 2, name: "Ben" } }, one: 1, other: { id: 1, name: "Ann", org: 1 }, post: { id: 1, author: 1, editor: 2, title: "One", tag: "t", views: 5 } },
        { a: { title: "Two", n: 10 }, one: 1, other: { id: 2, name: "Ben" }, post: { id: 2, author: 2, title: "Two", views: 9 } }
      ]
    });
  })

  it("will refuse a malformed tree", async () => {
    const { ask } = await seeded();
    const deep = (levels: number): Any => levels ? { g: [deep(levels - 1)] } : { l: [0, "id"], o: "=", r: { v: 1 } };
    const where = (r: Any, o = "=", l: Any = [0, "views"]) => ({ where: [{ l, o, r }] });
    const returns = (m: Any, n: Any = []) => ({ returns: { m, n } });

    const bad: [Any, Any?][] = [
      [null],
      [[]],
      [{}, "args"],
      [{ tables: [] }],
      [{ tables: "Post" }],
      [{ tables: Array(9).fill({ type: "Post" }) }],
      [{ tables: [{ type: "Post" }, null] }],
      [{ tables: [{ type: "Post" }, { from: [0, "editor"] }, { from: [0, "editor"] }] }],
      [{ tables: [{ type: "Post" }, { from: "editor" }] }],
      [{ tables: [{ type: "Post" }, { from: [1, "editor"] }] }],
      [{ tables: [{ type: "Post" }, { from: [0, 5] }] }],
      [{ where: {} }],
      [{ where: [null] }],
      [{ where: [deep(10)] }],
      [where({ v: 1 }, "LIKE")],
      [where({ v: 1 }, "IN")],
      [where(1)],
      [where({})],
      [where({ x: ["**", { v: 1 }, { v: 2 }] })],
      [where({ x: ["~", { v: 1 }, { v: 2 }] })],
      [where({ x: ["+", { v: 1 }, { v: 2 }, { v: 3 }] })],
      [where({ x: "+" })],
      [where({ x: ["+", { v: "a" }, { v: 2 }] })],
      [where({ p: 0 })],
      [where({ p: -1 }), [1]],
      [where({ v: {} })],
      [where({ now: true })],
      [where({ x: ["+", { now: true }, { v: 1 }] })],
      [where({ v: NaN })],
      [where({ v: 1 }, "=", [0])],
      [where({ x: [["+"], { v: 1 }, { v: 2 }] })],
      [where({ x: ["constructor", { v: 1 }, { v: 2 }] })],
      [where({ x: ["toString", { v: 1 }] })],
      [{ where: [{ g: [] }] }],
      [{ where: [where(Array(600).fill({ v: 1 }), "IN").where[0], where(Array(600).fill({ v: 1 }), "IN").where[0]] }],
      [{ where: Array(300).fill({ l: [0, "views"], o: "=", r: { v: 1 } }) }],
      [where(Array(1001).fill({ v: 1 }), "IN")],
      [{ order: {} }],
      [{ order: [[[0, "id"]]] }],
      [{ order: [[[0, "id"], "up"]] }],
      [{ order: ["id"] }],
      [{ returns: "title" }],
      [{ returns: { t: 4 } }],
      [{ returns: { o: { now: true } } }],
      [{ returns: { o: { v: null } } }],
      [returns([], [])],
      [returns("title")],
      [returns([[5, { f: [0, "id"] }]])],
      [returns([["a-b", { f: [0, "id"] }]])],
      [returns([["__proto__", { f: [0, "id"] }]])],
      [returns([["toString.x", { f: [0, "id"] }]])],
      [returns([["a", { f: [0, "id"] }], ["a", { f: [0, "id"] }]])],
      [returns([["a", { f: [0, "id"] }], ["a.b", { f: [0, "id"] }]])],
      [returns([["a.b", { f: [0, "id"] }]], [["a.b", 0]])],
      [returns([["a", { f: [0, "id"] }]], [["b", 3]])],
      [returns([["a", { f: [0, "id"] }]], "b")],
      [{ limit: -1 }],
      [{ limit: 1.5 }],
      [{ offset: "1" }]
    ];

    for (const [tree, args] of bad)
      await expect(ask(tree, args), JSON.stringify(tree)?.slice(0, 80)).resolves.toEqual({ error: { code: "malformed", message: "Malformed request." } });
  })

  it("will refuse what a class doesn't share", async () => {
    const { ask, Post } = await seeded();
    const unknown = (message: string) => ({ error: { code: "unknown", message } });

    class Loner extends Type {}

    Memory.new({ Loner });

    await expect(ask({ where: [{ l: [0, "note"], o: "=", r: { v: "x" } }] })).resolves.toEqual(unknown("Post.note isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ where: [{ l: [0, "nope"], o: "=", r: { v: "x" } }] })).resolves.toEqual(unknown("Post.nope isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ where: [{ l: [0, "author"], o: "=", r: { v: 1 } }] })).resolves.toEqual(unknown("Post.author isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ order: [[[0, "note"], "asc"]] })).resolves.toEqual(unknown("Post.note isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ returns: { o: { f: [0, "note"] } } })).resolves.toEqual(unknown("Post.note isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ tables: [{ type: "Post" }, { from: [0, "ghost"] }] })).resolves.toEqual(unknown("Post.ghost isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ tables: [{ type: "Post" }, { from: [0, "title"] }] })).resolves.toEqual(unknown("Post.title isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ tables: [{ type: "Post" }, { from: [0, "editor"] }], returns: { o: { f: [1, "hash"] } } })).resolves.toEqual(unknown("Author.hash isn't available to clients - it is internal, or not a stored property."));
    await expect(ask({ tables: [{ type: "Post" }, { type: "Loner" }] })).resolves.toEqual(unknown("Type Loner is not served by this connection."));
    await expect(ask({ tables: [{ type: "Post" }, { type: 5 }] })).resolves.toEqual(unknown("Type 5 is not served by this connection."));
    await expect(ask({ tables: [{ type: "Elsewhere" }], returns: title })).resolves.toEqual(unknown("Type Elsewhere is not served by this connection."));
    await expect(Post["server"](AT)({ v: 2, op: "query" })).resolves.toMatchObject({ error: { code: "version" } });
  })

  it("will refuse a comparison or join that can't hold", async () => {
    const { ask } = await seeded();
    const invalid = (message: string) => ({ error: { code: "invalid", message } });
    const views = (o: string, r: Any) => ask({ where: [{ l: [0, "views"], o, r }] });

    await expect(views("=", { v: null })).resolves.toEqual(invalid("Post.views can't be compared that way."));
    await expect(ask({ where: [{ l: [0, "tag"], o: ">", r: { v: null } }] })).resolves.toEqual(invalid("Post.tag can't be compared that way."));
    await expect(ask({ where: [{ l: [0, "tag"], o: "IN", r: [{ v: "t" }, { v: null }] }] })).resolves.toEqual(invalid("Post.tag can't be compared that way."));
    await expect(ask({ where: [{ l: [0, "tag"], o: "<>", r: { v: null } }] })).resolves.toEqual({ data: 1 });
    await expect(views("=", { v: "many" })).resolves.toEqual(invalid("Got 'many' but value must be a number."));
    await expect(views("IN", [{ v: 5 }, { v: true }])).resolves.toMatchObject({ error: { code: "invalid" } });
    await expect(views("IN", [{ v: 5 }, { x: ["-", { v: 9 }] }])).resolves.toEqual({ data: 1 });
    await expect(ask({ where: [{ g: [{ l: [0, "views"], o: "=", r: { f: [0, "id"] } }] }] })).resolves.toEqual(invalid("A condition between two columns can't be in a group."));
    await expect(ask({ tables: [{ type: "Post" }, { type: "Author" }] })).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));

    const pair = (...where: Any[]) => ask({ tables: [{ type: "Post" }, { type: "Author" }, { type: "Author" }], where });
    const equal = (a: number, b: number) => ({ l: [a, "id"], o: "=", r: { f: [b, "id"] } });

    await expect(ask({ tables: [{ type: "Post" }, { type: "Author" }], where: [{ l: [1, "id"], o: "<>", r: { f: [0, "id"] } }] })).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(ask({ tables: [{ type: "Post" }, { type: "Author" }], where: [equal(1, 1)] })).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(pair(equal(1, 2), equal(2, 1))).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(pair(equal(1, 2), equal(2, 0))).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(pair(equal(1, 0), equal(2, 1))).resolves.toEqual({ data: expect.any(Number) });
    await expect(pair(equal(1, 0), { l: [1, "id"], o: "<>", r: { f: [2, "id"] } }, equal(2, 0))).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(pair(equal(1, 0), { l: [1, "id"], o: "<>", r: { f: [1, "org"] } }, equal(2, 0))).resolves.toEqual({ data: expect.any(Number) });
    await expect(ask({
      tables: [{ type: "Post" }, { type: "Author" }, { type: "Author", optional: true }],
      where: [{ l: [1, "id"], o: "<>", r: { f: [0, "id"] } }, equal(2, 1), { l: [2, "org"], o: "=", r: { f: [0, "views"] } }]
    })).resolves.toEqual(invalid("Author needs its own column equal to a column of a table before it."));
    await expect(ask({ where: [{ l: [0, "views"], o: "=", r: { f: [0, "id"] } }] })).resolves.toEqual({ data: 0 });
    await expect(ask({ where: [{ l: [0, "views"], o: ">", r: { f: [0, "id"] } }] })).resolves.toEqual({ data: 2 });
    await expect(ask({ tables: [{ type: "Post" }, { type: "Author" }], where: [{ l: [1, "id"], o: "=", r: { f: [0, "id"] } }, { l: [0, "views"], o: "=", r: { f: [1, "id"] } }] })).resolves.toEqual(invalid("A condition between two columns starts with the joined table's."));
  })

  it("will keep to the positions a caller numbers its tables by", async () => {
    const { ask } = await seeded();

    await expect(ask({
      tables: [{ type: "Post" }, { type: "Author" }, { from: [0, "editor"] }, { from: [0, "author"] }],
      where: [{ l: [1, "id"], o: "=", r: { f: [0, "id"] } }],
      order: [[[0, "id"], "asc"]],
      returns: { m: [["other", { f: [1, "id"] }], ["editor", { f: [2, "id"] }]], n: [["author", 3]] }
    })).resolves.toEqual({ data: [
      { other: 1, editor: 2, author: { id: 1, name: "Ann", org: 1 } },
      { other: 2, editor: undefined, author: { id: 2, name: "Ben", org: undefined } }
    ] });
  })

  it("will send a thousand rows at most", async () => {
    const { ask, db, Post } = world();

    Post.read = () => true;

    for (let i = 0; i < 1001; i++)
      await db.insert("post", { author_id: 1, title: "t" });

    const most = { error: { code: "invalid", message: "Post sends 1000 rows at most - ask for fewer." } };

    await expect(ask({ returns: title })).resolves.toEqual(most);
    await expect(ask({ returns: title, limit: 5000 })).resolves.toEqual(most);
    await expect(ask({ returns: title, limit: 1000 })).resolves.toMatchObject({ data: { length: 1000 } });
    await expect(ask({})).resolves.toEqual({ data: 1001 });
  })

  it("will scope by a rule's every kind of filter", async () => {
    const { ask, db, Author, Post } = world();
    let rule: Any = { tag: null };
    let other: Any = true;

    Post.read = () => rule;
    Author.read = () => other;

    await db.insert("author", { name: "Ann", org: 1 });
    await db.insert("author", { name: "Ben" });
    await db.insert("post", { author_id: 1, editor_id: 2, title: "One", tag: "t" });
    await db.insert("post", { author_id: 2, editor_id: 1, title: "Two" });

    const titles = () => ask({ returns: title, order: [[[0, "id"], "asc"]] });
    const editors = () => ask({ tables: [{ type: "Post" }, { from: [0, "editor"] }], returns: { m: [["title", { f: [0, "title"] }], ["editor", { f: [1, "name"] }]], n: [["whole", 1]] }, order: [[[0, "id"], "asc"]] });

    await expect(titles()).resolves.toEqual({ data: ["Two"] });

    rule = { tag: notNull() };
    await expect(titles()).resolves.toEqual({ data: ["One"] });

    rule = { author: isIn([{ id: 2 }, 3] as Any) };
    await expect(titles()).resolves.toEqual({ data: ["Two"] });

    rule = true;
    other = { org: notNull() };
    await expect(editors()).resolves.toEqual({ data: [{ title: "One" }, { title: "Two", editor: "Ann", whole: { id: 1, name: "Ann", org: 1 } }] });

    other = { org: null };
    await expect(editors()).resolves.toEqual({ data: [{ title: "One", editor: "Ben", whole: { id: 2, name: "Ben" } }, { title: "Two" }] });

    other = [{ org: null, name: "Ann" }, { org: null, name: "Ben" }];
    await expect(editors()).resolves.toEqual({ data: [{ title: "One", editor: "Ben", whole: { id: 2, name: "Ben" } }, { title: "Two" }] });

    rule = [{ title: "Two" }, { tag: null }];
    await expect(titles()).resolves.toEqual({ data: ["Two"] });
    rule = true;

    other = false;
    await expect(editors()).resolves.toEqual({ error: { code: "denied", message: "Author can't be read." } });
  })

  it("will name another class by its rule alone, never one with its own server", async () => {
    const { ask, Author } = await seeded();
    const joined = { tables: [{ type: "Post" }, { from: [0, "author"] }, { from: [0, "editor"] }], returns: { o: { f: [1, "name"] } } };
    const named = { tables: [{ type: "Author" }], returns: { o: { f: [0, "name"] } } };
    const refused = { error: { code: "unknown", message: "Type Author is not served by this connection." } };

    await expect(ask(joined)).resolves.toEqual({ data: ["Ann", "Ben"] });
    await expect(ask(named)).resolves.toEqual({ data: ["Ann", "Ben"] });

    Author.read = () => false;
    await expect(ask(named)).resolves.toMatchObject({ error: { code: "denied" } });

    Author.read = () => true;
    Author["server"] = () => async () => {};
    await expect(ask(joined)).resolves.toEqual(refused);
    await expect(ask(named)).resolves.toEqual(refused);
  })

  it("will not follow a relation to a class of another connection", async () => {
    class Far extends Ruled {}
    class Near extends Ruled { far = one(Far); }

    Memory.new({ Far });
    Memory.new({ Near });
    Far.read = Near.read = () => true;

    await expect((Near as Any)["server"](AT)({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Near" }, { from: [0, "far"] }], where: [], order: [] } })).resolves.toEqual({ error: { code: "unknown", message: "Type Far is not served by this connection." } });
  })

  it("will answer for a class it is not the first table of", async () => {
    const { ask } = await seeded();
    const tree = { tables: [{ type: "Author" }, { type: "Post" }], where: [{ l: [1, "views"], o: "=", r: { f: [0, "org"] } }], order: [[[1, "id"], "asc"]], returns: { o: { f: [1, "title"] } } };

    await expect(ask(tree)).resolves.toEqual({ data: expect.any(Array) });
    class Twin extends Ruled {}
    class Other extends Type {}

    const twin = { Post: class extends Type { static table = "twin" } }.Post;

    Memory.new({ Twin, Other, twin });
    Twin.read = () => true;
    Object.defineProperty(Other, "name", { value: "Twin" });

    await expect(Twin["server"](AT)({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Twin" }], where: [], order: [] } })).resolves.toEqual({ data: 0 });
    await expect(ask({ tables: [{ type: "Nope" }] })).resolves.toEqual({ error: { code: "unknown", message: "Type Nope is not served by this connection." } });
  })

  it("will throw a failure past validation", async () => {
    class Disk extends Memory {
      prepare(): never {
        throw new Error("disk");
      }
    }

    class Thing extends Ruled {}

    Disk.new({ Thing });
    Thing.read = () => true;

    await expect(Thing["server"](AT)({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Thing" }], where: [], order: [] } })).rejects.toMatchObject({ code: "failed", message: "Request failed.", cause: new Error("disk") });
  })
})

describe("schema", () => {
  it("will describe the classes its relations reach", async () => {
    class Team extends Type {
      id = key(() => [this.a, this.b]);
      a = num();
      b = num();
    }

    class Org extends Ruled {
      // @ts-ignore
      name = str();
      head = one(Person, null);
    }

    class Den extends Type {}

    class Person extends Ruled {
      den = one(Den, null);
      org = one(Org);
      boss = one(Person, null);
      secret = one(Org, null, internal);
    }

    Memory.new({ Team, Den, Org, Person });
    Org.read = () => true;
    Person.read = () => true;

    const { data } = await (Person as Any)["server"](AT)({ v: 1, op: "schema" }) as Any;

    expect(data).toMatchObject({ name: "Person", fields: { org: { to: "Org" }, boss: { to: "Person" } }, related: { Org: { name: "Org", key: ["id"], fields: { head: { to: "Person" } } } } });
    expect(Object.keys(data.related)).toEqual(["Org"]);
    expect(data.fields.den).toMatchObject({ to: "Den" });
  })

  it("will describe thirty-two classes at most", async () => {
    const classes: Any[] = [];

    for (let i = 40; i >= 0; i--) {
      const next = classes[0];

      classes.unshift({ [`C${i}`]: class extends Type { next = next ? one(next, null) : num(null) } }[`C${i}`]);
    }

    Memory.new(classes);
    classes.forEach(type => type.read = () => true);

    const { data } = await classes[0]["server"](AT)({ v: 1, op: "schema" });

    expect(Object.keys(data.related)).toHaveLength(31);
  })
})
