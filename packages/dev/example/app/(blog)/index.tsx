import { Model } from "@expressive/mvc";
import { NotFound, Route } from "@expressive/dev";

export class Feed extends Model {
  posts = ["hello", "world"];
}

export default class Blog extends Route {
  feed = new Feed();

  protected new() {
    if (typeof document != "undefined") document.title = "Blog";
  }

  catch(error: Error) {
    return new Promise<void>(retry => {
      this.fallback = (
        <section role="alert">
          <h1>{error instanceof NotFound ? "Blog post not found" : error.message}</h1>
          <p>{this.feed.posts.length} posts</p>
          <button onClick={() => retry()}>Retry</button>
        </section>
      );
    });
  }

  render() {
    return (
      <>
        {this.children}
        <Route as={Posts} />
      </>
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
