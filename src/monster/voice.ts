import { keepVoice, modelUrl } from "@/lib/offline";
import type { KaldiRecognizer, Model } from "vosk-browser";

type Session = {
  /** What was in the box before speaking. */
  prefix: string;
  stopping?: boolean;
  timer?: ReturnType<typeof setTimeout>;
  stream?: MediaStream;
  rec?: KaldiRecognizer;
  source?: MediaStreamAudioSourceNode;
  node?: ScriptProcessorNode;
};

let model: Promise<Model> | null = null;
/** Loads the speech engine and its model, which is unpacked into this browser's storage the first time. */
export function loadModel() {
  model ??= import("vosk-browser").then(
    (v) =>
      new Promise<Model>((resolve, reject) => {
        // Not createModel(), which never answers if the download fails.
        const engine = new v.Model(modelUrl, -1);
        engine.on("load", (e) => (e.event === "load" && e.result ? resolve(engine) : reject(new Error("No model"))));
        engine.on("error", (e) => {
          engine.terminate();
          reject(new Error(e.event === "error" ? e.error : "No model"));
        });
      }),
  );
  // Only a failed download is worth repeating. A blocked microphone isn't.
  return model.catch((error) => {
    model = null;
    throw error;
  });
}
export function setupVoice(note: HTMLElement, ctx: AudioContext, mute: (listening: boolean) => void) {
  const input = note.querySelector("textarea")!,
    mic = note.querySelector<HTMLButtonElement>("#mic")!,
    status = note.querySelector<HTMLOutputElement>("#status")!,
    live = note.querySelector("#live span")!,
    bars = [...note.querySelectorAll<HTMLElement>("#wave i")];
  // The sound wave: how loud each moment was, the latest on the right.
  let levels: number[] = [];
  function hear(sound: Float32Array) {
    let sum = 0;
    for (const v of sound) sum += v * v;
    levels = [...levels, Math.min(1, (Math.sqrt(sum / sound.length) * 7) ** 0.7)].slice(-bars.length);
    drawWave();
  }
  function drawWave() {
    bars.forEach((bar, i) => {
      const level = levels[levels.length - bars.length + i] ?? 0;
      bar.style.height = `calc(${(4 + 36 * level).toFixed(1)} * var(--px))`;
    });
  }
  let session: Session | null = null;
  function close(s: Session) {
    if (session !== s) return;
    session = null;
    clearTimeout(s.timer);
    s.source?.disconnect();
    s.node?.disconnect();
    s.stream?.getTracks().forEach((track) => track.stop());
    s.rec?.remove();
    delete note.dataset.voice;
    live.textContent = "";
    mic.setAttribute("aria-pressed", "false");
    mic.setAttribute("aria-label", "Speak your worry");
    input.readOnly = false;
    mute(false);
  }
  function stop() {
    const s = session;
    if (!s) return;
    if (!s.rec) return close(s);
    s.stream?.getTracks().forEach((track) => track.stop());
    if (s.node) {
      s.node.disconnect();
      s.node.onaudioprocess = null;
    }
    s.stopping = true;
    s.rec.retrieveFinalResult();
    clearTimeout(s.timer);
    s.timer = setTimeout(() => close(s), 1200);
  }
  mic.onclick = async () => {
    if (session) {
      status.textContent = "";
      return stop();
    }
    const s: Session = (session = { prefix: input.value.trim() });
    note.dataset.voice = "wait";
    live.textContent = s.prefix;
    levels = [];
    drawWave();
    mic.setAttribute("aria-pressed", "true");
    mic.setAttribute("aria-label", "Stop voice input");
    input.readOnly = true;
    mute(true);
    status.textContent = "Loading offline voice…";
    try {
      await ctx.resume();
      const engine = await loadModel();
      // From now on it works with no internet.
      void keepVoice();
      if (session !== s) return;
      status.textContent = "Allow microphone access";
      s.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      });
      if (session !== s) {
        s.stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = (s.rec = new engine.KaldiRecognizer(ctx.sampleRate));
      const update = (text: string, final: boolean) => {
        if (session !== s) return;
        input.value = [s.prefix, text].filter(Boolean).join(" ").slice(0, 140);
        live.textContent = input.value;
        if (text) note.dataset.spoken = "";
        input.scrollTop = input.scrollHeight;
        if (final) s.prefix = input.value;
        if ((final && s.stopping) || input.value.length >= 140) {
          status.textContent = "";
          close(s);
        }
      };
      rec.on("result", (e) => {
        if (e.event === "result") update(e.result.text, true);
      });
      rec.on("partialresult", (e) => {
        if (e.event === "partialresult") update(e.result.partial, false);
      });
      s.source = ctx.createMediaStreamSource(s.stream);
      s.node = ctx.createScriptProcessor(4096, 1, 1);
      s.node.onaudioprocess = (e) => {
        if (session !== s) return;
        rec.acceptWaveform(e.inputBuffer);
        hear(e.inputBuffer.getChannelData(0));
      };
      s.source.connect(s.node).connect(ctx.destination);
      note.dataset.voice = "on";
      status.textContent = "Listening… Tap to stop";
      s.timer = setTimeout(() => {
        status.textContent = "";
        stop();
      }, 30000);
    } catch (e) {
      if (session !== s) return;
      close(s);
      status.textContent =
        (e as Error).name === "NotAllowedError"
          ? "Microphone blocked"
          : navigator.onLine
            ? "Voice unavailable"
            : "Voice needs internet the first time";
    }
  };
  function cancel() {
    if (session) close(session);
    status.textContent = "";
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  });
  return cancel;
}
