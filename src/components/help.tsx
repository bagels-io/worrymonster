const steps = [
  {
    text: "Tap to wake him.",
    icon: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  },
  { text: "Type or say your worry.", icon: "M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4" },
  { text: "Tap “Feed him”.", icon: "M3 3l18 9-18 9 3-9zM6 12h14" },
  { text: "He eats it and replies kindly.", icon: "M12 21 4 13C-3 6 6 0 12 7c6-7 15-1 8 6Z" },
  {
    text: "We never save your words or send them to a server.",
    icon: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",
  },
];

/** The "?" button and what it explains. src/monster/main.ts opens and closes it. */
export function Help() {
  return (
    <div id="helpWrap">
      <button
        id="help"
        aria-label="How Worry Monster works"
        aria-expanded="false"
        aria-controls="about"
        aria-describedby="about"
      >
        ?
      </button>
      <div id="about" role="tooltip" hidden>
        {steps.map(({ text, icon }) => (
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
