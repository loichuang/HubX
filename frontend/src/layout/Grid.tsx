import { useEffect, useRef, useState } from "react";
import GridLayout, { collides, getCompactor } from "react-grid-layout";
import type { Layout, LayoutItem } from "react-grid-layout";
import { gridBounds, minMaxSize, type LayoutConstraint } from "react-grid-layout/core";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

import { fetchLayout, saveLayout } from "../api/client";
import type { LayoutEntry } from "../types";
import { widgets } from "../widgets/registry";
import styles from "./Grid.module.css";

// A fixed board: the cells stretch with the window, the count never changes.
const COLS = 6;
const ROWS = 4;
const GAP = 12; // pixels between two cells; the same as --gap in tokens.css

// No compaction (gaps stay), no overlap, and a drop on an occupied place is refused.
const compactor = getCompactor(null, false, true);

// The limits of one widget, for the minMaxSize rule below. The minimum comes from the
// registry. The maximum is the room left up to the board's edge, and it also stops the
// widget while the corner is pulled: without it, the widget follows the mouse past the
// window and only snaps back once released. It depends on the place, so it is computed
// again after every move.
function withLimits(item: LayoutItem): LayoutItem {
  const widget = widgets.find((candidate) => candidate.id === item.i)!;
  return {
    ...item,
    minW: widget.minSize.w,
    minH: widget.minSize.h,
    maxW: COLS - item.x,
    maxH: ROWS - item.y,
  };
}

// The server and the grid both count in cells now: only the names differ (id and i).
function toItem(entry: LayoutEntry): LayoutItem {
  return withLimits({ i: entry.id, x: entry.x, y: entry.y, w: entry.w, h: entry.h });
}

function toEntry(item: LayoutItem): LayoutEntry {
  return { id: item.i, x: item.x, y: item.y, w: item.w, h: item.h };
}

// Each widget of the registry, at its saved place if there is one, else at its default place.
// A saved widget that no longer exists in the registry is dropped.
function buildLayout(saved: LayoutEntry[]): LayoutItem[] {
  return widgets.map((widget) => {
    const entry = saved.find((candidate) => candidate.id === widget.id);
    return toItem(entry ?? { id: widget.id, ...widget.defaultPlace });
  });
}

// The last of the three size rules, checked live while the corner moves. By then the
// size is already in whole cells, kept on the board (gridBounds) and at least the
// widget's minimum (minMaxSize): what is left is to refuse covering another widget.
// A refused size leaves the widget as it was.
const noOverlap: LayoutConstraint = {
  name: "noOverlap",
  constrainSize(item, w, h, _handle, { layout }) {
    const resized = { ...item, w, h };
    const covers = layout.some((other) => other.i !== item.i && collides(resized, other));
    return covers ? { w: item.w, h: item.h } : { w, h };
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
    // A widget that moved has a new room left up to the edge: new limits.
    const items = next.map(withLimits);
    setLayout(items);
    saveLayout(items.map(toEntry)).catch(console.error);
  }

  return (
    <div ref={boxRef} className={styles.area}>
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
          constraints={[gridBounds, minMaxSize, noOverlap]}
          onDragStop={handleStop}
          onResizeStop={handleStop}
        >
          {widgets.map(({ id, component: Widget }) => (
            // Two boxes: the grid moves the outer one and adds the resize corner inside it, which
            // never scrolls, so the corner stays in place. The inner one is the card of glass: it
            // scrolls a long content, and rises under the mouse, which the outer one could not do,
            // since the grid already uses its transform to place it.
            <div key={id} className={styles.item}>
              <div className={`glass glass-lift ${styles.card}`}>
                <Widget />
              </div>
            </div>
          ))}
        </GridLayout>
      )}
    </div>
  );
}
