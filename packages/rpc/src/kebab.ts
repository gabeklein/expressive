/** `name` in kebab case, a run of capitals one word - `HTTPServer` is `http-server`. */
export const kebab = (name: string) => name.replace(/([\p{Ll}\d])(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$&-").toLowerCase();
