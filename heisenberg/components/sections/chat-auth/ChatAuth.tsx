import "./chat-auth.css";
import { THEME_STORAGE_KEY } from "./content";
import { LoginPanel } from "./LoginPanel";
import { MoleculePanel } from "./MoleculePanel";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Blocking boot script (docs/specs/chat-auth.spec.md §5.6). Runs while the
 * wrapper is still being parsed, so a dark-mode visitor never sees a light
 * frame: a stored choice wins, otherwise the OS preference. It marks its own
 * parent, the `.chat-auth` wrapper. (ThemeToggle repeats the rule on mount for
 * client-side navigations, where React does not execute inline scripts.)
 */
const THEME_BOOT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.currentScript.parentElement.classList.add("dark")}catch(e){}})()`;

/**
 * /login shell — the source's `<main>` classes verbatim, inside the `.chat-auth`
 * theme scope (chat-auth.css). The `dark` class is added by the boot script /
 * ThemeToggle straight on the DOM, hence `suppressHydrationWarning`.
 *
 * The source also renders an empty sonner toast region and a hidden Privy
 * iframe; both are intentionally omitted (spec §1.1).
 */
export function ChatAuth() {
  return (
    <div className="chat-auth" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      <main className="flex h-[100dvh] w-full flex-col overflow-hidden bg-background md:flex-row md:gap-3 md:p-4">
        <LoginPanel />
        <MoleculePanel />
        <ThemeToggle />
      </main>
    </div>
  );
}
