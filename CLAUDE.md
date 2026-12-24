# worrymonster

@AGENTS.md

A monster who eats worries: one illustrated Three.js page, at https://worrymonster.bagels.io.
Built on the bagels default stack (~/code/switchboard/docs/STACK.md). docs/DEVELOPMENT.md says what is where,
and where this site differs from the stack. README.md is the public front page: keep it short and plain.
Keep versions current: always the latest release of everything within its major (`npm update`,
and bump exact pins like `next`); the versions in package.json are a floor, never a target. A new
major is a deliberate step taken across all sites together.

- Port for testing: 3301. Run the app on it to check your work (`npm run dev -- -p 3301`, or
  `npm run build && npm start -- -p 3301`); reachable at http://bagels-dev:3301 over the tailnet. Set
  `PORT=3301` for `npm run test:e2e` too, as the shell may already have another PORT. Stop what you start, by PID.
- bagels-dev is shared: check `free -m` before a build or browser test.
- Browser runs take turns across all worktrees, as the 3D scene is drawn on the CPU. Always start browsers with
  `npm run test:e2e`, `node scripts/shot.mjs` (screenshots, with clicks and typing; usage at its top) or `launch()`
  from `scripts/browser.mjs` in a script of your own. Never use a bare `chromium.launch`, or another project's
  screenshot script. Keep each run short and close the browser when done. Waiting can take minutes (20 at most, then
  it goes ahead anyway), so run them in the background or with a long command timeout.
  Tests reuse whatever already answers on `PORT`: if another worktree's server is on 3301, use another port.
- Next.js 16 differs from what you remember: read `node_modules/next/dist/docs/` before writing code.
  Cache Components is on: anything reading the database calls `await connection()` first, or it gets
  frozen at build time.
- `src/monster/main.ts` starts on import, in the browser only, and drives the markup in `src/app/page.tsx`
  by id. Change the two together, and hide React's elements instead of removing them.
- Privacy is a promise made on the page: a worry's words never leave the browser. Don't send, log or store them.
- Nothing may send a Permissions-Policy that blocks the microphone.
- Data: SQLite through `src/server/db.ts`. Schema changes are new numbered files in `migrations/`; never
  edit one that has shipped.
- Before committing: `npm run check`; for changes to the page also `npm run build && PORT=3301 npm run test:e2e`
  and a look at phone width.
