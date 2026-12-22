/**
 * Where a track's audio comes from.
 * - YouTube ids play in the YouTube iframe (iOS stops it when the app is left).
 * - "au_" ids are Audius tracks: real audio files that play in an <audio> element,
 *   which phones keep playing in the background and with the screen locked.
 */
const AUDIUS_PREFIX = "au_";

export function isAudius(id: string | undefined | null): boolean {
  return Boolean(id && id.startsWith(AUDIUS_PREFIX));
}

export function toAudiusId(rawId: string): string {
  return AUDIUS_PREFIX + rawId;
}

export function audiusRawId(id: string): string {
  return id.slice(AUDIUS_PREFIX.length);
}

export function audiusStreamUrl(id: string): string {
  return `https://api.audius.co/v1/tracks/${encodeURIComponent(audiusRawId(id))}/stream`;
}

/** Up-next / radio for a track: `{ tracks }`. */
export function nextUrl(id: string): string {
  return isAudius(id) ? `/api/audius?mode=related&id=${encodeURIComponent(id)}` : `/api/next?videoId=${encodeURIComponent(id)}`;
}

/** Related shelves for a track: `{ shelves }`. */
export function relatedUrl(id: string): string {
  return isAudius(id) ? `/api/audius?mode=related&id=${encodeURIComponent(id)}` : `/api/related?videoId=${encodeURIComponent(id)}`;
}
