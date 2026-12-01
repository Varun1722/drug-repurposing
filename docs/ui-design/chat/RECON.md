# Reconnaissance — chat.bio.xyz `/chat` (logged-in app shell, clone as HOUSE)

**Scope:** the first screen after login, `https://chat.bio.xyz/chat` — the empty "new chat" state, plus every
overlay reachable from it without sending anything (search palette, notifications, composer tools menu, user menu,
collapsed sidebar, mobile drawer). The logged-out auth page has its own recon in `../RECON.md` (another session).

**This is a visual-shell clone.** webcloner lists authenticated web apps as out of scope, so nothing here
authenticates, streams, uploads or talks to a backend: every control is inert or opens its overlay, all data is mock.
Brand is **HOUSE, not BIOS** (same rule as the homepage, blog and auth page).

Access: the user signed in themselves in the in-app Browser pane; everything below was read from that live tab
(DOM + computed-style walks, stylesheet rules, React `onClick` *source* read without invoking). No session or
cookie was saved anywhere, no prompt was sent, nothing was submitted. The stock `extract.py` / `extract-styles.mjs` /
`screenshot.mjs` could not be used (they launch their own logged-out Chromium), and the page's CSP blocks
`connect-src http://localhost`, so results were pulled through the tool output instead.

## Artifacts

| Artifact | Path |
|---|---|
| Design tokens (brand, bios-dark/light, shadcn light+dark, status, fonts, motion) | `qa/tokens.json` |
| Interaction sweep (routes, states, overlays, responsive geometry, keyframes, gaps) | `qa/interaction-sweep.json` |
| Icons — 16 nav/composer/menu glyphs, inner `<g>` markup, hash-verified against the live DOM | `qa/icons.json`, `qa/icons-menus.json` |
| Screenshots (800px pane captures — see "Screenshot limits") | `screenshots/*.jpg` |

**Privacy:** the screenshots and mock-data notes contain the real account's username/balance. They stay in `docs/`;
the clone must use placeholders ("Jane Doe", "Free Trial Plan", "$20.00 USD").

## Tech stack

- **Framework:** Next.js **16.1.1** App Router (same major as `clone/`). Third parties: PostHog (proxied at `/ingest`), Intercom
  launcher (bottom-right, 48px, `rgb(0,113,178)`), sonner toaster (`aria-label="Notifications alt+T"`), Privy auth (not visible here). **None cloned.**
- **CSS:** Tailwind **v4** + shadcn/ui on Radix (dropdown-menu, popover, sheet/dialog, avatar, progress). The DOM carries
  the Tailwind class strings verbatim, so the classes in this doc are the source of truth — copy them.
  Custom utilities to recreate: `animate-*` (below), `mask-[url()]`/`mask-center`/`mask-contain` (Tailwind v4 built-ins), `field-sizing-content`.
- **Theme:** `<html class="… dark">`, `localStorage.theme="dark"`; `:root` = light, `.dark` overrides. Verified both themes
  apply to this page (light: white shell, `#18181b` text, `#e4e4e7` dividers). Toggle UI not found on this screen.
- **Icons:** Central Icons *round-outlined-radius-2-stroke-1.5*, rendered as `<svg><mask id="round-outlined-…-IconName">…<rect fill=currentColor mask=url(#…)></svg>` — captured, see `qa/icons*.json`.
- **Fonts:** Geist (variable, body), **twkEverett** 400 (h1; commercial `.otf`, not cloneable), Red Hat Mono (declared, unused on this screen), Source Serif 4 (declared, unused).
- **Animation:** CSS keyframes only (no gsap/lenis/framer). Reduced-motion block resets them.
- **Persistence:** `localStorage.bioagent-sidebar = {state:{isCollapsed:false}}` (zustand persist) — sidebar collapse survives reload.
- **No document scroll:** `h-screen overflow-hidden`; only the content column and sidebar middle area scroll.

## Page structure (1440×900, dark)

