import { afterEach, describe, expect, it, vi } from "vitest";
import {
  playTapSound,
  resetTapSound,
  TAP_GAIN,
  TAP_HZ,
  TAP_SECONDS,
  holdAmbientAudio,
} from "./tapSound";

/**
 * The Grid Span tap (Lydia, 4 Nov: "A short soft tap, low volume"): a short
 * quiet sine with a quick fade, the same every time, and silent on any
 * failure.
 */

class FakeParam {
  calls: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.calls.push(["set", v, t]);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.calls.push(["ramp", v, t]);
  }
}
const made: { tone: Record<string, unknown>; level: { gain: FakeParam } }[] = [];
class FakeContext {
  state = "running";
  currentTime = 10;
  destination = {};
  resume = vi.fn().mockResolvedValue(undefined);
  createOscillator() {
    const tone = {
      type: "",
      frequency: new FakeParam(),
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    made.push({ tone, level: { gain: new FakeParam() } });
    return tone;
  }
  createGain() {
    const level = made[made.length - 1].level;
    return { ...level, connect: vi.fn() };
  }
}

afterEach(() => {
  resetTapSound();
  made.length = 0;
  vi.unstubAllGlobals();
});

describe("the tap sound", () => {
  it("is a short, quiet sine with a quick fade", () => {
    vi.stubGlobal("AudioContext", FakeContext);

    playTapSound();

    const [{ tone, level }] = made;
    expect(tone.type).toBe("sine");
    expect((tone.frequency as FakeParam).calls).toEqual([["set", TAP_HZ, 10]]);
    const peak = Math.max(...level.gain.calls.map(([, v]) => v));
    expect(peak).toBe(TAP_GAIN);
    expect(TAP_GAIN).toBeLessThanOrEqual(0.1);
    expect(level.gain.calls.at(-1)).toEqual(["ramp", 0.0001, 10 + TAP_SECONDS]);
    expect(TAP_SECONDS).toBeLessThanOrEqual(0.15);
    expect(tone.stop).toHaveBeenCalledWith(10 + TAP_SECONDS + 0.01);
  });

  it("is the same every time, from one context", () => {
    const ctor = vi.fn(function (this: unknown) {
      return new FakeContext();
    });
    vi.stubGlobal("AudioContext", ctor);

    playTapSound();
    playTapSound();

    expect(ctor).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(2);
    expect((made[0].tone.frequency as FakeParam).calls).toEqual(
      (made[1].tone.frequency as FakeParam).calls,
    );
  });

  it("asks a context the browser started paused to go", () => {
    const paused = new FakeContext();
    paused.state = "suspended";
    vi.stubGlobal(
      "AudioContext",
      vi.fn(function () {
        return paused;
      }),
    );

    playTapSound();

    expect(paused.resume).toHaveBeenCalled();
  });

  it("is silent, and throws nothing, where there is no audio", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    expect(() => playTapSound()).not.toThrow();

    vi.stubGlobal(
      "AudioContext",
      vi.fn(function () {
        throw new Error("no audio device");
      }),
    );
    expect(() => playTapSound()).not.toThrow();
  });
});

/**
 * The silent switch (Hub, 30 Nov): where the browser has the Audio Session
 * API, the page's session is held at "ambient" and given back as it was.
 */
describe("holdAmbientAudio", () => {
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).audioSession;
  });

  it("holds the session at ambient, and gives back what it was", () => {
    const session = { type: "auto" };
    (navigator as unknown as { audioSession: unknown }).audioSession = session;

    const release = holdAmbientAudio();
    expect(session.type).toBe("ambient");

    release();
    expect(session.type).toBe("auto");
  });

  it("does nothing, and throws nothing, where the browser has no audio session", () => {
    expect(() => holdAmbientAudio()()).not.toThrow();
  });

  it("swallows a session that refuses the type", () => {
    (navigator as unknown as { audioSession: unknown }).audioSession = {
      get type() {
        return "auto";
      },
      set type(_: string) {
        throw new Error("refused");
      },
    };
    expect(() => holdAmbientAudio()()).not.toThrow();
  });
});
