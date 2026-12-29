import { describe, expect, it, vi } from 'vitest';

import { asc, bool, date, greaterThan, internal, isIn, isLike, isNull, join, key, Memory, notIn, notNull, num, one, Query, str, Type, unique, View } from '.';
import { Type as Thin } from './rpc-runtime';

type Any = any;

class Ruled extends View {
  static read?(): Type.Rule<any>;
  static write?(op: "insert" | "update" | "delete"): Type.Rule<any>;
}

function setup(){
  class Team extends Type {
    id = key();
    name = str();
  }

  class User extends Type {
    id = key();
    name = str();
    bio = str(null);
    hash = str({ fallback: "none" });
    edited = date.updated();
    team = one(Team);
  }

  class Post extends Type {
    id = key();
    title = str();
    draft = bool({ fallback: false });
    author = one(User);
    editor = one(User, null);
  }

  class Tag extends Type {
    id = key();
    label = str();
    post = num();
  }

  class PublicUser extends Ruled {
    private user = join(User);

    name = this.user.name;
    bio = this.user.bio;

    get loud(){
      return this.name.toUpperCase();
    }
  }

  class PostCard extends Ruled {
    private post = join(Post, (post, where) => {
      where(post.draft).equal(false);
    });

    title = this.post.title;
    by = this.post.author.name;
    team = this.post.author.team.name;
    editor = this.post.editor.name;
  }

  class PostTag extends Ruled {
    private post = join(Post);
    private tag = join(Tag, (tag, where) => {
      where(tag.post).equal(this.post.id);
    });

    id = this.tag.id;
    title = this.post.title;
    label = this.tag.label;
  }

  const db = Memory.new({ Team, User, Post, Tag });

  async function seed(){
    await db;
    await Team.insert({ name: "Core" });
    await User.insert({ name: "Ann", bio: "hi", team: 1 });
    await User.insert({ name: "Bob", team: 1 });
    await Post.insert({ title: "One", author: 1, editor: 2 });
    await Post.insert({ title: "Two", author: 2 });
    await Post.insert({ title: "Hidden", author: 1, draft: true });
    await Tag.insert({ label: "a", post: 1 });
    await Tag.insert({ label: "b", post: 1 });
  }

  return { db, seed, Team, User, Post, Tag, PublicUser, PostCard, PostTag };
}

const ONE = { id: 1, title: "One", by: "Ann", team: "Core", editor: "Bob" };
const TWO = { id: 2, title: "Two", by: "Bob", team: "Core", editor: undefined };

