import { useEffect, useRef, useState } from "react";
import GridLayout, { collides, getCompactor } from "react-grid-layout";
import type { Layout, LayoutItem } from "react-grid-layout";
import { gridBounds, minMaxSize, type LayoutConstraint } from "react-grid-layout/core";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

import { fetchLayout, saveLayout } from "../api/client";
import type { LayoutEntry } from "../types";
import { SIZES, widgets, type WidgetSize } from "../widgets/registry";

// A fixed board: the cells stretch with the window, the count never changes.
const COLS = 6;
const ROWS = 4;
const GAP = 12; // pixels between two cells

// No compaction (gaps stay), no overlap, and a drop on an occupied place is refused.
const compactor = getCompactor(null, false, true);

const ALL_SIZES = Object.keys(SIZES) as WidgetSize[];

// The server speaks in sizes ("small"), the grid in cells (w: 1, h: 1): two translations.
function toItem(entry: LayoutEntry): LayoutItem {
  return { i: entry.id, x: entry.x, y: entry.y, ...SIZES[entry.size] };
}

function toEntry(item: LayoutItem): LayoutEntry {
  return { id: item.i, x: item.x, y: item.y, size: nearestSize(ALL_SIZES, item.w, item.h) };
}

// Each widget of the registry, at its saved place if there is one, else at its default place.
// A saved widget that no longer exists in the registry is dropped.
function buildLayout(saved: LayoutEntry[]): LayoutItem[] {
  return widgets.map((widget) => {
    const entry = saved.find((candidate) => candidate.id === widget.id);
    return toItem(
      entry ?? { id: widget.id, ...widget.defaultPlace, size: widget.defaultSize },
    );
  });
}

// The allowed size closest to what the corner is dragged to.
function nearestSize(allowed: WidgetSize[], w: number, h: number): WidgetSize {
  const distance = (size: WidgetSize) =>
    Math.abs(SIZES[size].w - w) + Math.abs(SIZES[size].h - h);
  return allowed.reduce((best, size) => (distance(size) < distance(best) ? size : best));
}

// Checked live while the corner moves: the widget jumps between its allowed sizes only,
// and keeps its size when the next one would leave the board or cover another widget.
const threeSizes: LayoutConstraint = {
  name: "threeSizes",
  constrainSize(item, w, h, _handle, { cols, maxRows, layout }) {
    const widget = widgets.find((candidate) => candidate.id === item.i)!;
    const snapped = { ...item, ...SIZES[nearestSize(widget.sizes, w, h)] };
    const fits =
      snapped.x + snapped.w <= cols &&
      snapped.y + snapped.h <= maxRows &&
      !layout.some((other) => other.i !== item.i && collides(snapped, other));
    return fits ? { w: snapped.w, h: snapped.h } : { w: item.w, h: item.h };
  },
};

export default function Grid() {
  // null until the server has answered, so the default places never flash on screen.
  const [layout, setLayout] = useState<LayoutItem[] | null>(null);

  // Once, on first display: ask the server for the saved layout.
  useEffect(() => {
    fetchLayout()
      .then((saved) => setLayout(buildLayout(saved)))
      .catch((error) => {
        // Server unreachable: show the default places rather than an empty page.
        console.error(error);
        setLayout(buildLayout([]));
      });
  }, []);

  // Measure the space the grid may use, and measure again when the window changes.
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(boxRef.current!);
    return () => observer.disconnect();
  }, []);

  // ROWS rows and ROWS + 1 gaps must fill the height exactly.
  const rowHeight = Math.max(0, (box.height - GAP * (ROWS + 1)) / ROWS);

  // After a move or a resize, the grid has already applied every rule: keep what it gives,
  // then save it so the board looks the same on the next launch.
  function handleStop(next: Layout) {
    const items = next.map((item) => ({ ...item }));
    setLayout(items);
    saveLayout(items.map(toEntry)).catch(console.error);
  }

  return (
    <div ref={boxRef} style={{ flex: 1, minHeight: 0 }}>
      {box.width > 0 && layout && (
        <GridLayout
          width={box.width}
          layout={layout}
          gridConfig={{ cols: COLS, rowHeight, margin: [GAP, GAP], maxRows: ROWS }}
          // The whole widget is the handle, except the controls inside it: clicking a
          // checkbox or a button must act on it, not move the widget. The board edges
          // come from gridBounds below, not from "bounded", which stops at the rows used.
          dragConfig={{ cancel: "input, button, a, select, textarea" }}
          resizeConfig={{ handles: ["se"] }}
          compactor={compactor}
          constraints={[gridBounds, minMaxSize, threeSizes]}
          onDragStop={handleStop}
          onResizeStop={handleStop}
        >
          {widgets.map(({ id, component: Widget }) => (
            <div key={id} style={{ overflow: "auto", background: "#f4f4f6", borderRadius: 12 }}>
              <Widget />
            </div>
          ))}
        </GridLayout>
      )}
    </div>
  );
}
