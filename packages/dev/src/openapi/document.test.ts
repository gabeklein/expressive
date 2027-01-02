import { expect, it } from "vitest";

import { described } from "../../test.setup";

const SERVER = `import { Current, Forbidden, Unauthorized } from "@expressive/dev/server";\n`;

const documentOf = async (files: Record<string, string>, compiler?: string) => {
  const { document, open } = await described(files, compiler);

  return { ...(document as any), open };
};

it("will describe the package and each route's path and params", async () => {
  const { openapi, info, paths, open } = await documentOf({
    "package.json": `{ "name": "photos", "version": "1.2.0", "description": "Photos." }`,
    "api/(photo).ts": "export const GET = () => 1; export const other = 2; export async function later() {}",
    "api/photo/[id].ts": `/** One photo.\n * In full.\n *\n * With its tags.\n *\n * All of them.\n * @deprecated */
      export function GET(this: { id: "a" | "b" }) {}
      export function DELETE(this: { id: number }) {}`,
    "api/photo/[id]/(tags).ts": "export const GET = () => {};",
    "api/files/[...rest].ts": "export const GET = () => {};",
    "api/call.ts": "export async function call() {}",
  });

  expect(openapi).toBe("3.1.0");
  expect(info).toEqual({ title: "photos", version: "1.2.0", description: "Photos." });
  expect(Object.keys(paths)).toEqual(["/api/photo", "/api/files/{rest}", "/api/photo/{id}/tags", "/api/photo/{id}"]);
  expect(Object.keys(paths["/api/photo"])).toEqual(["get"]);
  expect(paths["/api/photo/{id}"].get).toMatchObject({
    summary: "One photo. In full.",
    description: "With its tags.\n\nAll of them.",
    deprecated: true,
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", enum: ["a", "b"] } }],
  });
  expect(paths["/api/photo/{id}"].delete.parameters[0].schema).toEqual({ type: "string" });
  expect(paths["/api/photo/{id}/tags"].get.parameters[0]).toEqual({ name: "id", in: "path", required: true, schema: { type: "string" } });
  expect(paths["/api/files/{rest}"].get.parameters[0]).toMatchObject({ name: "rest", in: "path", description: expect.stringContaining("one segment or more") });
  expect(open).toEqual(["GET /api/files/{rest}: a rest param, which OpenAPI can state one segment of"]);
});

it("will name a project without package.json by its folder, and one with no tsconfig the same", async () => {
  const { document } = await described({ "api/(a).ts": "export const GET = (): string | undefined => 'a';" }, "typescript", null);
  const { document: native } = await described({ "api/(a).ts": "export const GET = (): string | undefined => 'a';" }, "typescript-7", null);

  expect(document).toMatchObject({ info: { title: expect.stringMatching(/^openapi-/), version: "0.0.0" }, paths: { "/api/a": { get: { responses: { 200: {}, 204: {} } } } } });
  expect(native.paths).toEqual(document.paths);
});

it("will add a gate's errors, security and replies to what is below it", async () => {
  const { paths, components, open } = await documentOf({
    "api/index.ts": `${SERVER}/** @security header X-Api-Key */\nexport default () => { Current.get().url.searchParams.get("trace"); };`,
    "api/admin/index.ts": `${SERVER}/** @security cookie session:id */
      export default async () => {
        if (Math.random()) throw new Unauthorized("Sign in.");
        if (Math.random()) return Response.json({ wait: true }, { status: 429 });
        const reply = await Current.get().next();
        return reply;
      };`,
    "api/mount/index.ts": "export default () => () => new Response();",
    "api/mount/(all).ts": "export const GET = () => {};",
    "api/(admin).ts": `${SERVER}export const GET = () => { throw new Unauthorized(); };`,
    "api/admin/(busy).ts": `${SERVER}/** @security bearer */\nexport const GET = () => { if (Math.random()) throw new Forbidden(); return Response.json({ a: 1 }, { status: 403 }); };`,
    "api/(open).ts": "/** @security basic\n * @security query key */\nexport const GET = () => ({ a: 1 });",
  });

  const admin = paths["/api/admin"].get;

  expect(admin.security).toEqual([{ "header.X-Api-Key": [], "cookie.session_id": [] }]);
  expect(admin.parameters).toEqual([{ name: "trace", in: "query", schema: { type: "string" } }]);
  expect(Object.keys(admin.responses)).toEqual(["401", "429", "default"]);
  expect(admin.responses[401].description).toBe("Sign in.");
  expect(admin.responses.default.content).toBeDefined();
  expect(paths["/api/admin/busy"].get.responses[403].content["application/json"].schema.anyOf).toHaveLength(2);
  expect(Object.keys(paths["/api/open"].get.responses)).toEqual(["200", "default"]);
  expect(paths["/api/mount/all"].get.responses.default).toEqual({ description: "Any other reply. Not described." });
  expect(components.securitySchemes).toEqual({
    "header.X-Api-Key": { type: "apiKey", in: "header", name: "X-Api-Key" },
    "cookie.session_id": { type: "apiKey", in: "cookie", name: "session:id" },
    bearer: { type: "http", scheme: "bearer" },
    basic: { type: "http", scheme: "basic" },
    "query.key": { type: "apiKey", in: "query", name: "key" },
  });
  expect(open).toEqual(["GET /api/mount/all: a fetch handler's reply"]);
});

