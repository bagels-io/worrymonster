// The service worker, which lets the page open and run with no internet. scripts/offline.mjs adds BUILD,
// this build's list of files, on top and writes the result to public/sw.js.
//
// Two caches. "page" has the page and everything it needs except voice, kept for every visitor.
// "voice" has the speech engine, and exists once voice has been set up on this device (src/lib/offline.ts);
// the speech model itself is unpacked into IndexedDB by vosk-browser.
/* global BUILD */
const full = (url) => new URL(url, location.origin).href;
const files = new Set(BUILD.files.map(full));
const voice = new Set(BUILD.voice.map(full));
const page = full(`/?build=${BUILD.build}`);
// These addresses change with the file, so a copy never goes out of date.
const lasting = (url) => url.includes("/_next/static/") || url.includes("?v=");
const find = (url) => caches.match(url, { ignoreVary: true });

async function get(url, cache) {
  const response = await fetch(url, { cache });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response;
}

async function add(name, urls) {
  const cache = await caches.open(name),
    queue = [...urls];
  // A few at a time, to leave room for whatever the page is doing.
  const work = async () => {
    for (let url; (url = queue.shift());)
      if (!lasting(url)) await cache.put(url, await get(url, "no-cache"));
      else if (!(await cache.match(url, { ignoreVary: true }))) await cache.put(url, await get(url, "default"));
  };
  await Promise.all(Array.from({ length: 4 }, work));
}

async function install() {
  // The page and the list have to be from the same build. If a deploy got in between, this fails and the
  // browser tries again on the next visit.
  const response = await get("/", "reload"),
    html = await response.clone().text();
  for (const [path] of html.matchAll(/\/_next\/static\/[\w./~-]+/g))
    if (/\.\w+$/.test(path) && !files.has(full(path)) && !voice.has(full(path)))
      throw new Error(`Another build: ${path}`);
  await add("page", files);
  if (await caches.has("voice")) await add("voice", voice);
  await (await caches.open("page")).put(page, response);
  await self.skipWaiting();
}

async function activate() {
  // Whatever only older builds used.
  for (const [name, keep] of [
    ["page", new Set([...files, page])],
    ["voice", voice],
  ]) {
    if (!(await caches.has(name))) continue;
    const cache = await caches.open(name);
    for (const { url } of await cache.keys()) if (!keep.has(url)) await cache.delete(url);
  }
  await self.clients.claim();
}

// The latest page when there is internet. The kept one when there isn't, or it is too slow, or the site is down.
async function open(request) {
  const kept = await find(page);
  if (!kept) return fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, 5000, kept));
  const live = fetch(request).then(
    (response) => (response.status >= 500 ? kept : response),
    () => kept,
  );
  return Promise.race([live, late]);
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("message", (event) => {
  if (event.data !== "keep voice") return;
  event.waitUntil(
    add("voice", voice).then(
      () => event.ports[0].postMessage(true),
      () => event.ports[0].postMessage(false),
    ),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event,
    url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    if (url.pathname === "/") event.respondWith(open(request));
    return;
  }
  // Next makes the logo in several sizes on the server. The original does for all of them.
  const wanted = url.pathname === "/_next/image" ? full(url.searchParams.get("url") ?? "") : request.url;
  if (files.has(wanted) || voice.has(wanted) || url.pathname === "/english.tar.gz")
    event.respondWith(find(wanted).then((kept) => kept ?? fetch(request)));
});
