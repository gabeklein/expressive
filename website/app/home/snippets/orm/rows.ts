import { User } from "./user";

const ann = await User.one({ email: "ann@example.com" });

ann.get(({ name }) => console.log(name));

await ann.set({ name: "Anne" }); // saves, then logs "Anne"
