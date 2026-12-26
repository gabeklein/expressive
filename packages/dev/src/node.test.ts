import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, it } from "vitest";

import handler from "./node";

it("will throw outside a build, naming expressive dev build", () => {
  expect(() => handler({} as IncomingMessage, {} as ServerResponse)).toThrow("`expressive dev build` makes it for server.ts");
});
