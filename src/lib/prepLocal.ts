export const LOCAL_ORIGIN = "http://127.0.0.1:8780";
export const LOCAL_PREP = `${LOCAL_ORIGIN}/#/prep`;

/** True when tools/serve.py is running and answering on this machine. */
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

/** Windows hands la-prep:// to the installed launcher, which runs serve.py.
 *  Opened in a blank window so the current page keeps polling. */
export function launchLocal(): void {
  try {
    window.open("la-prep://start", "_blank");
  } catch {
    window.location.href = "la-prep://start";
  }
}
