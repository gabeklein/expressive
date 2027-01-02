import { describe, expect, it } from "vitest";

import { described } from "../../test.setup";

const SERVER = `import * as server from "@expressive/dev/server";\nimport { BadRequest, Conflict, Current, Forbidden, Gone, HttpError, NotFound, Redirect, Unauthorized } from "@expressive/dev/server";\n`;

describe.each(["typescript", "typescript-7"])("routes read with %s", { timeout: 30_000 }, compiler => {
  /** Each of `routes` as an operation, by name - its source after the imports. */
  const operations = async (routes: Record<string, string>, files: Record<string, string> = {}) => {
    const { document, open } = await described({ ...files, ...Object.fromEntries(Object.entries(routes).map(([name, source]) => [`api/(${name}).ts`, SERVER + source])) }, compiler);
    const paths = (document as any).paths as Record<string, Record<string, any>>;

    return { open, of: (name: string) => Object.values(paths[`/api/${name}`])[0] };
  };

  const replies = ({ responses }: any) => Object.fromEntries(Object.entries<any>(responses).map(([status, { content }]) => [status, content && Object.fromEntries(Object.entries<any>(content).map(([media, { schema }]) => [media, schema]))]));
  const errors = ({ responses }: any) => Object.fromEntries(Object.entries<any>(responses).filter(([status]) => /^[345]/.test(status)).map(([status, { description }]) => [status, description]));

  const ERROR = { "application/json": { $ref: "#/components/schemas/Error" } };
  const json = (schema: object) => ({ "application/json": schema });

  it("will describe what a handler returns", async () => {
    const { of, open } = await operations({
      value: `export const GET = () => 1 as number;`,
      nothing: `export async function GET() {}`,
      text: `export const GET = () => "hi" as string;`,
      bytes: `export const GET = () => new Uint8Array();`,
      blob: `export const GET = () => new Blob([]);`,
      stream: `export async function* GET() { yield "a"; }`,
      maybe: `export const GET = (): { a: 1 } | undefined => undefined;`,
      mixed: `export const GET = (): { a: 1 } | "text" | null | undefined => null;`,
      split: `export const GET = (): { a: 1 } | "text" => "text";`,
      never: `export const GET = () => { throw new Gone(); };`,
      unknown: `export const GET = (): unknown => 1;`,
      handler: `export const GET = () => (request: Request) => new Response();`,
      loose: `export const GET = 1 as any;`,
      missing: `export const GET = missing;`,
      odd: `export const GET = () => ({ then() {} });`,
      symbol: `export const GET = () => Symbol();`,
    });

    expect(replies(of("value"))).toEqual({ 200: json({ type: "number" }), default: ERROR });
    expect(replies(of("nothing"))).toEqual({ 204: undefined, default: ERROR });
    expect(replies(of("text"))).toEqual({ 200: { "text/plain": { type: "string" } }, default: ERROR });
    for (const name of ["bytes", "blob", "stream"]) expect(replies(of(name))).toEqual({ 200: { "*/*": undefined }, default: ERROR });
    expect(replies(of("maybe"))).toEqual({ 200: json(expect.objectContaining({ type: "object" })), 204: undefined, default: ERROR });
    expect(replies(of("mixed"))).toMatchObject({ 200: { "text/plain": { type: "string" }, "application/json": { anyOf: [{ type: "null" }, { type: "object" }] } }, 204: undefined });
    expect(replies(of("split"))).toMatchObject({ 200: { "text/plain": { type: "string" }, "application/json": { type: "object" } } });
    expect(replies(of("never"))).toEqual({ 410: ERROR, default: ERROR });
    expect(replies(of("unknown"))).toEqual({ "2XX": undefined, default: ERROR });
    for (const name of ["handler", "loose", "missing"]) expect(replies(of(name))).toEqual({ default: undefined });
    expect(replies(of("odd"))).toEqual({ 200: json(undefined!), default: ERROR });
    expect(replies(of("symbol"))).toEqual({ 200: json(undefined!), default: ERROR });
    expect(open).toEqual(["GET /api/handler: a fetch handler's reply", "GET /api/loose: a handler of no known type", "GET /api/missing: a handler of no known type", "GET /api/unknown: a reply of no known type"]);
  });

  it("will describe what send() sends", async () => {
    const { of, open } = await operations({
      one: `export async function POST() { await Current.send(201, { id: "a" }); }`,
      many: `export async function POST(this: { at: 200 | 202 }) { const { send } = Current.get(); if (this.at) return send(this.at, "ok"); return Current.get().send(); }`,
      body: `export async function POST() { const current = Current.get(); await current.send({ a: 1 }); }`,
      raw: `export async function POST() { await Current.send(Response.json({ a: 1 }, { status: 202 })); }`,
      any: `export async function POST() { await Current.send(200, {} as any); }`,
      loose: `export async function POST() { await Current.send(Number("200"), "a"); }`,
    });

    expect(replies(of("one"))).toEqual({ 201: json(expect.objectContaining({ properties: { id: { type: "string" } } })), default: ERROR });
    expect(replies(of("many"))).toEqual({ 200: { "text/plain": { type: "string" } }, 202: { "text/plain": { type: "string" } }, 204: undefined, default: ERROR });
    expect(replies(of("body"))).toMatchObject({ 200: json({ type: "object" }) });
    expect(replies(of("raw"))).toMatchObject({ 202: json({ type: "object" }) });
    expect(replies(of("any"))).toEqual({ 200: undefined, default: ERROR });
    expect(replies(of("loose"))).toEqual({ default: undefined });
    expect(open).toEqual(["POST /api/any: a reply of no known type", "POST /api/loose: a status decided as it runs"]);
  });

  it("will describe a Response made in the handler", async () => {
    const { of, open } = await operations({
      json: `export const GET = () => Response.json({ a: 1 });`,
      either: `export const GET = async () => Math.random() > 1 ? Response.json({ a: 1 }, { status: 201 }) : new Response(null, { status: 205 });`,
      or: `const cached: Response | undefined = undefined; export const GET = () => cached ?? (new Response("a") as Response);`,
      text: `export function GET() { const skip = () => { return new Response(null, { status: 299 }); }; const reply = new Response("hi"); return reply; }`,
      csv: `export const GET = () => new Response("a,b", { headers: { "Content-Type": "text/csv; charset=utf-8" } });`,
      raw: `export const GET = () => new Response("{}", { headers: { "content-type": "application/json" } });`,
      stream: `export const GET = () => new Response(new ReadableStream());`,
      typed: `const type = String("a"); export const GET = () => new Response("a", { headers: { "content-type": type } });`,
      gone: `export const GET = () => Response.redirect("/a");`,
      moved: `export const GET = () => Response.redirect("/a", 301);`,
      init: `const init: ResponseInit = {}; export const GET = () => new Response("a", init);`,
      short: `const status = 202; export const GET = () => new Response(undefined, { status });`,
      fetched: `export const GET = () => fetch("http://x");`,
      some: `export async function GET() { if (Math.random()) return fetch("http://x"); return { a: 1 }; }`,
      declared: `declare function made(): Response; export const GET = made;`,
      kept: `const kept = { reply: new Response() }; export const GET = () => kept.reply;`,
      passed: `export const GET = (reply: Response) => reply;`,
    });

    expect(replies(of("json"))).toEqual({ 200: json(expect.objectContaining({ type: "object" })), default: ERROR });
    expect(replies(of("either"))).toEqual({ 201: json(expect.anything()), 205: undefined, default: ERROR });
    expect(replies(of("or"))).toMatchObject({ 200: { "text/plain": { type: "string" } } });
    expect(replies(of("text"))).toEqual({ 200: { "text/plain": { type: "string" } }, default: ERROR });
    expect(replies(of("csv"))).toMatchObject({ 200: { "text/csv": { type: "string" } } });
    expect(replies(of("raw"))).toEqual({ 200: json(undefined!), default: ERROR });
    expect(replies(of("stream"))).toEqual({ 200: { "*/*": undefined }, default: ERROR });
    expect(replies(of("typed"))).toEqual({ 200: { "*/*": { type: "string" } }, default: ERROR });
    expect(replies(of("gone"))).toEqual({ 302: undefined, default: ERROR });
    expect(replies(of("moved"))).toEqual({ 301: undefined, default: ERROR });
    expect(replies(of("init"))).toEqual({ default: undefined });
    expect(replies(of("short"))).toEqual({ 202: undefined, default: ERROR });
    for (const name of ["fetched", "declared", "kept", "passed"]) expect(replies(of(name))).toEqual({ default: undefined });
    expect(replies(of("some"))).toEqual({ 200: json(expect.anything()), default: undefined });
    expect(open).toEqual([
      ...["declared", "fetched"].map(name => `GET /api/${name}: a Response it didn't make itself`),
      "GET /api/init: a status decided as it runs",
      ...["kept", "passed"].map(name => `GET /api/${name}: a Response it didn't make itself`),
      "GET /api/some: a Response it didn't make itself",
    ]);
  });

  it("will list the errors thrown, in what the handler calls too", async () => {
    const { of } = await operations(
      {
        direct: `export function GET() { if (Math.random()) throw new NotFound("No photo."); if (Math.random()) throw new NotFound(\`No album.\`); throw new server.Conflict(String(1)); }`,
        called: `import { find } from "../lib/find"; export const GET = () => [1].map(() => find());`,
        own: `class Teapot extends HttpError { status = 418 } class Kettle extends Teapot {} class Odd extends HttpError { status = Number("1") } class Plain extends Error { status = 1 }
          export function GET() { if (Math.random()) throw new Kettle(); if (Math.random()) throw new Odd(); if (Math.random()) throw new HttpError(); if (Math.random()) throw "text"; throw new Plain(); }`,
        either: `export const GET = () => { throw Math.random() ? new NotFound() : new Gone("It was removed."); };`,
        made: `const refused = () => new Forbidden(); export const GET = () => { throw refused(); };`,
        moved: `export const GET = () => { if (Math.random()) throw new Redirect("/a"); throw new Redirect("/b", 301); };`,
        caught: `export const GET = () => { try { throw new NotFound(); } catch { throw new Conflict(); } finally { Current.get(); } };`,
        again: `export const GET = () => { try { throw new NotFound(); } catch (error) { if (error instanceof Gone) return; throw error; } };`,
        both: `const fail = () => { throw new NotFound(); }; export const GET = () => { try { fail(); } catch {} try { fail(); } finally {} };`,
        model: `import { Model } from "@expressive/mvc"; class Session extends Model { at = check(); constructor() { super(); this.other(); } protected new() { throw new Unauthorized(); } other() {} unused() { throw new Gone(); } }
          const check = () => { throw new Forbidden(); }; export const GET = () => { Session.new(); };`,
        built: `class Order { constructor() { throw new Conflict(); } } export const GET = () => { new Order(); };`,
        package: `import { Conflict as Taken, Full, save } from "stored"; export const GET = () => { save(); if (Math.random()) throw new Taken; throw new Full; };`,
        odd: `class Odd extends HttpError { status = 499 } export const GET = () => { throw new Odd(); };`,
        tagged: `class Late extends HttpError { status = 425 }
          /** @throws {Conflict} The name is taken.\n * @throws {Late} - Too soon.\n * @throws {Missing} Never.\n * @throws {TypeError}\n * @throws */
          export const GET = () => {};`,
      },
      {
        "lib/find.ts": `import { NotFound } from "@expressive/dev/server";\nexport function find(again = true): number { if (again) return find(false); throw new NotFound("Not found here."); }`,
        "node_modules/stored/index.d.ts": `import { HttpError } from "@expressive/dev/server";\n/** @throws {Conflict} It is stored already. */\nexport declare function save(): void;\nexport declare class Conflict extends HttpError { status: number }\nexport declare class Full extends HttpError { status: number }`,
      },
    );

    expect(errors(of("direct"))).toEqual({ 404: "No photo. No album.", 409: "Conflict" });
    expect(errors(of("called"))).toEqual({ 404: "Not found here." });
    expect(errors(of("own"))).toEqual({ 418: "I'm a Teapot", 500: "Internal Server Error" });
    expect(errors(of("either"))).toEqual({ 404: "Not Found", 410: "It was removed." });
    expect(errors(of("made"))).toEqual({ 403: "Forbidden" });
    expect(errors(of("moved"))).toEqual({ 301: "Moved Permanently", 302: "Found" });
    expect(errors(of("caught"))).toEqual({ 409: "Conflict" });
    expect(errors(of("again"))).toEqual({ 404: "Not Found" });
    expect(errors(of("both"))).toEqual({ 404: "Not Found" });
    expect(errors(of("model"))).toEqual({ 401: "Unauthorized", 403: "Forbidden" });
    expect(errors(of("built"))).toEqual({ 409: "Conflict" });
    expect(errors(of("package"))).toEqual({ 409: "It is stored already." });
    expect(errors(of("odd"))).toEqual({ 499: "" });
    expect(errors(of("tagged"))).toEqual({ 409: "The name is taken.", 425: "Too soon." });
  });

  it("will describe the body a handler reads", async () => {
    const { of, open } = await operations(
      {
        cast: `export async function POST() { const { a } = (await Current.get().json()) as { a: string }; }`,
        bare: `export async function POST() { const given = await Current.get().json(); }`,
        check: `const check = (value: unknown) => value as { b: number }; export async function POST() { const { json } = Current.get(); await json(check); }`,
        text: `export async function POST() { const { text: read } = Current.get(); await read(); }`,
        request: `export async function POST() { await Current.get().request.json(); }`,
        form: `export async function POST() { const { request } = Current.get(); await request.formData(); }`,
        whole: `export async function POST() { const { request } = Current.get(); save(request.body); } const save = (_: unknown) => {};`,
        caught: `export async function POST() { try { await Current.get().json(); } catch {} }`,
        other: `const box = { json: () => 1, request: { body: 1 } }; export async function POST() { box.json(); box.request.body; (await fetch("x")).json(); new Map().get("a"); }`,
      },
    );

    const body = (name: string) => of(name).requestBody?.content;

    expect(body("cast")).toEqual({ "application/json": { schema: { type: "object", properties: { a: { type: "string" } }, required: ["a"] } } });
    expect(errors(of("cast"))).toEqual({ 400: "The body isn't JSON, or not as described.", 413: "The body is over 1 MB." });
    expect(body("bare")).toEqual({ "application/json": {} });
    expect(body("check")).toMatchObject({ "application/json": { schema: { properties: { b: { type: "number" } } } } });
    expect(body("text")).toEqual({ "text/plain": { schema: { type: "string" } } });
    expect(errors(of("text"))).toEqual({ 413: "The body is over 1 MB." });
    expect(body("request")).toEqual({ "application/json": {} });
    expect(body("form")).toEqual({ "multipart/form-data": {} });
    expect(body("whole")).toEqual({ "*/*": {} });
    expect(errors(of("caught"))).toEqual({});
    expect(body("other")).toBeUndefined();
    expect(open).toEqual(["form", "request", "whole"].map(name => `POST /api/${name}: a body read from the request itself`));
  });

  it("will take the input of a schema library's check", async () => {
    const { of } = await operations(
      {
        parse: `import { text } from "lib"; export const POST = async () => { await Current.get().json(text.parse); };`,
        arrow: `import { text, run } from "lib"; export const POST = async () => { await Current.get().json(value => run(text, value)); };`,
        named: `import { text } from "lib"; function check(value: unknown) { return text.parse(value); } export const POST = async () => { await Current.get().json(check); };`,
        two: `import { text } from "lib"; export const POST = async () => { await Current.get().json(function (value) { return [text.parse(value), { ...text }.parse(value)]; }); };`,
        part: `import { text } from "lib"; export const POST = async () => { await Current.get().json((value: any) => ({ a: text.parse(value.a) })); };`,
        plain: `const box = { parse: (value: unknown) => 1 }; export const POST = async () => { await Current.get().json(box.parse); };`,
        thunk: `export const POST = async () => { await Current.get().json(() => 1); };`,
        untyped: `import { untyped } from "lib"; export const POST = async () => { await Current.get().json(untyped.parse); };`,
      },
      {
        "node_modules/lib/index.d.ts": `
          interface Lib<I, O> { "~standard": { types?: { input: I; output: O } }; parse(value: unknown): O }
          export declare const text: Lib<string, Date>;
          export declare const untyped: { "~standard": {}; parse(value: unknown): number };
          export declare function run<O>(lib: Lib<any, O>, value: unknown): O;`,
      },
    );

    const schema = (name: string) => of(name).requestBody.content["application/json"].schema;

    for (const name of ["parse", "arrow", "named"]) expect(schema(name)).toEqual({ type: "string" });
    expect(schema("two")).toMatchObject({ type: "array" });
    expect(schema("part")).toMatchObject({ type: "object", properties: { a: { format: "date-time" } } });
    for (const name of ["plain", "thunk", "untyped"]) expect(schema(name)).toEqual({ type: "number" });
  });

  it("will list the query params a handler reads", async () => {
    const { of, open } = await operations({
      read: `export function GET() { const { url } = Current.get(); const { searchParams: query } = url; url.searchParams.get("size"); query.getAll("tag"); query.has("tag"); query.get(String("x")); new URL(Current.get().request.url).searchParams.has("deep"); new URL("http://x").searchParams.get("no"); new Date(); }`,
      none: `export function GET() { new URLSearchParams().get("no"); const { get } = new Map(); get("no"); let late; late = 1; ((given: any) => given.get("no"))(1); }`,
    });

    expect(of("read").parameters).toEqual([
      { name: "size", in: "query", schema: { type: "string" } },
      { name: "tag", in: "query", schema: { type: "array", items: { type: "string" } } },
      { name: "deep", in: "query", schema: { type: "string" } },
    ]);
    expect(of("none").parameters).toBeUndefined();
    expect(open).toEqual(["GET /api/read: a query param named as it runs"]);
  });

  it("will read a handler wrapped, named or from another file", async () => {
    const { of } = await operations(
      {
        wrapped: `const guard = <T>(run: () => T) => () => { if (Math.random()) throw new Unauthorized(); return run(); }; export const GET = guard(() => 1 as number);`,
        named: `/** Lists. */\nfunction list() { throw new Gone(); }\nexport { list as GET };`,
        alias: `const list = () => { throw new Gone(); }; export const GET = list;`,
        elsewhere: `export { GET } from "../lib/list";`,
      },
      { "lib/list.ts": `/** From elsewhere. */\nexport const GET = () => "a" as string;` },
    );

    expect(replies(of("wrapped"))).toEqual({ 200: json({ type: "number" }), 401: ERROR, default: ERROR });
    expect(of("named")).toMatchObject({ summary: "Lists.", responses: { 410: {} } });
    expect(errors(of("alias"))).toEqual({ 410: "Gone" });
    expect(of("elsewhere")).toMatchObject({ summary: "From elsewhere.", responses: { 200: {} } });
  });
});
