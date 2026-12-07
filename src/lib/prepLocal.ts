export const LOCAL_ORIGIN = "http://127.0.0.1:8780";
export const LOCAL_PREP = `${LOCAL_ORIGIN}/#/prep`;
export const LAUNCHER_CMD = "python tools/install_launcher.py";
export const SERVE_CMD = "python tools/serve.py";

export async function probeLocal(timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${LOCAL_ORIGIN}/api/state`, {
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function launchLocal(): void {
  window.location.href = "la-prep://start";
}
