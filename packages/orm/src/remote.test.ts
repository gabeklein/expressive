import { describe, expect, it, vi } from 'vitest';

import { bool, date, internal, key, num, str, unique } from './fields';
import { Memory } from './memory';
import { one } from './one';
import { Query } from './query/Query';
import { now } from './query/Value';
import { Remote } from './remote';
import { Type } from './Type';
import { asc, equal, greaterThan, isIn, notEqual, notNull } from './where';

const AT = { address: "/api/x" };

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

function open<T extends Memory>(db: T){
  for (const type of db.using) {
    (type as typeof Ruled).read = () => true;
    (type as typeof Ruled).write = () => true;
  }

  return db;
}

function pair(options?: Remote.Options){
  class Author extends Type {
    static table = "people";
    name = str({ column: "full_name" });
    hash = str(null);
  }

  class Post extends Ruled {
    static table = "articles";
    author = one(Author);
    title = str();
    views = num({ fallback: 0 });
  }

  const server = open(Memory.new({ Author, Post }));
  const serve = Remote.handle(server, options);
  const send = vi.fn((request: Remote.Request) => serve(structuredClone(request), "me"));

  const a = class extends Type {
    name = str();
  };

  const b = class extends Type {
    author = one(a);
    title = str();
    views = num({ fallback: 0 });
  };

  Remote.new({ Author: a, Post: b }, send);

  return { server, serve, send, Author: a, Post: b };
}

describe("client", () => {
  it("will write and read through the far side's tables", async () => {
    const { server, Author, Post } = pair();
    const ann = await Author.new({ name: "Ann" });

    await Post.new({ author: ann, title: "Hello" });

    await expect(server.select("people", [])).resolves.toEqual([{ id: 1, full_name: "Ann" }]);
    await expect(server.select("articles", [])).resolves.toEqual([{ id: 1, author_id: 1, title: "Hello", views: 0 }]);

    const post = await Post.get(1);

    expect(post.title).toBe("Hello");
    expect((await post.author).name).toBe("Ann");
  })

  it("will throw for a relation matched by nothing", async () => {
    const { serve, send, Author, Post } = pair();

    await Post.new({ author: await Author.new({ name: "Ann" }), title: "Hello" });
    send.mockClear();

    for (const author of [{ name: undefined }, {}]) {
      await expect(Post.query({ author })).rejects.toThrow("needs an id, an entity or a value to match by");
      await expect(serve({ v: 1, op: "select", type: "Post", where: [["author", "=", author]] })).rejects.toThrow("Post.author can't take");
    }

    expect(send).not.toHaveBeenCalled();
  })

  it("will send properties, not columns", async () => {
    const { send, Author, Post } = pair();
    const ann = await Author.new({ name: "Ann" });

    await Post.new({ author: ann, title: "Hello" });
    send.mockClear();

    await Post.query({ author: ann, views: greaterThan(-1) });

    expect(send).toHaveBeenCalledWith({
      v: 1,
      op: "select",
      type: "Post",
      where: [["author", "=", 1], ["views", ">", -1], ["id", "desc"]],
      limit: undefined,
      offset: 0
    });
  })

  it("will update and delete by id", async () => {
    const { server, Author } = pair();
    const ann = await Author.new({ name: "Ann" });

    await ann.set({ name: "Anne" });
    await expect(server.select("people", [])).resolves.toEqual([{ id: 1, full_name: "Anne" }]);

    await ann.delete();
    await expect(server.select("people", [])).resolves.toEqual([]);
  })

  it("will upsert by property", async () => {
    const { server, send, Post } = pair();

    await Post.insert({ author: 1, title: "Hello" });
    await Post.insert({ id: 1, author: 1, title: "Changed" }, { conflict: "update" });

    expect(send).toHaveBeenLastCalledWith({
      v: 1,
      op: "insert",
      type: "Post",
      data: { id: 1, author: 1, title: "Changed", views: 0 },
      returns: true,
      conflict: { on: ["id"], update: ["author", "title"] }
    });

    await expect(server.select("articles", [])).resolves.toEqual([{ id: 1, author_id: 1, title: "Changed", views: 0 }]);
  })

  it("will leave an existing row on conflict", async () => {
    const { server, send, Post } = pair();

    await Post.insert({ author: 1, title: "Hello" });
    await expect(Post.insert({ id: 1, author: 1, title: "Changed" }, { conflict: "ignore" })).resolves.toBeUndefined();

    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ conflict: { on: ["id"], update: [] } }));
    await expect(server.select("articles", [])).resolves.toMatchObject([{ title: "Hello" }]);
  })

  it("will drop properties it does not declare", async () => {
    const { server, Author } = pair();

    await server.insert("people", { full_name: "Ann", hash: "x" });

    await expect(Author.query()).resolves.toEqual([{ id: 1, name: "Ann" }]);
  })

  it("will send ordering without a value", async () => {
    const { send, Author } = pair();

    await Author.query();

    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ where: [["id", "desc"]] }));
  })

  it("will not return a row unless asked", async () => {
    const { send, Post } = pair();
    const db = Post.connection;

    await expect(db.insert(Post.ref, { author_id: 1, title: "Hello" })).resolves.toBeUndefined();
    expect(send).toHaveBeenLastCalledWith({ v: 1, op: "insert", type: "Post", data: { author: 1, title: "Hello" }, returns: undefined });
  })

  it("will send a composite key by property", async () => {
    class Tag extends Type {
      id = key(() => [this.post, this.name]);
      post = num();
      name = str();
      note = str(null);
    }

    const server = open(Memory.new({ Tag }));
    const send = vi.fn(Remote.handle(server));

    const app = class extends Type {
      id = key(() => [this.name, this.post]);
      post = num();
      name = str();
      note = str(null);
    };

    Remote.new({ Tag: app }, send);

    await app.insert({ post: 1, name: "a" });
    await app.update(["a", 1] as any, { note: "n" });

    expect(send).toHaveBeenLastCalledWith({ v: 1, op: "update", type: "Tag", id: { name: "a", post: 1 }, data: { note: "n" } });
    await expect(server.select("tag", [])).resolves.toEqual([{ post: 1, name: "a", note: "n" }]);

    await app.delete(["a", 1] as any);
    await expect(server.select("tag", [])).resolves.toEqual([]);
  })

  it("will throw if bound by array", () => {
    class Foo extends Type {}

    expect(() => Remote.new([Foo], vi.fn())).toThrow("Remote binds classes by key - pass an object of them.");
  })

  it("will throw if two classes share a table", () => {
    class User extends Type {}

    class Admin extends User {
      static table = "user";
    }

    expect(() => Remote.new({ User, Admin }, vi.fn())).toThrow("User and Admin share table user - a Remote can't tell them apart.");

    Memory.new({ User, Admin });
  })

  it("will unlist classes when it throws", () => {
    class Base extends Type {
      name = str();
    }

    class View extends Base {}

    class Other extends Base {
      static table = "view";
    }

    expect(() => Remote.new({ View, Other }, vi.fn())).toThrow();
    expect(View.table).toBe("base");
  })

  it("will throw if a class is not bound by key", async () => {
    class Foo extends Type {}

    const db = Remote.new({}, vi.fn());

    Foo.connection = db;
    (db.using as Set<unknown>).add(Foo);

    await expect(Foo.query()).rejects.toThrow("Type Foo is not bound by key, so it cannot be sent.");
  })

  it("will throw if a table is not used", async () => {
    const db = Remote.new({}, vi.fn());

    await expect(db.remove("foo", 1)).rejects.toThrow("Table foo is not used by this connection.");
  })

  it("will throw on an unknown column", async () => {
    class Foo extends Type {}

    const db = Remote.new({ Foo }, vi.fn());

    await expect(db.select("foo", [["bar", "=", 1]])).rejects.toThrow("Foo has no column bar.");
    await expect(db.update("foo", 1, { bar: 1 })).rejects.toThrow("Foo has no column bar.");
  })
})

