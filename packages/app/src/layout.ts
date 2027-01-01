import { FlexboxLayout, GridLayout, Label, LayoutBase, ScrollView, Utils } from '@nativescript/core';
import type { View } from '@nativescript/core';

/** A spec for all of the width `view` is offered, where its column stretches it - NativeScript measures it to its content first, and text that wraps after loses lines. */
function across(view: View, width: number) {
  const { AT_MOST, EXACTLY, getMeasureSpecMode, getMeasureSpecSize, makeMeasureSpec } = Utils.layout;
  const { parent } = view;

  const stretched = parent instanceof Flex && parent.filled && parent.flexDirection.startsWith('column') && (view.alignSelf == 'auto' ? parent.alignItems : view.alignSelf) == 'stretch';

  return stretched && getMeasureSpecMode(width) == AT_MOST ? makeMeasureSpec(getMeasureSpecSize(width), EXACTLY) : width;
}

/** Measures `view` again where it was given more room than it asked for, for its children to share. */
function resize(view: View, width: number, height: number) {
  const { EXACTLY, makeMeasureSpec } = Utils.layout;
  const { left, right, top, bottom } = view.getSafeAreaInsets();

  const measured = [view.getMeasuredWidth(), view.getMeasuredHeight()];

  width = Math.max(width - left - right, measured[0]);
  height = Math.max(height - top - bottom, measured[1]);

  if (width != measured[0] || height != measured[1])
    view.measure(makeMeasureSpec(width, EXACTLY), makeMeasureSpec(height, EXACTLY));
}

/** About the least width `view` can take before a word of it breaks. */
function least(view: View): number {
  const { effectiveWidth, effectivePaddingLeft, effectivePaddingRight, effectiveMinWidth } = view;

  if (effectiveWidth > 0) return effectiveWidth;

  let width = 0;

  if (view instanceof Label) {
    const longest = Math.max(...String(view.text).split(/\s+/).map((word) => word.length));

    width = Math.min(Utils.layout.toDevicePixels(longest * (view.style.fontSize || 17) * 0.62), view.getMeasuredWidth());
  } else if (view instanceof LayoutBase && !(view instanceof ScrollView)) {
    const inRow = view instanceof Flex && view.flexDirection.startsWith('row');
    const gap = inRow ? view.effectiveColumnGap : 0;

    view.eachLayoutChild((child) => {
      const size = least(child) + child.effectiveMarginLeft + child.effectiveMarginRight;

      width = inRow ? width + size + (width && gap) : Math.max(width, size);
    });
  }

  return Math.max(width + effectivePaddingLeft + effectivePaddingRight, effectiveMinWidth);
}

/** What NativeScript keeps of a line of children. */
interface Line {
  _mainSize: number;
  _crossSize: number;
  _gapLengthInMainSize: number;
  itemCount: number;
}

/** A column or row, measured as CSS would where NativeScript's own falls short. */
class Flex extends FlexboxLayout {
  /** Whether the width it was last offered is the one it gets. */
  filled = false;

  measure(width: number, height: number) {
    width = across(this, width);
    this.filled = Utils.layout.getMeasureSpecMode(width) == Utils.layout.EXACTLY;
    super.measure(width, height);
  }

  onLayout(left: number, top: number, right: number, bottom: number) {
    resize(this, right - left, bottom - top);
    super.onLayout(left, top, right, bottom);
  }

  /** Counts a column's gaps first, which NativeScript's own leaves out. */
  _expandFlexItems(line: Line, direction: string, room: number, padding: number, start: number): number {
    this.gaps(line, direction, padding, start);
    return base._expandFlexItems.call(this, line, direction, room, padding, start);
  }