describe("reads", () => {
  it("will read a join's rows, newest first", async () => {
    const { seed, PostCard } = setup();
    await seed();

    await expect(PostCard.query()).resolves.toEqual([TWO, ONE]);
    await expect(PostCard.count()).resolves.toBe(2);
  });

  it("will filter, order and limit by its columns", async () => {
    const { seed, PostCard } = setup();
    await seed();

    await expect(PostCard.query({ by: "Ann" })).resolves.toEqual([ONE]);
    await expect(PostCard.query({ by: asc() }, 1)).resolves.toEqual([ONE]);
    await expect(PostCard.query({ by: isLike("B%"), id: greaterThan(0) })).resolves.toEqual([TWO]);
    await expect(PostCard.query({ editor: isNull() })).resolves.toEqual([TWO]);
    await expect(PostCard.query({ editor: notNull() })).resolves.toEqual([ONE]);
    await expect(PostCard.query({ title: isIn(["One", "Hidden"]) })).resolves.toEqual([ONE]);
    await expect(PostCard.count({ by: "Ann" })).resolves.toBe(1);
  });

  it("will page through a join", async () => {
    const { seed, PostCard } = setup();
    await seed();

    const seen: string[] = [];
    for await (const batch of PostCard.query({}, 1))
      seen.push(...batch.map(row => row.title));

    expect(seen).toEqual(["Two", "One"]);
  });

  it("will load entities with only the columns", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    const card = await PostCard.get(1);

    expect(card.columns).toEqual(ONE);
    expect(card.get()).toEqual(ONE);
    expect(JSON.parse(JSON.stringify(card))).toEqual(ONE);
    expect(await PostCard.one({ title: "One" })).toBe(card);
    expect((await PublicUser.get(1)).loud).toBe("ANN");
    await expect(Promise.resolve(PostCard.get(3))).rejects.toThrow("No PostCard found");
  });

  it("will repeat a row by an id of its own", async () => {
    const { seed, PostTag } = setup();
    await seed();

    expect((await PostTag.load({ id: asc() })).map(x => x.columns)).toEqual([
      { id: 1, title: "One", label: "a" },
      { id: 2, title: "One", label: "b" }
    ]);
  });

  it("will take a composite key of its columns", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Pair extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => { where(tag.post).equal(this.post.id); });
      id = key(() => [this.postId, this.tagId]);
      postId = this.post.id;
      tagId = this.tag.id;
    }

    await expect(Pair.query({ id: asc() })).resolves.toEqual([
      { id: "[1,1]", postId: 1, tagId: 1 },
      { id: "[1,2]", postId: 1, tagId: 2 }
    ]);
    expect((await Pair.get([1, 2])).tagId).toBe(2);
  });

  it("will left join", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Maybe extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => {
        where(tag.id).equal(this.post.id);
        where(tag.label).equal("a");
      }, true);

      label = this.tag.label;
    }

    const label = (row: Type.Columns<Maybe>): string | undefined => row.label;

    expect((await Maybe.query({ id: asc() })).map(label)).toEqual(["a", undefined, undefined]);
  });

  it("will join in a Query", async () => {
    const { seed, PostCard, Tag } = setup();
    await seed();

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);

      where(card.id).equal(tag.post);
      where(tag.label).equal("b");

      return { label: tag.label, card };
    })).resolves.toEqual([{ label: "b", card: ONE }]);
  });

  it("will left join in a Query", async () => {
    const { seed, Post, PostCard, PublicUser, User } = setup();
    await seed();

    class Bob extends User {
      static table = "user";
      static subset = { name: "Bob" };
    }

    class Shown extends View {
      private user = join(Bob);
      name = this.user.name;
    }

    const names = (type: typeof PublicUser | typeof Shown) => Query(where => {
      const post = where(Post);
      const user = where(type as typeof Shown, true);

      where(user.id!).equal(post.id);
      where(post.id).asc();

      return user.name;
    });

    await expect(names(PublicUser)).resolves.toEqual(["Ann", "Bob", undefined]);
    await expect(names(Shown)).resolves.toEqual([undefined, "Bob", undefined]);
    expect(() => Query(where => { where(PostCard, true); })).toThrow("can't be left joined");
  });

  it("will keep every condition of a join", async () => {
    const { seed, Post, PostCard, Tag } = setup();
    await seed();

    class Same extends View {
      private post = join(Post, (post, where) => {
        where(where(post.title).equal("Hidden"), where(post.id).equal(1), where(post.id).equal(2));
        where(post.id).equal(post.author.id);
      });

      private tag = join(Tag, (tag, where) => {
        where(tag.id).equal(tag.post);
        where(tag.post).in([this.post.id, 9]);
        where(tag.id).equal(this.post.id);
      });

      title = this.post.title;
      label = this.tag.label;
    }

    await expect(Same.query()).resolves.toEqual([{ id: 1, title: "One", label: "a" }]);

    await expect(Query(where => {
      const card = where(PostCard);
      where(where(card.title).equal("Hidden"), where(card.by).equal("Ann"));
      return card.id;
    })).resolves.toEqual([1]);

    await expect(Query(where => {
      const card = where(PostCard);
      where(card.by).equal(card.editor!);
    })).resolves.toBe(0);

    await expect(Query(where => {
      const tag = where(Tag);
      const card = where(PostCard);
      where(card.editor!).equal(tag.label);
    })).resolves.toBe(0);
  });

  it("will keep a row whose relation leads nowhere", async () => {
    const { seed, Post } = setup();
    await seed();

    class Edited extends View {
      private post = join(Post);
      team = this.post.editor.team.name;
    }

    const teams = (await Edited.query({ id: asc() })).map((row): string | undefined => row.team);

    expect(teams).toEqual(["Core", undefined, undefined]);
  });

  it("will join by an earlier join's relation", async () => {
    const { seed, Post, PublicUser } = setup();
    await seed();

    class By extends View {
      private post = join(Post);
      private user = join(PublicUser, (user, where) => { where(user.id).equal(this.post.editor.id!); });
      name = this.user.name;
    }

    class Maybe extends View {
      private post = join(Post);
      private user = join(PublicUser, (user, where) => { where(user.id).equal(this.post.editor.id!); }, true);
      name = this.user.name;
    }

    await expect(By.query()).resolves.toEqual([{ id: 1, name: "Bob" }]);
    await expect(Maybe.query({ id: asc() })).resolves.toEqual([{ id: 1, name: "Bob" }, { id: 2 }, { id: 3 }]);
  });

  it("will filter by a relation's column", async () => {
    const { seed, Post, Tag, User } = setup();
    await seed();

    class Note extends Type {
      id = key();
      text = str();
      post = one(Post);
    }

    await Note.insert({ text: "n", post: 1 });
    await Note.insert({ text: "m", post: 2 });

    class Titled extends View {
      private post = join(Post, (post, where) => { where(post.editor.name!).equal(post.title); });
      title = this.post.title;
    }

    class Noted extends View {
      private post = join(Post);
      private note = join(Note, (note, where) => {
        where(note.post.id).equal(this.post.id);
        where(note.post.author.name).equal("Ann");
      });
      id = this.note.id;
      title = this.post.title;
      text = this.note.text;
    }

    class Repeated extends View {
      private post = join(Post);
      private note = join(Note, (note, where) => { where(note.post.id).equal(this.post.id); });
      text = this.note.text;
    }

    class Alone extends View {
      private tag = join(Tag);
      private post = join(Post, (post, where) => { where(post.title).equal(post.author.name); });
      id = this.post.id;
      label = this.tag.label;
    }

    class Left extends View {
      private post = join(Post);
      private note = join(Note, (note, where) => {
        where(note.id).equal(this.post.id);
        where(note.post.title).equal("One");
      }, true);
      text = this.note.text;
    }

    class Right extends View {
      private user = join(User);
      private note = join(Note, (note, where) => {
        where(note.id).equal(this.user.id);
        where(note.text).equal(note.post.title);
      }, true);
      text = this.note.text;
    }

    await expect(Titled.query()).resolves.toEqual([]);
    await expect(Noted.query()).resolves.toEqual([{ id: 1, title: "One", text: "n" }]);
    await expect(Repeated.query()).rejects.toThrow("can repeat a row for each Note");
    await expect(Alone.query()).rejects.toThrow("without a condition to a table before it");
    await expect(Left.query()).rejects.toThrow("on a relation of an optional join");
    await expect(Right.query()).rejects.toThrow("on a relation of an optional join");
  });

  it("will join a View not used before", async () => {
    const { seed, Post } = setup();
    await seed();

    class Inner extends View {
      private post = join(Post);
      title = this.post.title;
    }

    class Outer extends View {
      private post = join(Post);
      protected inner = join(Inner, (inner, where) => { where(inner.id).equal(this.post.id); });
      title = this.post.title;
    }

    await expect(Outer.count()).resolves.toBe(3);
  });

  it("will match no row for an empty column which can't be", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    await expect(PostCard.query({ title: isNull() as Any })).resolves.toEqual([]);
    await expect(PostCard.query({ title: notNull() as Any })).resolves.toHaveLength(2);
    await expect(PublicUser.count({ name: notIn(["Ann"]) })).resolves.toBe(1);
  });

  it("will join by a composite key", async () => {
    class Seat extends Type {
      id = key(() => [this.row, this.place]);
      row = num();
      place = num();
      name = str();
    }

    class Guest extends Type {
      row = num();
      place = num();
    }

    class Seated extends View {
      private guest = join(Guest);
      private seat = join(Seat, (seat, where) => {
        where(seat.row).equal(this.guest.row);
        where(seat.place).equal(this.guest.place);
      });

      name = this.seat.name;
    }

    class Partly extends View {
      private guest = join(Guest);
      private seat = join(Seat, (seat, where) => { where(seat.row).equal(this.guest.row); });
      name = this.seat.name;
    }

    class Bare extends View {
      private seat = join(Seat);
      name = this.seat.name;
    }

    class Named extends View {
      private seat = join(Seat);
      id = key(() => [this.row, this.place]);
      row = this.seat.row;
      place = this.seat.place;
      name = this.seat.name;
    }

    class Whole extends View {
      private seat = join(Seat);
      id = this.seat.id;
    }

    await Memory.new({ Seat, Guest });
    await Seat.insert({ row: 1, place: 2, name: "A" });
    await Guest.insert({ row: 1, place: 2 });

    await expect(Seated.query()).resolves.toEqual([{ id: 1, name: "A" }]);
    await expect(Partly.query()).rejects.toThrow("can repeat a row for each Seat");
    expect(() => Bare.fields).toThrow("needs an id of its own");
    expect(() => Whole.fields).toThrow("is a composite key");
    await expect(Named.query({ id: isNull() as Any })).rejects.toThrow("composite key");

    class Turned extends View {
      private seat = join(Seat);
      id = key(() => [this.place, this.row]);
      row = this.seat.row;
      place = this.seat.place;
    }

    expect(() => Turned.fields).toThrow("isn't the key of Seat");

    await Named.update([1, 2], { name: "C" });
    await expect(Named.update({ id: "[1,2]" } as Any, { name: "B", nope: 1 } as Any)).resolves.toBe(1);
    await expect(Named.query({ id: "[1,2]" as Any })).resolves.toEqual([{ id: "[1,2]", row: 1, place: 2, name: "B" }]);
    await expect(Named.delete([1, 2])).resolves.toBeUndefined();
    await expect(Seat.count()).resolves.toBe(0);
    await expect(Named.insert({ row: 3, place: 4, name: "D" })).resolves.toEqual({ id: "[3,4]", row: 3, place: 4, name: "D" });
  });

  it("will share entities with a class extending it", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();

    class Loud extends PublicUser {
      get shout(){ return this.name + "!"; }
    }

    class Card extends PostCard {}

    expect((await Loud.get(1)).shout).toBe("Ann!");
    expect((await Card.get(1)).columns).toEqual(ONE);
    expect(Card.table).toBe(PostCard.table);
    expect(PublicUser.table).toBe("user");
  });

  it("will not run an instance's own setup to read", async () => {
    const { seed, User } = setup();
    await seed();

    const made = vi.fn();

    class Watched extends View {
      private user = join(User);
      name = this.user.name;
      new(){ made(); }
    }

    void Watched.fields;
    made.mockClear();
    await Watched.query();

    expect(made).not.toBeCalled();
  });

  it("will scope a joined class by its subset", async () => {
    const { seed, Post } = setup();
    await seed();

    class Hidden extends Post {
      static table = "post";
      static subset = { draft: true };
    }

    class Card extends View {
      private post = join(Hidden);
      title = this.post.title;
    }

    await expect(Card.query()).resolves.toEqual([{ id: 3, title: "Hidden" }]);
  });

  it("will read values as their class does", async () => {
    const { seed, User, Post } = setup();
    await seed();

    class Dated extends View {
      private post = join(Post);
      draft = this.post.draft;
      edited = this.post.author.edited;
    }

    const { edited } = await User.get(1);

    await expect(Dated.query({ draft: true, edited })).resolves.toEqual([{ id: 3, draft: true, edited }]);
    await expect(Query(where => where(Dated).edited)).resolves.toContainEqual(edited);
  });

  it("will join a View", async () => {
    const { seed, PostCard, Tag } = setup();
    await seed();

    class Labelled extends View {
      private tag = join(Tag);
      private card = join(PostCard, (card, where) => { where(card.id).equal(this.tag.post); });
      label = this.tag.label;
      by = this.card.by;
    }

    await expect(Labelled.query({ id: asc() })).resolves.toEqual([{ id: 1, label: "a", by: "Ann" }, { id: 2, label: "b", by: "Ann" }]);
  });
});

