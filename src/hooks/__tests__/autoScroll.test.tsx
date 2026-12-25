// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAutoScroll } from "../useAutoScroll";

describe("useAutoScroll smooth-scroll target tracking (Bug 2)", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let api: ReturnType<typeof useAutoScroll> | null = null;
  let scrollEl: HTMLDivElement | null = null;
  let scrollToCalls: Array<ScrollToOptions | number> = [];

  function Harness({ drops = [] as Array<{ offset: number; label: string }> }) {
    const ref = useRef<HTMLDivElement | null>(null);
    api = useAutoScroll({
      containerRef: ref,
      durationSec: 180,
      initialSpeed: 1.0,
      resetKey: "song-1",
    });
    return (
      <div
        ref={(el) => {
          ref.current = el;
          scrollEl = el;
        }}
      >
        <div>
          {drops.map((d, idx) => (
            <div
              key={idx}
              data-drop-point="true"
              data-drop-label={d.label}
              data-layout-top={String(d.offset)}
            />
          ))}
        </div>
      </div>
    );
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    scrollToCalls = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function installScrollMetrics(
    el: HTMLDivElement,
    clientHeight = 500,
    scrollHeight = 2000,
  ) {
    Object.defineProperty(el, "clientHeight", {
      value: clientHeight,
      configurable: true,
    });
    Object.defineProperty(el, "scrollHeight", {
      value: scrollHeight,
      configurable: true,
    });
    el.getBoundingClientRect = () =>
      ({
        top: 0,
        left: 0,
        bottom: clientHeight,
        right: 800,
        width: 800,
        height: clientHeight,
      }) as DOMRect;

    // Simulate in-flight smooth scrolling: scrollTo records target while el.scrollTop lags behind!
    el.scrollTo = ((opts?: ScrollToOptions | number) => {
      if (opts !== undefined) scrollToCalls.push(opts);
    }) as typeof el.scrollTo;

    const dropNodes = el.querySelectorAll<HTMLElement>(
      '[data-drop-point="true"]',
    );
    dropNodes.forEach((node) => {
      const layoutTop = Number(node.dataset.layoutTop || "0");
      node.getBoundingClientRect = () =>
        ({
          top: layoutTop - el.scrollTop,
          left: 0,
          bottom: layoutTop - el.scrollTop + 4,
          right: 800,
          width: 800,
          height: 4,
        }) as DOMRect;
    });
  }

  it("advances consecutively across {drop} markers on rapid pedal taps while smooth scroll is in flight", () => {
    act(() => {
      root.render(
        <Harness
          drops={[
            { offset: 442, label: "Chorus 1" }, // targetTop = 442 - 22 = 420
            { offset: 982, label: "Solo" }, // targetTop = 982 - 22 = 960
          ]}
        />,
      );
    });

    installScrollMetrics(scrollEl!, 500, 2000); // maxScroll = 1500
    scrollEl!.scrollTop = 0;

    // Tap 1: jumps toward Chorus 1 (420)
    let first!: ReturnType<NonNullable<typeof api>["stepForward"]>;
    act(() => {
      first = api!.stepForward(0.65);
    });
    expect(first).toEqual({
      moved: true,
      label: "Chorus 1",
      usedDropPoint: true,
    });
    expect(scrollToCalls.at(-1)).toEqual({ top: 420, behavior: "smooth" });

    // 200ms later, browser smooth scroll is still mid-flight at scrollTop = 140px
    vi.advanceTimersByTime(200);
    scrollEl!.scrollTop = 140;
    act(() => {
      scrollEl!.dispatchEvent(new Event("scroll"));
    });

    // Tap 2: advances to Solo (960) instead of re-targeting Chorus 1 (420)!
    let second!: ReturnType<NonNullable<typeof api>["stepForward"]>;
    act(() => {
      second = api!.stepForward(0.65);
    });
    expect(second).toEqual({ moved: true, label: "Solo", usedDropPoint: true });
    expect(scrollToCalls.at(-1)).toEqual({ top: 960, behavior: "smooth" });

    // 200ms later, smooth scroll is mid-flight at scrollTop = 510px
    vi.advanceTimersByTime(200);
    scrollEl!.scrollTop = 510;

    // Tap 3: advances to End of Song (1500)
    let third!: ReturnType<NonNullable<typeof api>["stepForward"]>;
    act(() => {
      third = api!.stepForward(0.65);
    });
    expect(third).toEqual({
      moved: true,
      label: "End of Song",
      usedDropPoint: false,
    });
    expect(scrollToCalls.at(-1)).toEqual({ top: 1500, behavior: "smooth" });

    // 200ms later, even before decelerating all the way to 1500 (at 1430px), Tap 4 recognizes song end!
    vi.advanceTimersByTime(200);
    scrollEl!.scrollTop = 1430;
    let fourth!: ReturnType<NonNullable<typeof api>["stepForward"]>;
    act(() => {
      fourth = api!.stepForward(0.65);
    });
    expect(fourth.moved).toBe(false);

    // Rapid backward taps step cleanly back: Solo (960) -> Chorus 1 (420) -> Top (0)
    let back1!: ReturnType<NonNullable<typeof api>["stepBackward"]>;
    let back2!: ReturnType<NonNullable<typeof api>["stepBackward"]>;
    let back3!: ReturnType<NonNullable<typeof api>["stepBackward"]>;
    act(() => {
      back1 = api!.stepBackward(0.65);
      vi.advanceTimersByTime(180);
      back2 = api!.stepBackward(0.65);
      vi.advanceTimersByTime(180);
      back3 = api!.stepBackward(0.65);
    });
    expect(back1).toEqual({ moved: true, label: "Solo", usedDropPoint: true });
    expect(back2).toEqual({
      moved: true,
      label: "Chorus 1",
      usedDropPoint: true,
    });
    expect(back3).toEqual({
      moved: true,
      label: "Top of Song",
      usedDropPoint: false,
    });
  });

  it("accumulates fractional scroll steps and does not fight active rAF auto-scroll during a smooth jump", () => {
    let rafCallback: FrameRequestCallback | null = null;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCallback = cb;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      rafCallback = null;
    });

    act(() => {
      root.render(<Harness />);
    });
    installScrollMetrics(scrollEl!, 500, 2000); // maxScroll = 1500, step 0.5 => 250px
    scrollEl!.scrollTop = 0;

    // Start auto-scroll
    act(() => {
      api!.toggle();
    });
    expect(api!.isPlaying).toBe(true);

    // Tap twice rapidly while auto-scroll is active: 0 -> 250 -> 500
    act(() => {
      api!.stepForward(0.5);
      vi.advanceTimersByTime(150);
      scrollEl!.scrollTop = 80; // still animating smoothly
      api!.stepForward(0.5);
    });
    expect(scrollToCalls).toEqual([
      { top: 250, behavior: "smooth" },
      { top: 500, behavior: "smooth" },
    ]);

    // While smooth scroll is still in flight at 120px, rAF must NOT overwrite scrollTop!
    scrollEl!.scrollTop = 120;
    act(() => {
      rafCallback?.(100);
    });
    expect(scrollEl!.scrollTop).toBe(120);

    // Once smooth scroll arrives at 500px, rAF resumes advancing smoothly from 500px+
    scrollEl!.scrollTop = 500;
    act(() => {
      scrollEl!.dispatchEvent(new Event("scroll"));
      rafCallback?.(200);
      rafCallback?.(250);
    });
    expect(scrollEl!.scrollTop).toBeGreaterThan(500);
  });
});
