const TARGET = "[data-prefetch-img]";
// How far ahead (in pointermove events) to extrapolate when the browser
// doesn't give us predicted events (Safari, Firefox).
const LOOKAHEAD = 6;

type Connection = { saveData?: boolean; effectiveType?: string };

/**
 * Warms thumbnail images before the hover that reveals them.
 * Any element with `data-prefetch-img="/path.webp"` gets its image fetched
 * and decoded:
 * - when the cursor is heading toward it, hovers it, or it gets keyboard
 *   focus (fast path, jumps the queue), and
 * - in the background once the page is idle, all at low priority in page
 *   order, so on slow connections they're usually cached before the first
 *   hover.
 */
export function prefetchImagesOnIntent() {
  const controller = new AbortController();
  const { signal } = controller;
  const loaded = new Map<string, Promise<void>>();

  const load = (src: string, priority: "high" | "low" | "auto" = "high") => {
    let done = loaded.get(src);
    if (!done) {
      const img = new Image();
      img.decoding = "async";
      img.fetchPriority = priority;
      img.src = src;
      done = img.decode().catch(() => {
        loaded.delete(src);
      });
      loaded.set(src, done);
    }
    return done;
  };

  const prefetch = (target: EventTarget | null) => {
    const src = srcOf(target);
    if (src) load(src);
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

  // Background warm-up: after load, on idle, one image at a time.
  const warmAll = async () => {
    const conn = connection();
    if (conn?.saveData || /2g/.test(conn?.effectiveType ?? "")) return;
    // Only devices that can hover ever see the thumbnails.
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const srcs = [...document.querySelectorAll<HTMLElement>(TARGET)]
      .map((el) => el.dataset.prefetchImg)
      .filter((src): src is string => !!src);

    await idle();
    if (signal.aborted) return;
    // Fire them all at low priority (~175 KB total); requests go out in page
    // order, so the top rows land first.
    new Set(srcs).forEach((src) => load(src, "low"));
  };

  const start = () => void warmAll();
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true, signal });

  return () => controller.abort();
}

const hovering = (e: PointerEvent) => e.pointerType === "mouse" && !e.buttons;

const connection = () =>
  (navigator as { connection?: Connection }).connection;

const idle = () =>
  new Promise<void>((resolve) =>
    "requestIdleCallback" in window
      ? requestIdleCallback(() => resolve(), { timeout: 1000 })
      : setTimeout(resolve, 50),
  );

function srcOf(target: EventTarget | null) {
  if (!(target instanceof Element) || connection()?.saveData) return;
  return target.closest<HTMLElement>(TARGET)?.dataset.prefetchImg || undefined;
}
