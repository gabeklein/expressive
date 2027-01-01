import './src/tags';

/** The tags @expressive/url's own sources render, checked here beside this package's. */
declare module './src/tags' {
  interface Intrinsics {
    a: object;
    ul: object;
  }
}
