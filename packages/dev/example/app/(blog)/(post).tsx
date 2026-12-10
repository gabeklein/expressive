import { Route } from "@expressive/dev";
import { get } from "@expressive/mvc";

import { served } from "../../api/served";
import Blog from "./index";

export default class Post extends Route {
  params = { slug: "" };
  blog = get(Blog);
  shown = "";

  async where() {
    this.shown = await served();
  }

  render() {
    const { blog, shown, where, params } = this;
    const known = blog.feed.posts.includes(params.slug);

    return (
      <>
        <h1>Post: {params.slug}{known ? "" : " (draft)"}</h1>
        <button onClick={where}>Where</button>
        <output>{shown}</output>
      </>
    );
  }
}