```
body.antialiased                                   bg #000, text #fafafa
└─ div.flex.h-screen.overflow-hidden.bg-background                     [0,0,1440,900]
   ├─ div.hidden.shrink-0.md:block.md:border-border.md:border-r        [0,0,361,900]  (1px #333 right border)
   │  └─ aside.flex.h-full.flex-col.bg-background.text-sidebar-foreground.transition-all.duration-300.ease-in-out.animate-sidebar-slide-in.w-[360px]
   │     ├─ header  div.flex.shrink-0.items-center.transition-all.duration-300.h-[52px].justify-between.px-3
   │     │    ├─ button.cursor-pointer.transition-opacity.hover:opacity-80 > span[role=img aria-label=BIOS]
   │     │    │     .mask-[url(/bios-wordmark.svg)].mask-center.mask-no-repeat.mask-contain.inline-block.aspect-[469/100].bg-foreground.h-4.animate-fade-in   [12,14,75,24]  → click: router.push("/chat")
   │     │    └─ div.flex.items-center.gap-0.5 > 2× icon button (Search, Collapse)  h-7 w-7 rounded-full text-muted-foreground hover:bg-accent hover:text-foreground  (IconMagnifyingGlass, IconSidebarSimpleLeftWide, 16px)
   │     ├─ nav     div.overflow-hidden.transition-all.duration-300.px-3.pb-6 > div.flex.animate-nav-stagger.flex-col.gap-1
   │     │    5× button.inline-flex.items-center.whitespace-nowrap … h-auto w-full justify-start gap-2 rounded-lg px-2 py-1.5 font-normal text-sm text-muted-foreground shadow-none hover:bg-accent hover:text-foreground   (336×32, rounded 10px)
   │     │      New Chat(IconPlusMedium) · Shared Research(IconShareOs) · Studies(IconLab) · Binder runs(IconTargetArrow) · Specimens(IconFileText)   icon h-4 w-4 flex-shrink-0, label span
   │     ├─ scroller div.flex-1.overflow-y-auto.overflow-x-hidden.transition-all.duration-300.px-3.py-2       [0,252,360,560]
   │     │    ├─ Projects  div.mb-4 > (div.mb-2.flex.items-center.justify-between > span.font-normal.text-muted-foreground.text-sm "Projects" + button.cursor-pointer.rounded-md.p-1.text-muted-foreground.hover:bg-accent.hover:text-foreground (IconPlusMedium 16px)) + p.px-2.py-1.text-muted-foreground.text-xs "No projects yet"
   │     │    └─ Recents   div > (div.mb-2.flex.items-center.justify-between > span "Recents") + div.flex.flex-col.items-center.justify-center.px-4.py-8.text-center > IconBubble2 (mb-2 h-8 w-8 text-muted-foreground) + p.text-muted-foreground.text-sm "No research yet" + p.mt-1.text-muted-foreground.text-xs "Start a new research to begin"
   │     └─ footer  div.transition-all.duration-300.px-3.py-5 > button[data-slot=dropdown-menu-trigger].inline-flex.items-center.whitespace-nowrap.rounded-md.text-sm.font-medium … h-auto w-full justify-start gap-2 px-2 py-1.5 hover:bg-muted/50      [12,832,336,48]
   │          ├─ Avatar  span.relative.flex.size-8.shrink-0.overflow-hidden.rounded-full.h-8.w-8 > span.flex.size-full.items-center.justify-center.rounded-full.bg-primary.font-medium.text-primary-foreground.text-sm "F"
   │          └─ div.min-w-0.flex-1.text-left > p.truncate.font-medium.text-sm (username) + p.text-muted-foreground.text-xs "Free Trial Plan"
   ├─ main.flex.min-w-0.flex-1.flex-col.overflow-hidden.bg-background                               [361,0,1079,900]
   │  ├─ (mobile only) div.flex.h-14.items-center.border-border.border-b.bg-sidebar.px-4.md:hidden  → hamburger (IconBarsThree 20px, h-9 w-9 mr-3) + wordmark
   │  └─ div.relative.flex.min-h-0.flex-1.flex-col
   │     ├─ header.absolute.inset-x-0.top-0.z-10.flex.items-center.justify-end.px-4.py-4.sm:px-6          [361,0,1079,68]
   │     │    └─ button[aria-haspopup=dialog] (bell)  h-8 w-8 sm:h-9 sm:w-9 rounded-md hover:bg-accent … > IconBell h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground   [1380,16,36,36]
   │     └─ div.flex.flex-1.flex-col.items-center.overflow-y-auto.px-4.py-8.sm:px-6.sm:py-12.justify-center
   │          └─ div.flex.w-full.flex-col.items-center                                                    [385,343,1031,214]
   │               ├─ h1.mb-6.text-center.font-normal.text-foreground/80.text-lg.tracking-tight.sm:mb-8.sm:text-2xl   "Which target are we looking at?"   24/32, ls -0.6px, twkEverett
   │               └─ div.w-full.max-w-3xl (768) > div.flex.flex-col
   │                    ├─ composer  div.relative.rounded-3xl.border.border-border/60.bg-card.transition-all.duration-200.focus-within:border-border.focus-within:shadow-sm    [516.5,407,768,54]
   │                    │    (2 hidden file inputs: multiple; accept=".pdf,.csv,.xlsx,.xls,.txt,.json,.md,.png,.jpg,.jpeg,.webp"; second with webkitdirectory) + empty div (attachments slot, h=0)
   │                    │    div.flex.flex-wrap.items-end.gap-1.p-1.5
   │                    │      ├─ div.flex.shrink-0.items-center.gap-1 > two '+' buttons "Open tools menu": desktop dropdown trigger `hidden … md:flex h-10 w-10 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.94]` and mobile dialog trigger `flex … md:hidden` (IconPlusMedium 20px)
   │                    │      ├─ div.min-w-0.flex-1.px-1.py-2 > textarea.field-sizing-content.block.max-h-48.min-h-6.w-full.resize-none.bg-transparent.text-[15px].text-foreground.leading-6.outline-none.placeholder:truncate.placeholder:text-muted-foreground/50  rows=1 enterkeyhint=send placeholder="Ask anything about biology or research..."
   │                    │      └─ div.ml-auto.flex.shrink-0.items-center.gap-1 > mic button (aria-label "Dictate message", h-10 w-10 rounded-full …) + send button (aria-label "Send message", disabled: cursor-not-allowed bg-muted text-muted-foreground)
   │                    └─ div[data-slot=composer-footer].flex.flex-col.items-center.min-h-32.sm:min-h-24   (reserves 96px)
   │                         └─ div.mt-4.flex.animate-fade-in.flex-wrap.items-center.justify-center.gap-2.px-2   [603.9,477,593.3,30]
   │                              4× chip button.flex.cursor-pointer.items-center.gap-1.5.rounded-full.border.px-3.py-1.5.font-medium.text-xs.transition-colors.border-border/50.bg-card/50.text-muted-foreground.hover:border-border.hover:text-foreground   + icon h-3.5 w-3.5 shrink-0
   │                              Segment Anything(IconFocusSquare) · Track Video(IconVideo) · Target Analysis(IconTargetArrow) · Molecular Dynamics(IconGalaxy)
   ├─ body > div.fixed.right-4.bottom-4.z-40.max-w-[calc(100vw-2rem)]   (empty 0×0 slot — toast/feedback anchor)
   ├─ body > section[aria-label="Notifications alt+T"]                  (sonner)
   └─ Intercom iframe + launcher (third party)
```

Computed highlights (px): sidebar 360 (+1 border), header 52, nav item 32 (gap 4), footer 88, h1 24/32, composer 54 tall (radius 24),
circle buttons 40, chips 30 tall (radius pill), text-[15px] textarea, sidebar radius of nav items `rounded-lg` = 10px (`--radius` .625rem).
Full geometry and computed colours: `qa/interaction-sweep.json`, `qa/tokens.json`.

