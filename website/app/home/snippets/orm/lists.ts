const posts = Post.where({ author: ann, draft: false });

await posts.count(); // loads none of them

const popular = posts.where({ views: greaterThan(1000) });
const post = await posts.insert({ title: "Hello" });

post.author === ann; // true, from the filter
post.draft; // false
