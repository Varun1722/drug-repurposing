# Chat conversation view — Spec (Phase 3)

> One spec for the whole slice (not 5 dimension agents): it is a single column of ~8 small components. Exact values live in `docs/chat/authed/CONVERSATION-RECON.md`; this file fixes **structure, states, data model and decisions**. Branding: HOUSE, never BIOS. Visual clone, mock data, no backend.

## Decisions (agreed with the user)
- Real route `/chat/[id]`; state in a client store backed by `sessionStorage` (reload keeps finished chats; an in-flight reply is finalized on reload).
- A shared `app/chat/layout.tsx` renders the shell once (sidebar does not replay its slide-in when switching chats); `/chat` = new-chat body, `/chat/[id]` = conversation.
- Mock stream: **Fast** mode → short answer; **Deep Research / Scientific Report** → trace-deck run + long answer with headings/hr/nested list/table. Own mock text (prompt echoed), not the BIOS answers.
- Desktop + mobile (390) both in scope.
- Phases 6–7 (visual QA loop) are out of scope for this pass.

## Component map (`clone/src/components/sections/chat-app/`)
| File | Role |
|---|---|
| `ChatApp.tsx` | Shell only: provider, sidebar, `<main>` + `MobileTopBar`, `{children}` |
| `NewChat.tsx` | The previous empty-state body (heading + composer + chips + bell) |
| `ConversationView.tsx` | `TitleBar` + thread scroller + scroll-to-bottom + composer row; redirects to `/chat` when the id is unknown |
| `ConversationTitleBar.tsx` | 56px bar: rename button (title + pencil), star, copy last, share (`hidden sm:flex`) |
| `MessageThread.tsx` | `div.mx-auto.max-w-3xl.py-6 > div.flex.flex-col.gap-2` of messages + `div.h-4` spacer |
| `UserMessage.tsx` | right-aligned `bg-muted rounded-2xl` bubble |
| `AssistantMessage.tsx` | thinking blob / "Starting agent..." / trace + article + action footer |
| `TraceDeck.tsx` | live header (spinner + timer), collapsed 3-card deck, expanded step list |
| `Markdown.tsx` | tiny renderer (h2/h3/hr/p/ul(nested)/table/bold/italic/code), partial-safe for streaming |
| `conversation-store.ts` | external store (`useSyncExternalStore`), persistence, send/regenerate, mock runner |
| `mock-content.ts` | scripted answers + trace plans |
| `fonts.ts` | Source Serif 4 (`--font-source-serif`), applied on the `.chat-app` wrapper |

## Data model
```ts
Conversation { id; title; createdAt; messages: Message[]; favorite: boolean }
Message = UserMessage { id; role:"user"; text; fresh? }
        | AssistantMessage { id; role:"assistant"; kind:"fast"|"reasoning"; status:"waiting"|"streaming"|"done";
            phase:"thinking"|"starting-agent"|"working"|"answering"; verbIndex; text; trace: TraceStep[];
            traceStartedAt?; thoughtMs?; feedback?:"up"|"down"; fresh? }
TraceStep { id; label; status:"running"|"done"|"failed"; input?; output? }
```

## States / timeline (mock, compressed from the live run)
- **send**: user bubble + assistant placeholder enter with `animate-message-in`; textarea cleared; textarea/dictate/send `disabled`; send icon → stop.
- **thinking** (`phase=thinking`): `div[data-testid=thinking-blob]` mark (`animate-thinking-logo`, HOUSE mark masked, `bg-foreground size-5`) + `text-shimmer text-sm` label; label rotates every 3.4s: Thinking… / Calibrating… / Postulating… / Pipetting… / Synthesizing… / Cross-referencing… / Hypothesizing… / Sequencing… / Titrating…
- **fast**: waiting ≈ 4s → article mounts, text streams ≈ 24 chars / 30ms.
- **reasoning**: waiting ≈ 5s → "Starting agent..." (≈ 0.4s) → blob → trace (header `Thinking… {t}`, live deck of the last 3 steps, spinner) for ≈ 11s → article streams under the live deck.
- **done**: header becomes `Thought for {t} · {n} steps` with chevron (toggle expands the step list); deck is static; footer actions appear; textarea/dictate re-enabled; Regenerate only on the last assistant message.
- **scroll**: stick to bottom while streaming unless the user scrolled up; `Scroll to bottom` pill (34×34) appears when > 80px from bottom.

