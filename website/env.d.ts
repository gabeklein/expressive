declare const __VERSIONS__: Record<string, string>;
declare const __TESTS__: number;
declare const __SIZES__: Record<string, number> | null;

declare module '*?snippet' {
  const snippet: { html: string; tokens: number };
  export default snippet;
}

declare module '*?intro' {
  const Intro: () => any;
  export default Intro;
}

declare module '*?example' {
  const files: Record<string, string>;
  export default files;
}