describe("handle", () => {
  it("will reject an unknown class", async () => {
    const serve = Remote.handle(open(Memory.new()));

    await expect(serve({ v: 1, op: "remove", type: "Foo", id: 1 })).rejects.toThrow("Type Foo is not served by this connection.");
  })

  it("will not serve a class rebound elsewhere", async () => {
    class Foo extends Type {}

    const first = open(Memory.new({ Foo }));
    const serve = Remote.handle(first);

    await first.close();
    Memory.new({ Foo });

    await expect(serve({ v: 1, op: "remove", type: "Foo", id: 1 })).rejects.toThrow("Type Foo is not served by this connection.");
  })

  it("will reject an unknown property", async () => {
    const { serve } = pair();

    await expect(serve({ v: 1, op: "update", type: "Author", id: 1, data: { password: "x" } })).rejects.toThrow("Author.password isn't available to clients - it is internal, or not a stored property.");
    await expect(serve({ v: 1, op: "select", type: "Author", where: [["password", "=", "x"]] })).rejects.toThrow("Author.password isn't available to clients - it is internal, or not a stored property.");
    await expect(serve({ v: 1, op: "insert", type: "Author", data: { name: "x" }, conflict: { on: ["password"] } })).rejects.toThrow("Author.password isn't available to clients - it is internal, or not a stored property.");
  })

  it("will reject a malformed request", async () => {
    const { serve } = pair();
    const malformed = [
      null,
      [],
      { v: 1, op: "select" },
      { v: 1, op: "drop", type: "Author" },
      { v: 1, op: "select", type: "Author", where: {} },
      { v: 1, op: "select", type: "Author", where: ["name"] },
      { v: 1, op: "select", type: "Author", where: [[1, "="]] },
      { v: 1, op: "select", type: "Author", where: [["name", "= 'x' OR 1=1 OR 'a' =", "x"]] },
      { v: 1, op: "select", type: "Author", where: [["name", "IN", "x"]] },
      { v: 1, op: "select", type: "Author", where: [["name", "=", ["x"]]] },
      { v: 1, op: "select", type: "Author", where: [], limit: "1 OFFSET 1" },
      { v: 1, op: "select", type: "Author", where: [], limit: 1.5 },
      { v: 1, op: "select", type: "Author", where: [], offset: -1 },
      { v: 1, op: "insert", type: "Author", data: [] },
      { v: 1, op: "insert", type: "Author", data: {}, returns: "yes" },
      { v: 1, op: "insert", type: "Author", data: {}, conflict: [] },
      { v: 1, op: "insert", type: "Author", data: {}, conflict: { on: [1] } },
      { v: 1, op: "insert", type: "Author", data: {}, conflict: { on: ["id"], update: "name" } },
      { v: 1, op: "update", type: "Author", id: 1 }
    ];

    for (const request of malformed)
      await expect(serve(request), JSON.stringify(request)).rejects.toThrow("Malformed request.");
  })

  it("will reject a malformed id", async () => {
    class Tag extends Type {
      id = key(() => [this.post, this.name]);
      post = num();
      name = str();
    }

    const { serve } = pair();
    const tags = Remote.handle(open(Memory.new({ Tag })));

    await expect(serve({ v: 1, op: "remove", type: "Author", id: { id: 1 } })).rejects.toThrow('Author needs an id, not {"id":1}.');
    await expect(tags({ v: 1, op: "remove", type: "Tag", id: 1 })).rejects.toThrow("Tag needs an id of post,name.");
    await expect(tags({ v: 1, op: "remove", type: "Tag", id: { post: 1 } })).rejects.toThrow("Tag needs an id of post,name.");
    await expect(tags({ v: 1, op: "remove", type: "Tag", id: { post: 1, title: "a" } })).rejects.toThrow("Tag needs an id of post,name.");
  })

  it("will check values on the server", async () => {
    const { serve } = pair();

    await expect(serve({ v: 1, op: "insert", type: "Author", data: { name: 5 } })).rejects.toThrow("Value must be a string.");
  })

  it("will share only exposed properties", async () => {
    const { server, serve, Author } = pair({ expose: { Author: ["name"] } });

    await server.insert("people", { full_name: "Ann", hash: "secret" });

    await expect(serve({ v: 1, op: "select", type: "Author", where: [] })).resolves.toEqual([{ id: 1, name: "Ann" }]);
    await expect(serve({ v: 1, op: "select", type: "Author", where: [["hash", "LIKE", "s%"]] })).rejects.toThrow("Author.hash isn't available to clients - it is internal, or not a stored property.");
    await expect(serve({ v: 1, op: "update", type: "Author", id: 1, data: { hash: "x" } })).rejects.toThrow("Author.hash isn't available to clients - it is internal, or not a stored property.");
    await expect(Author.get(1)).resolves.toMatchObject({ name: "Ann" });

    await expect(serve({ v: 1, op: "insert", type: "Author", data: { name: "Ben" }, returns: true })).resolves.toEqual({ id: 2, name: "Ben" });
  })

  it("will check each request with its context", async () => {
    const check = vi.fn((request: Remote.Request, context: unknown) => {
      if (request.op == "remove")
        throw new Error(`${context} may not delete.`);

      if (request.op == "select")
        request.where.push(["views", ">", 5]);
    });

    const { server, Post } = pair({ check });

    await server.insert("articles", { author_id: 1, title: "a", views: 1 });
    await server.insert("articles", { author_id: 1, title: "b", views: 10 });

    await expect(Post.query()).resolves.toMatchObject([{ title: "b" }]);
    await expect(Post.delete(1)).rejects.toThrow("me may not delete.");
    expect(check).toHaveBeenCalledWith(expect.objectContaining({ v: 1, op: "remove", id: 1 }), "me");
  })

  it("will not let a request write a fixed field", async () => {
    class Note extends Ruled {
      text = str();
      by = str({ fixed: true } as any);
    }

    const serve = Remote.handle(open(Memory.new({ Note })));

    await serve({ v: 1, op: "insert", type: "Note", data: { text: "a", by: "ann" } });

    await expect(serve({ v: 1, op: "update", type: "Note", id: 1, data: { by: "eve" } })).rejects.toThrow("by is fixed and can't be updated.");
  })

  it("will leave an existing row when asked to update nothing", async () => {
    const { server, serve } = pair();

    await server.insert("people", { full_name: "Ann" });

    await expect(serve({ v: 1, op: "insert", type: "Author", data: { id: 1, name: "Ben" }, conflict: { on: ["id"] } })).resolves.toBeUndefined();
    await expect(server.select("people", [])).resolves.toEqual([{ id: 1, full_name: "Ann" }]);
  })

  it("will keep a fixed field on upsert", async () => {
    class Note extends Ruled {
      text = str();
      by = str({ fixed: true } as any);
    }

    const server = open(Memory.new({ Note }));
    const serve = Remote.handle(server);

    await serve({ v: 1, op: "insert", type: "Note", data: { text: "a", by: "ann" } });
    await serve({ v: 1, op: "insert", type: "Note", data: { id: 1, text: "b", by: "eve" }, conflict: { on: ["id"], update: ["id", "text", "by"] } });

    await expect(server.select("note", [])).resolves.toEqual([{ id: 1, text: "b", by: "ann" }]);
  })

  it("will set update fields on the server", async () => {
    class Note extends Ruled {
      text = str();
      at = date.updated();
    }

    const server = open(Memory.new({ Note }));
    const serve = Remote.handle(server);
    const past = new Date(0);

    await serve({ v: 1, op: "insert", type: "Note", data: { text: "a", at: past } });
    await serve({ v: 1, op: "update", type: "Note", id: 1, data: { text: "b", at: past } });

    const [updated] = await server.select("note", []);

    expect(updated.at > past).toBe(true);

    await serve({ v: 1, op: "insert", type: "Note", data: { id: 1, text: "c" }, conflict: { on: ["id"], update: ["text", "at"] } });

    const [upserted] = await server.select("note", []);

    expect(upserted.text).toBe("c");
    expect(upserted.at > past).toBe(true);
  })

  it("will refuse an object for a relation", async () => {
    const { server, serve } = pair({ expose: { Author: ["name"], Post: ["author", "title", "views"] } });

    await expect(serve({ v: 1, op: "insert", type: "Post", data: { title: "x", author: { name: "M", hash: "planted" } } })).rejects.toThrow('Post.author can\'t take {"name":"M","hash":"planted"}.');
    await expect(serve({ v: 1, op: "update", type: "Post", id: 1, data: { author: { name: "M" } } })).rejects.toThrow("Post.author can't take");
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["author", "=", { hash: "s" }]] })).rejects.toThrow("Post.author can't take");
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["author", "IN", [1, { hash: "s" }]]] })).rejects.toThrow("Post.author can't take");
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["title", "=", { a: 1 }]] })).rejects.toThrow('Post.title can\'t take {"a":1}.');
    await expect(server.select("people", [])).resolves.toEqual([]);
  })

  it("will check each value in a list", async () => {
    const { server, serve } = pair();

    await server.insert("articles", { author_id: 1, title: "a", views: 1 });

    await expect(serve({ v: 1, op: "select", type: "Post", where: [["views", "IN", [1, 2]], ["title", "LIKE", "a%"]] })).resolves.toMatchObject([{ title: "a" }]);
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["views", "IN", [1, "x"]]] })).rejects.toThrow("value must be a number");
  })

  it("will refuse oversized requests", async () => {
    const { serve } = pair();
    const many = Array.from({ length: 101 }, () => ["views", ">", 0]);

    await expect(serve({ v: 1, op: "select", type: "Post", where: many })).rejects.toThrow("Malformed request.");
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["views", "IN", Array.from({ length: 1001 }, (_, i) => i)]] })).rejects.toThrow("Malformed request.");
  })

  it("will refuse a value missing or of the wrong kind", async () => {
    const { serve } = pair();

    await expect(serve({ v: 1, op: "select", type: "Post", where: [["title", "="]] })).rejects.toThrow("Malformed request.");
    await expect(serve({ v: 1, op: "select", type: "Post", where: [["title", "LIKE", 5]] })).rejects.toThrow("Malformed request.");
    await expect(serve({ v: 1, op: "update", type: "Post", data: {} })).rejects.toThrow("Malformed request.");
    await expect(serve({ v: 1, op: "remove", type: "Post" })).rejects.toThrow("Malformed request.");
    await expect(serve({ v: 1, op: "insert", type: "Post", data: {}, conflict: { on: [] } })).rejects.toThrow("Malformed request.");
  })

  it("will refuse an update to a key", async () => {
    const { serve } = pair();

    await expect(serve({ v: 1, op: "update", type: "Post", id: 1, data: { id: 99 } })).rejects.toThrow("Post.id is part of its key and can't be updated.");
  })

  it("will send a composite key with a relation part", async () => {
    const build = () => {
      class User extends Type {
        name = str();
      }

      class Member extends Type {
        id = key(() => [this.user, this.role]);
        user = one(User);
        role = str();
        note = str(null);
      }

      return { User, Member };
    };

    const server = build();
    const client = build();
    const host = open(Memory.new(server));

    Remote.new(client, Remote.handle(host));

    const ann = await client.User.insert({ name: "Ann" });

    await client.Member.insert({ user: ann.id, role: "owner" });

    const member = (await client.Member.get([ann.id, "owner"] as any))!;

    await expect(client.Member.query(undefined, 1)).resolves.toHaveLength(1);
    await member.set({ note: "n" });
    await expect(server.Member.query()).resolves.toMatchObject([{ note: "n" }]);

    await member.delete();
    await expect(server.Member.query()).resolves.toEqual([]);
  })

  it("will stamp inserts and upserts on the server", async () => {
    class Note extends Ruled {
      email = str(unique);
      text = str();
      made = date.created();
      at = date.updated();
    }

    const server = open(Memory.new({ Note }));
    const serve = Remote.handle(server);
    const past = new Date(0);
    const future = new Date(4102444800000);

    await serve({ v: 1, op: "insert", type: "Note", data: { email: "a", text: "a", made: past, at: future } });

    const [inserted] = await server.select("note", []);

    expect(inserted.made > past && inserted.made < future).toBe(true);
    expect(inserted.at < future).toBe(true);

    await server.update("note", 1, { at: past });
    await serve({ v: 1, op: "insert", type: "Note", data: { email: "a", text: "b" }, conflict: { on: ["email"], update: ["text"] } });

    const [upserted] = await server.select("note", []);

    expect(upserted.text).toBe("b");
    expect(upserted.at > past).toBe(true);
  })

  it("will hide a failure past validation", async () => {
    const { server, serve } = pair();

    (server.using.values().next().value as typeof Type).on({
      delete(){
        throw new Error("table people is locked");
      }
    });

    await server.insert("people", { full_name: "Ann" });

    const error = await serve({ v: 1, op: "remove", type: "Author", id: 1 }).catch(e => e) as Error & { cause: Error };

    expect(error.message).toBe("Request failed.");
    expect(error.cause.message).toBe("table people is locked");
  })

  it("will serve only classes named in expose", async () => {
    const { serve } = pair({ expose: { Author: ["name"] } });

    await expect(serve({ v: 1, op: "select", type: "Post", where: [] })).rejects.toThrow("Type Post is not served by this connection.");
    expect(() => Remote.handle(Memory.new(), { expose: { User: [] } })).toThrow("Type User in expose is not served by this connection.");
  })

  it("will not take a name every object has for one exposed or given", async () => {
    class Author extends Type {
      name = str();
    }

    class Other extends Type {
      name = str();
    }

    class Pair extends Type {
      id = key(() => [this.at, this.constructed]);
      at = num();
      constructed = num();
    }

    const db = open(Memory.new({ Author, toString: Other, Pair }));
    const serve = Remote.handle(db, { expose: { Author: ["name"] } });

    await expect(serve({ v: 1, op: "select", type: "toString", where: [] })).rejects.toThrow("Type toString is not served by this connection.");

    const id = Object.create({ constructed: 2 }, { at: { enumerable: true, value: 1 }, other: { enumerable: true, value: 2 } });

    await expect(Remote.handle(db)({ v: 1, op: "remove", type: "Pair", id })).rejects.toThrow("Pair needs an id of at,constructed.");
  })

  it("will share key parts under expose", async () => {
    class Tag extends Type {
      id = key(() => [this.post, this.name]);
      post = num();
      name = str();
      note = str(null);
    }

    const server = open(Memory.new({ Tag }));
    const check = vi.fn();
    const serve = Remote.handle(server, { expose: { Tag: ["note"] }, check });

    await server.insert("tag", { post: 1, name: "a", note: "n" });

    await expect(serve({ v: 1, op: "select", type: "Tag", where: [["post", "=", 1]] })).resolves.toEqual([{ post: 1, name: "a", note: "n" }]);
    await serve({ v: 1, op: "remove", type: "Tag", id: { name: "a", post: 1 } });

    expect(check).toHaveBeenLastCalledWith(expect.objectContaining({ id: { name: "a", post: 1 } }), undefined);
  })

  it("will let a client fill fields it can't see", async () => {
    const build = () => {
      class User extends Type {
        name = str();
        role = str({ fallback: "user" });
        made = date.created();
        at = date.updated();
      }

      return { User };
    };

    const server = build();
    const client = build();
    const host = open(Memory.new(server));

    Remote.new(client, Remote.handle(host, { expose: { User: ["name"] } }));

    await client.User.insert({ name: "Ann" });
    await client.User.insert({ id: 1, name: "Anne" }, { conflict: "replace" });
    await client.User.update(1, { name: "Ann" });

    const ann = await client.User.get(1);

    await ann.set({ name: "A" });
    await expect(client.User.query(undefined, 5)).resolves.toMatchObject([{ id: 1, name: "A" }]);
    await expect(server.User.query()).resolves.toMatchObject([{ name: "A", role: "user" }]);

    const serve = Remote.handle(host, { expose: { User: ["name"] } });

    await expect(serve({ v: 1, op: "update", type: "User", id: 1, data: { name: "x", role: "admin" } })).resolves.toBeUndefined();
    await expect(server.User.query()).resolves.toMatchObject([{ name: "x", role: "user" }]);
    await expect(serve({ v: 1, op: "select", type: "User", where: [["role", "=", "user"]] })).rejects.toThrow("User.role isn't available to clients - it is internal, or not a stored property.");
    await expect(serve({ v: 1, op: "select", type: "User", where: [["role", "asc"]] })).rejects.toThrow("User.role isn't available to clients - it is internal, or not a stored property.");
  })

  it("will keep a client's value unless the server owns the clock", async () => {
    let n = 0;

    class Task extends Type {
      by = str({ update: "sys" });
      kind = str({ fixed: true, fallback: "note" } as any);
      seen = num({ update: () => ++n } as any);
    }

    const server = open(Memory.new({ Task }));
    const serve = Remote.handle(server);

    await serve({ v: 1, op: "insert", type: "Task", data: { by: "me", kind: "task", seen: 0 } });
    await expect(server.select("task", [])).resolves.toMatchObject([{ by: "me", kind: "task" }]);

    n = 0;
    await serve({ v: 1, op: "update", type: "Task", id: 1, data: { by: "you" } });

    expect(n).toBe(1);
    await expect(server.select("task", [])).resolves.toMatchObject([{ by: "sys", seen: 1 }]);
  })

  it("will check each part of a composite id", async () => {
    class User extends Type {
      secret = str();
    }

    class Member extends Type {
      id = key(() => [this.user, this.slug]);
      user = one(User);
      slug = str();
      live = bool();
    }

    const serve = Remote.handle(open(Memory.new({ User, Member })));

    await expect(serve({ v: 1, op: "remove", type: "Member", id: { user: { secret: "s" }, slug: "a" } })).rejects.toThrow("Member.user can't take {\"secret\":\"s\"}.");
    await expect(serve({ v: 1, op: "remove", type: "Member", id: { user: [1], slug: "a" } })).rejects.toThrow("Member.user can't take [1].");
  })

  it("will refuse a constraint check adds on an unknown property", async () => {
    const { serve } = pair({
      check(request){
        if (request.op == "select")
          request.where.push(["owner", "IS NULL"]);
      }
    });

    const error = await serve({ v: 1, op: "select", type: "Post", where: [] }).catch(e => e) as Remote.Error;

    expect(error).toMatchObject({ code: "failed", message: "Request failed." });
    expect((error.cause as Error).message).toBe("check added a condition on Post.owner, which it does not have.");
  })

  it("will describe a value it can't serialize", async () => {
    const { serve } = pair();

    await expect(serve({ v: 1, op: "insert", type: "Author", data: { name: 10n } })).rejects.toThrow("Author.name can't take 10.");
  })

  it("will refuse with a code", async () => {
    const { serve } = pair({ expose: { Author: ["name"], Post: ["author", "title", "views"] } });
    const code = (request: unknown) => serve(request).catch((e: Remote.Error) => [e instanceof Remote.Error, e.code]);

    expect(await code({ v: 2, op: "select", type: "Post", where: [] })).toEqual([true, "version"]);
    expect(await code({ op: "select", type: "Post", where: [] })).toEqual([true, "version"]);
    expect(await code({ v: 1, op: "drop", type: "Post" })).toEqual([true, "malformed"]);
    expect(await code({ v: 1, op: "select", type: "User", where: [] })).toEqual([true, "unknown"]);
    expect(await code({ v: 1, op: "select", type: "Author", where: [["hash", "=", "x"]] })).toEqual([true, "unknown"]);
    expect(await code({ v: 1, op: "insert", type: "Author", data: { name: 5 } })).toEqual([true, "invalid"]);
    expect(await code({ v: 1, op: "select", type: "Post", where: [["views", "=", "x"]] })).toEqual([true, "invalid"]);
  })
})

