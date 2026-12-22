// Browsers without field-sizing keep the note one line tall, hiding the rest.
const native = globalThis.CSS?.supports("field-sizing", "content");
export function fitInput(input: HTMLTextAreaElement) {
  if (native) return;
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
}