describe("writes", () => {
  it("will write one class's columns through to it", async () => {
    const { seed, User, Post, PublicUser } = setup();
    await seed();
    await Post.delete({ id: greaterThan(0) });

    const full = await User.get(1);
    const user = await PublicUser.get(1);
    const before = full.edited;

    await new Promise(resolve => setTimeout(resolve, 5));
    await user.set({ name: "Anna" });

    expect(full.name).toBe("Anna");
    expect(+full.edited).toBeGreaterThan(+before);

    await full.set({ bio: "new" });
    expect(user.bio).toBe("new");

    await PublicUser.update(1, { name: "A" });
    expect(full.name).toBe("A");
    await expect(PublicUser.update({ name: "A" }, { bio: null })).resolves.toBe(1);
    expect(user.bio).toBeUndefined();

    await expect(PublicUser.delete({ name: "A", hash: "x" } as Any)).rejects.toThrow("has no column hash");
    await expect(PublicUser.update({ name: "A", hash: "x" } as Any, { name: "B" })).rejects.toThrow("has no column hash");

    await user.delete();
    await expect(User.count({ id: 1 })).resolves.toBe(0);
    await expect(PublicUser.delete({ name: "Bob" })).resolves.toBe(1);
  });

  it("will run the source's hooks", async () => {
    const { seed, User, PublicUser } = setup();
    await seed();

    const seen: string[] = [];
    const stop = User.on({ update(row, next){ seen.push(`${row.hash} ${next.name}`); } });
    const other = PublicUser.on({ update(row){ seen.push(Object.keys(row).join()); } });

    await (await PublicUser.get(1)).set({ name: "X" });
    stop();
    other();

    expect(seen).toEqual(["none X", "id,name,bio"]);
  });

  it("will insert only where the rest fills itself", async () => {
    const { db, Team, Tag, PublicUser } = setup();
    await db;

    class TagLabel extends View {
      private tag = join(Tag);
      label = this.tag.label;
    }

    class TeamName extends View {
      private team = join(Team);
      title = this.team.name;
    }

    await expect(TeamName.insert({ title: "x" })).resolves.toEqual({ id: 1, title: "x" });
    expect((await TeamName.new({ title: "y" })).id).toBe(2);
    await expect(TeamName.insert({ id: 1, title: "z" }, { conflict: "update", on: "id" })).resolves.toEqual({ id: 1, title: "z" });
    await expect(Promise.resolve(TagLabel.new({ label: "x" }))).rejects.toThrow("TagLabel can't insert");
    await expect(TeamName.insert({ title: "p" }, { conflict: "update", on: "id", keep: ["title"] })).resolves.toMatchObject({ title: "p" });
    await expect(PublicUser.insert({ name: "x" })).rejects.toThrow("PublicUser can't insert");
    await expect(TeamName.insert({ id: 1, title: "q" }, { conflict: "ignore" })).resolves.toBeUndefined();
  });

  it("will not write by an id which isn't the row's", async () => {
    const { seed, User } = setup();
    await seed();

    class ByName extends View {
      private user = join(User);
      id = this.user.name;
      bio = this.user.bio;
    }

    expect((await ByName.get("Ann")).bio).toBe("hi");
    await expect((await ByName.get("Ann")).set({ bio: "x" })).rejects.toThrow("read-only");
    await expect(ByName.delete("Ann")).rejects.toThrow("read-only");
  });

  it("will not write a join", async () => {
    const { seed, PostCard } = setup();
    await seed();
    const card = await PostCard.get(1);

    await expect(card.set({ title: "x" })).rejects.toThrow("PostCard is read-only");
    await expect(card.delete()).rejects.toThrow("read-only");
    await expect(PostCard.delete(1)).rejects.toThrow("read-only");
    await expect(PostCard.update(1, { title: "x" })).rejects.toThrow("read-only");
    await expect(Promise.resolve(PostCard.new({ title: "x", by: "", team: "" }))).rejects.toThrow("read-only");
    expect(() => Query(where => { where(where(PostCard)).delete(); })).toThrow("is a View");
    expect(() => Query(where => { where(PostCard, { title: "x" } as Any); })).toThrow("is a View");
  });
});