describe("rules", () => {
  function notes(){
    class Note extends Ruled {
      owner = num();
      text = str();
    }

    const db = Memory.new({ Note });
    const serve = Remote.handle(db);
    const all = () => db.select("note", []);

    return { db, serve, all, Note };
  }

  const mine = { owner: 1 };

  it("will not serve a class without a rule", async () => {
    const { serve, Note } = notes();

    Note.on({ delete(){} });

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toMatchObject({ code: "unknown", message: "Type Note is not served by this connection." });
  })

  it("will refuse an operation without a rule", async () => {
    const { serve, Note } = notes();
    Note.read = () => true;

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).resolves.toEqual([]);
    await expect(serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "a" } })).rejects.toMatchObject({ code: "denied", message: "Note can't take an insert." });
    await expect(serve({ v: 1, op: "update", type: "Note", id: 1, data: { text: "b" } })).rejects.toThrow("Note can't take an update.");
    await expect(serve({ v: 1, op: "remove", type: "Note", id: 1 })).rejects.toThrow("Note can't take a delete.");

    Note.read = undefined;
    Note.write = () => true;

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toMatchObject({ code: "denied", message: "Note can't be read." });
  })

  it("will rule on reads and writes apart", async () => {
    const { serve, Note } = notes();

    Note.read = () => false;
    Note.write = () => true;

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toThrow("Note can't be read.");
    await expect(serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "a" } })).resolves.toBeUndefined();
  })

  it("will scope reads by a filter", async () => {
    const { db, serve, Note } = notes();

    await db.insert("note", { owner: 1, text: "a" });
    await db.insert("note", { owner: 2, text: "b" });
    Note.read = () => mine;

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).resolves.toEqual([{ id: 1, owner: 1, text: "a" }]);
    await expect(serve({ v: 1, op: "select", type: "Note", where: [["owner", "=", 2]] })).resolves.toEqual([]);
  })

  it("will allow what any filter in a list does", async () => {
    const { db, serve, all, Note } = notes();
    const ask = (request: object) => serve({ v: 1, type: "Note", ...request });
    const read = (where: unknown[] = []) => ask({ op: "select", where: [["id", "asc"], ...where] }).then(rows => (rows as { id: number }[]).map(({ id }) => id));

    await db.insert("note", { owner: 1, text: "mine" });
    await db.insert("note", { owner: 2, text: "open" });
    await db.insert("note", { owner: 2, text: "theirs" });

    Note.read = () => [mine, { text: "open", owner: notNull() }];
    await expect(read()).resolves.toEqual([1, 2]);
    await expect(read([["owner", "=", 2]])).resolves.toEqual([2]);

    for (const [rule, ids] of [[[false, mine], [1]], [[mine, true], [1, 2, 3]], [[{ owner: undefined }, { text: "open" }], [2]]] as const) {
      Note.read = () => [...rule];
      await expect(read()).resolves.toEqual(ids);
    }

    for (const rule of [[], [false, null], [{}, { owner: undefined }]]) {
      Note.read = () => rule;
      await expect(read()).rejects.toMatchObject({ code: "denied", message: "Note can't be read." });
    }

    for (const nested of [[mine], [undefined, mine]]) {
      Note.read = () => [nested] as never;
      await expect(read()).rejects.toMatchObject({ code: "failed" });
    }

    Note.write = () => [mine, { text: "open" }];
    await ask({ op: "insert", data: { owner: 3, text: "open" } });
    await expect(ask({ op: "insert", data: { owner: 3, text: "x" } })).rejects.toMatchObject({ code: "denied", message: "Note can't take a row outside its rule." });
    await ask({ op: "update", id: 1, data: { text: "x" } });
    await ask({ op: "update", id: 2, data: { owner: 4 } });
    await expect(ask({ op: "update", id: 3, data: { owner: 1 } })).rejects.toMatchObject({ code: "denied", message: "No Note with that id is inside its rule." });
    await expect(ask({ op: "remove", id: 3 })).rejects.toMatchObject({ code: "denied" });
    await ask({ op: "remove", id: 2 });
    await expect(all()).resolves.toEqual([{ id: 1, owner: 1, text: "x" }, { id: 3, owner: 2, text: "theirs" }, { id: 4, owner: 3, text: "open" }]);
  })

  it("will count, return and upsert under a list", async () => {
    const { db, Note } = notes();
    const ask = async (request: object) => (await Note["server"]({ address: "/api/notes" })({ v: 1, ...request }) as { data: unknown }).data;

    await db.insert("note", { owner: 1, text: "mine" });
    await db.insert("note", { owner: 2, text: "open" });
    await db.insert("note", { owner: 2, text: "theirs" });

    Note.read = () => [mine, { text: "open" }];
    Note.write = () => true;

    await expect(ask({ op: "count", where: [] })).resolves.toBe(2);
    await expect(ask({ op: "update", id: 2, data: { owner: 3 } })).resolves.toEqual({ id: 2, owner: 3, text: "open" });
    await expect(ask({ op: "update", id: 2, data: { text: "shut" } })).resolves.toBeUndefined();

    const skip = { op: "insert", conflict: { on: ["id"] }, returns: true };

    await expect(ask({ ...skip, data: { id: 4, owner: 5, text: "open" } })).resolves.toEqual({ id: 4, owner: 5, text: "open" });
    await expect(ask({ ...skip, data: { id: 5, owner: 5, text: "x" } })).resolves.toBeUndefined();

    Note.write = Note.read;
    await expect(ask({ ...skip, data: { id: 4, owner: 1, text: "x" } })).resolves.toBeUndefined();
    await expect(Note["server"]({ address: "/api/notes" })({ v: 1, ...skip, data: { id: 3, owner: 1, text: "x" } })).resolves.toMatchObject({ error: { code: "denied" } });
  })

  it("will list filters on a composite key", async () => {
    class Seat extends Ruled {
      id = key(() => [this.row, this.place]);
      row = num();
      place = num();
      held = bool({ fallback: false });
    }

    const db = Memory.new({ Seat });
    const serve = Remote.handle(db);
    const ask = (request: object) => serve({ v: 1, type: "Seat", ...request });

    for (const [row, place] of [[1, 1], [1, 2], [2, 1]])
      await db.insert("seat", { row, place, held: false });

    Seat.read = Seat.write = () => [{ row: 1, place: 2 }, { row: 2 }];

    await expect(ask({ op: "select", where: [["row", "asc"]] })).resolves.toMatchObject([{ row: 1, place: 2 }, { row: 2, place: 1 }]);
    await ask({ op: "update", id: { row: 1, place: 2 }, data: { held: true } });
    await expect(ask({ op: "update", id: { row: 1, place: 1 }, data: { held: true } })).rejects.toMatchObject({ code: "denied" });
  })

  it("will not send a list of filters to another server", async () => {
    const { serve, Note } = notes();

    class Gate extends Ruled {
      owner = num();
      text = str();
    }

    const gate = Remote.handle(Remote.new({ Note: Gate }, serve));
    const ask = () => gate({ v: 1, op: "select", type: "Note", where: [] });

    Note.read = () => true;
    Gate.read = () => [mine];
    await expect(ask()).resolves.toEqual([]);

    Gate.read = () => [mine, { text: "open" }];
    await expect(ask()).rejects.toMatchObject({ code: "failed", cause: { message: "Note is on another server, which can't be asked for a rule's list of filters." } });
  })

  it("will keep a written row inside a rule's list", async () => {
    const { db, serve, all, Note } = notes();
    const ask = (request: object) => serve({ v: 1, type: "Note", ...request });
    const upsert = (data: object, update: string[]) => ask({ op: "insert", data, conflict: { on: ["id"], update } });
    const rows = [{ id: 1, owner: 1, text: "a" }, { id: 2, owner: 2, text: "b" }];

    for (const row of rows)
      await db.insert("note", row);

    Note.write = () => [{ owner: 1, text: "a" }, { owner: 2, text: "b" }];

    await expect(ask({ op: "update", id: 1, data: { owner: 2 } })).rejects.toMatchObject({ code: "denied", message: "No Note with that id is inside its rule." });
    await expect(ask({ op: "update", id: 9, data: { owner: 2, text: "b" } })).rejects.toMatchObject({ code: "denied" });
    await expect(ask({ op: "update", id: 1, data: { owner: 3 } })).rejects.toMatchObject({ code: "denied", message: "Note.owner is fixed by its rule." });
    await expect(upsert({ id: 2, owner: 1, text: "a" }, ["owner"])).rejects.toMatchObject({ code: "denied", message: "Note can't take a row outside its rule." });
    await expect(all()).resolves.toEqual(rows);

    await upsert({ id: 2, owner: 1, text: "a" }, ["owner", "text"]);
    await ask({ op: "update", id: 1, data: { owner: 2, text: "b" } });
    await expect(all()).resolves.toEqual([{ id: 1, owner: 2, text: "b" }, { id: 2, owner: 1, text: "a" }]);
  })

  it("will hold what an upsert names and doesn't write to a rule's list", async () => {
    class Page extends Ruled {
      owner = num({ fixed: true });
      slug = str({ unique: true });
      team = num(null);
      edited = str({ fallback: "no", update: "yes" });
    }

    const db = Memory.new({ Page });
    const serve = Remote.handle(db);
    const row = { id: 2, owner: 2, slug: "a", team: 7, edited: "no" };

    const upsert = (on: string, data: object) => serve({
      v: 1, op: "insert", type: "Page", data: { id: 2, slug: "a", ...data }, conflict: { on: [on], update: ["owner", "team", "edited"] }
    });

    await db.insert("page", row);

    Page.write = () => [{ owner: 1 }, { team: 7 }];
    await expect(upsert("id", { owner: 1, team: 9 })).rejects.toMatchObject({ code: "denied" });
    await expect(upsert("slug", { owner: 1, team: 9 })).rejects.toMatchObject({ code: "denied" });

    Page.write = () => [{ edited: "new" }, { team: 7 }];
    await expect(upsert("id", { owner: 2, team: 9, edited: "new" })).rejects.toMatchObject({ code: "denied" });

    Page.write = () => [{ id: 3 }, { team: 7 }];
    await expect(serve({
      v: 1, op: "insert", type: "Page", data: { id: 3, owner: 2, slug: "a", team: 9 }, conflict: { on: ["slug"], update: ["id", "team"] }
    })).rejects.toMatchObject({ code: "denied" });

    await expect(db.select("page", [])).resolves.toEqual([row]);
  })

  it("will call a rule for each request with its operation", async () => {
    const { serve, Note } = notes();
    const read = vi.fn(() => true);
    const write = vi.fn((_op: string) => true);

    Note.read = read;
    Note.write = write;

    await serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "a" } });
    await serve({ v: 1, op: "update", type: "Note", id: 1, data: { text: "b" } });
    await serve({ v: 1, op: "select", type: "Note", where: [] });
    await serve({ v: 1, op: "remove", type: "Note", id: 1 });

    expect(read).toHaveBeenCalledTimes(1);
    expect(write.mock.calls).toEqual([["insert"], ["update"], ["delete"]]);
  })

  it("will scope writes by a filter", async () => {
    const { db, serve, all, Note } = notes();

    await db.insert("note", { owner: 2, text: "theirs" });
    Note.write = () => mine;

    await serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "mine" } });
    await serve({ v: 1, op: "update", type: "Note", id: 2, data: { owner: 1, text: "y" } });

    const refused = { code: "denied", message: "No Note with that id is inside its rule." };

    for (const id of [1, 99]) {
      await expect(serve({ v: 1, op: "update", type: "Note", id, data: { text: "x" } })).rejects.toMatchObject(refused);
      await expect(serve({ v: 1, op: "remove", type: "Note", id })).rejects.toMatchObject(refused);
    }

    await expect(all()).resolves.toEqual([{ id: 1, owner: 2, text: "theirs" }, { id: 2, owner: 1, text: "y" }]);
    await expect(serve({ v: 1, op: "update", type: "Note", id: 2, data: { owner: 2 } })).rejects.toMatchObject({ code: "denied", message: "Note.owner is fixed by its rule." });

    await serve({ v: 1, op: "remove", type: "Note", id: 2 });
    await expect(all()).resolves.toHaveLength(1);
  })

  it("will keep a client's entity when its rule holds back the write", async () => {
    const { serve, Note } = notes();

    const Client = class extends Type {
      owner = num();
      text = str();
    };

    Remote.new({ Note: Client }, serve);
    Note.read = () => true;
    Note.write = () => mine;
    await Note.insert({ owner: 2, text: "theirs" });

    const note = await Client.get(1);
    const refused = { code: "denied" };

    await expect(note.set({ text: "x" })).rejects.toMatchObject(refused);
    await expect(Client.update(1, { text: "x" })).rejects.toMatchObject(refused);
    await expect(note.delete()).rejects.toMatchObject(refused);
    await expect(Client.delete(1)).rejects.toMatchObject(refused);

    expect(note.get(null)).toBe(false);
    expect(note.text).toBe("theirs");
  })

  it("will not fill an insert from its rule", async () => {
    const { serve, all, Note } = notes();
    const insert = (data: {}) => serve({ v: 1, op: "insert", type: "Note", data });

    Note.write = () => mine;

    await insert({ owner: 1, text: "x" });
    await expect(insert({ owner: 2, text: "x" })).rejects.toMatchObject({ code: "denied", message: "Note can't take a row outside its rule." });
    await expect(insert({ text: "x" })).rejects.toMatchObject({ code: "invalid", message: "Missing required field: owner" });
    await expect(all()).resolves.toEqual([{ id: 1, owner: 1, text: "x" }]);
  })

  it("will check the row an insert would write against a filter", async () => {
    class Note extends Ruled {
      level = num({ fallback: 1 });
      at = date();
    }

    const db = Memory.new({ Note });
    const serve = Remote.handle(db);
    const insert = (data: {}) => serve({ v: 1, op: "insert", type: "Note", data });

    Note.write = () => ({ level: [notEqual(5), isIn([1, 2])], at: [greaterThan(new Date("2020-01-01")), notNull()] });

    await insert({ at: "2025-01-01T00:00:00.000Z" });

    await expect(insert({ at: "2025-01-01T00:00:00.000Z", level: 5 })).rejects.toMatchObject({ code: "denied", message: "Note can't take a row outside its rule." });
    await expect(insert({ at: new Date("2019-01-01") })).rejects.toThrow("Note can't take a row outside its rule.");
    await expect(db.select("note", [])).resolves.toMatchObject([{ id: 1, level: 1 }]);
  })

  it("will pass through what a rule throws", async () => {
    const { serve, Note } = notes();
    const denied = new Error("Sign in first.");

    Note.read = () => { throw denied };

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toBe(denied);
  })

  it("will refuse a filter holding an undefined value", async () => {
    const { db, serve, all, Note } = notes();
    const session: { user?: number } = {};

    await db.insert("note", { owner: 2, text: "theirs" });
    Note.read = () => ({ owner: session.user });
    Note.write = () => ({ owner: [equal(session.user)] });

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toThrow("Note can't be read.");
    await expect(serve({ v: 1, op: "remove", type: "Note", id: 1 })).rejects.toThrow("Note can't take a delete.");
    await expect(all()).resolves.toHaveLength(1);
  })

  it("will not match a relation by an object without an id", async () => {
    class User extends Type {
      email = str();
    }

    class Post extends Ruled {
      author = one(User);
    }

    const db = Memory.new({ User, Post });
    const serve = Remote.handle(db);

    await db.insert("user", { email: "them" });
    await db.insert("post", { author: 1 });

    const loose = () => ({ author: { id: null } }) as {};

    Post.read = loose;
    Post.write = loose;

    for (const request of [
      { v: 1, op: "select", type: "Post", where: [] },
      { v: 1, op: "insert", type: "Post", data: {} },
      { v: 1, op: "update", type: "Post", id: 1, data: {} },
      { v: 1, op: "remove", type: "Post", id: 1 }
    ]) {
      const error = await serve(request).catch(e => e) as Error & { cause: Error };

      expect(error).toMatchObject({ code: "failed" });
      expect(error.cause.message).toBe("A rule for Post can't match author by an object without an id - give an entity or an id.");
    }

    await expect(db.select("post", [])).resolves.toHaveLength(1);
  })

  it("will return an inserted row its caller can't read", async () => {
    const { serve, Note } = notes();

    Note.read = () => false;
    Note.write = () => mine;

    await expect(serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "x" }, returns: true })).resolves.toEqual({ id: 1, owner: 1, text: "x" });
  })

  it("will refuse a rule's empty filter", async () => {
    const { db, serve, Note } = notes();
    const empty = () => ({ text: asc() });

    await db.insert("note", { id: 1, owner: 1, text: "a" });
    Note.read = () => ({});
    Note.write = op => op == "update" ? empty() : true;

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).rejects.toMatchObject({ code: "denied", message: "Note can't be read." });
    await expect(serve({ v: 1, op: "update", type: "Note", id: 1, data: { text: "b" } })).rejects.toMatchObject({ code: "denied" });
    await expect(serve({ v: 1, op: "insert", type: "Note", data: { id: 2, owner: 1, text: "c" }, conflict: { on: ["id"] }, returns: true })).resolves.toBeUndefined();
    await expect(db.select("note", [])).resolves.toHaveLength(2);
  })

  it("will ignore an order in a rule", async () => {
    const { db, serve, Note } = notes();

    await db.insert("note", { owner: 1, text: "a" });
    Note.read = () => ({ owner: 1, text: asc() });
    Note.write = () => ({ owner: 1, text: asc() });

    await expect(serve({ v: 1, op: "select", type: "Note", where: [] })).resolves.toHaveLength(1);
    await serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "b" } });
    await expect(db.select("note", [])).resolves.toHaveLength(2);
  })

  it("will refuse an upsert taking over a row outside its rule", async () => {
    const { db, serve, all, Note } = notes();

    await db.insert("note", { owner: 2, text: "theirs" });
    Note.write = () => mine;

    await expect(serve({ v: 1, op: "insert", type: "Note", data: { id: 1, owner: 1, text: "x" }, conflict: { on: ["id"], update: ["text"] } })).rejects.toThrow("Note can't take a row outside its rule.");
    await expect(all()).resolves.toEqual([{ id: 1, owner: 2, text: "theirs" }]);
  })

  it("will write nothing to a row that leaves its rule after the check", async () => {
    const { db, serve, all, Note } = notes();
    const after = vi.fn();

    const leave = async () => {
      await Note.update({ id: equal(1) }, { owner: 2 });
      return after;
    };

    Note.write = () => mine;
    Note.read = () => true;
    Note.on({ insert: leave, update: leave, delete: leave });

    for (const request of [
      { op: "update", id: 1, data: { text: "x" } },
      { op: "remove", id: 1 }
    ]) {
      await db.insert("note", { id: 1, owner: 1, text: "a" }, false, { on: ["id"], update: ["owner"] });
      await Note.update({ id: equal(1) }, { owner: 1 });
      after.mockClear();

      await expect(serve({ v: 1, type: "Note", ...request })).rejects.toMatchObject({ code: "denied" });
      expect(after).not.toHaveBeenCalled();
      await expect(all()).resolves.toEqual([{ id: 1, owner: 2, text: "a" }]);
    }

    await Note.update({ id: equal(1) }, { owner: 1 });

    await expect(serve({ v: 1, op: "insert", type: "Note", data: { id: 1, owner: 1, text: "x" }, conflict: { on: ["id"], update: ["text"] } })).rejects.toMatchObject({ code: "denied" });
    expect(after).not.toHaveBeenCalled();
    await expect(all()).resolves.toEqual([{ id: 1, owner: 2, text: "a" }]);
  })

  it("will run update hooks for an upsert onto a row", async () => {
    const { db, serve, all, Note } = notes();
    const locked = new Error("Locked.");
    const update = vi.fn();

    await db.insert("note", { owner: 1, text: "a" });
    Note.read = () => true;
    Note.on({ update });

    for (const rule of [true, mine]) {
      const ask = (text: string) => serve({ v: 1, op: "insert", type: "Note", data: { id: 1, owner: 1, text }, conflict: { on: ["id"], update: ["text"] } });

      Note.write = () => rule;

      await ask("b");
      expect(update).toHaveBeenLastCalledWith({ id: 1, owner: 1, text: "a" }, { id: 1, owner: 1, text: "b" });

      update.mockImplementationOnce(() => { throw locked });
      await expect(ask("c")).rejects.toMatchObject({ code: "failed", cause: locked });
      await expect(all()).resolves.toEqual([{ id: 1, owner: 1, text: "b" }]);

      await ask("a");
    }
  })

  it("will refuse an upsert whose row is deleted meanwhile, under a rule", async () => {
    class Note extends Ruled {
      owner = num();
      text = str();
    }

    class Store extends Memory {
      async insert(...args: Parameters<Memory["insert"]>){
        const stored = await super.insert(...args);

        if (args[3])
          await this.remove("note", 1);

        return stored;
      }
    }

    const db = Store.new({ Note });

    Note.write = () => mine;
    await db.insert("note", { owner: 1, text: "a" });

    await expect(Remote.handle(db)({ v: 1, op: "insert", type: "Note", data: { id: 1, owner: 1, text: "b" }, conflict: { on: ["id"], update: ["text"] } })).rejects.toMatchObject({ code: "denied" });
    await expect(db.select("note", [])).resolves.toEqual([]);
  })

  it("will pass on what a hook throws under a rule", async () => {
    const { db, serve, all, Note } = notes();
    const locked = new Error("Locked.");

    await db.insert("note", { owner: 1, text: "a" });
    Note.write = () => mine;
    Note.on({ update(){ throw locked } });

    await expect(serve({ v: 1, op: "update", type: "Note", id: 1, data: { text: "b" } })).rejects.toMatchObject({ code: "failed", cause: locked });
    await expect(all()).resolves.toEqual([{ id: 1, owner: 1, text: "a" }]);
  })

  it("will default what an upsert names and doesn't give, under a rule", async () => {
    class Page extends Ruled {
      owner = num();
      text = str({ fallback: "blank" });
      note = str(null);
      made = date({ fallback: now });
    }

    const past = new Date(0);
    const db = Memory.new({ Page });

    await db.insert("page", { owner: 1, text: "old", note: "old", made: past });
    Page.write = () => ({ owner: 1 });

    await Remote.handle(db)({ v: 1, op: "insert", type: "Page", data: { id: 1, owner: 1, made: past }, conflict: { on: ["id"], update: ["text", "note", "made"] } });

    const [row] = await db.select("page", []);

    expect(row).toMatchObject({ id: 1, owner: 1, text: "blank", note: null });
    expect(row.made > past).toBe(true);
  })

  it("will hold the row an upsert reaches to the rule", async () => {
    class Page extends Ruled {
      id = key(() => [this.owner, this.slug]);
      owner = num();
      slug = str();
      title = str();
      locked = bool();
    }

    const db = Memory.new({ Page });
    const serve = Remote.handle(db);

    await db.insert("page", { owner: 1, slug: "a", title: "kept", locked: true });
    Page.write = () => ({ owner: 1, locked: notEqual(true) });

    await expect(serve({ v: 1, op: "insert", type: "Page", data: { owner: 1, slug: "a", title: "x", locked: false }, conflict: { on: ["owner", "slug"], update: ["title"] } })).rejects.toThrow("Page can't take a row outside its rule.");
    await expect(db.select("page", [])).resolves.toMatchObject([{ title: "kept" }]);
  })

  it("will hold an upsert's update to the update rule", async () => {
    const { db, serve, all, Note } = notes();
    const upsert = (id: number, update = ["text"], owner = 1) => serve({ v: 1, op: "insert", type: "Note", data: { id, owner, text: "new" }, conflict: { on: ["id"], update } });

    await db.insert("note", { owner: 1, text: "mine" });
    await db.insert("note", { owner: 2, text: "theirs" });

    Note.write = op => op == "insert";

    await expect(upsert(1)).rejects.toThrow("Note can't take an update.");
    await serve({ v: 1, op: "insert", type: "Note", data: { id: 1, owner: 1, text: "new" }, conflict: { on: ["id"] } });

    Note.write = op => op == "insert" || mine;

    await expect(upsert(2)).rejects.toThrow("Note can't take a row outside its rule.");
    await expect(upsert(1, ["text", "owner"], 2)).rejects.toMatchObject({ code: "denied", message: "Note.owner is fixed by its rule." });
    await upsert(1, ["text", "owner"]);

    await expect(all()).resolves.toEqual([{ id: 1, owner: 1, text: "new" }, { id: 2, owner: 2, text: "theirs" }]);
  })

  it("will check an upsert against the row its key reaches", async () => {
    class Page extends Ruled {
      owner = num();
      slug = str(unique, { fallback: "home" });
      alias = str(unique, null);
      text = str();
    }

    const db = Memory.new({ Page });
    const serve = Remote.handle(db);
    const upsert = (data: {}, on: string) => serve({ v: 1, op: "insert", type: "Page", data: { owner: 1, ...data }, conflict: { on: [on], update: ["text"] } });

    await db.insert("page", { owner: 2, slug: "home", text: "theirs" });
    Page.write = () => ({ owner: 1 });

    await expect(upsert({ text: "x" }, "slug")).rejects.toThrow("Page can't take a row outside its rule.");

    await upsert({ text: "mine", slug: "b", alias: null }, "alias");
    await upsert({ text: "mine", slug: "c" }, "alias");

    await expect(db.select("page", [])).resolves.toMatchObject([{ text: "theirs" }, { slug: "b" }, { slug: "c" }]);
  })

  it("will refuse an upsert on anything but the id or one unique property", async () => {
    class Page extends Ruled {
      owner = num();
      slug = str(unique);
      alias = str(unique);
      text = str();
    }

    class Part extends Ruled {
      id = key(() => [this.page, this.slug]);
      page = num();
      slug = str();
    }

    const db = Memory.new({ Page, Part });
    const serve = Remote.handle(db);
    const refused = { code: "invalid", message: "Page can only upsert on its id or one unique property." };
    const upsert = (on: string[]) => serve({ v: 1, op: "insert", type: "Page", data: { owner: 1, slug: "a", alias: "a", text: "theirs" }, conflict: { on } });
    const part = (on: string[]) => serve({ v: 1, op: "insert", type: "Part", data: { page: 1, slug: "a" }, conflict: { on } });

    await db.insert("page", { owner: 2, slug: "b", alias: "b", text: "theirs" });
    Page.write = () => ({ owner: 1 });
    Part.write = () => true;

    await expect(upsert(["text"])).rejects.toMatchObject(refused);
    await expect(upsert(["slug", "alias"])).rejects.toMatchObject(refused);
    await expect(upsert(["id", "id"])).rejects.toMatchObject(refused);
    await expect(part(["page"])).rejects.toMatchObject({ code: "invalid" });
    await expect(part(["page", "page"])).rejects.toMatchObject({ code: "invalid" });

    await expect(db.select("page", [])).resolves.toHaveLength(1);
  })

  it("will compare dates and relations by value", async () => {
    class User extends Type {
      name = str();
    }

    class Post extends Ruled {
      day = date();
      author = one(User);
      editor = one(User, null);
    }

    const db = Memory.new({ User, Post });
    const serve = Remote.handle(db);
    const [ann, bob] = await Promise.all([User.new({ name: "Ann" }), User.new({ name: "Bob" })]);
    const insert = (editor?: unknown) => serve({ v: 1, op: "insert", type: "Post", data: { day: new Date("2020-01-01"), author: ann.id, editor } });
    const hooked = vi.fn();

    Post.write = () => ({ day: new Date("2020-01-01"), author: ann, editor: [notEqual(bob), isIn([ann, null])] });
    Post.on({ insert: hooked });

    await insert(ann.id);

    expect(hooked).toHaveBeenCalledTimes(1);
    await expect(insert(bob.id)).rejects.toThrow("Post can't take a row outside its rule.");

    Post.write = () => ({ author: { id: undefined, name: "Cy" } });

    await expect(insert(ann.id)).rejects.toMatchObject({ code: "failed" });

    Post.write = () => ({ editor: notEqual({ name: "Bob" } as never) });

    await expect(insert(ann.id)).rejects.toMatchObject({ code: "failed" });
    await expect(db.select("user", [])).resolves.toHaveLength(2);
  })

  it("will fail a rule that is not a filter", async () => {
    const { serve, Note } = notes();
    const returned = () => {};

    Note.read = () => new Date() as never;
    Note.write = (() => returned) as never;

    for (const request of [{ op: "select", where: [] }, { op: "remove", id: 1 }])
      await expect(serve({ v: 1, type: "Note", ...request })).rejects.toMatchObject({ code: "failed" });

    const error = await serve({ v: 1, op: "remove", type: "Note", id: 1 }).catch(e => e) as Error & { cause: Error };

    expect(error.cause.message).toBe(`A rule for Note returned ${returned} - return true, false, a filter or a list of them.`);
  })

  it("will return an upsert's row only where it can be read", async () => {
    const { db, serve, Note } = notes();
    const upsert = (id: number) => serve({ v: 1, op: "insert", type: "Note", data: { id, owner: 1, text: "new" }, returns: true, conflict: { on: ["id"], update: ["text"] } });

    await db.insert("note", { owner: 1, text: "a" });
    await db.insert("note", { owner: 2, text: "b" });

    Note.write = () => true;

    await expect(upsert(1)).resolves.toBeUndefined();

    Note.read = () => ({ text: "old" });

    await expect(upsert(2)).resolves.toBeUndefined();

    Note.read = () => ({ owner: 1 });

    await expect(upsert(2)).resolves.toBeUndefined();
    await expect(upsert(3)).resolves.toEqual({ id: 3, owner: 1, text: "new" });
    await expect(serve({ v: 1, op: "insert", type: "Note", data: { owner: 1, text: "d" }, returns: true, conflict: { on: ["id"] } })).resolves.toEqual({ id: 4, owner: 1, text: "d" });

    const denied = new Error("Sign in first.");

    Note.read = () => { throw denied };

    await expect(upsert(5)).rejects.toBe(denied);
    await expect(db.select("note", [])).resolves.toHaveLength(4);
  })

  it("will inherit a parent's rule, or replace it", async () => {
    class Owned extends Type {
      static user = 1;
      owner = num();
      text = str();

      static read(): Type.Rule<Owned> {
        return { owner: this.user };
      }
    }

    class Note extends Owned {}

    class Draft extends Owned {
      stage = num();

      static read(): Type.Rule<Draft> {
        const rule: Type.Rule<Draft> = super.read();

        return typeof rule == "object" ? { ...rule, stage: 1 } : rule;
      }
    }

    class Public extends Owned {
      static read(){
        return true;
      }
    }

    Note.table = "note";
    Public.table = "public";

    const db = Memory.new({ Note, Draft, Public });
    const serve = Remote.handle(db);
    const texts = async (type: string) => (await serve({ v: 1, op: "select", type, where: [] }) as { text: string }[]).map(row => row.text);

    for (const table of ["note", "draft", "public"]) {
      await db.insert(table, { owner: 1, text: "a", stage: 1 });
      await db.insert(table, { owner: 1, text: "b", stage: 2 });
      await db.insert(table, { owner: 2, text: "c", stage: 1 });
    }

    await expect(texts("Note")).resolves.toEqual(["a", "b"]);
    await expect(texts("Draft")).resolves.toEqual(["a"]);
    await expect(texts("Public")).resolves.toEqual(["a", "b", "c"]);
  })

  it("will not serve by a rule that is not a function", async () => {
    const { serve, Note } = notes();

    const select = { op: "select", where: [] };
    const cases = [
      [select, "read", true],
      [select, "read", false],
      [{ op: "remove", id: 1 }, "write", mine]
    ] as const;

    for (const [request, key, value] of cases) {
      Note.write = () => true;
      Object.assign(Note, { [key]: value });

      const error = await serve({ v: 1, type: "Note", ...request }).catch(e => e) as Remote.Error;

      expect(error.code).toBe("failed");
      expect((error.cause as Error).message).toBe(`Note.${key} must be a function returning a rule.`);
    }
  })

  it("will fail a request whose rule is not a filter", async () => {
    const { serve, Note } = notes();
    const cause = (rule: unknown) => {
      Note.read = () => rule as true;

      return serve({ v: 1, op: "select", type: "Note", where: [] }).catch((error: Remote.Error) => (
        [error.code, (error.cause as Error).message]
      ));
    };

    expect(await cause(Promise.resolve(true))).toEqual(["failed", "A rule for Note returned a promise - return true, false, a filter or a list of them."]);
    expect(await cause(1)).toEqual(["failed", "A rule for Note returned 1 - return true, false, a filter or a list of them."]);
    expect(await cause({ author: 1 })).toEqual(["failed", "A rule for Note names author, which it does not have."]);
  })
})

