import type { Platform } from "../vite/platform";
import { indexHtml } from "./shell";

/** The browser: an HTML page rendered by `@expressive/dom`. */
export const web: Platform = { name: "@expressive/dev", html: indexHtml };
