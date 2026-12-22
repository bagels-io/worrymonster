# worrymonster

@AGENTS.md

Built on the bagels default stack (~/code/switchboard/docs/STACK.md). README.md says what is where.
Keep versions current: always the latest release of everything within its major (`npm update`,
and bump exact pins like `next`); the versions in package.json are a floor, never a target. A new
major (eslint 10, TypeScript 7, a new Node LTS) is a deliberate step taken across all sites together.

- Port for testing: 3301. Run the app on it to check your work (`npm run dev -- -p 3301`, or
  `npm run build && npm start -- -p 3301`) so it can't clash with another project; reachable at
  http://bagels-dev:3301 over the tailnet. The reaper stops a test server left running for 30+ minutes
  while you're idle. Stop what you start, by PID.
- bagels-dev is shared: check `free -m` before a build or browser test, one headless browser at a time.
- Next.js 16 differs from what you remember: read `node_modules/next/dist/docs/` before writing code.
  Cache Components is on: anything reading the database (node:sqlite is synchronous) calls
  `await connection()` first, or it gets frozen at build time.
- UI: shadcn/ui components in `src/components/ui` (add more with `npx shadcn@latest add <name>`), lucide
  icons, light and dark, phone-first. Check each screen against checklist.design.
- Data: SQLite through `src/server/db.ts`. Schema changes are new numbered files in `migrations/`; never
  edit one that has shipped. Validate input with Zod.
- Before committing: `npm run check` (lint, typecheck, unit tests); for UI changes also
  `npm run build && npm run test:e2e` and a look at phone width.
- No secrets in the repo: `.env.example` lists the variables, values go in `.env.local` (dev) or the
  site folder's `.env` (prod).
