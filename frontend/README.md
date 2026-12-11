# AuthCore web app

The React app for the AuthCore backend in [`../backend`](../backend).

## Run it

```bash
cp .env.example .env.local   # VITE_API_URL=http://localhost:8080
npm install
npm run dev                  # http://localhost:3000
```

It must run on port 3000: the backend's emails link to `FRONTEND_URL`, which is
`http://localhost:3000` in development. `strictPort` makes Vite stop instead of moving to
another port.

## Scripts

| Script                            | What it does                                  |
| --------------------------------- | --------------------------------------------- |
| `npm run dev`                     | Dev server on port 3000                       |
| `npm run build`                   | Typecheck, then build into `dist/`            |
| `npm run preview`                 | Serve the build on port 3000                  |
| `npm run lint`                    | oxlint                                        |
| `npm run format` / `format:check` | Prettier                                      |
| `npm run typecheck`               | `tsc -b`                                      |
| `npm test`                        | Vitest (`npm test -- --run` for a single run) |
| `npm run e2e`                     | Playwright                                    |

## Stack

Vite, React 19, TypeScript (strict), React Router, TanStack Query, React Hook Form with
Zod, Tailwind CSS 4 and shadcn/ui (Radix). Components in `src/components/ui` are generated
by shadcn/ui and are ours to change.
