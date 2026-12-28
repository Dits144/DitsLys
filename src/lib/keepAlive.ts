/**
 * iPhone: a silent, looping <audio> that runs while a YouTube song is on.
 *
 * iOS pauses every <video>, YouTube's included, when the app is left, and only lets it start again
 * while the page is awake and still holds the audio session. Plain audio is not paused, so this
 * bridges the gap until the song has been restarted.
 */
let el: HTMLAudioElement | null = null;

/** Ten seconds of silence: 8 kHz, 8 bit, mono WAV. */
export function silentWav(seconds = 10, rate = 8000): Blob {
  const size = seconds * rate;
  const buf = new ArrayBuffer(44 + size);
  const v = new DataView(buf);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + size, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, "data");
  v.setUint32(40, size, true);
  new Uint8Array(buf, 44).fill(128); // the middle of 8-bit audio
  return new Blob([buf], { type: "audio/wav" });
}

/** The first call must come from a tap; after that iOS also accepts it without one. */
export function startKeepAlive(): void {
  if (!el) {
    el = document.createElement("audio");
    el.loop = true;
    el.setAttribute("aria-hidden", "true");
    el.src = URL.createObjectURL(silentWav());
    document.body.appendChild(el);
  }
  if (el.paused) el.play().catch(() => {});
}

export function stopKeepAlive(): void {
  el?.pause();
}

export function isKeptAlive(): boolean {
  return Boolean(el && !el.paused);
}
