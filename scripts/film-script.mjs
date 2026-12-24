// The film "One worry, gone". See film.mjs.
//
// Idea: a worry too big for a small room goes in as paper and comes out as light.
// Hero: him, in the middle of the rug. Camera: one take, a slow push in and a slow way back.
// Light: a lamp from the right in front, the moon from the left behind.
// First frame: him asleep, the room wide and dark. Last: him content, close, with the name of the page.
// Done when: the words on the note can be read, the note is seen to go into his mouth, and no frame jumps.

/** Seconds, and what happens in the page then. @type {[number, string][]} */
const cues = [
  [2.6, `document.querySelector("#wake").click()`],
  // The page picks up the note from where it lies without the camera.
  [8.6, `document.querySelector("main").style.transform = ""; document.querySelector("#feed").click()`],
];

function setUp() {
  const w = /** @type {any} */ (window),
    // Time, x and y as shares of the height, zoom.
    path = [
      [-1, -0.05, 0.02, 1.0],
      [2.4, -0.035, 0.015, 1.08],
      [6.2, 0.02, -0.02, 1.15],
      [8.6, 0.03, -0.03, 1.17],
      [10, 0.03, -0.03, 1.4],
      [12.2, 0.01, -0.02, 1.62],
      [14.4, -0.01, 0, 1.36],
      [19, -0.03, 0.03, 1.16],
      [22, -0.035, 0.035, 1.12],
    ];
  /** @param {number} t */
  const along = (t) => {
    let i = 0;
    while (i < path.length - 2 && t > path[i + 1][0]) i++;
    const at = (/** @type {number} */ n) => path[Math.min(path.length - 1, Math.max(0, n))],
      [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)],
      span = c[0] - b[0],
      k = Math.min(1, Math.max(0, (t - b[0]) / span));
    // Through every point without stopping at any.
    return [1, 2, 3].map((n) => {
      const m0 = c[0] === a[0] ? 0 : ((c[n] - a[n]) / (c[0] - a[0])) * span,
        m1 = d[0] === b[0] ? 0 : ((d[n] - b[n]) / (d[0] - b[0])) * span;
      return (
        (2 * k ** 3 - 3 * k ** 2 + 1) * b[n] +
        (k ** 3 - 2 * k ** 2 + k) * m0 +
        (3 * k ** 2 - 2 * k ** 3) * c[n] +
        (k ** 3 - k ** 2) * m1
      );
    });
  };
  w.studio.pinned = true;
  w.studio.aim = (/** @type {number} */ clock) => {
    const t = clock - 2,
      [x, y, zoom] = along(t),
      h = innerHeight;
    return {
      x: h * (x + 0.0022 * Math.sin(t * 1.1) + 0.0012 * Math.sin(t * 2.7 + 1)),
      y: h * (y + 0.0018 * Math.sin(t * 1.4 + 2) + 0.001 * Math.sin(t * 3.1)),
      zoom,
    };
  };
  const over = document.createElement("div");
  over.id = "titles";
  over.innerHTML = `<p></p><div><b>Worry Monster</b><span>worrymonster.bagels.io</span></div><i></i>`;
  document.body.append(over);
  const main = /** @type {HTMLElement} */ (document.querySelector("main")),
    note = /** @type {HTMLElement} */ (document.querySelector("#note")),
    words = /** @type {HTMLTextAreaElement} */ (note.querySelector("textarea")),
    worry = "it all going wrong tomorrow";
  const [line, end, black] = /** @type {any} */ (over.children);
  const ease = (/** @type {number} */ x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x));
  w.titles = (/** @type {number} */ t) => {
    // The note lies in the scene, so it moves as the camera does.
    if (!note.hidden && t < 8.59) {
      const { x, y, zoom } = w.studio.aim(t + 2);
      main.style.transform = "";
      const r = main.getBoundingClientRect();
      main.style.transformOrigin = `${innerWidth / 2 - r.left}px ${innerHeight / 2 - r.top}px`;
      main.style.transform = `translate(-50%, 0) scale(${zoom}) translate(${-x}px, ${y + 60 * (1 - ease((t - 6.3) / 0.6))}px)`;
      note.style.opacity = String(ease((t - 6.3) / 0.4));
      words.value = worry.slice(0, Math.max(0, Math.round((t - 6.7) * 22)));
    }
    // What he says, for anyone watching without sound.
    const hello = document.querySelector("#hello"),
      reply = document.querySelector("#reply");
    const said = /** @type {any} */ (hello).hidden
      ? reply?.hasAttribute("data-said") && t < 18
        ? reply.textContent
        : ""
      : t < 6.3
        ? hello?.textContent
        : "";
    line.textContent = said ?? "";
    end.style.opacity = String(ease((t - 18) / 0.8));
    black.style.opacity = String(Math.max(1 - ease(t / 0.9), ease((t - 20.9) / 0.9)));
  };
  w.titles(0);
}

export const script = {
  fps: 24,
  duration: 22,
  seed: 7,
  cues,
  setUp,
  css: `
#app > *:not(canvas, main), main > *:not(#note), #note > *:not(#scrap), nextjs-portal { opacity: 0 !important }
#note, #scrap { animation: none !important; transition: none !important }
#titles { position: fixed; inset: 0; z-index: 99; pointer-events: none; text-align: center; color: #fff6e2; font-family: var(--font-fredoka); text-shadow: 0 2px 18px #0d0a20, 0 0 3px #0d0a20 }
#titles p { position: absolute; inset: auto 0 6vh; margin: 0; font-size: 4.4vh }
#titles div { position: absolute; inset: 7vh 0 auto }
#titles b { display: block; font-size: 9vh; line-height: 1.1; color: #ffdf94 }
#titles span { font-size: 3.6vh }
#titles i { position: absolute; inset: 0; background: #07060f }`,
};
