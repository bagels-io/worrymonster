/** How a film (scripts/film.mjs) takes over the camera and the quality. On the page itself nothing sets these. */
export const studio: { aim: ((t: number) => { x: number; y: number; zoom: number }) | null; pinned: boolean } = {
  /** Where the camera is, in CSS pixels from its usual place. */
  aim: null,
  /** Keep the best quality, however slow this machine is. */
  pinned: false,
};
if (typeof window !== "undefined") (window as Window & { studio?: typeof studio }).studio = studio;
