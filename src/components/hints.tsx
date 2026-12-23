const clues = [
  {
    text: "Have a poke around his room. You never know what might happen.",
    icon: "M5 3l14 8-6 2-3 6zM13 13l6 6",
  },
  {
    text: "He enjoys a tickle, especially while he’s waiting for you.",
    icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M7.5 13.5a4.5 4.5 0 0 0 9 0zM8 9h.01M16 9h.01",
  },
  {
    // Each of these is a magic word (see src/monster/magic.ts), which only works as the whole note.
    text: "Any worries about space? Disco? Dragons? Just the one word will do.",
    icon: "M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",
  },
];

/** The egg flag and its clues to the Easter eggs. src/monster/main.ts opens and closes it. */
export function Hints() {
  return (
    <div className="flagWrap">
      <button
        id="hints"
        aria-label="Clues to the Easter eggs"
        aria-expanded="false"
        aria-controls="clues"
        aria-describedby="clues"
      />
      <div id="clues" className="bubble" role="tooltip" hidden>
        <b>Psst… he&apos;s hiding a few surprises</b>
        {clues.map(({ text, icon }) => (
          <div key={text}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d={icon} />
            </svg>
            {text}
          </div>
        ))}
      </div>
    </div>
  );
}
