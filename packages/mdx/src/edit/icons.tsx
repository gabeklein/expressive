const Icon = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 24 23"
    width="20"
    height="19"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true">
    <path d={d} />
  </svg>
);

export const Bold = () => (
  <Icon d="M7 4.5h5a3.4 3.4 0 0 1 0 6.8H7zM7 11.3h5.8a3.6 3.6 0 0 1 0 7.2H7z" />
);
export const Italic = () => (
  <Icon d="M14.5 4.5h-4M13.5 18.5h-4M13 4.5l-2.5 14" />
);
export const Strike = () => (
  <Icon d="M4 11.5h16M16.5 7.5c-.5-2-2.2-3-4.5-3-2.6 0-4.5 1.3-4.5 3.4M7.5 15.5c.5 2 2.2 3 4.5 3 2.6 0 4.5-1.3 4.5-3.5 0-.7-.2-1.3-.5-1.8" />
);
export const Code = () => <Icon d="M8.5 7L3.5 11.5l5 4.5M15.5 7l5 4.5-5 4.5" />;
export const Link = () => (
  <Icon d="M10 13.5a3.5 3.5 0 0 0 5 0l3-3a3.54 3.54 0 0 0-5-5l-1 1M14 9.5a3.5 3.5 0 0 0-5 0l-3 3a3.54 3.54 0 0 0 5 5l1-1" />
);
export const Undo = () => <Icon d="M8 5L4 9l4 4M4 9h9.5a5 5 0 0 1 0 10H10" />;
export const Redo = () => (
  <Icon d="M16 5l4 4-4 4M20 9h-9.5a5 5 0 0 0 0 10H14" />
);
export const Pencil = () => (
  <Icon d="M5 18.5l1-4L15.5 5a2 2 0 0 1 3 3L9 17.5zM13.5 7l3 3" />
);
export const Diff = () => <Icon d="M12 4v9M7.5 8.5h9M7.5 18h9" />;
export const Plus = () => <Icon d="M12 5v13M5.5 11.5h13" />;
export const Text = () => <Icon d="M5 6h14M5 11.5h14M5 17h8" />;
export const Heading = () => (
  <Icon d="M4 5v13M12 5v13M4 11.5h8M16 10.5a2 2 0 1 1 3.6 1.2L16 18h4.5" />
);
export const Subheading = () => (
  <Icon d="M4 5v13M12 5v13M4 11.5h8M16 9.5h4l-2.4 3.2a2.7 2.7 0 1 1-2 4.4" />
);
export const Bullets = () => (
  <Icon d="M9.5 6.5H20M9.5 11.5H20M9.5 16.5H20M4.5 6.5h.01M4.5 11.5h.01M4.5 16.5h.01" />
);
export const Numbers = () => (
  <Icon d="M10.5 6.5H20M10.5 16.5H20M4 5l1.5-1v5M4 14.5a1.5 1.5 0 1 1 2.7.9L4 19h3" />
);
export const Note = () => (
  <Icon d="M12 3.5a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 11v4.5M12 7.6h.01" />
);
export const Table = () => (
  <Icon d="M4 5.5h16v12H4zM4 9.5h16M4 13.5h16M12 9.5v8" />
);
export const Steps = () => (
  <Icon d="M6 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M6 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M6 8v7M11.5 6.5H20M11.5 16.5H20" />
);
export const Quote = () => (
  <Icon d="M10 7c-3 .5-4.5 2.5-4.5 5.5h4V16h-4v-3.5M19 7c-3 .5-4.5 2.5-4.5 5.5h4V16h-4v-3.5" />
);
export const Divider = () => <Icon d="M4 11.5h16" />;
