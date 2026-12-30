import { describe, expect, it, vi } from 'vitest';

import { bool, date, internal, key, num, str } from '../fields';
import { Memory } from '../memory';
import { one } from '../one';
import { Type as Thin } from '../rpc-runtime';
import { Type } from '../Type';
import { notEqual } from '../where';
import type { Builder } from './Builder';
import { Query } from './Query';
import { now } from './Value';

const AT = { address: "/api/x" };

class Ruled extends Type {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

type Any = any;

function world(){
  class Author extends Ruled {
    name = str();
    org = num();
    hash = str(null, internal);
  }

  class Post extends Ruled {
    author = one(Author);
    editor = one(Author, null);
    title = str();
    views = num({ fallback: 0 });
    made = date({ fallback: new Date(5) });
    note = str(null, internal);
    tag = str(null);
  }

  const db = Memory.new({ Author, Post });
  const sent = vi.fn();

  [Author, Post].forEach(type => type["server"](AT));

  const stand = (served: typeof Type, address = "", name = served.name): Any => Thin["client"]({ address, name }, async (body: Any) => {
    sent(served, body.op);

    return structuredClone(await (served as Any)["server"](AT)(structuredClone(body)));
  });

  return { db, sent, stand, Author, Post, authors: stand(Author), posts: stand(Post) };
}

async function seeded(){
  const made = world();
  const { db, Author, Post } = made;

  Author.read = () => true;
  Post.read = () => true;

  await db.insert("author", { name: "Ann", org: 1, hash: "a" });
  await db.insert("author", { name: "Ben", org: 2, hash: "b" });
  await db.insert("post", { author_id: 1, editor_id: 2, title: "One", views: 5, made: new Date(1), note: "x", tag: "t" });
  await db.insert("post", { author_id: 2, title: "Two", views: 9, made: new Date(2), note: "y" });
  await db.insert("post", { author_id: 1, title: "Three", views: 1, made: new Date(3) });

  return made;
}

describe("client query", () => {
  it("will be a Query while it waits on a schema", async () => {
    const { posts } = await seeded();
    const waiting: Any = Query((where: Any) => where(posts).title);
    const done = vi.fn();

    expect(waiting).toBeInstanceOf(Query);
    expect(String(waiting)).toBe("Query waiting on a class's schema.");
    await expect(waiting.finally(done)).resolves.toHaveLength(3);
    await expect(waiting.catch(done)).resolves.toHaveLength(3);
    expect(done).toHaveBeenCalledTimes(1);

    const { authors } = await seeded();
    const template: Any = Query((where: Any) => (name: Any) => {
      const author = where(authors);

      where(author.name).equal(name);

      return author.org;
    });

    expect(template).toBeInstanceOf(Query);
    await expect(template.call(null, "Ben")).resolves.toEqual([2]);
    await expect(template.apply(null, ["Ann"])).resolves.toEqual([1]);
  })

  it("will select columns of a class from a server module", async () => {
    const { posts } = await seeded();

    const rows = await Query((where: Any) => {
      const post = where(posts);

      where(post.views).over(2);
      where(post.title).asc();

      return { title: post.title, views: post.views };
    });

    expect(rows).toEqual([{ title: "One", views: 5 }, { title: "Two", views: 9 }]);
    expect(Object.isFrozen(rows[0])).toBe(true);
  })

  it("will join through a relation", async () => {
    const { posts } = await seeded();

    const rows = await Query((where: Any) => {
      const post = where(posts);

      where(post.author.name).equal("Ann");
      where(post.id).asc();

      return { title: post.title, by: post.author.name, editor: post.editor };
    });

    expect(rows).toEqual([
      { title: "One", by: "Ann", editor: { id: 2, name: "Ben", org: 2 } },
      { title: "Three", by: "Ann" }
    ]);
  })

  it("will select a table whole, without what is internal", async () => {
    const { posts } = await seeded();

    const rows = await Query((where: Any) => {
      const post = where(posts);

      where(post.id).equal(1);

      return post;
    });

    expect(rows).toEqual([{ id: 1, author: 1, editor: 2, title: "One", views: 5, made: new Date(1), tag: "t" }]);

    const nested = await Query((where: Any) => {
      const post = where(posts);

      where(post.id).under(3);
      where(post.id).asc();

      return { post, by: { who: post.author }, editor: post.editor };
    });

    expect(nested).toEqual([
      { post: expect.objectContaining({ id: 1 }), by: { who: { id: 1, name: "Ann", org: 1 } }, editor: { id: 2, name: "Ben", org: 2 } },
      { post: expect.objectContaining({ id: 2 }), by: { who: { id: 2, name: "Ben", org: 2 } } }
    ]);
    expect(JSON.stringify(nested)).not.toMatch(/hash|note/);
  })

  it("will read a read-only property and leave out a write-only one", async () => {
    const { stand } = world();

    class User extends Ruled {
      admin = bool({ write: false, fallback: false });
      pin = str({ read: false });
    }

    Memory.new({ User });
    User.read = () => true;

    const users = stand(User);

    await User.insert({ pin: "1234", admin: true });

    await expect(Query((where: Any) => where(users))).resolves.toEqual([{ id: 1, admin: true }]);
    await expect(Query((where: Any) => {
      const user = where(users);

      where(user.admin).equal(true);

      return user.id;
    })).resolves.toEqual([1]);
    expect(() => Query((where: Any) => where(users).pin)).toThrow("User.pin can't be used in a Query on a client - the server doesn't send it, or it is not a stored property.");
  })

  it("will throw for a property its server doesn't share, wherever it is read", async () => {
    const { posts, stand } = await seeded();
    const refused = (name: string) => `${name} can't be used in a Query on a client - the server doesn't send it, or it is not a stored property.`;

    await expect(Query((where: Any) => where(posts).note)).rejects.toThrow(refused("Post.note"));

    expect(() => Query((where: Any) => ({ nope: where(posts).nope }))).toThrow(refused("Post.nope"));
    expect(() => Query((where: Any) => { where(where(posts).note).equal("x") })).toThrow(refused("Post.note"));
    expect(() => Query((where: Any) => where(posts).author.hash)).toThrow(refused("Author.hash"));
    expect(() => Query((where: Any) => { where(String(where(posts))) })).not.toThrow(/can't be used/);
    expect(() => Query((where: Any) => { JSON.stringify(where(posts)); Promise.resolve(where(posts)); expect(where(posts).then).toBe(undefined) })).not.toThrow();

    class Pick extends Ruled {
      id: Any = key(() => [this.a, this.b]);
      a = num();
      b = num();
    }

    class Holder extends Ruled {
      pick = one(Pick);
    }

    Memory.new({ Pick, Holder });
    Pick.read = () => true;
    Holder.read = () => true;
    Pick["server"](AT);

    const holders = stand(Holder);

    await expect(Query((where: Any) => where(holders).pick.a)).rejects.toThrow("pick can't be followed in a Query on a client - Pick has a composite key.");

    const picks = stand(Pick);

    await expect(Query((where: Any) => where(picks).a)).resolves.toEqual([]);
    expect(() => Query((where: Any) => where(picks).id)).toThrow("Pick.id can't be used in a Query on a client - its key is composite, so name the parts.");
  })

  it("will not reject unhandled where a refused Query is never awaited", async () => {
    const { posts } = world();
    const unhandled = vi.fn();

    process.on("unhandledRejection", unhandled);

    try {
      String(Query((where: Any) => where(posts).title));
      await new Promise(done => setTimeout(done, 20));
      expect(unhandled).not.toHaveBeenCalled();
    }
    finally {
      process.off("unhandledRejection", unhandled);
    }
  })

  it("will select one column, a missing value as undefined", async () => {
    const { posts } = await seeded();

    const rows = await Query((where: Any) => {
      const post = where(posts);

      where(post.id).asc();

      return post.editor.name;
    });

    expect(rows).toEqual(["Ben", undefined, undefined]);
  })

  it("will count, group, limit and offset", async () => {
    const { posts } = await seeded();

    await expect(Query((where: Any) => { where(posts) })).resolves.toBe(3);

    const some = Query(function (this: Any, where: Any){
      const post = where(posts);

      where(
        where(post.views).over(8),
        where(where(post.views).under(5, true), where(post.title).in(["One", "Three"]))
      );
      where(post.views).desc();
      where(post.tag).not(null);
      where(1);
      this.offset = 0;

      return post.title;
    });

    await expect(some).resolves.toEqual(["One"]);
    await expect(some.one()).resolves.toBe("One");
    expect(String(some)).toMatch("from Post");

    const missing = Query((where: Any) => {
      const post = where(posts);

      where(post.tag).equal(null);
      where(post.id).asc();
      where(1);

      return post.id;
    });

    await expect(missing).resolves.toEqual([2]);
  })

  it("will compute and compare with now", async () => {
    const { posts } = await seeded();

    const rows = await Query((where: Any, fn: Any) => {
      const post = where(posts);

      where(post.made).under(now);
      where(post.views).over(fn.add(post.id, 2));
      where(post.id).asc();

      return { more: fn.mul(fn.neg(post.views), 2), id: post.id };
    });

    expect(rows).toEqual([{ more: -10, id: 1 }, { more: -18, id: 2 }]);
  })

  it("will run a template with its arguments", async () => {
    const { posts } = await seeded();

    const over = Query((where: Any) => (views: Any, title: Any) => {
      const post = where(posts);

      where(post.views).over(views);
      where(post.title).not(title);

      return post.title;
    });

    await expect(over(2, "Two")).resolves.toEqual(["One"]);
    await expect(over(0, "One").get()).resolves.toEqual(["Two", "Three"]);
    await expect(over("x", "One")).rejects.toMatchObject({ name: "RemoteError", code: "invalid" });
  })

  it("will run a template with arguments in math and a list", async () => {
    const { posts } = await seeded();

    const over = Query((where: Any, fn: Any) => (by: Any, one: Any, two: Any) => {
      const post = where(posts);

      where(post.views).over(fn.add(post.id, by));
      where(post.id).in([one, two]);

      return post.title;
    });

    await expect(over(2, 1, 3)).resolves.toEqual(["One"]);
    await expect(over(-9, 2, 3)).resolves.toEqual(["Two", "Three"]);
  })

  it("will keep to rows a nullable relation matched", async () => {
    const { posts, authors } = await seeded();

    const pairs = (link: (where: Any, post: Any, other: Any) => void) => Query((where: Any) => {
      const post = where(posts);
      const other = where(authors);

      link(where, post, other);
      where(post.id).asc();

      return { post: post.id, other: other.name, editor: post.editor.name, author: post.author.name };
    });

    expect(await pairs((where, post, other) => where(other.id).equal(post.editor.id))).toEqual([
      { post: 1, other: "Ben", editor: "Ben", author: "Ann" }
    ]);
    expect(await pairs((where, post, other) => {
      where(other.org).equal(post.views);
      where(post.editor.name).asc();
    })).toEqual([{ post: 3, other: "Ann", editor: undefined, author: "Ann" }]);

    const compared = (column: (post: Any) => Any, relation: (post: Any) => Any) => Query((where: Any) => {
      const post = where(posts);

      where(column(post)).equal(relation(post));

      return post.id;
    });

    expect(await compared(post => post.title, post => post.editor.name)).toEqual([]);
    expect(await compared(post => post.id, post => post.author.org)).toEqual([1, 2]);
  })

  it("will name tables in the order their joins need", async () => {
    const { posts, authors } = await seeded();

    const hop = await Query((where: Any) => {
      const post = where(posts);
      const other = where(authors);

      where(other.org).equal(post.author.org);
      where(post.id).equal(1);
      where(other.id).asc();

      return other.name;
    });

    expect(hop).toEqual(["Ann"]);

    const chain = await Query((where: Any) => {
      const post = where(posts);
      const b = where(authors);
      const c = where(authors);

      where(b.id).equal(c.id);
      where(c.id).equal(post.views);

      return { b: b.name, c: c.name };
    });

    expect(chain).toEqual([{ b: "Ann", c: "Ann" }]);

    await expect(Query((where: Any) => {
      const post = where(posts);
      const b = where(authors);
      const c = where(authors);

      where(b.id).equal(c.id);
      where(c.id).equal(b.id);

      return post.id;
    })).rejects.toThrow("Author needs its own column equal to a column of a table before it.");
  })

  it("will join another class from a server module", async () => {
    const { posts, authors } = await seeded();

    const rows = await Query((where: Any) => {
      const post = where(posts);
      const other = where(authors);
      const maybe = where(authors, true);

      where(other.id).equal(post.views);
      where(maybe.org).equal(post.id);
      where(post.id).asc();

      return { title: post.title, other: other.name, maybe: maybe.name };
    });

    expect(rows).toEqual([{ title: "Three", other: "Ann", maybe: undefined }]);
  })

  it("will scope each table by its class's rule and subset", async () => {
    const { db, Author, Post, posts } = world();

    class Mine extends Ruled {
      static table = "post";
      static subset = { views: 5 };
      title = str();
      views = num();
    }

    Memory.new({ Mine });
    Mine.read = () => true;
    Author.read = () => ({ org: 1 });
    Post.read = () => ({ made: new Date(1), author: { id: 1 } }) as Any;

    await db.insert("author", { name: "Ann", org: 1 });
    await db.insert("author", { name: "Ben", org: 2 });
    await db.insert("post", { author_id: 1, editor_id: 2, title: "One", made: new Date(1) });
    await db.insert("post", { author_id: 2, title: "Two", made: new Date(1) });
    await db.insert("post", { author_id: 1, editor_id: 1, title: "Three", made: new Date(1) });
    await db.insert("post", { author_id: 1, title: "Four", made: new Date(2) });

    const rows = await Query((where: Any) => {
      const post = where(posts);

      where(post.id).asc();

      return { title: post.title, by: post.author.name, editor: post.editor.name };
    });

    expect(rows).toEqual([{ title: "One", by: "Ann" }, { title: "Three", by: "Ann", editor: "Ann" }]);

    const mine: Any = Thin["client"]({ address: "", name: "Mine" }, async (body: unknown) => structuredClone(await Mine["server"](AT)(structuredClone(body))));

    await Mine.insert({ title: "a" } as Any);
    await Mine.connection.insert("post", { title: "b", views: 6 });

    await expect(Query((where: Any) => where(mine).title)).resolves.toEqual(["a"]);
  })

  it("will scope a table or a relation to its subset once", async () => {
    class Person extends Ruled {
      name = str();
      role = str(internal);
    }

    class Admin extends Person {
      static table = "person";
      static subset: Record<string, unknown> = { role: "admin" };
    }

    class Page extends Ruled {
      owner = one(Admin);
      editor = one(Admin, null);
    }

    const outlines: string[] = [];

    class Watched extends Memory {
      prepare(query: Builder){
        outlines.push(String(query));
        return super.prepare(query);
      }
    }

    const db = Watched.new([Person, Admin, Page]);
    const pages: Any = Thin["client"]({ address: "", name: "Page" }, async (body: unknown) => structuredClone(await Page["server"](AT)(structuredClone(body))));

    Admin.read = () => true;
    Page.read = () => true;

    await db.insert("person", { name: "Ann", role: "admin" });
    await db.insert("person", { name: "Ben", role: "user" });
    await db.insert("page", { owner_id: 1, editor_id: 2 });
    await db.insert("page", { owner_id: 2, editor_id: 1 });

    await expect(Query((where: Any) => {
      const page = where(pages);
      return { id: page.id, owner: page.owner.name, editor: page.editor.name };
    })).resolves.toEqual([{ id: 1, owner: "Ann" }]);

    expect(outlines).toHaveLength(1);
    expect(outlines[0].match(/role = Admin.subset.role/g)).toHaveLength(2);

    expect(() => Query((where: Any) => where(pages).owner.role)).toThrow("Admin.role can't be used");

    Admin.subset = { role: notEqual("admin") };

    await expect(Query((where: Any) => where(pages).owner.name)).resolves.toEqual(["Ben"]);

    Admin.subset = { role: undefined };

    await expect(Query((where: Any) => where(pages).owner.name)).rejects.toMatchObject({ code: "failed" });
  })

  it("will wait for a class's schema, then build", async () => {
    const { posts, Post } = world();
    Post.read = () => false;

    const titles = Query((where: Any) => where(posts).title);
    const template = Query((where: Any) => (id: Any) => {
      const post = where(posts);

      where(post.id).equal(id);

      return post.title;
    });

    expect(String(titles)).toBe("Query waiting on a class's schema.");
    expect(titles.params).toEqual([]);
    await expect(titles).rejects.toMatchObject({ code: "denied" });

    Post.read = () => true;
    Post.write = () => true;
    await posts.insert({ author: 1, title: "One" });

    await expect(template(1).one(true)).resolves.toBe("One");
    await expect(template(2).one()).resolves.toBe(undefined);
    await expect(template(1).get()).resolves.toEqual(["One"]);
    await expect(titles.get()).resolves.toEqual(["One"]);
    await expect(Query((where: Any) => where(posts).title).one()).resolves.toBe("One");
  })

  it("will throw what a waiting query's function throws", async () => {
    const waits = { get fields(): never { throw Promise.resolve() }, connection: undefined, table: "x" };
    let calls = 0;

    await expect(Query((where: Any) => {
      where(Object.assign(() => {}, waits));
    })).rejects.toThrow("Query kept waiting on a class's schema.");

    calls = 0;

    await expect(Query((where: Any) => {
      if (calls++)
        throw new Error("Broken.");

      where(Object.assign(() => {}, waits));
    })).rejects.toThrow("Broken.");

    expect(() => Query(() => {
      throw new Error("Broken.");
    })).toThrow("Broken.");

    expect(() => Query(() => {
      throw undefined;
    })).toThrow();
  })

  it("will only read on a client", async () => {
    const { posts } = await seeded();

    await Query((where: Any) => where(posts).id);

    expect(() => Query((where: Any) => { where(where(posts)).delete() })).toThrow("A Query on a client only reads - writes and raw SQL run on the server.");
    expect(() => Query((where: Any) => { where(where(posts)).update({ title: "x" }) })).toThrow("only reads");
    expect(() => Query((where: Any) => { where(posts, { title: "x", author: 1 }) })).toThrow("only reads");
    expect(() => Query((where: Any) => { where(where(posts).title).equal(where("lower(x)")) })).toThrow("only reads");

    expect(() => Query((where: Any) => {
      const post = where(posts);
      const rows = where([{ id: 1 }]);

      where(post.id).equal(rows.id);
    })).toThrow("A Query on a client can't use in-memory rows as a table.");
  })

  it("will not query through a relation its server doesn't share", async () => {
    class Bard extends Ruled {
      name = str();
    }

    class Tale extends Ruled {
      bard = one(Bard);
    }

    Memory.new({ Bard, Tale });
    Tale.read = () => true;
    let open = false;

    Bard.read = () => open;
    Bard["server"](AT);

    const tales: Any = Thin["client"]({ address: "", name: "Tale" }, async (body: unknown) => structuredClone(await (Tale as Any)["server"](AT)(structuredClone(body))));

    await expect(Query((where: Any) => where(tales).bard.name)).rejects.toThrow("Bard isn't served to this request, so bard can't be queried through.");

    open = true;

    expect(await Query((where: Any) => where(tales).bard.name)).toEqual(expect.any(Array));
  })

  it("will query a class extending one from a server, whichever is used first", async () => {
    const { stand, Author } = await seeded();
    const first = stand(Author);
    const second = stand(Author);

    class Mine extends first {}
    class Yours extends second {}

    expect(await Query((where: Any) => where(Mine).name)).toEqual(["Ann", "Ben"]);
    expect(await Query((where: Any) => where(first).name)).toEqual(["Ann", "Ben"]);
    expect(await Query((where: Any) => where(second).name)).toEqual(["Ann", "Ben"]);
    expect(await Query((where: Any) => where(Yours).name)).toEqual(["Ann", "Ben"]);
  })

  it("will send through the first class named", async () => {
    const { stand, sent, Author, Post } = await seeded();
    const posts = stand(Post, "/api/Post");
    const authors = stand(Author, "/api/admin/Author");

    const joined = (first: Any, second: Any) => Query((where: Any) => {
      const a = where(first);
      const b = where(second);

      where(b.id).equal(a.id);
    });

    const asked = async (first: Any, second: Any) => {
      await joined(first, second);

      return sent.mock.calls.filter(([, op]) => op == "query").at(-1)![0];
    };

    expect(await asked(posts, authors)).toBe(Post);
    expect(await asked(authors, posts)).toBe(Author);
  })

  it("will query through a relation to a class the page never uses, but not one with its own server", async () => {
    class Poet extends Ruled {
      name = str();
    }

    class Poem extends Ruled {
      poet = one(Poet);
    }

    const db = Memory.new({ Poet, Poem });

    Poet.read = () => true;
    Poem.read = () => true;
    await db.insert("poet", { name: "Ann" });
    await db.insert("poem", { poet_id: 1 });

    const answer = (Poem as Any)["server"](AT);
    const stand = (): Any => Thin["client"]({ address: "/api/Poem", name: "Poem" }, async (body: Any) => structuredClone(await answer(structuredClone(body))));
    const names = (poems: Any) => Query((where: Any) => where(poems).poet.name);

    expect(await names(stand())).toEqual(["Ann"]);

    Poet["server"] = () => async () => {};
    Thin["client"]({ address: "/api/Poet", name: "Poet" }, async () => ({}));
    await expect(names(stand())).rejects.toThrow("Poet isn't served to this request, so poet can't be queried through.");
  })
})
