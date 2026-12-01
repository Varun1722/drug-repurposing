import type { CentralIconName } from "./central-icons";

/**
 * Copy and mock data for the `/app` shell — verbatim from chat.bio.xyz/chat
 * (docs/chat/authed/RECON.md § Content, qa/interaction-sweep.json), with two
 * intentional differences: BIOS → HOUSE, and the signed-in user / balance are
 * placeholders instead of the real account's.
 */

export type ChatTool = {
  /** Stable id (the source's own ids were not captured; these are ours). */
  id: "segment-anything" | "track-video" | "target-analysis" | "molecular-dynamics";
  label: string;
  icon: CentralIconName;
  /** Composer placeholder while this tool is selected. */
  placeholder: string;
};

export type ChatMenuItem = { label: string; icon: CentralIconName };

export const CHAT_APP = {
  meta: {
    title: "HOUSE",
    description: "HOUSE — design new medicines from a prompt.",
  },

  /** The wordmark is the shared `BiosWordmark` (renders "HOUSE"). */
  brand: "HOUSE",

  heading: "Which target are we looking at?",
  placeholder: "Ask anything about biology or research...",
  /** Composer placeholder under a thread (conversation view). */
  conversationPlaceholder: "Type your message...",
  /** Error block of a reply that failed (verbatim from the source). */
  answerError: {
    title: "Couldn't finish the answer.",
    hint: "Retry the answer to continue this request. Completed campaign results remain available.",
    retry: "Retry answer",
    reconnecting: "Reconnecting...",
  },

  /** Same paths as the source. New Chat is not highlighted as "active" on /chat (source behaviour). */
  nav: [
    { id: "new-chat", label: "New Chat", icon: "IconPlusMedium", href: "/chat" },
    { id: "shared-research", label: "Shared Research", icon: "IconShareOs", href: "/shared-chats" },
    { id: "studies", label: "Studies", icon: "IconLab", href: "/research-center" },
    { id: "binder-runs", label: "Binder runs", icon: "IconTargetArrow", href: "/binder-runs" },
    { id: "specimens", label: "Specimens", icon: "IconFileText", href: "/papers" },
  ] as const satisfies readonly {
    id: string;
    label: string;
    icon: CentralIconName;
    href: string;
  }[],

  /** The four sidebar destinations (docs/specs/chat-nav-pages.spec.md) — copy verbatim from the source. */
  sharedResearch: {
    title: "No shared research yet",
    description:
      "Share your research findings with colleagues or the community by creating public links to your research sessions.",
    howTitle: "How to share a research:",
    steps: [
      "Open any completed research session",
      "Click the {share} share icon in the header",
      'Select "Anyone with the link" and copy your link',
    ],
    cta: "Go to your conversations",
  },
  researchCenter: {
    title: "Research Center",
    refreshLabel: "Refresh research",
    searchPlaceholder: "Search research...",
    searchLabel: "Search research",
    filterLabel: "Filter research by status",
    filters: [
      { value: "all", label: "All" },
      { value: "running", label: "Running" },
      { value: "completed", label: "Completed" },
      { value: "error", label: "Failed" },
      { value: "cancelled", label: "Stopped" },
    ],
    empty: "No research matching your filters",
    delete: "Delete",
    status: {
      running: "Running",
      completed: "Completed",
      error: "Failed",
      cancelled: "Stopped",
    },
  },
  binderRuns: {
    title: "No binder runs yet",
    description:
      "Pick a target in chat and start a binder campaign. Every run lands here when it finishes, with its designs, cost and the conversation it came from.",
    cta: "Start a campaign",
  },
  specimens: {
    title: "No generated papers yet",
    description:
      "Research papers are generated from your deep research sessions. To create a paper, complete a deep research with at least 3 iterations, then use the “Generate Paper” button on the top right.",
    cta: "Start New Research",
  },

  projects: { label: "Projects", empty: "No projects yet" },
  recents: {
    label: "Recents",
    today: "Today",
    emptyTitle: "No research yet",
    emptyHint: "Start a new research to begin",
    popoverTitle: "Recent research",
  },

  /** Placeholder account — the source shows the real signed-in user here. */
  user: {
    name: "Jane Doe",
    initial: "J",
    plan: "Free Trial Plan",
    balance: "$20.00 USD",
    balanceLabel: "available",
  },

  /** The four composer tools: empty-state chips, and the "Drug discovery tools" menu group. */
  tools: [
    {
      id: "segment-anything",
      label: "Segment Anything",
      icon: "IconFocusSquare",
      placeholder: "Upload an image, then click a region…",
    },
    {
      id: "track-video",
      label: "Track Video",
      icon: "IconVideo",
      placeholder: "Upload a video, then mark points…",
    },
    {
      id: "target-analysis",
      label: "Target Analysis",
      icon: "IconTargetArrow",
      placeholder: "Name a gene or protein target…",
    },
    {
      id: "molecular-dynamics",
      label: "MD simulation",
      icon: "IconGalaxy",
      placeholder: "Co-fold a receptor + binder (or upload a docked complex) to run MD…",
    },
  ] as const satisfies readonly ChatTool[],

  /**
   * Composer "+" menu. Note the menu uses a different icon for Target Analysis
   * (IconTarget) than the chip (IconTargetArrow); `toolsMenu.tools` carries the
   * menu's icons.
   */
  toolsMenu: {
    addFiles: { label: "Add files or photos", icon: "IconPaperclip1" },
    modeLabel: "Mode",
    modes: [
      { label: "Fast", icon: "IconBubble2" },
      { label: "Deep Research", icon: "IconSparklesTwo" },
      { label: "Scientific Report", icon: "IconFileText" },
      { label: "Drug Repurposing", icon: "IconLab" },
    ] as const satisfies readonly ChatMenuItem[],
    defaultMode: "Fast",
    databases: { label: "Biomedical databases", icon: "IconServer" },
    toolsLabel: "Drug discovery tools",
    tools: [
      { label: "Segment Anything", icon: "IconFocusSquare" },
      { label: "Track Video", icon: "IconVideo" },
      { label: "Target Analysis", icon: "IconTarget" },
      { label: "MD simulation", icon: "IconGalaxy" },
    ] as const satisfies readonly ChatMenuItem[],
  },

  /**
   * What each non-default mode changes in the empty state (live-verified by
   * picking every mode): the composer chip, the placeholder and the footer
   * helper line. Fast has none of these — it shows the tool chips instead.
   * Scientific Report additionally shows the research-depth / autonomy pills.
   */
  modeDetails: {
    "Deep Research": {
      icon: "IconSparklesTwo",
      placeholder: "Describe your research goals in detail...",
      helper:
        "Searches the literature and creates a cited research document. Ask follow-up questions to refine it.",
      pills: false,
    },
    // The real pipeline (not a mock): see run-session.ts.
    "Drug Repurposing": {
      icon: "IconLab",
      placeholder: "Enter a disease or condition, e.g. systemic lupus erythematosus…",
      helper:
        "Reviews the literature, finds protein targets and candidate drugs, and docks them. You choose the drugs and approve each expansion.",
      pills: false,
    },
    "Scientific Report": {
      icon: "IconFileText",
      placeholder: "Describe your research goals in detail...",
      helper:
        "Plans and runs a multi-stage analysis, then writes a structured report with citations. Choose a research depth before you start.",
      pills: true,
    },
  } as const satisfies Record<
    string,
    { icon: CentralIconName; placeholder: string; helper: string; pills: boolean }
  >,

  /** Scientific Report pills: workflow tier ("Standard" / "Pro") and autonomy level. */
  research: {
    depth: {
      defaultId: "standard",
      options: [
        {
          id: "standard",
          label: "Standard",
          icon: "IconSparklesTwo",
          iconClass: "text-primary",
          description: "Standard literature research workflow",
        },
        {
          id: "pro",
          label: "Pro",
          icon: "IconZap",
          iconClass: "text-amber-400",
          description: "Enhanced literature research with web search and analysis tools",
        },
      ],
    },
    autonomy: {
      defaultId: "smart",
      options: [
        {
          id: "steering",
          label: "Steering",
          icon: "IconCompassRound",
          iconClass: "text-blue-500",
          duration: "~20 min",
          description: "Be in control. 1 iteration, then asks for feedback",
        },
        {
          id: "smart",
          label: "Smart",
          icon: "IconBrain",
          iconClass: "text-primary",
          duration: "~60 min",
          description: "Collaborative analysis with checkpoints",
        },
        {
          id: "autonomous",
          label: "Autonomous",
          icon: "IconZap",
          iconClass: "text-amber-400",
          duration: "~8 hours",
          description: "Fully autonomous multi-step analysis",
        },
      ],
      usage: "Usage based",
      fundsNote:
        "Funds are reserved upfront when research starts. Unused funds are automatically refunded based on actual iterations used.",
    },
  } as const,

  /** Submenu of "Biomedical databases". */
  databases: [
    { label: "Search AlphaFold", icon: "IconLab" },
    { label: "Search UniProt", icon: "IconServer" },
    { label: "Search PDB", icon: "IconBox2" },
    { label: "Search PubMed", icon: "IconBook" },
    { label: "Search ChEMBL", icon: "IconLab" },
    { label: "Search Ensembl", icon: "IconLab" },
    { label: "Search Enrichr", icon: "IconChart2" },
    { label: "Search Clinical Trials", icon: "IconStethoscope" },
    { label: "Search Open Targets", icon: "IconMagnifyingGlass" },
  ] as const satisfies readonly ChatMenuItem[],

  /** Mobile composer "+" sheet (a full-height bottom sheet instead of the dropdown). */
  mobileTools: {
    title: "Tools",
    closeLabel: "Close tools",
    toolsRow: { label: "Tools", icon: "IconToolbox" },
    webSearch: { label: "Web search", icon: "IconGlobe" },
    filterPlaceholder: "Filter tools…",
    filterLabel: "Filter tools",
  },

  userMenu: {
    addFunds: { label: "Add Funds", icon: "IconZap" },
    upgrade: { label: "Upgrade", icon: "IconArrowUpRight" },
    primary: [
      { label: "Usage", icon: "IconChart1" },
      { label: "Activity", icon: "IconZap" },
      { label: "Settings", icon: "IconSettingsGear1" },
    ] as const satisfies readonly ChatMenuItem[],
    secondary: [
      { label: "Invite & Earn", icon: "IconHandshake" },
      { label: "Community", icon: "IconGroup1" },
      { label: "Sign out", icon: "IconArrowOutOfBox" },
    ] as const satisfies readonly ChatMenuItem[],
  },

  search: {
    placeholder: "Search chats...",
    newChat: "New chat",
    empty: "No conversations yet",
    hints: [
      { key: "↑↓", label: "navigate" },
      { key: "↵", label: "open" },
      { key: "⌘K", label: "toggle" },
      { key: "ESC", label: "close" },
    ],
  },

  notifications: { title: "Notifications", empty: "No notifications" },
} as const;
