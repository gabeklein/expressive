import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { resolveConfig } from "vite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bundle, scripts } from "./scripts";

let root: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "scripts-")));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (files: Record<string, string>) => {
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
};

const made = async (source: string, module = false) => {
  write({ "app/theme.ts": source });

  const config = await resolveConfig({ root, configFile: false, logLevel: "silent", define: { NAME: `"defined"` }, resolve: { alias: { "@": join(root, "app") } } }, "build");

  return bundle(config, join(root, "app/theme.ts"), module, false);
};

it("will place each script naming a file, and leave any other", async () => {
  write({ "app/a.ts": "", "shared/b.ts": "" });

  const place = vi.fn((file: string, module: boolean) => `/${module ? "m" : "c"}/${file.slice(root.length + 1)}`);
  const head = `<script src="./a.ts"></script><script>x</script><script src="/public.js"></script><style>a{}</style><script type="module" src="../shared/b.ts" async></script>`;

  expect(await scripts(head, join(root, "app"), place)).toBe(
    `<script src="/c/app/a.ts"></script><script>x</script><script src="/public.js"></script><style>a{}</style><script type="module" src="/m/shared/b.ts" async></script>`,
  );
  await expect(scripts(`<script src="./gone.ts"></script>`, root, place)).rejects.toThrow(`<script src="./gone.ts"> names no file - ${join(root, "gone.ts")} does not exist.`);
});

it("will bundle a script with its imports under the app's config, classic or a module", async () => {
  write({ "app/key.ts": `export const KEY: string = "key";`, "api.json": `{ "a": 1 }` });

  const source = `import { KEY } from "@/key"; import data from "../api.json"; console.log(KEY, data.a, NAME, import.meta.env.PROD);`;
  const { name, code, files } = await made(source);

  expect(name).toMatch(/^theme-[\w-]+\.js$/);
  expect(code).toMatch(/^\(function\(\) \{[^]*"key"[^]*"defined"[^]*\}\)\(\);/);
  expect(files.sort()).toEqual([join(root, "api.json"), join(root, "app/key.ts"), join(root, "app/theme.ts")]);
  expect((await made(`${source} await 0;`, true)).code).toContain("await 0");
});

it("will not carry server code, however it is reached", async () => {
  write({ "api/secret.ts": "export default 1;", "app/_secret.ts": "export default 1;", "app/_in/a.ts": "export default 1;", "real/b.ts": "export default 1;" });
  symlinkSync(join(root, "api/secret.ts"), join(root, "app/link.ts"));

  for (const [spec, name] of [["../api/secret", "api/secret.ts"], ["../api/secret.ts?raw", "api/secret.ts"], ["./_secret", "app/_secret.ts"], ["./_in/a", "app/_in/a.ts"], ["./link", "api/secret.ts"]])
    await expect(made(`import x from "${spec}"; console.log(x);`)).rejects.toThrow(`A <script> of the document imports ${name} - it is server code, and the client gets none of it.`);

  if (existsSync(join(root, "API"))) await expect(made(`import x from "../API/secret"; console.log(x);`)).rejects.toThrow("it is server code");

  symlinkSync(join(root, "real"), join(root, "app/_linked"));
  rmSync(join(root, "api"), { recursive: true });
  symlinkSync(join(root, "real"), join(root, "api"));
  await expect(made(`import "../api/b"; import "./_linked/b";`)).rejects.toThrow("it is server code");
});

it("will not carry anything but script", async () => {
  write({ "app/x.css": "a { b: c }", "app/x.txt": "x" });

  for (const spec of ["./x.css", "./x.css?inline", "./x.txt?raw", "./theme.ts?raw"]) await expect(made(`import x from "${spec}"; console.log(x);`)).rejects.toThrow("it can import only scripts and JSON.");

  await expect(made(`console.log(new URL("./x.txt?inline", import.meta.url));`)).rejects.toThrow("app/theme.ts reads import.meta.url");
});
