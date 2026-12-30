// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { fill, indexHtml, type Rendered } from "./shell";

const SHELL = `<html><head><title>Shell</title></head><body><div id="root"></div></body></html>`;

describe("indexHtml", () => {
  it("will add the root and script before </body>", () => {
    const html = indexHtml("<html><body></body></html>");

    expect(html).toMatch(/<div id="root"><\/div>\n\s+<script type="module" src="\/\.expressive\/main\.tsx"><\/script>\n\s+<\/body>/);
  });

  it("will append both to a shell without </body>", () => {
    expect(indexHtml("<p></p>")).toBe(
      `<p></p>\n<div id="root"></div>\n\n<script type="module" src="/.expressive/main.tsx"></script>\n`
    );
  });

  it("will keep a shell that already bootstraps", () => {
    const html = `<div id='root'></div><script type="module" src="/.expressive/main.tsx"></script>`;

    expect(indexHtml(html)).toBe(html);
  });
});

const filled = (shell: string, { path, files = [], ...output }: Rendered & { path: string; files?: string[] }) => fill(shell, { path, files }, output);

describe("fill", () => {
  const page = { html: "<h1>Hi</h1>", css: ".a{color: red;}", head: `<title>Hi</title><meta name="x" content="y"><link rel="icon" href="/i">`, path: `/a"&b` };

  it("will list the files its render loaded on the root", () => {
    expect(filled(SHELL, { html: "<p>x</p>", css: "", head: "", path: "/a", files: ["app/a,b.tsx", 'app/"c".mdx'] })).toContain(
      `<div id="root" data-prerender="/a" data-prerender-load="[&quot;app/a,b.tsx&quot;,&quot;app/\\&quot;c\\&quot;.mdx&quot;]"><p>x</p></div>`
    );
  });

  it("will put head elements before the shell's title and the rules last in the head", () => {
    expect(filled(SHELL, page)).toBe(
      `<html><head><title data-prerender>Hi</title><meta data-prerender name="x" content="y"><link data-prerender rel="icon" href="/i">` +
      `<style data-prerender>.a{color: red;}</style>\n</head><body><div id="root" data-prerender="/a&quot;&amp;b" data-prerender-head="&lt;title>Shell&lt;/title>"><h1>Hi</h1></div></body></html>`
    );
  });

  it("will insert content verbatim, escaping a style end tag in the rules", () => {
    const out = filled(SHELL, { html: "$'", css: `.a::after{content: "$&"} </style>`, head: "<title>$`</title>", path: "/" });

    expect(out).toBe(
      `<html><head><title data-prerender>$\`</title><style data-prerender>.a::after{content: "$&"} <\\/style></style>\n</head>` +
      `<body><div id="root" data-prerender="/" data-prerender-head="&lt;title>Shell&lt;/title>">$'</div></body></html>`
    );
  });

  it("will look for the shell's title only in its head, outside comments", () => {
    const shell = `<html><head><!-- <title>old</title> --></head><body><div id="root"></div></body></html>`;
    const out = filled(shell, { html: "<svg><title>icon</title></svg>", css: "", head: "<title>Hi</title>", path: "/" });

    expect(out).toBe(`<html><head><!-- <title>old</title> --><title data-prerender>Hi</title></head><body><div id="root" data-prerender="/"><svg><title>icon</title></svg></div></body></html>`);
  });

  it("will put head elements at the end of a head without a title, and skip what is empty", () => {
    const shell = `<html><head></head><body><div class="app" id='root'>\n</div></body></html>`;

    expect(filled(shell, { ...page, css: "" })).toBe(
      `<html><head><title data-prerender>Hi</title><meta data-prerender name="x" content="y"><link data-prerender rel="icon" href="/i"></head>` +
      `<body><div class="app" id='root' data-prerender="/a&quot;&amp;b"><h1>Hi</h1></div></body></html>`
    );
    expect(filled(shell, { ...page, css: "", head: "" })).toBe(`<html><head></head><body><div class="app" id='root' data-prerender="/a&quot;&amp;b"><h1>Hi</h1></div></body></html>`);
  });

  it("will take out the shell's tags for what the page says, and list them on the root", () => {
    const kept = `<!-- <meta name="description"> --><meta-data name="description"></meta-data><script>'<title>'</script><meta charset=utf-8><link rel="icon" href="/i"><META name=author content='a > b'><meta property="al:ios:app_name" content="App">`;
    const shell = `<html><head>${kept}<meta content="shell" name=Description><link href="/" rel='canonical'><meta property="og:image:width" content="1"></head><body><div id="root"></div></body></html>`;
    const head = `<meta name="description" content="page"><link rel="canonical" href="/p"><meta property="og:image" content="p"><meta property="al:ios:url" content="p">`;

    expect(filled(shell, { html: "", css: "", head, path: "/" })).toBe(
      `<html><head>${kept}${head.replace(/<(meta|link)/g, "<$1 data-prerender")}</head><body><div id="root" data-prerender="/" ` +
      `data-prerender-head="&lt;meta content=&quot;shell&quot; name=Description>&lt;link href=&quot;/&quot; rel='canonical'>&lt;meta property=&quot;og:image:width&quot; content=&quot;1&quot;>"></div></body></html>`
    );
  });
});

it("will put what a layout says of the document over the shell's own", () => {
  const link = `<link rel="icon" href="/i.svg">`;
  const shell = `<html lang="de" class="x"><head><title>Shell</title>${link}<style data-prerender>a{}</style>\n</head><body><div id="root"></div></body></html>`;
  const html = filled(shell, { path: "/", html: "", css: "b{}", head: `${link}<meta name="a" content="b">`, shell: { html: ` lang="en"`, body: ` class="app"`, head: "<script></script>" } });

  expect(html).toMatch(/^<html class="x" lang="en"><head>/);
  expect(html).toContain(`<body class="app">`);
  expect(html).toContain("<script></script>");
  expect(html.match(/<link/g)).toHaveLength(1);
  expect(html.match(/<style.*?<\/style>/g)).toEqual(["<style data-prerender>b{}</style>"]);
  expect(filled(shell, { path: "/", html: "", css: "", head: "", shell: { html: "", body: "", head: "" } })).toContain(`<html lang="de" class="x">`);
});

it("will find the shell's own html and body tags, whatever else reads as one", () => {
  const said = { html: ` hidden=""`, body: ` data-c="3" class="app"`, head: "" };
  const link = `<link rel="icon" href="/i.svg">`;
  const html = filled(`<!-- <html> <body> ${link} --><HTML data-a="1 > 0" hidden><head><title><body></title><meta content="<body>"><script>"<body>"</script><noscript><body></noscript></head><BODY data-b="1"DATA-C="2"><body-part></body-part><div id="root"></div></BODY></HTML>`, { path: "/", html: "", css: "", head: link, shell: said });

  expect(html).toContain(`<!-- <html> <body> ${link} --><HTML data-a="1 > 0" hidden="">`);
  expect(html).toContain(`<title><body></title><meta content="<body>"><script>"<body>"</script><noscript><body></noscript>`);
  expect(html).toContain(`<BODY data-b="1" data-c="3" class="app"><body-part>`);
  expect(html.split("<link")).toHaveLength(3);
});
