// server/db.ts
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const notes = sqliteTable('notes', {
  id: integer().primaryKey(),
  text: text().notNull(),
  done: integer({ mode: 'boolean' }).notNull().default(false),
  added: integer({ mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date())
});

export type Note = typeof notes.$inferSelect;

export const db = drizzle(new Database('notes.db'));

// server/index.ts
import { zValidator } from '@hono/zod-validator';
import { serve } from '@hono/node-server';
import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { db, notes } from './db';

const NewNote = z.object({ text: z.string() });
const SetDone = z.object({ done: z.boolean() });

const app = new Hono()
  .basePath('/api')
  .get('/notes', async (c) =>
    c.json(await db.select().from(notes).orderBy(asc(notes.added)))
  )
  .post('/notes', zValidator('json', NewNote), async (c) => {
    await db.insert(notes).values(c.req.valid('json'));
    return c.body(null, 201);
  })
  .patch('/notes/:id', zValidator('json', SetDone), async (c) => {
    const id = Number(c.req.param('id'));

    await db.update(notes).set(c.req.valid('json')).where(eq(notes.id, id));
    return c.body(null, 204);
  });

export type Api = typeof app;

serve({ fetch: app.fetch, port: 3001 });

// src/main.tsx
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient
} from '@tanstack/react-query';
import { hc, type InferResponseType } from 'hono/client';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { Api } from '../server';

const { api } = hc<Api>('/');

type Note = InferResponseType<typeof api.notes.$get>[number];

function useNotes() {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: ['notes'] });

  const query = useQuery({
    queryKey: ['notes'],
    queryFn: async () => (await api.notes.$get()).json()
  });

  const add = useMutation({
    mutationFn: (text: string) => api.notes.$post({ json: { text } }),
    onSuccess
  });

  const toggle = useMutation({
    mutationFn: ({ id, done }: Note) =>
      api.notes[':id'].$patch({
        param: { id: String(id) },
        json: { done: !done }
      }),
    onSuccess
  });

  return { notes: query.data ?? [], add, toggle };
}

function Notes() {
  const { notes, add, toggle } = useNotes();
  const [draft, setDraft] = useState('');

  return (
    <main>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button
        onClick={() => add.mutate(draft, { onSuccess: () => setDraft('') })}>
        Add
      </button>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <label>
              <input
                type="checkbox"
                checked={note.done}
                onChange={() => toggle.mutate(note)}
              />
              {note.text}
            </label>
          </li>
        ))}
      </ul>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}>
    <Notes />
  </QueryClientProvider>
);
