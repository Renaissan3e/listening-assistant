/**
 * 浏览器里的切点分析，逻辑照搬 tools/prepare/lib_seg.py：
 * 20ms 一帧的 RMS，低于 0.02 算静音；一次答题留白是 6 秒以上的静音；
 * 每道题的窗口 =「上一个留白结束 → 这个留白结束」，beep = 留白开始。
 *
 * 不再跑强制对齐，也就不需要 ffmpeg / numpy：解码一次、算一遍 RMS 就完事。
 */

const FRAME_SEC = 0.02;
const SILENCE_RMS = 0.02;
const MIN_PAUSE = 0.8;
const MIN_ANSWER_PAUSE = 6.0;

export type Pause = { start: number; end: number };

export type Cut = {
  no: number;
  from: number;
  to: number;
  /** 答题留白的起点：讲评播到这里停 */
  beep: number;
};

export type AudioAnalysis = {
  duration: number;
  pauses: Pause[];
  long: Pause[];
  cuts: Cut[];
  /**
   * 整条音频的响度轮廓（240 段，0–100），界面拿它画一条可点的波形，
   * 让老师自己指「第 1 题从哪开始」——这个位置靠算法猜不准。
   */
  envelope: number[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function runs(flags: Uint8Array): Pause[] {
  const out: Pause[] = [];
  let start = -1;
  for (let i = 0; i < flags.length; i++) {
    if (flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      const seconds = (i - start) * FRAME_SEC;
      if (seconds >= MIN_PAUSE) {
        out.push({ start: start * FRAME_SEC, end: i * FRAME_SEC });
      }
      start = -1;
    }
  }
  if (start >= 0) {
    const seconds = (flags.length - start) * FRAME_SEC;
    if (seconds >= MIN_PAUSE) {
      out.push({ start: start * FRAME_SEC, end: flags.length * FRAME_SEC });
    }
  }
  return out;
}

/** 解码成单声道 16k 采样，音频文件本身不动。 */
export async function decodeMono(file: Blob): Promise<{ samples: Float32Array; sampleRate: number }> {
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
  } catch {
    ctx = new AudioContext();
  }
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const length = buffer.length;
    const mono = new Float32Array(length);
    const channels = buffer.numberOfChannels;
    for (let c = 0; c < channels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += data[i];
    }
    if (channels > 1) {
      for (let i = 0; i < length; i++) mono[i] /= channels;
    }
    return { samples: mono, sampleRate: buffer.sampleRate };
  } finally {
    void ctx.close();
  }
}

export function analyse(samples: Float32Array, sampleRate: number): AudioAnalysis {
  const win = Math.max(1, Math.round(FRAME_SEC * sampleRate));
  const frames = Math.floor(samples.length / win);
  const flags = new Uint8Array(frames);
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = f * win;
    for (let i = 0; i < win; i++) {
      const v = samples[base + i];
      sum += v * v;
    }
    const level = Math.sqrt(sum / win);
    rms[f] = level;
    flags[f] = level < SILENCE_RMS ? 1 : 0;
  }

  const pauses = runs(flags);
  const long = pauses.filter((pause) => pause.end - pause.start >= MIN_ANSWER_PAUSE);
  const cuts: Cut[] = long.map((pause, i) => ({
    no: i + 1,
    from: round2(i === 0 ? 0 : long[i - 1].end),
    to: round2(pause.end),
    beep: round2(pause.start),
  }));

  return {
    duration: round2(samples.length / sampleRate),
    pauses,
    long,
    cuts,
    envelope: envelopeOf(rms),
  };
}

/** 240 段的峰值轮廓，缩放到 0–100（存进本机记录时体积可以忽略）。 */
function envelopeOf(rms: Float32Array): number[] {
  const buckets = 240;
  const out: number[] = new Array(buckets).fill(0);
  if (rms.length === 0) return out;
  const size = rms.length / buckets;
  let peak = 0;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * size);
    const end = Math.max(start + 1, Math.floor((b + 1) * size));
    let max = 0;
    for (let i = start; i < end && i < rms.length; i++) {
      if (rms[i] > max) max = rms[i];
    }
    out[b] = max;
    if (max > peak) peak = max;
  }
  if (peak > 0) {
    for (let b = 0; b < buckets; b++) out[b] = Math.round((out[b] / peak) * 100);
  }
  return out;
}

export async function analyseFile(file: Blob): Promise<AudioAnalysis> {
  let decoded: { samples: Float32Array; sampleRate: number };
  try {
    decoded = await decodeMono(file);
  } catch {
    throw new Error("这个音频解不开（不是 mp3 / 浏览器不支持这种编码？）");
  }
  const analysis = analyse(decoded.samples, decoded.sampleRate);
  if (analysis.long.length === 0) {
    throw new Error("音频里没有找到 6 秒以上的答题留白");
  }
  return analysis;
}
