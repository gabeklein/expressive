import { expect, it } from "vitest";

import app from "./fetch";

it("will throw outside a build, naming expressive dev build", async () => {
  await expect(app.fetch(new Request("http://localhost/"))).rejects.toThrow("`expressive dev build` makes it for server.ts");
});
