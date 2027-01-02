// in another project, after npm install notes-service
import notes from "notes-service";

const reply = await notes.fetch(
  new Request("http://notes/api/notes")
);

console.log(await reply.json()); // ["Buy milk"]
