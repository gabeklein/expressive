import type { Component } from "@expressive/mvc";

const icon = (shape: () => Component.Node) => ({ size = 16 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {shape()}
  </svg>
);

/** From Lucide - https://lucide.dev/license. */
export const Icons = {
  Search: icon(() => <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.34-4.34" /></>),
  Sun: icon(() => <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></>),
  Moon: icon(() => <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />),
};
