// Running with no internet. The service worker (src/offline/worker.js) keeps the page for every visitor;
// voice, which is ten times the size, is only kept by those who use it or ask for it.
const canKeep = () => "serviceWorker" in navigator && "caches" in window;

/** Once the page is up, so it doesn't slow that down. Only a build has a worker. */
export function startOffline() {
  if (!canKeep() || process.env.NODE_ENV !== "production") return;
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
}

/** Whether everything, voice included, works with no internet. */
export async function offlineReady() {
  try {
    return canKeep() && (await caches.has("voice"));
  } catch {
    return false;
  }
}

/** Keeps the speech engine, once its model has been unpacked on this device. */
export async function keepVoice() {
  if (!canKeep()) return false;
  const worker = (await navigator.serviceWorker.getRegistration())?.active;
  if (!worker) return false;
  const { port1, port2 } = new MessageChannel();
  return new Promise<boolean>((resolve) => {
    port1.onmessage = (e) => {
      port1.close();
      resolve(e.data === true);
    };
    worker.postMessage("keep voice", [port2]);
  });
}

export const modelUrl = "/english.tar.gz";

/** Downloads the rest. `progress` goes from 0 to 1, and stays there while the voice is unpacked. */
export async function goOffline(progress: (done: number) => void) {
  // Waits for the page itself to be kept. A worker that failed to install gets another go.
  await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  // Asks the browser not to clear it away when space is short.
  await navigator.storage?.persist?.().catch(() => false);
  const response = await fetch(modelUrl);
  if (!response.ok || !response.body) throw new Error(`${response.status} for the voice`);
  const size = Number(response.headers.get("content-length")) || 41e6,
    parts: BlobPart[] = [],
    reader = response.body.getReader();
  let got = 0;
  for (let part; !(part = await reader.read()).done;) {
    parts.push(part.value);
    got += part.value.length;
    progress(Math.min(1, got / size));
  }
  // Only until vosk-browser, which asks for it by address, has unpacked it.
  const model = await caches.open("model");
  try {
    await model.put(modelUrl, new Response(new Blob(parts), { headers: { "Content-Type": "application/gzip" } }));
    const { loadModel } = await import("@/monster/voice");
    await loadModel();
  } finally {
    await caches.delete("model");
  }
  if (!(await keepVoice())) throw new Error("The voice wasn't kept");
}
