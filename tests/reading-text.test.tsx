import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveTranscript, ReadingText } from "@/components/ReadingText";
import { indexScript } from "@/lib/speech-follow";

const index = indexScript("开场白和第一段内容".repeat(50), "zh-CN");
const props = { running: true, index, speed: 2, mode: "speech" as const, fontSize: 24 };
let frame: FrameRequestCallback;
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frame = cb; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = () => {}; });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("scrolls within a single paragraph to the wrapped line and respects manual scrolling", () => {
  const view = (progress: number) => <section><ReadingText {...props} progress={progress} /></section>;
  const { container, rerender } = render(view(0));
  const box = container.firstElementChild!;
  Object.defineProperties(box, { clientHeight: { value: 300 }, scrollHeight: { value: 1500 } });
  const range = document.createRange();
  range.getBoundingClientRect = () => ({ top: 400, height: 24 } as DOMRect);
  vi.spyOn(document, "createRange").mockReturnValue(range);
  rerender(view(.3));
  frame(performance.now() + 200);
  expect(box.scrollTop).toBe(304);
  expect(range.endOffset).toBe(Math.round(.3 * index.source.length));
  fireEvent.touchMove(box);
  box.scrollTop = 100;
  rerender(view(.4));
  frame(performance.now() + 200);
  expect(box.scrollTop).toBe(100);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2000);
  rerender(view(.5));
  frame(performance.now() + 200);
  expect(box.scrollTop).toBe(404);
});

it("retains fractional pixels at low speed and cancels scrolling when stopped", () => {
  const view = (running: boolean) => <section><ReadingText {...props} mode="manual" running={running} progress={0} /></section>;
  const { container, rerender } = render(view(true));
  const box = container.firstElementChild!;
  const start = performance.now();
  for (let i = 1; i <= 10; i++) frame(start + i * 16);
  expect(box.scrollTop).toBe(2);
  rerender(view(false));
  frame(start + 400);
  expect(box.scrollTop).toBe(0);
});

it("keeps live subtitles at the end unless the reader has scrolled back", () => {
  const view = (interim: string) => <LiveTranscript turns={[]} interim={interim} />;
  const { container, rerender } = render(view("开场"));
  const box = container.firstElementChild!;
  Object.defineProperties(box, { clientHeight: { value: 120 }, scrollHeight: { value: 920 } });
  rerender(view("开场的第一句"));
  expect(box.scrollTop).toBe(920);
  box.scrollTop = 15;
  fireEvent.scroll(box);
  rerender(view("开场的第二句"));
  expect(box.scrollTop).toBe(15);
});
