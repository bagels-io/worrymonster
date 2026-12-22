import { fitInput } from "./fit.js";
let model;
export function setupVoice(input, mic, status, ctx, mute) {
  let session;
  function close(s) {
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
    s.stream.getTracks().forEach((track) => track.stop());
    s.node.disconnect();
    s.node.onaudioprocess = null;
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
    const s = (session = { prefix: input.value.trim() });
    mic.setAttribute("aria-pressed", "true");
    mic.setAttribute("aria-label", "Stop voice input");
    input.readOnly = true;
    mute(true);
    status.textContent = "Loading offline voice…";
    try {
      await ctx.resume();
      model ??= import("vosk-browser").then((v) =>
        v.createModel("/english.tar.gz", -1),
      );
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
      s.rec = new engine.KaldiRecognizer(ctx.sampleRate);
      const update = (text, final) => {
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
      s.rec.on("result", (e) => update(e.result.text, true));
      s.rec.on("partialresult", (e) => update(e.result.partial, false));
      s.source = ctx.createMediaStreamSource(s.stream);
      s.node = ctx.createScriptProcessor(4096, 1, 1);
      s.node.onaudioprocess = (e) => {
        if (session === s) s.rec.acceptWaveform(e.inputBuffer);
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
      status.textContent =
        e.name === "NotAllowedError"
          ? "Microphone blocked"
          : "Voice unavailable";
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