describe("serve", () => {
  function notes(){
    class Note extends Ruled {
      owner = num();
      text = str();
      at = date({ fallback: new Date(5) });
    }

    const db = Memory.new({ Note });

    return { db, Note };
  }

  it("will answer a request by property, decoded", async () => {
    const { Note } = notes();

    Note.read = () => ({ owner: 1 });
    Note.write = () => true;

    await expect(Note["server"](AT)({ v: 1, op: "insert", data: { owner: 1, text: "a" }, returns: true })).resolves.toEqual({ data: { id: 1, owner: 1, text: "a", at: new Date(5) } });
    await Note["server"](AT)({ v: 1, op: "insert", data: { owner: 2, text: "b" } });
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ data: [{ id: 1, owner: 1, text: "a", at: new Date(5) }] });
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [], limit: 1, type: "Other" })).resolves.toMatchObject({ data: [{ id: 1 }] });
  })

  it("will answer an update's stored row where it can be read", async () => {
    const { Note } = notes();
    Note.read = () => ({ owner: 1 });
    Note.write = () => true;
    const update = (data: {}) => Note["server"](AT)({ v: 1, op: "update", id: 1, data });

    await Note.insert({ owner: 1, text: "a" });

    await expect(update({ text: "b" })).resolves.toEqual({ data: { id: 1, owner: 1, text: "b", at: new Date(5) } });
    await expect(update({ owner: 2 })).resolves.toEqual({ data: undefined });

    Note.read = undefined;

    await expect(update({ text: "c" })).resolves.toEqual({ data: undefined });
    await expect(Note.query()).resolves.toMatchObject([{ text: "c", owner: 2 }]);
  })

  it("will keep an internal property on the server", async () => {
    class Account extends Ruled {
      name = str();
      hash = str(null, internal);
      tier = str(internal, { fallback: "free" });
    }

    const db = Memory.new({ Account });
    const serve = Remote.handle(db);

    Account.read = () => ({ tier: "free" });
    Account.write = () => true;

    await db.insert("account", { name: "Ann", hash: "secret", tier: "free" });
    await db.insert("account", { name: "Ben", tier: "paid" });

    await expect(Account["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ data: [{ id: 1, name: "Ann" }] });
    await expect(serve({ v: 1, op: "select", type: "Account", where: [] })).resolves.toEqual([{ id: 1, name: "Ann" }]);
    await expect(Account["server"](AT)({ v: 1, op: "select", where: [["hash", "LIKE", "s%"]] })).resolves.toEqual({ error: { code: "unknown", message: "Account.hash isn't available to clients - it is internal, or not a stored property." } });
    await expect(Account["server"](AT)({ v: 1, op: "select", where: [["hush", "LIKE", "s%"]] })).resolves.toEqual({ error: { code: "unknown", message: "Account.hush isn't available to clients - it is internal, or not a stored property." } });
    await expect(Account["server"](AT)({ v: 1, op: "update", id: 1, data: { hash: "x" } })).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { name: "Cy", hash: "x" } })).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { name: "Cy" }, conflict: { on: ["hash"] } })).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { name: "Cy" }, returns: true })).resolves.toEqual({ data: { id: 3, name: "Cy" } });
    await expect(Account["server"](AT)({ v: 1, op: "update", id: 1, data: { name: "Anne" } })).resolves.toEqual({ data: { id: 1, name: "Anne" } });
    await expect(Account["server"](AT)({ v: 1, op: "schema" })).resolves.toEqual({ data: { name: "Account", key: ["id"], fields: { id: expect.anything(), name: { type: "str" } }, order: [["id", "desc"]], at: expect.any(String), related: {} } });
    await expect(Account.get(1)).resolves.toMatchObject({ name: "Anne", hash: "secret", tier: "free" });
  })

  it("will not order by an internal property", async () => {
    class Entry extends Ruled {
      text = str();
      made = date.created(internal);
    }

    const db = Memory.new({ Entry });
    const serve = Remote.handle(db);

    Entry.read = () => true;
    Entry.write = () => true;

    await db.insert("entry", { text: "a", made: new Date(3) });
    await db.insert("entry", { text: "b", made: new Date(1) });
    await db.insert("entry", { text: "c", made: new Date(2) });

    const unknown = { code: "unknown", message: "Entry.made isn't available to clients - it is internal, or not a stored property." };

    await expect(Entry["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ data: [{ id: 3, text: "c" }, { id: 2, text: "b" }, { id: 1, text: "a" }] });
    await expect(Entry["server"](AT)({ v: 1, op: "select", where: [["made", "asc"]] })).resolves.toEqual({ error: unknown });
    await expect(Entry["server"](AT)({ v: 1, op: "select", where: [], limit: 3 })).resolves.toEqual({ data: [{ id: 3, text: "c" }, { id: 2, text: "b" }, { id: 1, text: "a" }] });
    await expect(serve({ v: 1, op: "select", type: "Entry", where: [], limit: 1, offset: 1 })).resolves.toEqual([{ id: 2, text: "b" }]);
    await expect(serve({ v: 1, op: "select", type: "Entry", where: [["made", "desc"]] })).rejects.toMatchObject(unknown);
  })

  it("will refuse a request naming an internal property the server fills", async () => {
    class Account extends Ruled {
      name = str();
      tier = str(internal, { fallback: "free" });
      at = date.updated(internal);
    }

    const db = Memory.new({ Account });

    Account.read = () => true;
    Account.write = () => true;

    await db.insert("account", { name: "Ann", tier: "paid", at: new Date(1) });

    const unknown = { error: { code: "unknown", message: "Account.tier isn't available to clients - it is internal, or not a stored property." } };

    await expect(Account["server"](AT)({ v: 1, op: "update", id: 1, data: { tier: "free" } })).resolves.toEqual(unknown);
    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { name: "Ben", tier: "paid" } })).resolves.toEqual(unknown);
    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { id: 1, name: "Ann" }, conflict: { on: ["id"], update: ["tier"] } })).resolves.toEqual(unknown);
    await expect(db.select("account", [])).resolves.toEqual([{ id: 1, name: "Ann", tier: "paid", at: new Date(1) }]);
  })

  it("will not take an insert needing an internal value", async () => {
    class Account extends Ruled {
      name = str();
      hash = str(internal);
    }

    class Guest extends Type {
      name = str();
      hash = str(internal, { fallback: "none" });
    }

    Memory.new({ Account });

    const db = open(Memory.new({ Guest }));

    Account.read = () => true;
    Account.write = () => true;

    await expect(Account["server"](AT)({ v: 1, op: "insert", data: { name: "Ann" } })).resolves.toEqual({ error: { code: "denied", message: "Account can't take an insert." } });
    await expect(Guest["server"](AT)({ v: 1, op: "insert", data: { name: "Ben" }, returns: true })).resolves.toEqual({ data: { id: 1, name: "Ben" } });
    await expect(db.select("guest", [])).resolves.toEqual([{ id: 1, name: "Ben", hash: "none" }]);
  })

  it("will leave internal properties out of what a client sends", async () => {
    class Account extends Ruled {
      name = str(unique);
      tier = str(internal, { fallback: "free" });
      made = date.created(internal);
      at = date.updated(internal);
    }

    const server = open(Memory.new({ Account }));
    const serve = Remote.handle(server);
    const send = vi.fn((request: Remote.Request) => serve(structuredClone(request)));

    class Local extends Type {
      name = str(unique);
      tier = str(internal, { fallback: "free" });
      made = date.created(internal);
      at = date.updated(internal);
    }

    Remote.new({ Account: Local }, send);

    await Local.insert({ name: "Ann", tier: "paid" });
    await Local.insert({ name: "Ann" }, { on: "name", conflict: "update" });
    await Local.update(1, { name: "Anne" });

    await expect(Local.query()).resolves.toEqual([{ id: 1, name: "Anne" }]);

    for (const [request] of send.mock.calls)
      expect(JSON.stringify(request)).not.toMatch(/tier|made|"at"/);

    await expect(server.select("account", [])).resolves.toMatchObject([{ id: 1, name: "Anne", tier: "free" }]);

    send.mockClear();
    await expect(Local.update(1, { tier: "paid" })).rejects.toMatchObject({ code: "denied", message: "Account.tier can't be written." });

    expect(send).not.toHaveBeenCalled();
    await expect(Local.where({}, 1)).resolves.toMatchObject([{ id: 1 }]);

    for (const [request] of send.mock.calls)
      expect(JSON.stringify(request)).not.toMatch(/tier|made|"at"/);
  })

  it("will throw for an internal property in expose", () => {
    class Account extends Ruled {
      hash = str(null, internal);
    }

    const db = Memory.new({ Account });

    expect(() => Remote.handle(db, { expose: { Account: ["hash"] } })).toThrow("Account.hash in expose is internal.");
  })

  it("will send a read-only property and refuse to set it", async () => {
    class User extends Ruled {
      name = str(unique);
      admin = bool({ write: false, fallback: false });
      made = date.created({ write: false });
      slug = str(null, unique, { write: false });
    }

    const db = Memory.new({ User });
    const serve = Remote.handle(db);
    const denied = (name: string) => ({ error: { code: "denied", message: `User.${name} can't be written.` } });

    User.read = () => true;
    User.write = () => ({ admin: false });

    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann" }, returns: true })).resolves.toMatchObject({ data: { id: 1, name: "Ann", admin: false } });

    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ben", admin: false } })).resolves.toEqual(denied("admin"));
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ben", made: new Date(1) } })).resolves.toEqual(denied("made"));
    await expect(User["server"](AT)({ v: 1, op: "update", id: 1, data: { admin: true } })).resolves.toEqual(denied("admin"));
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { id: 1, name: "Ann" }, conflict: { on: ["id"], update: ["admin"] } })).resolves.toEqual(denied("admin"));
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ben" }, conflict: { on: ["slug"] } })).resolves.toEqual(denied("slug"));
    await expect(serve({ v: 1, op: "update", type: "User", id: 1, data: { admin: true } })).rejects.toMatchObject(denied("admin").error);

    await expect(User["server"](AT)({ v: 1, op: "select", where: [["admin", "=", false], ["made", "asc"]] })).resolves.toMatchObject({ data: [{ id: 1, admin: false }] });
    await expect(User["server"](AT)({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { fields: { name: { write: undefined }, admin: { type: "bool", read: undefined, write: false } } } });

    await User.update(1, { admin: true });
    await expect(User.get(1)).resolves.toMatchObject({ admin: true });
  })

  it("will take a write-only property and never read it back", async () => {
    class User extends Ruled {
      name = str();
      pin = str(unique, { read: false });
    }

    const db = Memory.new({ User });
    const denied = { error: { code: "denied", message: "User.pin can't be read." } };

    User.read = () => true;
    User.write = () => true;

    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann", pin: "1234" }, returns: true })).resolves.toEqual({ data: { id: 1, name: "Ann" } });
    await expect(User["server"](AT)({ v: 1, op: "update", id: 1, data: { pin: "5678" } })).resolves.toEqual({ data: { id: 1, name: "Ann" } });
    await expect(User["server"](AT)({ v: 1, op: "select", where: [["pin", "=", "5678"]] })).resolves.toEqual(denied);
    await expect(User["server"](AT)({ v: 1, op: "select", where: [["pin", "asc"]] })).resolves.toEqual(denied);
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ben", pin: "5678" }, conflict: { on: ["pin"], update: ["name"] } })).resolves.toEqual(denied);
    await expect(User["server"](AT)({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { fields: { pin: { type: "str", read: false } } } });
    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "Ann", pin: "5678" }]);
  })

  it("will not let a client choose a key it can't write", async () => {
    class Seat extends Ruled {
      id = key(() => [this.room, this.row]);
      room = num();
      row = num({ write: false });
    }

    class Token extends Ruled {
      id = key({ write: false });
      name = str();
    }

    class Code extends Ruled {
      id = key({ datatype: "text", write: false });
    }

    class Ticket extends Ruled {
      id = key({ datatype: "uuid", write: false });
    }

    Memory.new({ Seat, Token, Code, Ticket });

    for (const type of [Seat, Token, Code, Ticket]) {
      type.read = () => true;
      type.write = () => true;
    }

    await expect(Code["server"](AT)({ v: 1, op: "insert", data: {} })).resolves.toEqual({ error: { code: "denied", message: "Code can't take an insert." } });
    await expect(Ticket["server"](AT)({ v: 1, op: "insert", data: {}, returns: true })).resolves.toEqual({ data: { id: expect.any(String) } });
    await expect(Seat["server"](AT)({ v: 1, op: "insert", data: { room: 1, row: 2 }, conflict: { on: ["room", "row"] } })).resolves.toMatchObject({ error: { code: "denied", message: "Seat.row can't be written." } });
    await expect(Token["server"](AT)({ v: 1, op: "insert", data: { id: 9, name: "a" } })).resolves.toEqual({ error: { code: "denied", message: "Token.id can't be written." } });
    await expect(Token["server"](AT)({ v: 1, op: "insert", data: { name: "a" }, returns: true })).resolves.toEqual({ data: { id: 1, name: "a" } });
    await expect(Token["server"](AT)({ v: 1, op: "update", id: 1, data: { name: "b" } })).resolves.toEqual({ data: { id: 1, name: "b" } });
    await expect(Seat["server"](AT)({ v: 1, op: "insert", data: { room: 1 } })).resolves.toEqual({ error: { code: "denied", message: "Seat can't take an insert." } });

    await Seat.insert({ room: 1, row: 2 });
    await expect(Seat["server"](AT)({ v: 1, op: "remove", id: { room: 1, row: 2 } })).resolves.toEqual({ data: undefined });
    await expect(Seat.query()).resolves.toEqual([]);
  })

  it("will hold a relation, preset or upsert to what its column allows", async () => {
    const locked = str.and({ write: false });

    class Org extends Type {
      name = str();
    }

    class User extends Ruled {
      name = str(unique);
      org = one(Org, null, { write: false });
      boss = one(Org, null, { read: false });
      role = locked({ fallback: "guest" });
      pin = str(null, { read: false });
    }

    const db = open(Memory.new({ Org, User }));

    User.read = () => true;
    User.write = () => true;

    await Org.insert({ name: "Acme" });

    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann", org: 1 } })).resolves.toMatchObject({ error: { code: "denied", message: "User.org can't be written." } });
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann", role: "admin" } })).resolves.toMatchObject({ error: { code: "denied" } });
    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann", boss: 1 }, returns: true })).resolves.toEqual({ data: { id: 1, name: "Ann", org: null, role: "guest" } });
    await expect(User["server"](AT)({ v: 1, op: "select", where: [["boss", "=", 1]] })).resolves.toMatchObject({ error: { code: "denied", message: "User.boss can't be read." } });

    await expect(User["server"](AT)({ v: 1, op: "insert", data: { name: "Ann", pin: "1234" }, returns: true, conflict: { on: ["name"], update: ["pin"] } })).resolves.toEqual({ data: { id: 1, name: "Ann", org: null, role: "guest" } });
    await expect(db.select("user", [])).resolves.toMatchObject([{ id: 1, pin: "1234", boss_id: 1 }]);
  })

  it("will answer for a class its relations lead to by that class's rules alone, served or not", async () => {
    class Org extends Ruled {
      name = str();
      secret = str(null, internal);
    }

    class Team extends Ruled {
      org = one(Org);
    }

    class User extends Ruled {
      team = one(Team, null);
      hidden = one(Hidden, null, internal);
    }

    class Hidden extends Ruled {}
    class Other extends Ruled {}

    Memory.new({ Org, Team, User, Other, Hidden });

    for (const type of [Org, User, Other, Hidden])
      type.read = () => true;

    await Org.insert({ name: "Acme", secret: "s" });

    const ask = User["server"]({ address: "/user" });
    const select = (of: unknown, rest = {}) => ask({ v: 1, op: "select", where: [], of, ...rest });
    const related = async () => (await ask({ v: 1, op: "schema" }) as any).data.related;

    await expect(select("Org")).resolves.toEqual({ data: [{ id: 1, name: "Acme" }] });
    await expect(select("User")).resolves.toEqual({ data: [] });
    await expect(select("Team")).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(select("Org", { op: "schema" })).resolves.toMatchObject({ data: { name: "Org", related: {} } });
    await expect(select("Org", { op: "insert", data: { name: "b" } })).resolves.toMatchObject({ error: { code: "denied" } });

    for (const [of, shown] of [["Other", '"Other"'], ["Hidden", '"Hidden"'], [null, "null"], [{}, "{}"]] as const)
      await expect(select(of)).resolves.toEqual({ error: { code: "unknown", message: `User has no relation to ${shown} it can answer for.` } });

    expect(Object.keys(await related())).toEqual(["Org"]);

    Org.read = () => ({ name: "none" });
    await expect(select("Org")).resolves.toEqual({ data: [] });

    Org.read = () => false;
    await expect(select("Org")).resolves.toMatchObject({ error: { code: "denied" } });
    expect(await related()).toEqual({});
  });

  it("will tell an unserved class the same way from every class that leads to it, and from its namesake elsewhere", async () => {
    const world = () => {
      class Team extends Ruled {}
      class User extends Ruled { team = one(Team); }
      class Post extends Ruled { team = one(Team); }

      for (const type of [Team, User, Post])
        type.read = () => true;

      return { Team, User, Post };
    };
    const at = async (type: typeof Ruled) => (await type["server"]({ address: `/${type.name}` })({ v: 1, op: "schema" }) as any).data.fields.team.at;
    const [a, b, c] = [world(), world(), world()];
    const serve = (type: typeof Ruled) => type["server"]({ address: "/x" })({ v: 1, op: "schema" }) as any;

    class Extra extends Ruled {}

    Memory.new({ ...a, Extra });
    Memory.new({ ...b, Extra: class extends Ruled {} });
    Memory.new({ ...c });

    const key = await at(a.User);

    expect(key).toMatch(/^\w+(\.\d+)?\/Team$/);
    expect(await at(a.Post)).toBe(key);
    expect((await serve(a.Team)).data.at).toBe(key);
    expect(new Set([key, await at(b.User), await at(c.User)]).size).toBe(3);
  });

  it("will roll back a transaction around a refused request", async () => {
    class Note extends Ruled { text = str(); }

    const db = Memory.new({ Note });

    Note.read = () => true;

    const around = (request: object) => db.transaction(async () => {
      await Note.insert({ text: "before" });
      return Note["server"]({ address: "/note" })({ v: 1, ...request });
    });

    await expect(around({ op: "insert", data: { text: "a" } })).resolves.toMatchObject({ error: { code: "denied" } });
    expect(await Note.count()).toBe(0);

    await expect(around({ op: "nothing" })).resolves.toMatchObject({ error: { code: "malformed" } });
    expect(await Note.count()).toBe(1);
  });

  it("will not answer for a class with its own server", async () => {
    class Team extends Ruled {
      name = str();

      static server(served: { address: string }){
        return super.server(served);
      }
    }

    class User extends Ruled {
      team = one(Team);
    }

    Memory.new({ Team, User });

    for (const type of [Team, User]) {
      type.read = () => true;
      type.write = () => true;
    }

    await Team.insert({ name: "a" });

    const direct = Team["server"]({ address: "/team" });
    const ask = User["server"]({ address: "/user" });

    await expect(ask({ v: 1, op: "remove", id: 1, of: "Team" })).resolves.toMatchObject({ error: { code: "unknown" } });
    await expect(ask({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { related: {} } });
    await expect(direct({ v: 1, op: "select", where: [] })).resolves.toEqual({ data: [{ id: 1, name: "a" }] });
  });

  it("will not answer for one of two classes of a name", async () => {
    const [A, B] = [0, 1].map(() => class Twin extends Ruled { name = str(); });

    class Pair extends Ruled {
      a = one(A);
      b = one(B);
    }

    Memory.new({ A, B, Pair });

    for (const [i, type] of [A, B, Pair].entries()) {
      type.read = () => true;
      type["server"]({ address: `/${i}` });
    }

    const ask = Pair["server"](AT);

    await expect(ask({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { related: {} } });
    await expect(A["server"](AT)({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { name: "Twin", at: expect.any(String) } });
    await expect(ask({ v: 1, op: "select", where: [], of: "Twin" })).resolves.toMatchObject({ error: { code: "unknown" } });
  });

  it("will keep to the server which class has a static subset", async () => {
    class Person extends Ruled {
      name = str();
    }

    class Admin extends Person {
      static subset = { name: "Ann" };
    }

    class Post extends Ruled {
      author = one(Admin);
      title = str();
    }

    const db = open(Memory.new({ Person, Post }));
    const failed = { code: "failed", message: "Request failed.", cause: expect.objectContaining({ message: expect.stringContaining("Admin has a static subset") }) };
    const post = { v: 1, op: "insert", type: "Post", data: { title: "a", author: 1 } };

    for (const request of [
      { op: "schema" },
      { op: "select", where: [] },
      { op: "insert", data: { name: "Ann" } },
      { op: "update", id: 1, data: { name: "Ann" } },
      { op: "remove", id: 1 }
    ])
      await expect(Admin["server"](AT)({ v: 1, ...request })).rejects.toMatchObject(failed);

    await expect(Post["server"](AT)({ v: 1, op: "schema" })).rejects.toMatchObject(failed);
    await expect(Post["server"](AT)(post)).rejects.toMatchObject(failed);
    await expect(Post["server"](AT)({ v: 1, op: "query", tree: { tables: [{ type: "Post" }, { from: [0, "author"] }], returns: { o: { f: [1, "name"] } } }, args: [] })).rejects.toMatchObject(failed);
    await expect(Remote.handle(db)(post)).rejects.toMatchObject(failed);

    await expect(Person["server"](AT)({ v: 1, op: "insert", data: { name: "Ben" }, returns: true })).resolves.toEqual({ data: { id: 1, name: "Ben" } });
    await expect(db.select("post", [])).resolves.toEqual([]);
  });

  it("will tell an alias from its class, and two classes bound under one name apart", async () => {
    class Post extends Ruled {
      live = bool({ fallback: true });
    }

    class Live extends Post {}

    const [A, B] = ["a", "b"].map(table => class Twin extends Ruled { static table = table; });

    Memory.new([Post, A, B]);

    const at = async (type: typeof Ruled) => {
      type.read = () => true;

      return (await type["server"](AT)({ v: 1, op: "schema" }) as any).data.at;
    };

    expect(await at(Live)).toBe(`${await at(Post)}/Live`);
    expect(await at(B)).toBe(`${await at(A)}.1`);
  });

  it("will describe a relation to a class on no connection as one it can't answer for", async () => {
    class Loose extends Ruled { static connection = undefined as any; }
    class Holder extends Ruled { loose = one(Loose, null); }

    Memory.new({ Holder });
    Holder.read = Loose.read = () => true;

    const { data } = await Holder["server"](AT)({ v: 1, op: "schema" }) as any;

    expect(data.fields.loose).toMatchObject({ to: "Loose", at: undefined });
    expect(data.related).toEqual({});
  });

  it("will tell a connection made again from one still there, and not from one destroyed", async () => {
    const make = async () => {
      class Again extends Ruled {}

      const db = Memory.new({ Again });

      Again.read = () => true;

      return { db, at: (await Again["server"](AT)({ v: 1, op: "schema" }) as any).data.at };
    };

    const first = await make();
    const second = await make();

    expect(second.at).not.toBe(first.at);
    first.db.set(null);
    expect((await make()).at).toBe(first.at);
  });

  it("will not settle a refused write on a loaded entity", async () => {
    class User extends Ruled {
      admin = bool({ write: false, fallback: false });
      seen = date.updated({ write: false });
      name = str();
    }

    class Local extends User {}

    const serve = Remote.handle(open(Memory.new({ User })));

    User.read = () => true;
    User.write = () => true;

    const send = vi.fn((request: Remote.Request) => serve(structuredClone(request)));

    Remote.new({ User: Local }, send);

    await Local.insert({ name: "Ann" });

    const user = await Local.one({ id: 1 });

    await expect(user.set({ admin: true })).rejects.toThrow("User.admin can't be written.");
    await expect(Local.update(1, { admin: true })).rejects.toThrow("User.admin can't be written.");
    expect(user.admin).toBe(false);

    await user.set({ name: "Anne" });
    expect(user.name).toBe("Anne");

    send.mockClear();
    await Local.update(1, { seen: new Date(5) });
    expect(send).not.toHaveBeenCalled();
  })

  it("will drop what expose hides, whichever way it is shared", async () => {
    class User extends Ruled {
      name = str();
      admin = bool({ write: false, fallback: false });
      pin = str({ read: false, fallback: "0000" });
    }

    const db = open(Memory.new({ User }));
    const serve = Remote.handle(db, { expose: { User: ["name"] } });

    await serve({ v: 1, op: "insert", type: "User", data: { name: "Ann", admin: true, pin: "1234" } });

    await expect(db.select("user", [])).resolves.toEqual([{ id: 1, name: "Ann", admin: false, pin: "0000" }]);
  })

  it("will leave out what a client can't write or order by", async () => {
    const fields = () => class extends Ruled {
      name = str(unique);
      admin = bool({ write: false, fallback: false });
      made = date.created({ read: false });
    };

    const Account = fields();
    const Local = fields();
    const server = open(Memory.new({ Account }));
    const serve = Remote.handle(server);
    const send = vi.fn((request: Remote.Request) => serve(structuredClone(request)));

    Remote.new({ Account: Local }, send);

    await Local.insert({ name: "Ann", admin: true });
    await Local.insert({ name: "Ann", admin: true }, { on: "name", conflict: "update" });
    await expect(Local.query({}, 1)).resolves.toMatchObject([{ id: 1, name: "Ann", admin: false }]);

    for (const [request] of send.mock.calls)
      expect(JSON.stringify(request)).not.toMatch(/admin|made","(asc|desc)/);
  })

  it("will read a key marked internal", async () => {
    class Seat extends Ruled {
      id = key(() => [this.room, this.row]);
      room = num(internal);
      row = num(internal);
    }

    class Token extends Ruled {
      id = key(internal);
    }

    Memory.new({ Seat, Token });
    Seat.read = () => true;
    Seat.write = () => true;
    Token.read = () => true;
    Token.write = () => true;

    await expect(Seat["server"](AT)({ v: 1, op: "insert", data: { room: 1, row: 2 } })).resolves.toMatchObject({ error: { code: "denied" } });
    await Seat.insert({ room: 1, row: 2 });
    await Token["server"](AT)({ v: 1, op: "insert", data: {} });

    await expect(Seat["server"](AT)({ v: 1, op: "select", where: [["room", "=", 1]] })).resolves.toEqual({ data: [{ room: 1, row: 2 }] });
    await expect(Seat["server"](AT)({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { key: ["room", "row"], fields: { room: { type: "num" }, row: { type: "num" } } } });
    await expect(Token["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ data: [{ id: 1 }] });
    await expect(Token["server"](AT)({ v: 1, op: "schema" })).resolves.toMatchObject({ data: { fields: { id: {} } } });
  })

  it("will send a thousand rows at most", async () => {
    const { db, Note } = notes();

    Note.read = () => true;

    for (let i = 0; i < 1000; i++)
      await db.insert("note", { owner: 1, text: "a" });

    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toMatchObject({ data: { length: 1000 } });
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [], limit: 5000 })).resolves.toMatchObject({ data: { length: 1000 } });

    await db.insert("note", { owner: 1, text: "a" });

    const most = { error: { code: "invalid", message: "Note sends 1000 rows at most - ask for fewer." } };

    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual(most);
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [], limit: 5000 })).resolves.toEqual(most);
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [], limit: 0 })).resolves.toEqual(most);
    await expect(Note["server"](AT)({ v: 1, op: "select", where: [], limit: 1000, offset: 1 })).resolves.toMatchObject({ data: { length: 1000 } });
    await expect(Remote.handle(db)({ v: 1, op: "select", type: "Note", where: [] })).resolves.toHaveLength(1001);
  })

  it("will answer a refusal as a value", async () => {
    const { Note } = notes();

    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ error: { code: "unknown", message: "Type Note is not served by this connection." } });
    await expect(Note["server"](AT)({ v: 1, op: "schema" })).resolves.toEqual({ error: { code: "unknown", message: "Type Note is not served by this connection." } });

    class Loose extends Type {}

    await expect(Loose["server"](AT)({ v: 1, op: "schema" })).resolves.toEqual({ error: { code: "unknown", message: "Type Loose is not served by this connection." } });

    Note.read = () => false;

    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).resolves.toEqual({ error: { code: "denied", message: "Note can't be read." } });
    await expect(Note["server"](AT)({ v: 1, op: "schema" })).resolves.toEqual({ error: { code: "denied", message: "Note can't be read." } });
    await expect(Note["server"](AT)({ v: 99, op: "schema" })).resolves.toMatchObject({ error: { code: "version" } });
    await expect(Note["server"](AT)(Object.assign([], { v: 1, op: "schema" }))).resolves.toMatchObject({ error: { code: "malformed" } });
    await expect(Note["server"](AT)("select")).resolves.toEqual({ error: { code: "malformed", message: "Malformed request." } });
    await expect(Note["server"](AT)({ v: 2, op: "select", where: [] })).resolves.toMatchObject({ error: { code: "version" } });
  })

  it("will say when the database refuses a delete others refer to", async () => {
    class Broken extends Memory {
      prepare(){
        const refuse = () => Promise.reject(new Error("in use"));

        return { all: refuse, run: refuse, toString: () => "" };
      }
    }

    class Strict extends Broken {
      _referenced(_error: unknown): _error is Error {
        return true;
      }
    }

    class Note extends Ruled {
      text = str();
    }

    class Page extends Type {}

    await Broken.new({ Page });
    await expect(Page.delete({ id: 1 })).rejects.toThrow("in use");

    const db = await Strict.new({ Note });

    Note.write = () => ({ text: "a" });
    await db.insert("note", { text: "a" });

    await expect(Query(where => {
      const note = where(Note);
      where(note).delete();
      return note.id;
    })).rejects.toSatisfy(error => error.cause.message == "in use" && Object.keys(error).join() == "code");
    await expect(Note["server"](AT)({ v: 1, op: "remove", id: 1 })).resolves.toEqual({
      error: { code: "referenced", message: "Note is still referenced by other rows." }
    });
  })

  it("will throw a failure and what a rule throws", async () => {
    const { db, Note } = notes();
    Note.write = () => true;
    Note.on({
      delete(){
        throw new Error("disk");
      }
    });

    await db.insert("note", { owner: 1, text: "a" });
    await expect(Note["server"](AT)({ v: 1, op: "remove", id: 1 })).rejects.toMatchObject({ code: "failed", message: "Request failed.", cause: new Error("disk") });

    Note.read = () => { throw new Error("Sign in.") };

    await expect(Note["server"](AT)({ v: 1, op: "select", where: [] })).rejects.toThrow("Sign in.");
  })
})
