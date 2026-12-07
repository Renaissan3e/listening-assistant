"""Find question boundaries in a listening track.

The recordings mark every question with a short 1 kHz beep followed by a long
answer pause (8 s in this series). Both are stable across the whole library, so
the boundaries are measured, not guessed.
"""
import wave

import numpy as np

FRAME_SEC = 0.02


def load_wav(path):
    with wave.open(path) as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return sr, data.astype(np.float32) / 32768.0


def _runs(mask, min_len):
    out = []
    start = None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if (i - start) * FRAME_SEC >= min_len:
                out.append((start * FRAME_SEC, i * FRAME_SEC))
            start = None
    if start is not None and (len(mask) - start) * FRAME_SEC >= min_len:
        out.append((start * FRAME_SEC, len(mask) * FRAME_SEC))
    return out


def analyse(wav_path):
    sr, x = load_wav(wav_path)
    win = int(FRAME_SEC * sr)
    n = len(x) // win
    frames = x[: n * win].reshape(n, win)
    rms = np.sqrt((frames ** 2).mean(axis=1))
    spec = np.abs(np.fft.rfft(frames * np.hanning(win), axis=1))
    freqs = np.fft.rfftfreq(win, 1 / sr)
    band = (freqs > 880) & (freqs < 1150)
    ratio = spec[:, band].sum(axis=1) / (spec.sum(axis=1) + 1e-9)

    pauses = _runs(rms < 0.02, 0.8)
    long_pauses = [p for p in pauses if p[1] - p[0] >= 6.0]

    beeps = []
    for start, end in _runs((ratio > 0.35) & (rms > 0.02), 0.12):
        if 0.12 <= end - start <= 1.2:
            beeps.append((start, end))

    return {"sr": sr, "duration": len(x) / sr, "beeps": beeps,
            "pauses": pauses, "long": long_pauses}


def windows(info, question_count):
    """One window per question: [previous pause end, this pause end].

    "pause" keeps the answer pause itself, because the beep that ends the
    question sits at its start, not at the window's end.
    """
    long = info["long"]
    if len(long) != question_count:
        return None
    out = []
    for i, (s, e) in enumerate(long):
        start = long[i - 1][1] if i > 0 else None
        out.append({"from": start, "to": e, "pause": (s, e), "beep": None})
    return out


def match_beeps(info, wins):
    """Attach the beep that ends just before each window's answer pause.

    The recording is "question ... beep, then the answer pause", so the beep is
    at the *start* of the pause. Older content stored the pause end here, which
    made every question play 8 s of silence in 讲评.
    """
    for w in wins:
        pause_start = w["pause"][0] if "pause" in w else w["to"]
        candidates = [b for b in info["beeps"]
                      if pause_start - 1.5 <= b[1] <= pause_start + 0.3]
        if candidates:
            w["beep"] = round(candidates[-1][1], 2)
            w["beep_start"] = round(candidates[-1][0], 2)
        else:
            w["beep"] = round(pause_start, 2)
            w["beep_start"] = round(pause_start, 2)
    return wins