  /**
   * Takes what a row lacks from its children by their width, none past its longest word. A control that grows gives first.
   *
   * NativeScript's own takes the same from each, so a price beside a long name vanishes.
   */
  _shrinkFlexItems(line: Line, direction: string, room: number, padding: number, start: number): number {
    if (direction.startsWith('column')) {
      this.gaps(line, direction, padding, start);
      return base._shrinkFlexItems.call(this, line, direction, room, padding, start);
    }

    const { EXACTLY, UNSPECIFIED, makeMeasureSpec } = Utils.layout;
    const children = this.shown(line, start);
    const widths = new Map(children.map((child) => [child, child.getMeasuredWidth()]));
    const control = (child: View) => child.flexGrow > 0 && !(child instanceof Label || child instanceof LayoutBase);
    let over = line._mainSize - room;

    for (const group of [children.filter(control), children.filter((child) => !control(child))]) {
      let open = group.filter((child) => child.flexShrink > 0 && widths.get(child)! > 0);

      while (over > 0.5 && open.length) {
        const total = open.reduce((sum, child) => sum + child.flexShrink * widths.get(child)!, 0);
        const share = over / total;

        open = open.filter((child) => {
          const width = widths.get(child)!;
          const next = Math.max(width - share * child.flexShrink * width, Math.min(least(child), width));

          over -= width - next;
          widths.set(child, next);
          return next > least(child);
        });
      }
    }

    line._mainSize = padding + line._gapLengthInMainSize;

    for (const child of children) {
      const width = Math.round(widths.get(child)!);

      if (width != child.getMeasuredWidth()) child.measure(makeMeasureSpec(width, EXACTLY), child.effectiveHeight > 0 ? makeMeasureSpec(child.effectiveHeight, EXACTLY) : makeMeasureSpec(0, UNSPECIFIED));

      line._mainSize += child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
      line._crossSize = Math.max(line._crossSize, child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom);
    }

    return start + line.itemCount;
  }

  /** Keeps the width a child was given, where NativeScript's own goes back to what it had before it shrank. */
  _stretchViewVertically(view: View, size: number) {
    const { EXACTLY, makeMeasureSpec } = Utils.layout;
    const height = Math.max(0, size - view.effectiveMarginTop - view.effectiveMarginBottom);

    view.measure(makeMeasureSpec(view.getMeasuredWidth(), EXACTLY), makeMeasureSpec(height, EXACTLY));
  }

  private gaps(line: Line, direction: string, padding: number, start: number) {
    if (direction.startsWith('column'))
      line._gapLengthInMainSize = this.shown(line, start).reduce((rest, child) => rest - child.getMeasuredHeight() - child.effectiveMarginTop - child.effectiveMarginBottom, line._mainSize - padding);
  }

  private shown(line: Line, start: number) {
    return Array.from({ length: line.itemCount }, (_, i) => this._getReorderedChildAt(start + i)).filter((child) => child && !child.isCollapsed);
  }

  declare _getReorderedChildAt: (index: number) => View;
}

const base = FlexboxLayout.prototype as unknown as Flex;

/** A grid of one cell, as large as its largest child unless it is given a size. */
class Layers extends GridLayout {
  measure(width: number, height: number) {
    super.measure(across(this, width), height);
  }

  onMeasure(width: number, height: number) {
    const { AT_MOST, EXACTLY, UNSPECIFIED, getMeasureSpecMode, getMeasureSpecSize, makeMeasureSpec } = Utils.layout;
    const loose = (spec: number) => (getMeasureSpecMode(spec) == AT_MOST ? makeMeasureSpec(0, UNSPECIFIED) : spec);
    const fit = (spec: number, size: number) => makeMeasureSpec(Math.min(size, getMeasureSpecSize(spec)), EXACTLY);

    if (getMeasureSpecMode(width) == AT_MOST) {
      super.onMeasure(makeMeasureSpec(0, UNSPECIFIED), loose(height));
      width = fit(width, this.getMeasuredWidth());
    }

    if (getMeasureSpecMode(height) == AT_MOST) {
      super.onMeasure(width, loose(height));
      height = fit(height, this.getMeasuredHeight());
    }

    super.onMeasure(width, height);
  }

  onLayout(left: number, top: number, right: number, bottom: number) {
    resize(this, right - left, bottom - top);
    super.onLayout(left, top, right, bottom);
  }
}

export { Flex, Layers };
