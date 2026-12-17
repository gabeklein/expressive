import { Route } from "@expressive/dev";
import { get } from "@expressive/mvc";

import { served } from "../../../api/served";
import Blog from "..";

export default class Post extends Route {
  slug = "";
  blog = get(Blog);
  shown = "";

  async where() {
    this.shown = await served();
  }

  render() {
    const { blog, shown, where, slug } = this;
    const known = blog.feed.posts.includes(slug);

    return (
      <>
        <h1>Post: {slug}{known ? "" : " (draft)"}</h1>
        <button onClick={where}>Where</button>
        <output>{shown}</output>
      </>
    );
  }
}
