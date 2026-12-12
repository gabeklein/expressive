import { Model } from "@expressive/mvc";
import { Route } from "@expressive/dev";

export class Feed extends Model {
  posts = ["hello", "world"];
}

export default class Blog extends Route {
  feed = new Feed();

  protected new() {
    if (typeof document != "undefined") document.title = "Blog";
  }

  protected Index() {
    return <Posts />;
  }

  protected Default() {
    return (
      <section role="alert">
        <h1>Blog post not found</h1>
        <p>{this.feed.posts.length} posts</p>
      </section>
    );
  }

  protected Catch({ error }: { error: Error }) {
    return (
      <section role="alert">
        <h1>{error.message}</h1>
        <button onClick={() => this.reset()}>Retry</button>
      </section>
    );
  }
}

function Posts() {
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
