import { expect, it } from "vitest";

import { kebab } from "./kebab";

it("will split a name at its capitals, a run of them one word", () => {
  const names = ["Note", "UserProfile", "HTTPServer", "ParseURL", "ABTest", "OAuth2Client", "note", "My_Class", "ÉtéLong"];

  expect(names.map(kebab)).toEqual(["note", "user-profile", "http-server", "parse-url", "ab-test", "o-auth2-client", "note", "my_class", "été-long"]);
});
