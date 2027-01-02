import { expect, it } from "vitest";

import spec from "./openapi";

it("will say it is the app's own where there is none", async () => {
  await expect(spec()).rejects.toThrow("@expressive/dev/openapi is the app's own document - its dev server and its build have it, a test doesn't.");
});
