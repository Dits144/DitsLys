import { localAudioUrl, refreshLocalAudioUrl } from "@/lib/localMusic";

/** Same numbers as the YouTube player states, so the player code can treat both alike. */
export const ENGINE_STATE = { ERROR: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

/**
 * Plays the listener's own files through one long-lived <audio> element, behind the same methods as
 * the YouTube player. The element is reused for every song on purpose: iOS only lets the next
 * song start in the background on an element the listener already started.
 */
export class AudioEngine {
  private el: HTMLAudioElement;
  private state: number = ENGINE_STATE.PAUSED;
  private id = "";
  private startAt = 0;
  private retried = false;

  constructor(
    private onState: (state: number) => void,
    private onFail: () => void
  ) {
    const el = document.createElement("audio");
    el.preload = "auto";
    el.setAttribute("playsinline", "");
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    this.el = el;

    el.addEventListener("loadedmetadata", () => {
      if (this.startAt > 0) el.currentTime = this.startAt;
      this.startAt = 0;
    });
    el.addEventListener("playing", () => {
      this.retried = false;
      this.set(ENGINE_STATE.PLAYING);
    });
    el.addEventListener("waiting", () => this.set(ENGINE_STATE.BUFFERING));
    el.addEventListener("pause", () => {
      // Browsers also fire "pause" right before "ended"; that is not a pause.
      if (el.paused && !el.ended && this.id) this.set(ENGINE_STATE.PAUSED);
    });
    el.addEventListener("ended", () => this.set(ENGINE_STATE.ENDED));
    el.addEventListener("error", () => {
      if (!this.id) return;
      const at = this.startAt || el.currentTime || 0;
      this.recover(at);
    });
  }

  private set(state: number) {
    this.state = state;
    if (this.id) this.onState(state);
  }

  private load(id: string, url: string, startSeconds: number) {
    this.startAt = startSeconds;
    this.state = ENGINE_STATE.BUFFERING;
    this.el.src = url;
    this.playVideo();
  }

  /** Read the file from storage again, once, before giving up on it. */
  private async recover(at: number) {
    const id = this.id;
    const url = this.retried ? undefined : await refreshLocalAudioUrl(id);
    if (this.id !== id) return; // another song was chosen meanwhile
    this.retried = true;
    if (url) {
      this.load(id, url, at);
      return;
    }
    this.state = ENGINE_STATE.ERROR;
    this.onFail();
  }

  loadVideoById(id: string, startSeconds = 0) {
    this.retried = false;
    this.startAt = 0;
    this.state = ENGINE_STATE.BUFFERING;
    this.id = id;
    const url = localAudioUrl(id);
    if (url) this.load(id, url, startSeconds);
    else {
      // Silence the previous song while looking for this one; it may turn out to be missing.
      this.el.removeAttribute("src");
      this.el.load();
      this.recover(startSeconds);
    }
  }

  playVideo() {
    if (!this.id) return;
    if (this.state === ENGINE_STATE.ERROR) {
      // Nothing is loaded: look for the file again instead of pretending to play.
      this.loadVideoById(this.id, this.startAt);
      return;
    }
    this.el.play().catch((err: unknown) => {
      // AbortError = another song was loaded meanwhile. NotAllowedError = the browser wants a tap first.
      if (err instanceof DOMException && err.name === "NotAllowedError") this.set(ENGINE_STATE.PAUSED);
    });
  }

  pauseVideo() {
    this.el.pause();
  }

  /** Stop and let go of the file (when switching to a YouTube song). */
  release() {
    if (!this.id) return;
    this.id = "";
    this.state = ENGINE_STATE.PAUSED;
    this.el.pause();
    this.el.removeAttribute("src");
    this.el.load();
  }

  seekTo(seconds: number) {
    if (this.el.readyState > 0) this.el.currentTime = seconds;
    else this.startAt = seconds;
  }

  getCurrentTime() {
    return this.startAt || this.el.currentTime || 0;
  }

  getDuration() {
    return Number.isFinite(this.el.duration) ? this.el.duration : 0;
  }

  getPlayerState() {
    return this.state;
  }

  setPlaybackRate(rate: number) {
    // Loading a new file resets playbackRate to defaultPlaybackRate, so set both.
    this.el.defaultPlaybackRate = rate;
    this.el.playbackRate = rate;
  }

  unMute() {
    this.el.muted = false;
  }

  setVolume(vol: number) {
    this.el.volume = Math.max(0, Math.min(1, vol / 100));
    this.el.muted = vol === 0; // iOS ignores volume, but respects muted
  }

  destroy() {
    this.release();
    this.el.remove();
  }
}
