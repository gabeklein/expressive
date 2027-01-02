import { expect, it } from "vitest";
import spec from "@expressive/dev/openapi";

import own from "./openapi";

it("is the document @expressive/dev gives", () => {
  expect(own).toBe(spec);
});
