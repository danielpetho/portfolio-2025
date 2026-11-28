const TARGET = "[data-prefetch-img]";
// How far ahead (in pointermove events) to extrapolate when the browser
// doesn't give us predicted events (Safari, Firefox).
const LOOKAHEAD = 6;

/**
 * Warms thumbnail images before the hover that reveals them.
 * Any element with `data-prefetch-img="/path.webp"` gets its image fetched
 * and decoded when the cursor is heading toward it, hovers it, or it gets
 * keyboard focus — so the first real hover shows the image instantly.
 */
export function prefetchImagesOnIntent() {
  const controller = new AbortController();
  const { signal } = controller;
  const seen = new Set<string>();

  const prefetch = (target: EventTarget | null) => {
    const src = srcOf(target);
    if (!src || seen.has(src)) return;
    seen.add(src);

    const img = new Image();
    img.decoding = "async";
    img.src = src;
    img.decode().catch(() => seen.delete(src));
  };

  const on = <K extends keyof DocumentEventMap>(
    type: K,
    listener: (event: DocumentEventMap[K]) => void,
  ) => document.addEventListener(type, listener, { passive: true, signal });

  on("focusin", (e) => prefetch(e.target));
  on("pointerover", (e) => hovering(e) && prefetch(e.target));
  on("pointermove", (e) => {
    if (!hovering(e)) return;

    const predicted = e.getPredictedEvents?.().at(-1);
    const x = predicted
      ? predicted.clientX
      : e.clientX + e.movementX * LOOKAHEAD;
    const y = predicted
      ? predicted.clientY
      : e.clientY + e.movementY * LOOKAHEAD;
    if (x === e.clientX && y === e.clientY) return;

    prefetch(document.elementFromPoint(x, y));
  });

  return () => controller.abort();
}

const hovering = (e: PointerEvent) => e.pointerType === "mouse" && !e.buttons;

function srcOf(target: EventTarget | null) {
  if (!(target instanceof Element)) return;
  const connection = (navigator as { connection?: { saveData?: boolean } })
    .connection;
  if (connection?.saveData) return;
  return target.closest<HTMLElement>(TARGET)?.dataset.prefetchImg || undefined;
}
