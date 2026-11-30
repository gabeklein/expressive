import { describe, expect, it, vi } from "vitest";

import { handler } from "./http/call";
import * as server from "./server";

describe("server build", () => {
  const add = vi.fn(async (a: number, b: number) => a + b);
  const transport = vi.fn(async (request: Request) => (await handler({ tally: { add } })(request))!);

  it("will call through the shared client to an absolute base, with no page", async () => {
    server.configure({ base: "http://rpc.test", transport });

    expect(globalThis.location).toBeUndefined();
    expect(await server.call("/tally", "add", [2, 3])).toBe(5);
    expect(transport.mock.calls[0][0].url).toBe("http://rpc.test/tally/add");
  });

  it("will throw if a relative base has no page location to resolve against", async () => {
    await expect(server.client({ base: "/api" }).call("/tally", "add", [])).rejects.toThrow("a relative base needs a page location to resolve against");
  });
});
