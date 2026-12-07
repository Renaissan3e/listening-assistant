import { useCallback, useEffect, useRef, useState } from "react";

export type Player = {
  time: number;
  duration: number;
  playing: boolean;
  play: (from: number, to?: number) => void;
  pause: () => void;
  toggle: (from: number, to?: number) => void;
  seek: (t: number) => void;
};

/**
 * Thin wrapper over one <audio> element: absolute playhead, optional stop
 * point, and requestAnimationFrame updates so word highlighting is smooth
 * (timeupdate alone fires ~4x per second).
 */
export function usePlayer(src: string | null): Player {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("loadedmetadata", () => setDuration(audio.duration || 0));
    audio.addEventListener("play", () => setPlaying(true));
    audio.addEventListener("pause", () => setPlaying(false));
    audio.addEventListener("ended", () => {
      stopRef.current = null;
      setPlaying(false);
    });
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    audio.src = src;
    audio.load();
    setTime(0);
  }, [src]);

  const cancelLoop = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const loop = useCallback(function tick() {
    const audio = audioRef.current;
    if (!audio) return;
    setTime(audio.currentTime);
    if (stopRef.current != null && audio.currentTime >= stopRef.current) {
      audio.pause();
      audio.currentTime = stopRef.current;
      setTime(stopRef.current);
      stopRef.current = null;
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const play = useCallback(
    (from: number, to?: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      cancelLoop();
      audio.currentTime = from;
      setTime(from);
      stopRef.current = to ?? null;
      void audio
        .play()
        .then(() => {
          rafRef.current = requestAnimationFrame(loop);
        })
        .catch(() => setPlaying(false));
    },
    [cancelLoop, loop],
  );

  const pause = useCallback(() => {
    audioRef.current?.pause();
    stopRef.current = null;
    cancelLoop();
  }, [cancelLoop]);

  const seek = useCallback((t: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = t;
    setTime(t);
  }, []);

  const toggle = useCallback(
    (from: number, to?: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!audio.paused) {
        pause();
        return;
      }
      const atEdge =
        to != null
          ? audio.currentTime >= to - 0.15
          : audio.duration > 0 && audio.currentTime >= audio.duration - 0.3;
      play(atEdge || audio.currentTime < from - 0.15 ? from : audio.currentTime, to);
    },
    [pause, play],
  );

  useEffect(() => cancelLoop, [cancelLoop]);

  return { time, duration, playing, play, pause, toggle, seek };
}
