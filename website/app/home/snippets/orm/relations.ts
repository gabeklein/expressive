import { Type, asc, many, one, str } from "@expressive/sql";

export class Author extends Type {
  name = str();
  posts = many(Post, "author", { title: asc() });
}

export class Post extends Type {
  title = str();
  author = one(Author);
}
