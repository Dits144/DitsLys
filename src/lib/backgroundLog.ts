/** What happened the last time the app was left while a song was on. Stays on the device; shown in Profil. */
const KEY = "ditslys_bglog_v1";
const MAX_LINES = 60;

let startedAt = 0;
let lines: string[] = [];

export function startBackgroundLog(info: string): void {
  startedAt = Date.now();
  lines = [];
  logBackground(info);
}

export function logBackground(text: string): void {
  if (!startedAt || lines.length >= MAX_LINES) return;
  lines.push(`+${((Date.now() - startedAt) / 1000).toFixed(1)}d ${text}`);
  try {
    localStorage.setItem(KEY, lines.join("\n"));
  } catch {
    // storage full or blocked
  }
}

export function endBackgroundLog(text: string): void {
  logBackground(text);
  startedAt = 0;
}

export function readBackgroundLog(): string {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}