it("will refuse a @security it can't state", async () => {
  for (const text of ["oauth", "header"]) await expect(documentOf({ "api/(a).ts": `/** @security ${text} */\nexport const GET = () => {};` })).rejects.toThrow(`api/(a).ts: @security takes bearer, basic, header <name>, cookie <name> or query <name>, not "${text}".`);
});

it("will leave out @internal routes, and say what a default leaves open", async () => {
  const { paths, open } = await documentOf({
    "api/(hidden).ts": "/** @internal */\nexport const GET = () => {};",
    "api/(half).ts": "/** @internal */\nexport const GET = () => {}; export const POST = () => {};",
    "api/ops/index.ts": "/** @internal */\nexport default () => {};",
    "api/ops/(metrics).ts": "export const GET = () => {};",
    "api/(legacy).ts": "export default () => () => new Response();",
    "api/(auth).ts": "/** Sign-in, by a library. */\nexport default () => () => new Response();",
    "api/(empty).ts": "",
  });

  expect(Object.keys(paths)).toEqual(["/api/auth", "/api/half", "/api/legacy"]);
  expect(Object.keys(paths["/api/half"])).toEqual(["post"]);
  expect(paths["/api/legacy"]).toEqual({ description: "Answers every method here and below. Not described." });
  expect(paths["/api/auth"]).toEqual({ description: "Sign-in, by a library." });
  expect(open).toHaveLength(2);
});

it("will keep the references in a library's JSON Schema pointing where they did", async () => {
  const { components } = await documentOf({
    "lib/library.ts": `
      const schema = {
        $schema: "x", type: "object", $defs: { B: { type: "object", properties: { c: { type: "string" } } } },
        properties: { b: { $ref: "#/$defs/B/properties/c" }, own: { $ref: "#/properties/b" }, out: { $ref: "https://example.com/c" }, none: { const: null } },
      };
      export const library = { "~standard": { jsonSchema: { input: () => schema } } as { types?: { input: string; output: string }; jsonSchema: { input(): object } }, parse: (value: unknown) => value as string };`,
    "api/(a).ts": `${SERVER}import { library } from "../lib/library"; export async function POST() { await Current.get().json(library.parse); }`,
  });

  expect(components.schemas).toMatchObject({
    library: {
      type: "object",
      properties: {
        b: { $ref: "#/components/schemas/library_B/properties/c" },
        own: { $ref: "#/components/schemas/library/properties/b" },
        out: { $ref: "https://example.com/c" },
        none: { const: null },
      },
    },
    library_B: { type: "object" },
  });
});