describe("mistakes", () => {
  it("will throw for a join which repeats rows", async () => {
    const { Post, Tag } = setup();

    class Bad extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => { where(tag.post).equal(this.post.id); });
      label = this.tag.label;
    }

    await expect(Bad.query()).rejects.toThrow("Bad can repeat a row for each Tag");
  });

  it("will throw where a condition only looks to match one row", async () => {
    const { seed, Post, PostTag, Tag } = setup();
    await seed();

    class Slug extends Type {
      code = str(null, unique);
      post = num();
    }

    class Own extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => {
        where(tag.id).equal(tag.post);
        where(tag.post).over(this.post.id);
      });
      label = this.tag.label;
    }

    class Empty extends View {
      private post = join(Post);
      private slug = join(Slug, (slug, where) => {
        where(slug.code).equal(null);
        where(slug.post).equal(this.post.id);
      });
      code = this.slug.code;
    }

    class Tagged extends View {
      private post = join(Post);
      private tag = join(PostTag, (tag, where) => { where(tag.title).equal(this.post.title); });
      label = this.tag.label;
    }

    await Slug.insert({ post: 1 });

    for (const type of [Own, Empty, Tagged])
      await expect((type as Any).query()).rejects.toThrow("can repeat a row");
  });

  it("will throw for a class with no table", async () => {
    const { db, Post, PublicUser, Tag, User } = setup();
    await db;

    class None extends View {}

    class First extends View {
      private post = join(Post, () => {}, true);
      title = this.post.title;
    }

    class Grouped extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => {
        where(tag.id).equal(this.post.id);
        where(where(tag.label).equal("a"), where(tag.label).equal("b"));
      }, true);
      label = this.tag.label;
    }

    class Note extends Type {
      author = one(PublicUser);
    }

    class Late extends View {
      user = join(User);
      name = this.user.name;
    }

    let kept: Any;

    class Leaks extends View {
      private user = kept = join(User);
      name = this.user.name;
    }

    await expect(None.query()).rejects.toThrow("None joins no class");
    expect(() => First.fields).toThrow("first join can't be optional");
    await expect(Grouped.query()).rejects.toThrow("can't group conditions in an optional join");
    expect(() => Note.fields.get("author")!.reference).toThrow("cannot relate to PublicUser, a View");
    expect(() => { PublicUser.connection = db as Any; }).toThrow("uses the connection of the class it joins");
    expect(() => { PublicUser.table = "x"; }).toThrow("it has no table");
    expect([...Late.fields.keys()]).toEqual(["id", "name"]);

    void Leaks.fields;
    expect(() => kept.name).toThrow("only read by its own fields");
    expect(kept[Symbol.iterator]).toBeUndefined();

    const open = new (PublicUser as Any)();

    class Taken extends Type {
      name = join(User).name;
    }

    expect(() => Taken.fields).toThrow("only a View takes one");
    open.set(null);
    await expect(Promise.resolve((PublicUser as Any).new({}))).rejects.toThrow("can't insert");
  });

  it("will throw on a connection without queries", async () => {
    class Item extends Type {
      name = str();
    }

    class Shown extends View {
      private item = join(Item);
      name = this.item.name;
    }

    Object.defineProperty(Memory.new({ Item }), "prepare", { value: undefined });
    await expect(Shown.query()).rejects.toThrow("needs a connection with prepare()");
  });

  it("will throw for a join without a condition", async () => {
    const { Post, Tag } = setup();

    class Bad extends View {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => { where(tag.label).equal("a"); });
      id = this.tag.id;
      title = this.post.title;
    }

    await expect(Bad.query()).rejects.toThrow("without a condition");
  });

  it("will throw for a column of its own, or an unknown one", () => {
    const { User } = setup();

    class Own extends View {
      private user = join(User);
      name = this.user.name;
      extra = str();
    }

    class Typo extends View {
      private user = join(User);
      // @ts-expect-error
      name = this.user.nmae;
    }

    class Plain extends Type {
      user = join(User);
    }

    class Sum extends View {
      private user = join(User);
      next = this.user.id + 1;
    }

    for (let i = 0; i < 2; i++) {
      expect(() => Own.fields).toThrow("Own.extra isn't from a join");
      expect(() => Typo.fields).toThrow("User has no column nmae");
    }

    expect(() => Plain.fields).toThrow("join() is for a field of a View");
    expect(() => Sum.fields).toThrow(/symbol/i);
    expect(() => Memory.new([Own])).toThrow("leave it out");
  });

  it("will throw for columns nested in a field", async () => {
    const { seed, Post, PublicUser, User } = setup();
    await seed();

    class Relation extends View {
      private post = join(Post);
      author = this.post.author;
    }

    class Again extends View {
      private user = join(PublicUser);
      name = this.user.name;
      author = this.user;
    }

    class Shape extends View {
      private user = join(User);
      author = { name: this.user.name };
    }

    class Listed extends View {
      private user = join(User);
      author = [{ of: [this.user.name] }];
    }

    class Held extends View {
      private user = join(User);
      author = { user: this.user };
    }

    class Spread extends View {
      private user = join(User);
      author = { ...this.user };
    }

    for (const type of [Relation, Again, Shape, Listed, Held, Spread])
      for (let i = 0; i < 2; i++)
        expect(() => type.fields).toThrow(`${type.name}.author isn't one column`);

    class Assigned extends View {
      private user = join(User);
      name = this.user.name;
      protected all: unknown = Object.assign(this, this.user);
    }

    expect(() => Assigned.fields).toThrow("can't spread a join");

    const loop: Any = { text: "own", at: new Date(0), tags: [1] };

    loop.self = loop;

    class Extra extends View {
      private user = join(PublicUser);
      name = this.user.name;
      note = loop;
    }

    expect([...Extra.fields.keys()]).toEqual(["id", "name"]);
    await expect(Extra.query({ id: 1 })).resolves.toEqual([{ id: 1, name: "Ann" }]);
    expect((await Extra.get(1)).note.text).toBe("own");
  });

  it("will throw for more than conditions in a join", async () => {
    const { Post, Tag } = setup();

    class Limited extends View {
      private post = join(Post, (_, where) => { where(1); });
      title = this.post.title;
    }

    class Wider extends View {
      private post = join(Post, (post, where) => { where(where(Tag).post).equal(post.id); });
      title = this.post.title;
    }

    await expect(Limited.query()).rejects.toThrow("conditions only");
    await expect(Wider.query()).rejects.toThrow("conditions only");
  });
});

