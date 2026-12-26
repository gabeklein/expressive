import { compressToBase64 } from 'lz-string';

import { projectFor } from '@/routes/examples/loader';

export function openInCodeSandbox(name: string) {
  const files = Object.fromEntries(
    Object.entries(projectFor(name)).map(([path, content]) => [path, { content }])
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

  for (const [name, value] of Object.entries({ parameters, query: 'file=/App.tsx' })) {
    const input = document.createElement('input');

    input.name = name;
    input.value = value;
    form.append(input);
  }

  document.body.append(form);
  form.submit();
  form.remove();
}
