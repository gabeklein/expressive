import styles from '@examples/global.css?raw';
import { compressToBase64 } from 'lz-string';

const FILES = import.meta.glob<string>(
  [
    '@examples/{pages,common}/**/*.{ts,tsx,css}',
    '!@examples/**/{index,*.spec}.ts',
    '../../packages/*/examples/*/*/*.{ts,tsx,css}',
    '!../../packages/*/examples/**/*.spec.ts'
  ],
  { query: '?raw', import: 'default' }
);

const entryFor = (main: string) => `\
import './global.css';
import '@expressive/react';
import { createRoot } from 'react-dom/client';
import ${main} from './${main}';

createRoot(document.getElementById('root')!).render(<${main} />);
`;

const HTML = `\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Expressive MVC example</title>
  </head>
  <body class="example">
    <div id="root"></div>
    <script type="module" src="/index.tsx"></script>
  </body>
</html>
`;

const json = (value: object) => JSON.stringify(value, null, 2);

/** What is directly in a folder, by path from `as`. */
async function read(folder: string, as = '') {
  const found = Object.entries(FILES).flatMap(([path, load]) => {
    const [, file] = path.split(`/${folder}/`);

    return file && (as || !file.includes('/')) ? [{ file, load }] : [];
  });

  return Object.fromEntries(
    await Promise.all(
      found.map(async ({ file, load }) => [as + file, await load()])
    )
  ) as Record<string, string>;
}

/** An example as a Vite project of its own, on React and the published packages. */
async function projectFor(name: string) {
  const [own, common] = await Promise.all([
    read(name),
    read('common', 'common/')
  ]);

  const files: Record<string, string> = {
    'index.html': HTML,
    'index.tsx': entryFor(own['Page.tsx'] ? 'Page' : 'App'),
    'global.css': styles,
    ...common
  };

  for (const [file, code] of Object.entries(own))
    files[file] = code.replace(/(['"])@common(?=[/'"])/g, '$1./common');

  const dependencies: Record<string, string> = {
    react: '^19',
    'react-dom': '^19'
  };

  for (const code of Object.values(files))
    for (const [name] of code.matchAll(/@expressive\/[a-z-]+/g)) {
      if (!__VERSIONS__[name])
        throw new Error(
          `${name} is not a published package - an example cannot import it.`
        );

      dependencies[name] = __VERSIONS__[name];
    }

  files['package.json'] = json({
    name: `expressive-${name.replace('/', '-')}`,
    private: true,
    type: 'module',
    scripts: { dev: 'vite' },
    dependencies,
    devDependencies: {
      '@types/react': '^19',
      '@types/react-dom': '^19',
      typescript: '^5',
      vite: '^7'
    }
  });
  files['tsconfig.json'] = json({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      jsx: 'react-jsx',
      strict: true,
      skipLibCheck: true,
      noEmit: true,
      types: ['vite/client']
    }
  });

  return files;
}

/** Opens an example in CodeSandbox, to edit there. */
export async function openSandbox(name: string) {
  const project = Object.entries(await projectFor(name));
  const files = Object.fromEntries(
    project.map(([path, content]) => [path, { content }])
  );

  const parameters = compressToBase64(JSON.stringify({ files }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const form = document.createElement('form');

  form.method = 'POST';
  form.action = 'https://codesandbox.io/api/v1/sandboxes/define';
  form.target = '_blank';
  form.rel = 'noopener';
  form.hidden = true;

  for (const [name, value] of Object.entries({
    parameters,
    query: 'file=/App.tsx'
  })) {
    const input = document.createElement('input');

    input.name = name;
    input.value = value;
    form.append(input);
  }

  document.body.append(form);
  form.submit();
  form.remove();
}
