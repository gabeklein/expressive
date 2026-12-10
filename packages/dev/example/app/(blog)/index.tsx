import { Model } from "@expressive/mvc";
import { NotFound } from "@expressive/dev";

export class Feed extends Model {
  posts = ["hello", "world"];
}

export default class Blog extends Model {
  feed = new Feed();

  protected new() {
    this.get(() => {
      document.title = "Blog";
    });
  }
}

export function Page() {
  const { posts } = Feed.get();

  return (
    <>
      <h1>Blog index</h1>
      <ul>
        {posts.map(post => <li key={post}>{post}</li>)}
      </ul>
    </>
  );
}

export function Catch({ error, retry }: { error: Error; retry: () => void }) {
  const { feed } = Blog.get();

  return (
    <section role="alert">
      <h1>{error instanceof NotFound ? "Blog post not found" : error.message}</h1>
      <p>{feed.posts.length} posts</p>
      <button onClick={retry}>Retry</button>
    </section>
  );
}
