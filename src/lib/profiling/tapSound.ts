/**
 * THE GRID SPAN TAP SOUND (Primary 1-3). The Module 1 frame: "one tap sound,
 * identical for every tile (reduced-sound aware)". Lydia, 4 Nov: "The Grid
 * Span tap sound is yours rather than a design item. A short soft tap, low
 * volume, consistent with the rest of the console's feedback." No file was
 * ever supplied (SCRUM-223), so it is made here: a short, quiet sine with a
 * quick fade - a soft "tok", nothing bright and nothing that rings on.
 *
 * THE SAME FOR EVERY TILE. It tells a child the tap landed, and nothing about
 * which tile or whether it was the right one: a sound that changed with the
 * answer would be the device marking the child, which it never does.
 *
 * NEVER IN THE WAY. No audio on the device, a context the browser will not
 * start, anything at all: no sound, silently. The tap is recorded either way.
 *
 * THE DEVICE'S OWN SOUND SETTING DECIDES (D82, 6 Oct: "respecting the
 * device's reduced-sound setting"; Hub, 30 Nov). On the web that setting is
 * the device's volume and mute, which this obeys as any page sound does - so
 * there is no app setting, and reduced MOTION does not silence it (motion is
 * not sound). An iPhone's silent switch mutes it too where the browser has
 * the Audio Session API (`holdAmbientAudio`).
 */

/** Its loudness: low, well under the lesson's own audio. */
export const TAP_GAIN = 0.06;
/** Its pitch, in hertz: mid-low and soft. */
export const TAP_HZ = 520;
/** How long it lasts, in seconds, from the tap to silence. */
export const TAP_SECONDS = 0.09;

type AudioContextCtor = new () => AudioContext;

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (context) return context;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  return context;
}

/** One soft tap. Made on the tap itself, which lets the browser start it. */
export function playTapSound(): void {
  try {
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const tone = ctx.createOscillator();
    const level = ctx.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(TAP_HZ, now);
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(TAP_GAIN, now + 0.008);
    level.gain.exponentialRampToValueAtTime(0.0001, now + TAP_SECONDS);
    tone.connect(level);
    level.connect(ctx.destination);
    tone.start(now);
    tone.stop(now + TAP_SECONDS + 0.01);
  } catch {
    // No sound is the whole of the failure.
  }
}

/** For tests: forget the context, as a new page would. */
export function resetTapSound(): void {
  context = null;
}

/** The Audio Session API's one part used here (Safari on iOS 16.4+). */
type AudioSessionLike = { type: string };

/**
 * HOLD THE PAGE'S AUDIO SESSION AT "ambient" while the tap sound is in use,
 * so a phone's silent switch mutes it, as it mutes other ambient sound. The
 * Audio Session API is Safari on iOS from 16.4 (caniuse
 * `mdn-api_audiosession_type`), which is our Safari floor; other browsers
 * have no `navigator.audioSession`, and there nothing is done. Guarded
 * throughout: a draft API that throws, or refuses a type, costs only this.
 *
 * The session is the PAGE's, so it is held only while Grid Span asks for it
 * and given back as it was: lesson audio later in the same page must not
 * follow the silent switch because a tap sound once did. Returns the release.
 */
export function holdAmbientAudio(): () => void {
  let session: AudioSessionLike | undefined;
  let before: string | undefined;
  try {
    session = (navigator as unknown as { audioSession?: AudioSessionLike })
      .audioSession;
    if (!session) return () => {};
    before = session.type;
    session.type = "ambient";
  } catch {
    return () => {};
  }
  return () => {
    try {
      if (session && before !== undefined) session.type = before;
    } catch {
      // Nothing to give back.
    }
  };
}
