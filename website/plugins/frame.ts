import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

import { isClient } from './output';

const ENTRY = fileURLToPath(new URL('../frame.ts', import.meta.url));

const page = (head: string, entry: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Example</title>
${head}
</head>
<body class="example">
<div id="root"></div>
<script type="module" src="${entry}"></script>
</body>
</html>
`;

/** Serves `/frame/`, the document an example runs in - apart from the app, whose styles it must not see. */
export function frame(): Plugin {
  let client = false;
  let ref: string | undefined;

  return {
    name: 'site:frame',
    enforce: 'pre',
    configResolved(config) {
      client = isClient(config);
    },
    configureServer(server) {
      server.middlewares.use('/frame', async (_req, res, next) => {
        try {
          const html = `${page('', '/frame.ts')}`;

          res.setHeader('Content-Type', 'text/html');
          res.end(
            html.replace(
              '<head>',
              '<head>\n<script type="module" src="/@vite/client"></script>'
            )
          );
        } catch (error) {
          next(error);
        }
      });
    },
    buildStart() {
      if (client)
        ref = this.emitFile({ type: 'chunk', id: ENTRY, name: 'frame' });
    },
    generateBundle(_options, bundle) {
      if (!ref) return;

      const file = this.getFileName(ref);
      const chunk = bundle[file];
      const css =
        chunk.type == 'chunk' ? [...chunk.viteMetadata!.importedCss] : [];

      this.emitFile({
        type: 'asset',
        fileName: 'frame/index.html',
        source: page(
          css
            .map((href) => `<link rel="stylesheet" href="/${href}" />`)
            .join('\n'),
          `/${file}`
        )
      });
    }
  };
}