## Key behaviors (the 5 that could break the clone)

1. **Sidebar collapse 360 ↔ 76px** with a 300ms width transition, persisted; in the rail the brand mark doubles as the expand button (icon swaps on hover), nav becomes 40px round icon buttons, "Recents" collapses to a clock button that opens a right-side "Recent research" popover.
2. **Search is a ⌘K command palette** (centered, `top-[10%]`, `max-w-2xl`, `rounded-2xl`, `bg-black/50` overlay, "New chat" row preselected, keyboard hint footer) — not an inline field.
3. **Composer tool state:** clicking a chip (or a menu item) selects a tool (does *not* send): a removable pill slides in (`chip-in`), the chip gets `border-bios-blue/70 bg-card text-foreground`, the placeholder switches per tool, Backspace on an empty box clears it, the `+` rotates 45° and turns green while its menu is open.
4. **Tools menu:** Add files · Mode (Fast ✓ / Deep Research / Scientific Report) · Biomedical databases ▸ (9 "Search …" items) · Drug discovery tools (4 tools).
5. **Responsive:** sidebar is 360px from 768 up (so at 768 the main column is only 407px and the placeholder truncates); below 768 it becomes a 280px left Sheet behind a 56px top bar with a hamburger; chips wrap to 2 rows ≤ ~768.

## Interaction-model decisions (MUST be settled before Phase 2/3)

