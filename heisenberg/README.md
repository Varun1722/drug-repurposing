# Heisenberg web app

The Next.js app that runs the drug repurposing pipeline: PubMed and web search, protein and drug extraction, structure retrieval, the reasoning loop, docking submission, report and paper generation. The repo layout and architecture are in the [root README](../README.md).

## Commands

```bash
pnpm dev      # regenerates lib/prompts.generated.ts, then starts next dev
pnpm test     # node:test over tests/*.test.ts
pnpm build
pnpm db:generate   # after changing lib/db-schema.ts: writes a migration into drizzle/
pnpm db:migrate    # applies the migrations to the Neon database (uses DATABASE_URL_UNPOOLED)
```

Copy `.env.example` to `.env` and fill it in. `GNINA_JOB_API_URL` comes from deploying [`../services/docking/`](../services/docking/).

## Sign-in and saved runs

- **Sign-in is Clerk.** Put the development instance keys (`pk_test_`, `sk_test_`) in `.env`; they work on localhost and Vercel preview URLs. The app page sends signed-out visitors to sign-in, and every `app/api` handler starts with `requireUser()` (`lib/auth.ts`; `tests/auth.test.ts` fails if a route does not).
- **Deleting an account deletes its runs.** In the Clerk dashboard add a webhook endpoint `https://<your-domain>/api/webhooks/clerk` for the `user.deleted` event, and put its signing secret in `CLERK_WEBHOOK_SIGNING_SECRET` (`.env` and Vercel). Locally, Clerk needs a public URL to reach the app: see the `clerk-webhooks` skill (`clerk webhooks listen`) or use a tunnel.
- **Runs are saved to Neon Postgres.** Create a project on neon.com, then set `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used by migrations) in `.env` and in Vercel, and run `pnpm db:migrate` once. Without the database no run can start (the page says so): every paid step needs a run, which carries the limits. A user may start `MAX_RUNS_PER_DAY` (default 10) runs per 24 hours, and each run may make `MAX_CALLS_PER_RUN` (default 200) paid calls.
- Tables are in `lib/db-schema.ts`, the reads and writes in `lib/runs.ts`. The tests run the real migrations on PGlite, an in-process Postgres, so they need no database.

## Layout

| Path | Contents |
|---|---|
| `app/page.tsx`, `app/deck/` | The UI and the slide deck page |
| `app/api/*/route.ts` | One route per pipeline step: `review`, `structures`, `dock/submit`, `dock/status`, `analyze`, `expand`, `report`, `paper`, `chat`; and `runs` (start, list, open, delete a saved run) |
| `lib/` | Clients and shared logic: `retry.ts` (all outbound calls), `openai.ts`, `exa.ts`, `pubchem.ts`, `pdb.ts`, `dock-jobs.ts`, `dock-polling.ts`, `auth.ts`, `db.ts`, `db-schema.ts`, `runs.ts`, `prompts.ts`, `llm-schemas.ts`, `types.ts` |
| `prompts/` | Every LLM prompt as a `.prompt` file ([format](prompts/README.md)) |
| `components/` | App components; `components/ui/` is the shadcn/ui kit |
| `scripts/gen-prompts.mjs` | Bundles `prompts/` into `lib/prompts.generated.ts` (checked by a test) |
| `tests/` | Unit tests for the clients, retry layer, prompts, structured outputs and polling |
