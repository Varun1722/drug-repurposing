/**
 * `/login` auth-page copy — verbatim from chat.bio.xyz (docs/chat/RECON.md
 * § Brand & content), with BIOS → HOUSE (user decision, same as the blog
 * clone). Em dash in the subcopy is U+2014.
 */
export const CHAT_AUTH = {
  meta: {
    title: "HOUSE",
    description:
      "HOUSE accelerates science. The AI Scientist for researchers handling complex biomedical research through orchestration of specialized sub-agents.",
  },
  /** Logo link: live points at ai.bio.xyz; the clone's home is `/`. */
  logo: { label: "HOUSE", href: "/" },
  heading: "Log in or sign up",
  subcopy:
    "Design new medicines from a prompt — HOUSE reads the literature, designs the binder, and builds it in the lab.",
  providers: {
    google: "Continue with Google",
    github: "Continue with GitHub",
  },
  divider: "OR",
  email: {
    placeholder: "Email Address",
    label: "Email address",
    submit: "Continue with email",
  },
  themeToggleLabel: "Toggle theme",
  /** Text drawn over the molecule; the live canvas says "B/OS". */
  panelWordmark: "HOUSE",
} as const;

/**
 * Molecule behind the wordmark: PDB 2FHA, human H-chain ferritin, an
 * octahedral 24-mer (docs/chat/RECON.md § Molecule). Unmodified RCSB file
 * (https://www.rcsb.org/structure/2FHA); the 24 copies come from its
 * REMARK 350 BIOMT records, so the asymmetric unit is one chain.
 */
export const CHAT_MOLECULE = {
  pdbUrl: "/chat/2FHA.pdb",
  pdbId: "2FHA",
} as const;

/** localStorage key the source uses for the chosen theme ("light" | "dark"). */
export const THEME_STORAGE_KEY = "theme";
