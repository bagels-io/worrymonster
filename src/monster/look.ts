// The look being tried out at /demo: a real lens, light with a direction and a room with depth. Its page
// wraps the usual markup in data-look (src/app/demo/page.tsx). Everywhere else this is false, and every
// shader is exactly what it was.
export const real = typeof document !== "undefined" && !!document.querySelector("[data-look=real]");
/** Shader code for one look or the other. */
export const either = (now: string, before = "") => (real ? now : before);

/** The camera, in CSS pixels from where it always was. A film sets `aim` to take it over. */
export const studio: { aim: ((t: number) => { x: number; y: number; zoom: number }) | null; pinned: boolean } = {
  aim: null,
  /** Keep the best quality, however slow this machine is. */
  pinned: false,
};
if (real) (window as Window & { studio?: typeof studio }).studio = studio;
