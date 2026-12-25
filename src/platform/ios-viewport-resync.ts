export interface ScrollableElementLike {
  scrollTop: number;
  scrollLeft: number;
  parentElement: ScrollableElementLike | null;
  ownerDocument?: {
    body?: ScrollableElementLike | null;
    documentElement?: ScrollableElementLike | null;
  } | null;
}

export interface ResyncFrameLike {
  classList: {
    add(name: string): void;
    remove(name: string): void;
  };
  contentDocument?: {
    body?: { scrollTop: number; scrollLeft: number } | null;
    documentElement?: { scrollTop: number; scrollLeft: number } | null;
  } | null;
  contentWindow?: {
    scrollTo(x: number, y: number): void;
  } | null;
}

export interface ResyncWindowLike {
  scrollX: number;
  scrollY: number;
  scrollTo(x: number, y: number): void;
  visualViewport?: {
    offsetTop: number;
    offsetLeft: number;
  } | null;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  requestAnimationFrame(fn: () => void): number;
  cancelAnimationFrame(id: number): void;
}

export interface IosViewportResyncHost {
  getContentEl(): ScrollableElementLike | null;
  getInputFrame(): ResyncFrameLike | null;
  isIosInput(): boolean;
  isTextEditing(): boolean;
  onResizeCanvas(): void;
  onTrace?(event: string, details: string): void;
  win?: ResyncWindowLike;
}

const POST_EDIT_DELAYS_MS = [60, 280, 520] as const;
const VIEWPORT_DEBOUNCE_DELAYS_MS = [90, 320] as const;
const FRAME_RESYNC_CLASS = "is-ios-frame-resync";

/**
 * Walks an element and its ancestor chain (plus its document body/root)
 * and zeroes any non-zero scrollTop / scrollLeft left behind after iPadOS
 * WKWebView keyboard dismissal.
 */
export function resetAncestorScrollOffsets(start: ScrollableElementLike | null): number {
  if (!start) return 0;
  let resetCount = 0;
  const seen = new Set<ScrollableElementLike>();
  const clear = (el: ScrollableElementLike | null | undefined): void => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    if (el.scrollTop !== 0 || el.scrollLeft !== 0) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
      resetCount += 1;
    }
  };

  let cursor: ScrollableElementLike | null = start;
  while (cursor) {
    clear(cursor);
    cursor = cursor.parentElement;
  }
  clear(start.ownerDocument?.body);
  clear(start.ownerDocument?.documentElement);
  return resetCount;
}

/**
 * Keeps iPadOS WKWebView UIScrollView contentOffset, isolated iframe
 * RemoteLayerTree hit-test coordinates, and canvas backing-buffer dimensions
 * synchronized after the on-screen keyboard bar shifts and restores the view.
 */
export class IosViewportResyncController {
  private postEditTimers: number[] = [];
  private viewportTimers: number[] = [];
  private nudgeFrame = 0;
  private nudgeInFlight = false;

  constructor(private readonly host: IosViewportResyncHost) {}

  private getWin(): ResyncWindowLike | null {
    if (this.host.win) return this.host.win;
    return typeof window !== "undefined" ? window : null;
  }

  private clearTimers(list: number[], win: ResyncWindowLike | null): void {
    if (win) {
      for (const id of list) win.clearTimeout(id);
    }
    list.length = 0;
  }

  private cancelNudge(win: ResyncWindowLike | null): void {
    if (this.nudgeFrame && win) win.cancelAnimationFrame(this.nudgeFrame);
    this.nudgeFrame = 0;
    this.nudgeInFlight = false;
    this.host.getInputFrame()?.classList.remove(FRAME_RESYNC_CLASS);
  }

  resyncNow(forceFrameNudge = false): void {
    const win = this.getWin();
    const contentEl = this.host.getContentEl();
    const inputFrame = this.host.getInputFrame();

    let resetCount = resetAncestorScrollOffsets(contentEl);
    const frameDoc = inputFrame?.contentDocument;
    for (const el of [frameDoc?.body, frameDoc?.documentElement]) {
      if (el && (el.scrollTop !== 0 || el.scrollLeft !== 0)) {
        el.scrollTop = 0;
        el.scrollLeft = 0;
        resetCount += 1;
      }
    }
    try {
      inputFrame?.contentWindow?.scrollTo(0, 0);
    } catch {
      // Ignore cross-origin or detached iframe errors.
    }

    const hadHostScroll = win ? (win.scrollX !== 0 || win.scrollY !== 0) : false;
    const vvOffset = win?.visualViewport
      ? (win.visualViewport.offsetTop !== 0 || win.visualViewport.offsetLeft !== 0)
      : false;

    if (hadHostScroll && win) {
      try {
        win.scrollTo(0, 0);
      } catch {
        // Ignore non-scrollable host window errors.
      }
    }

    if (
      win
      && this.host.isIosInput()
      && !this.host.isTextEditing()
      && (forceFrameNudge || hadHostScroll || resetCount > 0 || vvOffset)
    ) {
      this.cancelNudge(win);
      this.nudgeInFlight = true;
      try {
        win.scrollTo(0, 1);
      } catch {
        // Ignore non-scrollable host window errors.
      }
      inputFrame?.classList.add(FRAME_RESYNC_CLASS);
      this.nudgeFrame = win.requestAnimationFrame(() => {
        this.nudgeFrame = 0;
        this.nudgeInFlight = false;
        try {
          win.scrollTo(0, 0);
        } catch {
          // Ignore non-scrollable host window errors.
        }
        const frame = this.host.getInputFrame();
        frame?.classList.remove(FRAME_RESYNC_CLASS);
        try {
          frame?.contentWindow?.scrollTo(0, 0);
        } catch {
          // Ignore detached iframe errors.
        }
        this.host.onResizeCanvas();
        this.host.onTrace?.(
          "ios-viewport-resync",
          `forced=${forceFrameNudge ? 1 : 0} hostScroll=${hadHostScroll ? 1 : 0} resets=${resetCount} vv=${vvOffset ? 1 : 0}`
        );
      });
    }

    this.host.onResizeCanvas();
  }

  schedulePostEditResync(): void {
    const win = this.getWin();
    this.clearTimers(this.postEditTimers, win);
    if (!win) {
      this.host.onResizeCanvas();
      return;
    }
    for (const delay of POST_EDIT_DELAYS_MS) {
      const id = win.setTimeout(() => {
        if (this.host.isTextEditing()) return;
        this.resyncNow(true);
      }, delay);
      this.postEditTimers.push(id);
    }
  }

  onVisualViewportChange(): void {
    this.host.onResizeCanvas();
    if (!this.host.isIosInput() || this.host.isTextEditing() || this.nudgeInFlight) return;
    const win = this.getWin();
    if (!win) return;
    this.clearTimers(this.viewportTimers, win);
    for (const delay of VIEWPORT_DEBOUNCE_DELAYS_MS) {
      const id = win.setTimeout(() => {
        if (this.host.isTextEditing() || this.nudgeInFlight) return;
        this.resyncNow(false);
      }, delay);
      this.viewportTimers.push(id);
    }
  }

  dispose(): void {
    const win = this.getWin();
    this.clearTimers(this.postEditTimers, win);
    this.clearTimers(this.viewportTimers, win);
    this.cancelNudge(win);
  }
}