- [x] Theme: **dark default**, both themes via tokens; tokens must be **scoped to the chat route/wrapper**, not `:root` (the existing clone `globals.css` is permanently dark on `:root`; homepage/blog must not repaint). Carried over from the auth-page recon.
- [x] Search: click-driven palette (state-search-modal). · Sidebar: click-driven, persisted.
- [x] **Route:** the shell lives at **`/chat`** (same path as the source; user's final call — an earlier `/app` choice was reversed). The login clone moved to **`/login`** (see Phase log).
- [ ] **Sidebar destinations** (`/shared-chats`, `/research-center`, `/binder-runs`, `/papers`): inert links, or stub pages? (none were opened.)
- [ ] **Conversation view** (messages, streaming "thinking" state, trace deck, report viewer): *not observed* — the account is empty. 30+ keyframes for those states exist in the CSS (list in `interaction-sweep.json`) but can't be specced without seeing the DOM.

## Content (verbatim)

- Wordmark `BIOS` → **HOUSE** (mask SVG `/bios-wordmark.svg` is brand art, not copied). Brand mark `/bios-mark.svg` (rail) → HOUSE mark.
- h1: `Which target are we looking at?` · placeholder: `Ask anything about biology or research...` (three dots, ASCII)
- Nav: `New Chat`, `Shared Research`, `Studies`, `Binder runs`, `Specimens` · `Projects` / `No projects yet` · `Recents` / `No research yet` / `Start a new research to begin`
- User block: username (mock), `Free Trial Plan`; menu: `$20.00 USD` `available`, `Add Funds`, `Upgrade`, `Usage`, `Activity`, `Settings`, `Invite & Earn`, `Community`, `Sign out`
- Chips/tools: `Segment Anything`, `Track Video`, `Target Analysis`, `Molecular Dynamics`; per-tool placeholders in `interaction-sweep.json`
- Search: `Search chats...`, `New chat`, `No conversations yet`, `↑↓ navigate · ↵ open · ⌘K toggle · ESC close`
- Notifications: `Notifications`, `No notifications` · Recent popover: `Recent research`, `No research yet`
- Tools menu labels and the 9 database items: see `interaction-sweep.json` → `states.tools menu`

## Assets (Phase 2 needs the user's OK before anything is downloaded)

| Asset | Plan |
|---|---|
| `bios-wordmark.svg`, `bios-mark.svg` | **Not copied** (brand). Replace with HOUSE wordmark/mark — reuse the homepage `Nav` logo component. |
| Central Icons (16 + 2) | Already extracted (MIT? **unverified** — Central Icons is a commercial/freemium pack; confirm licence before shipping beyond this private experiment) → `icons.tsx` via a small `<CentralIcon name>` helper. |
| Geist, Red Hat Mono | `next/font/google` (free). |
| twkEverett (h1) | Commercial — not cloned. `clone/` already substitutes **Space Grotesk** (`--font-space-grotesk` → `--font-display`/`--font-heading`); reuse it, weight 400, `tracking-tight`. |
| Intercom / PostHog / sonner | Not cloned (sonner optional). |
| Molecule background | **Nothing in this screen** (see below). |

## Deviations that are intentional

BIOS → HOUSE everywhere; third-party widgets (Intercom, PostHog) omitted; send/mic/upload/sign-out/etc. inert; mock user/balance;
nav destinations stubbed; twkEverett substituted.

## Screenshot limits

The Browser pane's screenshots are capped at the pane size (800px wide), so these are reference captures, not pixel-diff
baselines. For Phase 6, render the **original and the clone in the same pane at the same emulated viewport** and compare
like-for-like (or have the user sign in once inside a Playwright window for full-res originals). In the 390px capture two
mask icons show as grey squares — a pane rendering artifact; the DOM matches desktop.

## Page-level notes / pitfalls

- The empty `div.fixed.right-4.bottom-4.z-40` and the `next-route-announcer` are framework/3rd-party anchors — skip.
- Entrance animations (`sidebar-slide-in` .5s, `logo-spin-in` 1.1s on the mark, `nav-stagger` .12→.42s, `fade-in` on the wordmark and chips) replay on each full load; under reduced motion they're disabled.
- `transition-all` on the aside/header/footer blocks means colours/width animate on theme toggle and collapse (measure after ~400ms).
- The sidebar is always mounted 360px wide even inside the 280px mobile Sheet (clipped) — a live-site quirk; replicate or fix, log it as a deviation.

## Phase 2 prerequisites — what `clone/` already has (audited, spot-checked)

- **Stack matches:** Next 16.3.6, React 19.2.8, Tailwind **v4** (CSS-first, no tailwind.config), `shadcn` ^4 + unified `radix-ui` ^1.6, `lucide-react`, `tw-animate-css`, `ngl` ^2.5. `components.json` exists (style `radix-nova`, neutral, cssVariables). `src/components/ui/` has only `button.tsx`; `cn` is re-exported from the `cn` package in `src/lib/utils.ts`. `clone/AGENTS.md` says to read `node_modules/next/dist/docs/` before writing Next code.
- **Theme collision (the big one):** `globals.css` defines the full shadcn token set on `:root`, **permanently dark** (`--background` #050608, `--foreground` #c9d4e4, `--border` #c9d4e41f, `color-scheme: dark`), with no `.dark` block and no `@custom-variant dark`. The live chat app is `--background` **#000**, `--foreground` #fafafa, `--border` **#333** (dark) and has a light theme. Chat tokens therefore go in a **scoped wrapper** (e.g. `.chat-app` + `.chat-app.light`), plus a scoped `@custom-variant`, never on `:root`. Homepage + blog must not repaint.
- Also in `globals.css`: `--radius-sm…xl` remapped to `--bios-radius-*` (live chat uses `--radius` .625rem; nav items are `rounded-lg` = 10px — check the scoped wrapper sets `--radius`), custom breakpoints `phone:` 390 / `tablet:` 800, `animate-fade-in` already exists (same name, check the keyframe matches: live = 0.5s ease-out, translateY 8px), and shadcn's `* { border-border }` base rule is deliberately off — chat classes need explicit `border-border`.
- **Fonts already loaded** in `layout.tsx`: Geist (`--font-geist-sans`), Red Hat Mono, Space Grotesk (twkEverett stand-in), Fraunces (HOUSE wordmark only). No new font work needed.
- **Brand:** `BiosWordmark` (HOUSE, SVG `<text>` Fraunces 600, `currentColor`, `h-4`) and `BiosMark`/`BiosMarkAnimated` live in `src/components/icons.tsx` — reuse instead of the live `mask-[url(/bios-wordmark.svg)]` spans.
- **Routes:** only `/` and `/blog` exist; **`src/app/chat` does not exist yet** (the auth-page session has only put `public/chat/2FHA.pdb` in place). No tests in `clone/`; Playwright/pixelmatch/pngjs are in the root `package.json`.
- **NGL** loads via `await import("ngl")` in an effect (`HeroMolecule.tsx`, file `/hero/1HSG.pdb`) — reusable if a molecule is wanted here.

## Complexity assessment

- Sections: 2 regions (sidebar, main) + 6 overlays (search palette, bell popover, tools menu + submenu, user menu, collapsed rail + recent popover, mobile sheet).
- Complex behaviour: sidebar collapse, tool-pill composer, dropdown/popover positioning (Radix/shadcn — cheapest path is to use the same primitives).
- Animation library: none. Estimated build: 4–6 h (shell 1 h, overlays 2 h, composer 1 h, QA 1–2 h).

## Open questions for the user (asked at the end of Phase 1)

1. **Route** for the clone (login page session planned `/chat`).
2. **Molecule:** the orb/"B/OS" art lives on the *login* page, where the other session already chose PDB 2FHA. The post-login shell has no hero. Want a molecule somewhere here (e.g. behind the empty-state h1, or as the loading/"thinking" visual), or skip?
3. **Conversation view** — capture (open an existing chat, or allow one throw-away prompt) or leave out?
4. **Other pages** linked from the sidebar — stubs or skip?
5. **twkEverett** substitute and **Central Icons** licence comfort.

---

# Phase log

## Phase 1 — Reconnaissance · done 2026-10-01

Everything above. User answers afterwards: route `/app`; no molecule in this shell; conversation view wanted (still uncaptured — needs an existing chat or an explicit OK for one throw-away prompt); the four other sidebar pages stay inert.

## Phase 2 — Foundation · done 2026-10-01

Built under `clone/src/components/sections/chat-app/` + `clone/src/app/app/page.tsx`, following the `/chat` auth page's conventions (unit-local CSS + icons, wrapper-scoped tokens). **No shared file was edited** — `globals.css`, `layout.tsx` and `components/icons.tsx` are untouched, so the homepage, blog and auth page are unaffected.

| Piece | File | Notes |
|---|---|---|
| Scoped tokens | `chat-app.css` | `.chat-app` = light, `.chat-app.dark` = dark (shell renders `chat-app dark`). Stock shadcn greys (#000 / #333 …) incl. `--sidebar*`; `dark:` works through the existing `@custom-variant dark (&:is(.dark *))`. `--primary`/`--ring` inherit from `:root` (identical). |
| Radii | `chat-app.css` | `rounded-2xl` → 16px and `rounded-3xl` → 24px inside the scope (globals remap them to 14.4 / 17.6px); sm/md/lg/xl already match. |
| Keyframes | `chat-app.css` | `chat-fade-in` (.5s, 8px rise, forwards), `chat-pop-in`, `chat-chip-in`, `chat-message-in`, `chat-nav-item-in`, `chat-float`; `animate-fade-in/pop-in/chip-in/message-in/float/menu/nav-stagger` re-pointed inside `.chat-app` only (homepage `animate-fade-in` is 0.4s opacity-only). `sidebar-slide-in`, `logo-spin-in`, `panel-slide-in` already exist globally (auth-page session; definitions match the source). Reduced motion disables all. |
| Icons | `central-icons.ts` (generated), `icons.tsx` | 35 Central Icons as `<path>/<circle>` data; `<CentralIcon name="IconBell" className="h-4 w-4" />` paints in `currentColor` — no mask ids (the source's duplicate-id masks are what produced the grey squares at 390px). Regenerate with `node docs/chat/authed/qa/gen-icons.mjs`. |
| Content | `content.ts` | All verbatim strings (nav, tools, per-tool placeholders, menus, 9 databases, search, notifications) + placeholder user `Jane Doe` / `$20.00 USD`. |
| Route | `src/app/app/page.tsx` → `ChatApp.tsx` | **Phase 2 placeholder** (token swatches, radius samples, icon grid, chips, nav) — replaced in Phase 4/5. |

Fonts needed no work: Geist, Red Hat Mono, Space Grotesk (twkEverett stand-in, already `--font-display`, applied to `h1`) and Fraunces (HOUSE wordmark) are already loaded in `layout.tsx`. No assets were downloaded (icons are inline; the wordmarks/marks are HOUSE, reused from `components/icons.tsx` in Phase 4).

**Verified** on `http://localhost:3000/app` (dev server in the user's Terminal tab): wrapper `chat-app dark`, wrapper bg `rgb(0,0,0)`, aside bg `#000` / right border `rgb(51,51,51)` / width 360, h1 24px/32px, letter-spacing −0.6px, colour `oklab(0.985 … / .8)` (all equal to live), nav item 32px tall, radius 10px, colour `rgb(161,161,170)`; swatches: muted `#141414`, accent `#1f1f1f`, secondary `#262626`, primary `#8edc87`; `rounded-2xl` 16px, `rounded-3xl` 24px; 35 icons / 70 path elements rendered; `chat-fade-in` 0.5s and `chat-chip-in` applied; `:root` unchanged (`--background #050608`, `--border #c9d4e41f`) — no token leak; 0 console errors. `tsc --noEmit` clean, eslint clean on the new files, **`npm run build` passes** (`/app` prerendered).

Known, intentional: `body` outside the wrapper keeps the clone's `#050608` (the wrapper fills the viewport, so it only shows on overscroll); the placeholder page's typography (Space Grotesk h1) differs from the live twkEverett.

## Follow-up after Phase 2 (user feedback: "UI doesn't match" + "change /app to /chat") · done 2026-10-01

- **Route:** the shell now serves at **`/chat`**; `/app` is gone (404). Because `/chat` was the login-page session's route, `clone/src/app/chat/` (auth page) was **moved to `clone/src/app/login/`** — directory rename plus its JSDoc only; its components in `components/sections/chat-auth/` are untouched. Nothing in the code linked to `/chat` (only comments and docs still say "`/chat` auth page" — `docs/chat/RECON.md`, `docs/specs/chat-auth.spec.md`, `chat-auth.css`/`ThemeToggle.tsx` comments, the `globals.css` comment). To undo: `mv clone/src/app/chat clone/src/app/app && mv clone/src/app/login clone/src/app/chat`.
- **UI:** replaced the Phase 2 placeholder with the real **empty-state shell** — `Sidebar.tsx` (expanded 360px: header, nav, Projects, Recents, user block), `Composer.tsx` (composer box, tool chips + selectable tool pill, per-tool placeholders, Backspace-clears, send disabled), `ChatApp.tsx` (shell, bell, h1, mobile top bar). Class strings are verbatim from the source DOM.
- **Verified numerically against the live page** (same viewport, animations off): 1440×900 — 32 of 33 regions within 0.6px (only the h1 width differs, 348.7 vs 350.7px: Space Grotesk stands in for twkEverett); 768×1024 — 8 of 9 (same h1 only), chips wrap to the same two rows; 390×844 — sidebar hidden, 56px top bar, composer, chips, bell all match, `+` shows the mobile variant, no horizontal scroll. Chip selection behaviour matches the live computed styles (active border `oklab(0.69 -0.07 -0.09 / .7)`, pill, placeholder swap). Screenshot: `screenshots-clone/chat-1440.jpg`. `tsc`, eslint and `npm run build` pass (`/chat`, `/login` prerendered).
- **Not built yet** (buttons are inert): search palette, notifications popover, composer "+" tools menu + database submenu, user menu, sidebar collapse (76px rail), mobile drawer, conversation view. Enabled-send style was never captured. Intentional deviations: HOUSE wordmark (84×16 vs the source's 75×16 BIOS), `Jane Doe`, Intercom omitted, Space Grotesk h1.

## Overlays: search palette, notifications, tools menu, user menu · done 2026-10-01

New files in `clone/src/components/sections/chat-app/`: `ChatShellProvider.tsx` (owns the `.chat-app.dark` wrapper, the Radix portal container and ⌘K / Ctrl+K), `SearchPalette.tsx`, `NotificationsPopover.tsx`, `ToolsMenu.tsx`, `UserMenu.tsx`, `menu-styles.ts` (verbatim shadcn menu classes). `Sidebar.tsx` is now a client component (search button → palette, footer → user menu); `Composer.tsx` uses `ToolsMenu` for the desktop "+"; `ChatApp.tsx` uses the provider and the bell popover. Radix `DropdownMenu` / `Popover` come from the already-installed `radix-ui` package; **portals render into the `.chat-app` wrapper** (not `document.body`) so they inherit the scoped tokens and the `dark:` ancestor.

| Overlay | Trigger | Verified vs live at 1440×900 |
|---|---|---|
| Search palette | sidebar magnifier, ⌘K / Ctrl+K (toggle), Esc / overlay / × / Enter close | panel `[384,90,672,292]` = live exactly; overlay `oklab(0 0 0 / .5)`; input focused; reopens with an empty query |
| Notifications | bell, Radix Popover `side=bottom align=end sideOffset=8` | `[1096,60,320,169]` = live exactly |
| Composer tools menu | desktop "+" (turns into a green ×), Radix DropdownMenu `side=top align=start sideOffset=12` | menu `[523.5,30,288,372]` = live exactly; submenu 256×298 opening right; all 9 + 9 items and both group labels |
| User menu | sidebar footer, Radix DropdownMenu `side=top align=start sideOffset=8` | menu `[12,369,288,455]` = live exactly; balance card, progress, Add Funds / Upgrade, items 40px tall |

Behaviour that was **inferred, not exercised on the live account**: picking a Mode moves the checkmark (works), picking a tool row in the menu selects that tool in the composer like its chip (works), menu rows close the menu. Everything else (Add files, database searches, Add Funds, Upgrade, Usage / Activity / Settings, Invite, Community, Sign out) is inert — no backend, and Sign out does nothing. The search "New chat" row only closes the palette (the shell already is a new chat).

Still **not built**: sidebar collapse (76px rail + "Recent research" popover), the mobile drawer and the mobile "+" dialog, the conversation view. `tsc`, eslint and `npm run build` pass. A 2px heading-width difference remains (Space Grotesk vs twkEverett).

## Sidebar collapse + mobile drawer · done 2026-10-01

Extra live captures first (collapsed rail DOM with icon classes, rail user-menu / Recent-research anchors, drawer header + behaviour at 390px); the sidebar state on the live account was restored afterwards (`bioagent-sidebar` = `{"state":{"isCollapsed":false},"version":0}`).

New / changed in `clone/src/components/sections/chat-app/`: `sidebar-store.ts` (persisted collapse flag via `useSyncExternalStore`, key `house-sidebar`, same `{state:{isCollapsed},version:0}` shape — server/hydration render expanded, then the stored value applies), `SidebarRail.tsx` (76px rail), `Sidebar.tsx` (one `<aside>` that switches `w-[360px]` ⇄ `w-[76px]` so the 300ms width transition animates; `variant="drawer"` for the Sheet), `UserMenu.tsx` (`compact` avatar trigger), `MobileTopBar.tsx` (hamburger + wordmark, owns drawer state), `MobileDrawer.tsx` (Radix Dialog = shadcn Sheet).

| Piece | Verified vs live |
|---|---|
| Rail geometry (1440×900) | all 9 regions exact: mark `[18,12,40,40]`, nav buttons `x=18, y=64/108/152/196/240/284` 40×40, clock `[18,348,40,40]`, avatar `[20,848,36,36]`; wrapper 77px (76+border), main starts at x=77 |
| Rail "Recent research" popover | `[66,348,288,127]` exact (side right, align start, 8px) |
| Rail user menu | `[20,385,288,455]` (side top, align start, 8px above the avatar) |
| Collapse / expand | header button collapses; the brand mark (swaps to the "show sidebar" icon on hover) expands; persists across reload; expanded geometry returns to `aside [0,0,360,900]`, main `[361,0,1079,900]` |
| Rail Search | opens the ⌘K palette |
| Drawer (390×844, production build) | panel `[0,0,280,844]` with the 360px sidebar overflowing it — both exact; overlay `oklab(0 0 0 / .5)`; hamburger `[16,9.5,36,36]`; header Search + × (`IconCrossMedium`, 28px) |
| Drawer behaviour | × / overlay / Esc / nav item close it; the user menu opens inside it (`[12,313,288,455]`, Esc closes only the menu); Search opens the palette at `[16,84.4,358,292]` |

Deliberate differences: in the source Search leaves the drawer open behind the palette; here the drawer closes first (Radix's modal focus trap would otherwise block typing in the palette). The rail buttons carry `aria-label`s (the source has none; no tooltips appeared on the live rail). Studies keeps the source's larger `h-5 w-5` icon. The drawer gets a visually hidden title/description for Radix a11y.

**Dev-server note:** the dev server's Tailwind output went stale for the newly added `MobileDrawer.tsx` (`w-[280px]` / `sm:max-w-sm` not emitted, so the panel measured 360px at :3000). `npm run build` emits them and the production check is exact; restarting `npm run dev` also fixes it. Visually identical either way (the sidebar fills 360px).

Still **not built**: the mobile composer "+" dialog and the conversation view. `tsc`, eslint and `npm run build` pass.

## Mobile composer "+" sheet · done 2026-10-01

Captured live at 390×844 (both views; the one switch I flipped was turned back off and the sheet closed). New: `MobileToolsSheet.tsx` (Radix Dialog + Switch; full-height bottom sheet `h-[100dvh]`, 500ms in / 300ms out), 3 icons (`IconToolbox`, `IconGlobe`, `IconChevronBottom` → `qa/icons-menus.json`, 38 icons total), `mobileTools` strings in `content.ts`, scoped `--success` + a `[data-slot=switch][data-state=checked]` rule in `chat-app.css` (the clone's theme has no `bg-success`). `Composer` now owns the Mode state shared by the desktop menu and the sheet.

- **View 1:** title "Tools" + × (`Close tools`), panel `rounded-[28px]` with Fast ✓ / Deep Research / Scientific Report, divider, Add files or photos, a highlighted **Tools** row (chevron pill → view 2), Web search.
- **View 2:** filter field, collapsible "Biomedical databases" (chevron −90° when collapsed, 9 switches), "Drug discovery tools" with 4 switches (checked = `--success`). × closes the whole sheet; reopening starts on view 1.
- **Verified in the production build at 390×844:** the "+" `[23,392,40,40]`, sheet `[0,0,390,844]`, panel `[12,581,366,251]`, title, ×, and all 6 rows — 10/10 exactly equal to live; mode pick, drill-in, group expand (9 items), filter, switch → composer pill, close/reopen all work; 0 console errors.
- **Inferred:** the composer holds one tool, so switching a tool on selects it (the source allows several on); database switches, Web search and Add files are local/inert; the filter matches labels case-insensitively.

Still not built: the conversation view.

## Conversation view · done 2026-10-01 (phases 1–5; QA/visual loop intentionally skipped)

Recon: `CONVERSATION-RECON.md` (settled state, fast-mode stream, 95s reasoning run with trace deck, keyframes, table borders, title bar, 1440 + 390 rects). Spec: `docs/specs/chat-conversation.spec.md`. Icons: `qa/icons-conversation.json` → 49 icons total (`IconLoader` and `IconStop` are drawn, not captured).

Built (all in `clone/src/components/sections/chat-app/` unless noted): `ChatApp` is now a shell that takes `children`; `app/chat/layout.tsx` renders it once; `/chat` → `NewChat`, `/chat/[id]` → `ConversationView` (`ConversationTitleBar`, `MessageThread` with user bubble / assistant message / action bar / thinking row, `TraceDeck`, `Markdown`), `conversation-store.ts` (useSyncExternalStore + sessionStorage + timer-driven mock runner), `mock-content.ts`, `fonts.ts` (Source Serif 4), conversation keyframes in `chat-app.css`. `Composer` is controlled and sends (Enter), disables while a reply streams, stop glyph, `variant="conversation"` = p-2 + 36px controls; `Sidebar` Recents "Today" list + New Chat navigation.

Verified (dev server, then `tsc` + eslint + `npm run build` clean; 0 console errors):
- Fast and Deep Research flows end to end: Thinking… → Calibrating… → article streams → action bar; reasoning: Starting agent… → trace with live timer and 3-card deck (failed badge) → article with headings/nested list/table → "Thought for Ns · 5 steps".
- Reload restores the chat from sessionStorage; unknown id redirects to /chat.
- Rects equal to the live capture — 1440: title bar `[361,0,1079,56]`, star/copy/share `[1320|1356|1392,12,32,32]`, scroller `[361,56,1079,754]`, column x=516.5 w=768, composer `[516.5,826,768,58]`, Recents row `[12,384,336,36]`; 390: hamburger bar, title bar `[0,56,390,56]`, rename `[8,70,240,28]`, star/copy `[306|342,68,32,32]`, share hidden, scroller `[0,112,390,642]`, composer `[16,770,358,58]` (outer `[0,754,390,90]`), user bubble 304.3 wide, no horizontal overflow.

Inferred / deviations: enabled Send colour (`bg-primary text-primary-foreground`); title-rename editor is a plain input; row menu on Recents is inert; mock answers are our own text (no citations UI — not yet observed); BIOS mark → HOUSE mark in the thinking row and trace chips; trace header counts up until the reply ends (as the source), deck animations replay by re-keying cards.

Bug found and fixed during verification: `Markdown` looped forever on a streaming table whose separator row hadn't arrived (froze the tab) — the paragraph branch now always consumes its first line, and a header-only trailing table row is held back while streaming.

Still not captured: citations/sources UI, deep research and scientific-report mode UIs beyond the trace deck; Phase 6/7 not run for this slice.

## Conversation error & retry states · done 2026-10-01 (phases 1–5; QA/visual loop skipped)

Recon: `CONVERSATION-RECON.md` § Deep Research attempt + error / retry states, § Error block — measured. Spec: addendum in `docs/specs/chat-conversation.spec.md`. Icon: `IconExclamationCircle` captured live (`qa/icons-conversation.json`, 50 icons total).

Built: `AssistantMessage.status: "error"` + `attempt` + `reconnecting` in `conversation-store.ts`; `retryAssistant()`; `ErrorBlock` (verbatim classes, shadcn Button `sm`) and the "Reconnecting..." line in `MessageThread.tsx`; copy in `content.ts` (`answerError`); `isBusy` now means "streaming" so a failed reply leaves the composer usable. **Mock trigger: start a prompt with `/fail`** — the first attempt fails (Fast: after ~4s of thinking; Deep Research / Scientific Report: after the trace, with `search_internet` failing, ~12.6s), Retry always succeeds. The Fast mock reply mentions the trigger.

Verified in the dev server (0 console errors; tsc, eslint, `npm run build` clean): both flows end to end; the failed reply drops its trace/text/action bar; Retry → "Reconnecting..." (2.5s) over the thinking row → full run → action bar; error block at 820px = `[385,_,411,130]`, icon `[402,_,16,16]`, text wrap 204.1, button `[646.1,_,132.9,32]` with a 16px icon — identical to the live capture. (Found and fixed one diff: the button needs the source's `[&_svg:not([class*='size-'])]:size-4` rule, which forces 16px over `h-3.5 w-3.5`.)

Not done: backend-specific error variants (rate limit / plan), toasts, partial results.

## Scientific Report mode · done 2026-10-01 (phases 1–5; QA/visual loop skipped)

Recon: live Browser pane on `chat.bio.xyz/chat` (picked every mode, every pill option; nothing sent). Spec: `docs/specs/chat-scientific-report.spec.md` (one spec — slice too small for 5 dimension agents). Icons: `qa/icons-scientific.json` → 53 icons total (`IconCompassRound`, `IconBrain` verbatim incl. the source's duplicated arcs, `IconCircleInfo`).

Findings: the "+" menu's **Mode** group drives a chip (Deep Research / Scientific Report), the placeholder (`Describe your research goals in detail...`) and the footer (tool chips ⇄ helper `<p>`; the report also gets two pills). Clearing the chip returns to Fast. Pills = workflow tier (Standard ✓ / Pro) and autonomy (Steering / Smart ✓ / Autonomous, with `~20 min`/`~60 min`/`~8 hours`, `Usage based` and a funds note); both menus open `side=bottom align=end sideOffset=4` and flip to the top at 390.

Built: `ResearchPills.tsx` (two Radix menus), `Composer.tsx` (mode chip, per-mode placeholder/footer, one-chip-at-a-time between mode and tool, depth/autonomy state), `content.ts` (`modeDetails`, `research`), `menu-styles.ts` (`RESEARCH_MENU_*`).

Verified (dev server; `tsc`, eslint, `npm run build` clean; 0 console errors): 1440 (rail collapsed) composer `[374.5,406.5,768,54]`, chip `[425.5,419.5,144.6,28]`, footer `[374.5,460.5,768,97]`, helper `[534.5,476.5,448,39]`, pills `[649.6,527.5,113.5,30]` / `[771.2,527.5,96.2,30]`, depth menu `[507,561.5,256,170]`, autonomy menu `[579.5,561.5,288,296.6]` with all rows/footer — every rect equal to live; 390: footer `[16,439,358,128]`, pills `[86.1,525.5,…]`/`[207.7,525.5,…]`, autonomy menu flips to `top/end` `[16,225,288,296.6]`, no horizontal overflow; mode switching via desktop menu + mobile sheet, chip ×, Backspace, tool⇄mode exclusivity, pill option swaps; sending routes to `/chat/[id]`.

Inferred: picking a tool resets the mode to Fast and vice versa; depth/autonomy persist across mode switches and don't affect the mock reply. Not captured: the report-run UI after sending (costs credits). The 3 extra icons in the live rail are handled in the next section.

## Collapsed-rail recent-chat icons · done 2026-10-01

Recon (live Browser pane, rail collapsed, nothing sent): the extra rail icons under the clock — two green `IconBrain` + one `IconBubble2` — are the account's **recent chats**, one icon button each, newest first (same order as the expanded Recents list). The icon is the chat's *mode*: brain (`h-5 w-5 text-primary`) = the two Deep Research-style chats, bubble (`h-5 w-5`) = the Fast chat. Hover/focus → Radix Tooltip, `side=right`, 6px from the button (x=64 for a button ending at 58), `max-w-[200px]`, card bg, `border-border`, `rounded-lg px-3 py-1.5 text-xs shadow-lg`, content `<p class="font-medium">{title}</p>`. Click → `/chat/[id]`; the open chat's button gains `bg-sidebar-accent` (`rgb(31,31,31)`). Button = `rounded-md size-9 h-10 w-10 hover:bg-accent …` (no `rounded-full`, unlike the nav buttons). Geometry: clock `[18,348,40,40]` then `mb-2` + `gap-1` → chats at y = 400, 444, 488, x = 18.

Built in `SidebarRail.tsx` (no new icons: `IconBrain` and `IconBubble2` already captured): one button per `order` entry of the conversation store, mode = first assistant reply's `mode` (Fast → bubble, otherwise brain), `Tooltip.Provider delayDuration={0}`, `usePathname()` for the active state, `router.push` on click. Verified: all three rects `[18,400|444|488,40,40]` and tooltip `[64,…]` equal to live, tooltip text/radius/border/font match, active fill `rgb(31,31,31)`, brain `rgb(142,220,135)`; 0 console errors; tsc, eslint, `npm run build` clean.

Inferred: Scientific Report chats use the brain (only Fast and Deep Research exist on the source account); no cap on how many chats the rail lists (the source showed 3); the rail is `md:`-only so nothing changes on mobile.

## Sidebar pages (Shared Research · Studies · Binder runs · Specimens) · done 2026-10-01 (phases 1–5; QA/visual loop skipped)

Recon: live Browser pane, read-only (opened each page at 820 / 1440 / 390, the Research Center's filters, search and row "…" popover; read the Delete handler without invoking it; the sidebar was expanded once to read the active nav style and collapsed again). Spec: `docs/specs/chat-nav-pages.spec.md`. Icons: `qa/icons-nav-pages.json` → 55 total (`IconTrashCan`, `IconAtom`).

Findings: the four live routes are top-level (`/shared-chats`, `/research-center`, `/binder-runs`, `/papers`), same shell as `/chat`. Three are empty states (the account has no shared research / binder runs / papers); **Studies is a real list** — the Research Center — listing the account's research runs (the two failed Deep Research chats; the Fast chat is absent) with status filters, title search and a Delete-only row menu. Active nav = `bg-accent text-foreground` (rail + expanded), New Chat never active.

Built: route group `app/(chat-app)/` (the `/chat` folder moved in; one `layout.tsx` = `ChatApp`, URLs unchanged) with four `page.tsx`; `SharedResearch.tsx`, `ResearchCenter.tsx`, `BinderRuns.tsx`, `Specimens.tsx`, `page-styles.ts` (verbatim shadcn Button/Input classes — the clone's `ui/button` is a different variant), `deleteConversation` in the store, nav `href`s + copy in `content.ts`; `Sidebar.tsx` / `SidebarRail.tsx` nav buttons now navigate (also closing the mobile drawer) and highlight the open page.

Verified (dev server; tsc, eslint, `npm run build` clean; no app console errors): every rect equal to live — 1440 rail-collapsed: Shared card/kids, Research Center header/search/tabs/list/rows/row parts and 376px wrapper, Binder + Specimens card/kids; 390: all four pages (title/badge differ only because the titles do); popover `translate(1078.5px,252px)` = live; filters, search ("xyz" → 1 row, counts unchanged), "No research matching your filters", row click → `/chat/[id]`, Delete, CTA buttons → `/chat`, mobile drawer nav + active highlight.

Bugs found and fixed: (1) the live wrapper is 24px taller than the rows — an empty `mt-6` pagination footer — added; (2) the row popover sat 4px (live: 8px) under its trigger; (3) the row popover positioned itself with a 2px-wide measurement on the first open after load (x off by 142px) — `updatePositionStrategy="always"` re-measures each frame. Also: the dev server's route table went stale after moving the folder (`/papers` 404) — restarted from a Terminal tab (`c1`).

Inferred: Running/Completed/Stopped row styling, other date labels, Delete behaviour, empty Research Center; the source's CTA does a hard navigation (`location.href="/chat"`), the clone uses a client navigation to the same URL.
