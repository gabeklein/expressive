import type { ContentView, LayoutBase } from '@nativescript/core';
import { Portal as Portal$, type RenderNode } from '@expressive/jsx';

/** Render children into another view, keeping their context, ownership and boundaries. */
export const Portal = Portal$ as unknown as (props: { into: LayoutBase | ContentView; children?: RenderNode }) => RenderNode;
