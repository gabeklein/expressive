declare const __VERSIONS__: Record<string, string>;
declare const __TESTS__: number;
declare const __SIZES__: Record<string, number> | null;

declare module '*?snippet' {
  const snippet: { html: string; tokens: number };
  export default snippet;
}

declare module '*?play' {
  const session: {
    file?: { name: string; html: string };
    html: string;
    length: number;
  };
  export default session;
}

declare module '*?intro' {
  const Intro: () => any;
  export default Intro;
}

declare module '*?example' {
  const files: Record<string, string>;
  export default files;
}
