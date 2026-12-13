"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { readingPosition, type ScriptIndex } from "@/lib/speech-follow";
import type { ConversationTurn, ScrollMode } from "@/lib/types";

interface ReadingProps {
  index: ScriptIndex;
  cues?: string[];
  fontSize: number;
  progress: number;
  running: boolean;
  mode: ScrollMode;
  speed: number;
}

export function ReadingText({ index, cues, fontSize, progress, running, mode, speed }: ReadingProps) {
  const { paragraph, offset, cue } = readingPosition(index, progress, cues?.length ?? 0);
  const active = cues ? cue : paragraph;
  const text = useRef<HTMLDivElement>(null);
  const following = running && mode === "speech";
  const holdUntil = useRef(0);

  useLayoutEffect(() => {
    const box = text.current?.parentElement;
    if (!box) return;
    holdUntil.current = 0;
    box.scrollTop = 0;
  }, [running, index, cues]);

  useEffect(() => {
    const box = text.current?.parentElement;
    if (!running || !box) return;
    const hold = () => { holdUntil.current = Date.now() + 1500; };
    const events = ["touchstart", "touchmove", "touchend", "wheel"];
    events.forEach(name => box.addEventListener(name, hold, { passive: true }));
    return () => events.forEach(name => box.removeEventListener(name, hold));
  }, [running]);

  useLayoutEffect(() => {
    const body = text.current, box = body?.parentElement;
    const line = body?.children[active];
    if (!following || !box || !body || !line) return;
    let frame = 0;
    const align = () => {
      cancelAnimationFrame(frame);
      if (!box.clientHeight) return;
      // Measure the actual glyph after wrapping, including in a detached PiP window.
      const node = line.firstChild;
      if (!node?.textContent) return;
      const range = box.ownerDocument.createRange();
      const end = Math.min(node.textContent.length, cues || !offset ? 1 : offset);
      range.setStart(node, end - 1);
      range.setEnd(node, end);
      const rect = range.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      body.style.setProperty("--reading-center", (center - body.getBoundingClientRect().top) + "px");
      if (!progress || Date.now() < holdUntil.current) return;
      const target = Math.max(0, Math.min(box.scrollHeight - box.clientHeight,
        box.scrollTop + center - box.getBoundingClientRect().top - box.clientHeight * .36));
      const from = box.scrollTop;
      if (Math.abs(target - from) < 2) return;
      const start = performance.now();
      const move = (now: number) => {
        if (Date.now() < holdUntil.current) return;
        const t = Math.min(1, Math.max(0, (now - start) / 160));
        box.scrollTop = from + (target - from) * (1 - (1 - t) ** 3);
        if (t < 1) frame = requestAnimationFrame(move);
      };
      frame = requestAnimationFrame(move);
    };
    const observer = new ResizeObserver(align);
    observer.observe(box);
    observer.observe(body);
    align();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [active, cues, following, index, offset, progress, fontSize]);

  useEffect(() => {
    const box = text.current?.parentElement;
    if (!box || !running || mode !== "manual" || !speed) return;
    let frame = 0, last = performance.now(), remainder = 0;
    const tick = (now: number) => {
      if (Date.now() >= holdUntil.current) {
        remainder += Math.min(64, Math.max(0, now - last)) * speed / 120;
        const pixels = Math.floor(remainder);
        if (pixels) box.scrollTop += pixels;
        remainder -= pixels;
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mode, running, speed]);

  return <div ref={text} className={`script-text ${cues ? "cues" : "full"} ${following ? "following" : ""}`} style={{ fontSize }}>
    {(cues ?? index.paragraphs).map((entry, i) => (
      <p key={i} data-teleprompter-section={i} className={following && i === active ? "active" : ""}>
        {typeof entry === "string" ? `${i + 1}. ${entry}` : entry.text}
      </p>
    ))}
  </div>;
}

export function LiveTranscript({ turns, interim }: { turns: ConversationTurn[]; interim: string }) {
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    const box = list.current;
    if (!turns.length && !interim) atEnd.current = true;
    if (box && atEnd.current) box.scrollTop = box.scrollHeight;
  }, [turns, interim]);
  return <div className="turn-list" ref={list} onScroll={({ currentTarget: box }) => {
    atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 32;
  }}>
    {turns.map(turn => <div key={turn.id} className={`turn ${turn.role}`}><span>{turn.role === "speaker" ? "你" : turn.role === "audience" ? "听众" : "系统"}</span><p>{turn.text}</p></div>)}
    {interim && <div className="turn speaker interim"><span>识别中</span><p>{interim}</p></div>}
  </div>;
}
