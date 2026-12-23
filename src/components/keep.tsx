"use client";

import { useEffect, useState } from "react";
import { goOffline, offlineReady } from "@/lib/offline";

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    /** Chrome's offer to install, which can come before any of this has loaded. */
    installPrompt?: InstallPrompt;
  }
}
// In the page itself, so the offer is never missed.
const catchPrompt = `addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.installPrompt=e;dispatchEvent(new Event("caninstall"))})`;

type Install = "installed" | "offered" | "ios" | "menu";
type Offline = "no" | "ready" | "unpacking" | "failed" | number;

function howToInstall(): Install {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone)
    return "installed";
  if (window.installPrompt) return "offered";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "menu";
}

const Tick = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24">
    <path d="M4 13l5 5L20 6" />
  </svg>
);

/** On the sleeping screen: installing him as an app, and downloading what he needs to run with no internet. */
export function Keep() {
  const [install, setInstall] = useState<Install>();
  const [offline, setOffline] = useState<Offline>("no");
  useEffect(() => {
    // Without these the browser can't keep him at all (some private windows).
    if (!("serviceWorker" in navigator && "caches" in window)) return;
    const look = () => setInstall(howToInstall());
    const done = () => {
      window.installPrompt = undefined;
      setInstall("installed");
    };
    addEventListener("caninstall", look);
    addEventListener("appinstalled", done);
    void offlineReady().then((ready) => {
      if (ready) setOffline("ready");
      look();
    });
    return () => {
      removeEventListener("caninstall", look);
      removeEventListener("appinstalled", done);
    };
  }, []);

  async function offer() {
    const prompt = window.installPrompt;
    if (!prompt) return;
    // An offer can only be used once. Chrome makes another if they change their mind.
    window.installPrompt = undefined;
    const { outcome } = await prompt.prompt();
    setInstall(outcome === "accepted" ? "installed" : howToInstall());
  }
  async function download() {
    setOffline(0);
    try {
      await goOffline((done) => setOffline(done < 1 ? Math.floor(done * 100) : "unpacking"));
      setOffline("ready");
    } catch (error) {
      console.warn(error);
      setOffline("failed");
    }
  }

  const busy = typeof offline === "number" || offline === "unpacking";
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: catchPrompt }} />
      <button id="keep" popoverTarget="keepMenu" hidden={!install}>
        {install !== "installed" ? "Get the app" : offline === "ready" ? "Works offline" : "Use offline"}
      </button>
      <div id="keepMenu" popover="auto" role="group" aria-label="Get the app">
        <div>
          <b>Install him as an app</b>
          {install === "installed" && (
            <span className="done">
              <Tick /> Installed
            </span>
          )}
          {install === "offered" && (
            <>
              <span>He opens like any other app.</span>
              <button onClick={offer}>Install</button>
            </>
          )}
          {install === "ios" && <span>Tap your browser’s Share button, then “Add to Home Screen”.</span>}
          {install === "menu" && <span>Open your browser’s menu and choose “Install” or “Add to Home screen”.</span>}
        </div>
        <div>
          <b>Use him with no internet</b>
          <span aria-live="polite" className={offline === "ready" ? "done" : undefined}>
            {offline === "ready" ? (
              <>
                <Tick /> Everything is downloaded
              </>
            ) : offline === "failed" ? (
              "That didn’t work. Check your internet and try again."
            ) : offline === "unpacking" ? (
              "Nearly there…"
            ) : busy ? (
              "Downloading. Keep this open…"
            ) : (
              "Downloads everything, even his ears for when you talk. About 50 MB."
            )}
          </span>
          {busy && (
            <progress aria-label="Download" max={100} value={typeof offline === "number" ? offline : undefined} />
          )}
          {!busy && offline !== "ready" && (
            <button onClick={download}>{offline === "failed" ? "Try again" : "Download"}</button>
          )}
        </div>
      </div>
    </>
  );
}
