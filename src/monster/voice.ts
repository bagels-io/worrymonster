import type { KaldiRecognizer, Model } from "vosk-browser";
import { fitInput } from "./fit";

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
export function setupVoice(
  input: HTMLTextAreaElement,
  mic: HTMLButtonElement,
  status: HTMLOutputElement,
  ctx: AudioContext,
  mute: (listening: boolean) => void,
) {
  let session: Session | null = null;
  function close(s: Session) {
    if (session !== s) return;
    session = null;
    clearTimeout(s.timer);
    s.source?.disconnect();
    s.node?.disconnect();
    s.stream?.getTracks().forEach((track) => track.stop());
    s.rec?.remove();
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
    mic.setAttribute("aria-pressed", "true");
    mic.setAttribute("aria-label", "Stop voice input");
    input.readOnly = true;
    mute(true);
    status.textContent = "Loading offline voice…";
    try {
      await ctx.resume();
      model ??= import("vosk-browser").then((v) => v.createModel("/english.tar.gz", -1));
      // Only a failed download is worth repeating. A blocked microphone isn't.
      const engine = await model.catch((error) => {
        model = null;
        throw error;
      });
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
        fitInput(input);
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
        if (session === s) rec.acceptWaveform(e.inputBuffer);
      };
      s.source.connect(s.node).connect(ctx.destination);
      status.textContent = "Listening… Tap to stop";
      s.timer = setTimeout(() => {
        status.textContent = "";
        stop();
      }, 30000);
    } catch (e) {
      if (session !== s) return;
      close(s);
      status.textContent = (e as Error).name === "NotAllowedError" ? "Microphone blocked" : "Voice unavailable";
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