function stand(served: Any){
  const answer = served["server"]({ address: `/api/${served.name}` });
  const send = async (body: unknown) => structuredClone(await answer(structuredClone(body)));

  return (Thin as Any)["client"]({ address: `/api/${served.name}`, name: served.name }, send) as Any;
}

describe("served", () => {
  it("will serve nothing without its own rule", async () => {
    const { seed, User, PublicUser } = setup();
    await seed();
    (User as Any).read = () => true;

    const answer = (PublicUser as Any)["server"]({ address: "/x" });

    await expect(answer({ v: 1, op: "schema" })).resolves.toMatchObject({ error: { code: "unknown" } });
  });

  it("will serve its columns only, by its own rule", async () => {
    const { seed, User, PublicUser } = setup();
    await seed();

    PublicUser.read = () => true;
    PublicUser.write = op => op == "update" && { id: 1 };

    const Page = stand(PublicUser);
    const answer = (PublicUser as Any)["server"]({ address: "/y" });

    await expect(Page.query({ name: "Ann" })).resolves.toEqual([{ id: 1, name: "Ann", bio: "hi" }]);
    await expect(Page.query({ hash: "none" })).rejects.toThrow("hash");
    await expect(answer({ v: 1, op: "select", where: [["name", "!=", "Ann"]] })).resolves.toMatchObject({ data: [{ name: "Bob" }] });
    await expect(Page.insert({ name: "x" })).rejects.toThrow("can't take an insert");
    await expect(answer({ v: 1, op: "update", id: 1, data: { name: "x" }, conflict: {} })).resolves.toHaveProperty("data");
    await answer({ v: 1, op: "update", id: 1, data: { name: "Ann" } });

    const [ann] = await Page.load({ id: 1 });
    await ann.set({ name: "Zed" });
    expect((await User.get(1)).name).toBe("Zed");

    await answer({ v: 1, op: "update", id: 2, data: { name: "stolen" } });
    expect((await User.get(2)).name).toBe("Bob");
    await expect(answer({ v: 1, op: "update", id: 1, data: { hash: "x" } })).resolves.toMatchObject({ error: { code: "unknown" } });
  });

  it("will not name a column it leaves out", async () => {
    const { db, PublicUser } = setup();
    await db;
    PublicUser.write = () => true;

    const answer = (PublicUser as Any)["server"]({ address: "/z" });
    const { error } = await answer({ v: 1, op: "insert", data: { name: "x" } });

    expect(error.message).not.toContain("team");
    expect(error.code).toBe("invalid");

    const upsert = await answer({ v: 1, op: "insert", data: { name: "x" }, conflict: { on: ["id"] } });

    expect(upsert.error.message).toContain("takes no upsert");
  });

  it("will serve a join, read-only", async () => {
    const { seed, PostCard } = setup();
    await seed();
    PostCard.read = () => ({ by: "Ann" });
    PostCard.write = () => true;

    const Page = stand(PostCard);

    await expect(Page.query()).resolves.toEqual([ONE]);
    await expect(Page.query({ by: "Bob" })).resolves.toEqual([]);
    const [card] = await Page.load();
    await expect(card.set({ title: "x" })).rejects.toThrow("read-only");
    await expect(Page.delete(1)).rejects.toThrow("read-only");
  });

  it("will not write past a joined class's subset", async () => {
    const { seed, User } = setup();
    await seed();

    class Bob extends User {
      static table = "user";
      static subset = { name: "Bob" };
    }

    class OnlyBob extends Ruled {
      private user = join(Bob);
      name = this.user.name;
      bio = this.user.bio;
    }

    class Again extends Ruled {
      private bob = join(OnlyBob);
      bio = this.bob.bio;
    }

    for (const type of [OnlyBob, Again]) {
      type.read = type.write = () => true;

      const answer = (type as Any)["server"]({ address: "/bob" });

      for (const id of [1, 2]) {
        await expect(answer({ v: 1, op: "update", id, data: { bio: "x" } })).resolves.toMatchObject({ error: { code: "denied" } });
        await expect(answer({ v: 1, op: "remove", id })).resolves.toMatchObject({ error: { code: "denied" } });
      }

      await expect((type as Any).update(1, { bio: "x" })).rejects.toThrow("read-only");
    }

    await expect(OnlyBob.query()).resolves.toEqual([{ id: 2, name: "Bob", bio: undefined }]);
    await expect(User.count({ bio: "x" })).resolves.toBe(0);
  });

  it("will refuse a page left joining a View which can't be", async () => {
    const { seed, PostCard, PublicUser } = setup();
    await seed();
    PublicUser.read = PostCard.read = () => true;

    const User = stand(PublicUser);
    const Card = stand(PostCard);

    await expect(Promise.resolve(Query((where: Any) => {
      const user = where(User);
      const card = where(Card, true);
      where(card.id).equal(user.id);
      return user;
    }))).rejects.toThrow("can't be left joined");
  });

  it("will fail a page's Query over a broken View, not explaining it", async () => {
    const { seed, Post, Tag } = setup();
    await seed();

    class Bad extends Ruled {
      private post = join(Post);
      private tag = join(Tag, (tag, where) => { where(tag.post).equal(this.post.id); });
      label = this.tag.label;
    }

    Bad.read = () => true;

    const answer = (Bad as Any)["server"]({ address: "/bad" });

    await expect(answer({ v: 1, op: "query", args: [], tree: { tables: [{ type: "Bad" }], where: [], order: [] } })).rejects.toThrow("can repeat a row");
  });

  it("will not key by a column kept from clients", () => {
    class Account extends Type {
      name = str();
      secret = str(internal);
    }

    class Keyed extends View {
      private account = join(Account);
      id = this.account.secret;
    }

    class Parts extends View {
      private account = join(Account);
      id = key(() => [this.name, this.secret]);
      name = this.account.name;
      secret = this.account.secret;
    }

    expect(() => Keyed.fields).toThrow("secret is kept from clients");
    expect(() => Parts.fields).toThrow("secret is kept from clients");
    expect(() => Parts.fields).toThrow("secret is kept from clients");
  });

  it("will keep an internal column internal", async () => {
    class Account extends Type {
      name = str();
      secret = str(internal);
    }

    class Shown extends Ruled {
      private account = join(Account);
      name = this.account.name;
      secret = this.account.secret;
    }

    await Memory.new({ Account });
    await Account.insert({ name: "a", secret: "s" });
    Shown.read = () => true;

    await expect(stand(Shown).query()).resolves.toEqual([{ id: 1, name: "a" }]);
  });

  it("will run a page's Query over Views, each by its rule", async () => {
    const { seed, PostCard, PostTag } = setup();
    await seed();
    PostCard.read = () => ({ by: "Ann" });
    PostTag.read = () => ({ label: "b" });

    const Card = stand(PostCard);
    const Tagged = stand(PostTag);

    await expect(Query((where: Any) => {
      const card = where(Card);
      where(card.team).equal("Core");
      return card;
    })).resolves.toEqual([{ ...ONE }]);

    await expect(Query((where: Any) => {
      const card = where(Card);
      const tagged = where(Tagged);
      where(tagged.title).equal(card.title);
      return { by: card.by, label: tagged.label };
    })).resolves.toEqual([{ by: "Ann", label: "b" }]);
  });

  it("will reach a View by its columns, and only one of a name", async () => {
    const { seed, PostCard, PostTag, PublicUser } = setup();
    await seed();
    PublicUser.read = PostCard.read = PostTag.read = () => true;

    const User = stand(PublicUser);
    const Tagged = stand(PostTag);

    stand(PostCard);

    const labels = () => Query((where: Any) => {
      const user = where(User);
      const tagged = where(Tagged);
      where(tagged.label).equal("a");
      where(tagged.id).equal(user.id);
      return { name: user.name, label: tagged.label };
    });

    await expect(labels()).resolves.toEqual([{ name: "Ann", label: "a" }]);

    stand(PostTag);
    await expect(labels()).resolves.toEqual([{ name: "Ann", label: "a" }]);

    const { data } = await (PublicUser as Any)["server"]({ address: "/api/PublicUser" })({ v: 1, op: "schema" });

    expect(data).toMatchObject({ name: "PublicUser", at: undefined, related: {} });

    (PostTag as Any).read = undefined;
    await expect(labels()).rejects.toThrow("PostTag is not served");
  });

  it("will ignore a joined class's own rule, and hold to its own", async () => {
    const { seed, User, PostCard } = setup();
    await seed();
    (User as Any).read = () => false;
    PostCard.read = () => true;

    const Page = stand(PostCard);

    await expect(Page.query({ id: 1 })).resolves.toEqual([ONE]);

    PostCard.read = () => false;
    await expect(Page.query({ id: 1 })).rejects.toThrow("can't be read");
  });
});