## Interactions
- Enter sends (Shift+Enter newline); send enabled when non-empty and idle.
- Copy response → clipboard; Thumbs up/down toggle (active = `text-foreground`); Regenerate re-runs the last assistant reply (same mode).
- Title: click → inline input (Enter saves, Esc cancels); star toggles filled; copy last response; share inert.
- Sidebar Recents: "Today" group, rows `bg-accent` when active, row menu button `opacity-0 group-hover:opacity-100` (inert); New Chat → `/chat`.
- Trace header / deck click toggles `aria-expanded`.

## Known deviations / inferred (flag in review)
- `IconLoader` and the stop glyph are drawn (not captured). Enabled Send colour (`bg-primary text-primary-foreground`) is inferred — only the disabled state was captured. Conversation Send icon is `IconArrowUp` (observed); the empty-state keeps `IconPaperPlane`.
- BIOS mark → HOUSE mark (`BiosMark`) in the thinking row and trace-card chips (CSS mask not available for the inline SVG → rendered as an inline SVG with `currentColor`).
- Answers are mock text; no citations UI (not yet observed).
- Persistence: `sessionStorage` only.

---

# Addendum — error & retry states (2026-10-01)

Source: `CONVERSATION-RECON.md` § Deep Research attempt + error / retry states, § Error block — measured.

## Behaviour
- **Error state** (`status:"error"`): the assistant message body is replaced by the error block — no trace header/deck, no article, no action bar. The user bubble stays; the composer is **re-enabled** (a failed reply is not "busy"); typing a new message appends below the failed one.
- **Copy** (verbatim): "Couldn't finish the answer." / "Retry the answer to continue this request. Completed campaign results remain available." Button: `IconArrowRotateClockwise` + "Retry answer".
- **Retry**: click → same message goes back to `status:"streaming"`, `phase:"thinking"` with a `p[aria-live=polite].mb-3.text-muted-foreground.text-sm "Reconnecting..."` above the thinking row (≈ 2.5s, verbs keep rotating) → the normal run for that message's mode plays and succeeds.
- Persisted: an errored message stays errored after reload (Retry still works); a message that was mid-stream on reload is still finalized as `done`.

## Mock trigger (decision — the source fails only when its backend does)
A prompt starting with **`/fail`** makes the *first attempt* of that reply fail; the retry always succeeds. The Fast mock reply mentions the trigger so it is discoverable. The leading `/fail` is stripped when the prompt is echoed in the answer.
- Fast: thinking ≈ 4s → error.
- Deep Research / Scientific Report: normal wait + "Starting agent..." + trace (the `search_internet` step fails, as in the live run) → error ≈ 6s into the trace.

## Data model delta
`AssistantMessage.status: "streaming" | "done" | "error"`; `attempt: number` (0 first run); `reconnecting?: boolean`. `isBusy` = last message is `streaming` (error is not busy).

## Components
- `AssistantMessage` renders `ErrorBlock` when `status==="error"`; `ErrorBlock` classes verbatim from the capture (icon `h-4 w-4 flex-shrink-0 text-destructive`, shadcn Button sm default variant).
- `retryAssistant(convId, msgId)` in the store.
- Icon: `IconExclamationCircle` (captured live, in `icons-conversation.json`).

## Out of scope
Backend-specific copy variants (e.g. rate-limit / plan errors), toast notifications, partial-result display ("Completed campaign results remain available" is copied text only), and Phase 6/7.
