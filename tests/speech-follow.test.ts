import { describe, expect, it } from "vitest";
import { findSpeechProgress, indexScript, matchSpeech, normalizeSpeechText, progressToSection, readingPosition } from "@/lib/speech-follow";

describe("speech-follow matching", () => {
  it("normalizes Chinese and English punctuation", () => {
    expect(normalizeSpeechText("大家好，AI！", "zh-CN")).toBe("大家好ai");
    expect(normalizeSpeechText("Hello, AI world!", "en-US")).toBe("helloaiworld");
  });

  it("tracks Chinese speech forward through a script", () => {
    const script = "大家好，今天我们讨论人工智能。接下来我会分享一个真实案例。";
    const first = findSpeechProgress(script, "大家好今天我们讨论人工智能", "zh-CN", 0);
    const second = findSpeechProgress(script, "接下来我会分享一个真实案例", "zh-CN", first.progress);
    expect(first.matched).toBe(true);
    expect(second.matched).toBe(true);
    expect(second.progress).toBeGreaterThanOrEqual(first.progress);
  });

  it("allows small English recognition errors and never moves backward", () => {
    const script = "We start with the customer problem and then explain the four week pilot.";
    const first = findSpeechProgress(script, "we start with the customer problem", "en-US", 0);
    const repeated = findSpeechProgress(script, "we start with customer problem", "en-US", first.progress);
    expect(first.matched).toBe(true);
    expect(repeated.progress).toBeGreaterThanOrEqual(first.progress);
  });

  it("keeps progress when no confident match exists", () => {
    const result = findSpeechProgress("这是完整的训练台词内容", "完全无关的识别结果", "zh-CN", 0.42);
    expect(result.matched).toBe(false);
    expect(result.progress).toBe(0.42);
  });

  it("maps progress to cue sections", () => {
    expect(progressToSection(0, 5)).toBe(0);
    expect(progressToSection(0.55, 5)).toBe(2);
    expect(progressToSection(1, 5)).toBe(4);
  });

  it("tracks interim words inside long, uneven paragraphs and single newlines", () => {
    const script = "开场。\n今天我们分享一个很长很长的真实案例。\n结尾。";
    const index = indexScript(script, "zh-CN");
    const start = matchSpeech(index.source, "开场今天我们", "zh-CN", 0);
    expect(readingPosition(index, start.progress, 3)).toEqual({ paragraph: 1, cue: 1, offset: 4 });
    const next = matchSpeech(index.source, "长的真实案例", "zh-CN", start.progress);
    expect(readingPosition(index, next.progress, 3)).toEqual({ paragraph: 1, cue: 1, offset: "今天我们分享一个很长很长的真实案例".length });
  });

  it("responds to short English and Chinese partials without jumping to distant phrases", () => {
    expect(findSpeechProgress("Hello, everyone", "hello", "en-US").matched).toBe(true);
    expect(findSpeechProgress("大家好，今天", "大家好", "zh-CN").matched).toBe(true);
    const index = indexScript("开场白".repeat(100) + "这是演讲最后的总结部分", "zh-CN");
    expect(matchSpeech(index.source, "总结部分", "zh-CN", 0).matched).toBe(false);
    expect(matchSpeech(index.source, "这是演讲最后的总结部分", "zh-CN", 0).progress).toBe(1);
  });

  it("does not advance on repeated recognition and maps punctuation to displayed offsets", () => {
    const index = indexScript("Hello, AI! Hello, AI! Good morning.", "en-US");
    const start = matchSpeech(index.source, "Hello AI", "en-US", 0);
    expect(readingPosition(index, start.progress, 2).offset).toBe(9);
    expect(matchSpeech(index.source, "Hello AI", "en-US", start.progress).progress).toBe(start.progress);
    expect(matchSpeech(index.source, "Hello AI Hello AI", "en-US", start.progress).progress).toBeGreaterThan(start.progress);
  });
});
