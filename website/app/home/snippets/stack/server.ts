// api/notes.ts
export async function share(id: number, to: string) {
  const { text } = await Note.one({ id });

  await mail.send(to, text);
  return `Sent to ${to}`;
}

// app/index.tsx
import { share } from '../api/notes';

await share(1, 'ann@example.com');
