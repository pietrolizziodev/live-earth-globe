// Reads a source from the network. If it does not answer, or answers with something unusable, the saved copy takes its place.
// The caller always gets points, and always knows which of the two it got.
export async function loadSource(source, { fetch: request = globalThis.fetch, timeoutMs = 12000, now = Date.now() } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(source.url(now), { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const points = source.parse(await response.json());
    if (!points.length) throw new Error('empty answer');
    return { points, live: true, takenAt: now, error: '' };
  } catch (error) {
    return { points: source.snapshot.points, live: false, takenAt: Date.parse(source.snapshot.takenAt), error: controller.signal.aborted ? 'no answer in ' + timeoutMs / 1000 + ' s' : String(error?.message || error) };
  } finally {
    clearTimeout(timer);
  }
}