it("will merge replies alike in status, open where either is", async () => {
  const { paths } = await documentOf({
    "api/(a).ts": `${SERVER}export async function GET() { const { send } = Current.get(); if (Math.random()) return send(403, { a: 1 }); if (Math.random()) return send(200, { b: 1 }); if (Math.random()) return send(200, {} as object); if (Math.random()) throw new Forbidden(); await send(200, { a: 1 }); }`,
    "api/(b).ts": `${SERVER}export async function GET() { const { send } = Current.get(); if (Math.random()) return send(403, {} as object); if (Math.random()) return send(299); throw new Forbidden(); }`,
  });

  const { responses } = paths["/api/a"].get;

  expect(responses[200].content).toEqual({ "application/json": {} });
  expect(responses[403].content["application/json"].schema.anyOf).toHaveLength(2);
  expect(paths["/api/b"].get.responses[403].content).toEqual({ "application/json": {} });
  expect(paths["/api/b"].get.responses[299]).toEqual({ description: "" });
});

it.each(["typescript", "typescript-7"])("will take a library's own JSON Schema, with %s", { timeout: 30_000 }, async compiler => {
  const { paths, components, open } = await documentOf(
    {
      "lib/part.ts": `import { z } from "zod"; export const Part = z.object({ id: z.string() }).meta({ id: "Part" });`,
      "lib/schemas.ts": `import { z } from "zod"; import { Part } from "./part";
        const Signup = z.object({ email: z.email(), age: z.coerce.number().min(18), since: z.string().transform(Number) });
        export const Tree = z.object({ name: z.string().max(9), get below() { return z.array(Tree); } });
        export const all = { nested: { Pair: z.object({ a: Part, b: Part, kind: z.literal("x") }) }, dated: z.object({ at: z.date() }) };
        export { Signup };`,
      "api/(signup).ts": `${SERVER}import { Signup } from "../lib/schemas";\nexport async function POST() { const { email } = await Current.get().json(Signup.parse); return { email }; }\nexport async function PUT() { await Current.get().json(Signup.parse); }`,
      "api/(tree).ts": `${SERVER}import { Tree } from "../lib/schemas";\nexport async function POST() { await Current.get().json(value => Tree.parse(value)); }`,
      "api/(pair).ts": `${SERVER}import { all } from "../lib/schemas";\nexport async function POST() { await Current.get().json(all.nested.Pair.parse); }`,
      "api/(dated).ts": `${SERVER}import { all } from "../lib/schemas";\nexport async function POST() { await Current.get().json(all.dated.parse); }`,
      "api/(inside).ts": `${SERVER}import { z } from "zod";\nexport async function POST() { const Inner = z.object({ a: z.string().max(3) }); await Current.get().json(Inner.parse); }`,
      "api/(inline).ts": `${SERVER}import { z } from "zod";\nexport async function POST() { await Current.get().json(z.string().parse); }`,
    },
    compiler,
  );

  const schema = (path: string, verb = "post") => paths[path][verb].requestBody.content["application/json"].schema;

  expect(schema("/api/signup")).toEqual({ $ref: "#/components/schemas/Signup" });
  expect(schema("/api/signup", "put")).toEqual({ $ref: "#/components/schemas/Signup" });
  expect(components.schemas.Signup.properties).toMatchObject({ email: { type: "string", format: "email" }, age: {}, since: { type: "string" } });
  expect(schema("/api/tree")).toEqual({ $ref: "#/components/schemas/Tree" });
  expect(components.schemas.Tree.properties).toEqual({ name: { type: "string", maxLength: 9 }, below: { type: "array", items: { $ref: "#/components/schemas/Tree" } } });
  expect(components.schemas.Pair.properties).toMatchObject({ a: { $ref: "#/components/schemas/Pair_Part" }, b: { $ref: "#/components/schemas/Pair_Part" } });
  expect(components.schemas.Pair_Part).toMatchObject({ type: "object", properties: { id: { type: "string" } } });
  expect(components.schemas.Pair).not.toHaveProperty("$defs");
  expect(components.schemas.Pair).not.toHaveProperty("$schema");
  expect(schema("/api/dated")).toMatchObject({ properties: { at: { type: "string", format: "date-time" } } });
  expect(schema("/api/inside")).toEqual({ type: "object", properties: { a: { type: "string" } }, required: ["a"] });
  expect(schema("/api/inline")).toEqual({ type: "string" });
  expect(open).toEqual([expect.stringMatching(/^all\.dated: its JSON Schema isn't available, so it is described by its type - Date cannot be represented/)]);
});
