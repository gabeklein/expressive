import { Route } from "@expressive/dev";
import { get } from "@expressive/mvc";

import { served } from "../../api/served";
import Blog from "./index";

export const Params = { slug: "" };

export class Page extends Route {
  blog = get(Blog);
  shown = "";

  async where() {
    this.shown = await served();
  }

  render() {
    const { blog, shown, where } = this;
    const { slug } = Params;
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
