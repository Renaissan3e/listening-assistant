import { useCallback, useEffect, useRef, useState } from "react";

export type Player = {
  time: number;
  duration: number;
  playing: boolean;
  /** Why playback is not happening: element error, or play() was refused. */
  error: string | null;
  /** The source itself cannot be played; retrying will not help. */
  fatal: boolean;
  play: (from: number, to?: number) => void;
  pause: () => void;
  toggle: (from: number, to?: number) => void;
  seek: (t: number) => void;
  /** Change where playback stops without moving the playhead. */
  setStop: (to?: number) => void;
};

/**
 * Thin wrapper over one <audio> element: absolute playhead, optional stop
 * point, and requestAnimationFrame updates so word highlighting is smooth
 * (timeupdate alone fires ~4x per second).
 *
 * The stop point is enforced three ways so it still holds when the tab is in
 * the background: the rAF loop, a `timeupdate` listener, and a plain timeout
 * armed for the remaining time.
 */
export function usePlayer(src: string | null): Player {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState(false);

  const cancelLoop = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const clearStopTimer = useCallback(() => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  /** Stop at the armed point and park the playhead there. */
  const applyStop = useCallback(() => {
    const audio = audioRef.current;
    const stop = stopRef.current;
    clearStopTimer();
    cancelLoop();
    if (!audio || stop == null) return;
    stopRef.current = null;
    audio.pause();
    try {
      audio.currentTime = stop;
    } catch {
      /* not seekable yet; the playhead stays where the browser put it */
    }
    setTime(stop);
    setPlaying(false);
  }, [cancelLoop, clearStopTimer]);

  /** Arm the timeout that backs up the rAF / timeupdate checks. */
  const armStopTimer = useCallback(() => {
    clearStopTimer();
    const audio = audioRef.current;
    const stop = stopRef.current;
    if (!audio || stop == null) return;
    const remain = (stop - audio.currentTime) * 1000;
    if (remain <= 0) {
      applyStop();
      return;
    }
    timerRef.current = window.setTimeout(applyStop, remain + 80);
  }, [applyStop, clearStopTimer]);

  const loop = useCallback(function tick() {
    const audio = audioRef.current;
    if (!audio) return;
    if (stopRef.current != null && audio.currentTime >= stopRef.current) {
      applyStop();
      return;
    }
    setTime(audio.currentTime);
    rafRef.current = requestAnimationFrame(tick);
  }, [applyStop]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("loadedmetadata", () => setDuration(audio.duration || 0));
    audio.addEventListener("play", () => setPlaying(true));
    audio.addEventListener("pause", () => setPlaying(false));
    audio.addEventListener("timeupdate", () => {
      if (stopRef.current != null && audio.currentTime >= stopRef.current) {
        applyStop();
        return;
      }
      setTime(audio.currentTime);
    });
    audio.addEventListener("ended", () => {
      clearStopTimer();
      stopRef.current = null;
      setPlaying(false);
    });
    audio.addEventListener("error", () => {
      clearStopTimer();
      stopRef.current = null;
      setPlaying(false);
      setFatal(true);
      setError("音频不可用：文件没下完，或者网络断了。");
    });
    audioRef.current = audio;
    return () => {
      clearStopTimer();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audioRef.current = null;
    };
    // applyStop / clearStopTimer are stable for the life of the element.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    audio.src = src;
    audio.load();
    setTime(0);
    setError(null);
    setFatal(false);
  }, [src]);

  const play = useCallback(
    (from: number, to?: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      cancelLoop();
      clearStopTimer();
      audio.currentTime = from;
      setTime(from);
      stopRef.current = to ?? null;
      setError(null);
      void audio
        .play()
        .then(() => {
          rafRef.current = requestAnimationFrame(loop);
          armStopTimer();
        })
        .catch((err: unknown) => {
          clearStopTimer();
          stopRef.current = null;
          setPlaying(false);
          const name = err instanceof DOMException ? err.name : "";
          if (name === "NotAllowedError") {
            setError("播放被浏览器拦下了，请再点一次「播放」。");
          } else {
            setFatal(true);
            setError("这个音频文件播不了（可能没下完，或者已经损坏）。");
          }
        });
    },
    [armStopTimer, cancelLoop, clearStopTimer, loop],
  );

  const pause = useCallback(() => {
    audioRef.current?.pause();
    stopRef.current = null;
    clearStopTimer();
    cancelLoop();
  }, [cancelLoop, clearStopTimer]);

  const seek = useCallback(
    (t: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = t;
      setTime(t);
      if (!audio.paused && stopRef.current != null) armStopTimer();
    },
    [armStopTimer],
  );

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

  const setStop = useCallback(
    (to?: number) => {
      const audio = audioRef.current;
      stopRef.current = to ?? null;
      if (!audio) return;
      if (to != null && audio.currentTime >= to - 0.02) {
        applyStop();
        return;
      }
      if (!audio.paused && to != null) armStopTimer();
      else clearStopTimer();
    },
    [applyStop, armStopTimer, clearStopTimer],
  );

  useEffect(() => cancelLoop, [cancelLoop]);
  useEffect(() => clearStopTimer, [clearStopTimer]);

  return { time, duration, playing, error, fatal, play, pause, toggle, seek, setStop };
}
