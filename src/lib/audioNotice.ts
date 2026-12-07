import type { AudioState } from "./useCachedAudio";

export type Notice = { tone: "wait" | "warn" | "error"; text: string } | null;

/**
 * One honest line about the audio, for the page itself. The dismissible banner
 * in main.tsx can be closed and forgotten; a class needs this to stay put.
 */
export function audioNotice(audio: AudioState, playError: string | null): Notice {
  if (audio.status === "loading") {
    return {
      tone: "wait",
      text: `正在下载音频 ${Math.round(audio.progress * 100)}%，下完才能播放。`,
    };
  }
  if (playError) return { tone: "error", text: playError };
  if (audio.problem) {
    return { tone: audio.status === "error" ? "error" : "warn", text: audio.problem };
  }
  return null;
}
