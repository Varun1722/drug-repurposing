import type { CentralIconName } from "./central-icons";

/**
 * Copy + timings of the Scientific Report research flow (planning questions →
 * plan → running → failed). Strings are verbatim from chat.bio.xyz
 * (docs/chat/authed/RESEARCH-FLOW-RECON.md); the questions and tasks are the
 * wording the source produced for the walkthrough prompt — the source varies
 * them per prompt, the clone keeps one set and only echoes the user's query
 * into the objective.
 */

export type QuestionPriority = "high" | "medium";

export type PlanningQuestion = {
  readonly id: string;
  readonly category: string;
  readonly priority: QuestionPriority;
  readonly text: string;
  readonly rationale: string;
};

export type PlanTaskDraft = { readonly id: string; readonly kind: "literature"; readonly text: string };

export type ResearchPlan = {
  readonly objective: string;
  readonly tasks: readonly PlanTaskDraft[];
};

const QUESTIONS: readonly PlanningQuestion[] = [
  {
    id: "scope-models",
    category: "Scope",
    priority: "high",
    text: "Should the report focus primarily on human studies and clinical data, or should it also include findings from preclinical animal models, particularly for the mechanisms section?",
    rationale:
      "This will determine whether to focus the literature search on human clinical trials and biomarker studies or to also include foundational mechanistic research from animal models.",
  },
  {
    id: "scope-timeframe",
    category: "Scope",
    priority: "medium",
    text: "Is there a specific time period to prioritize for the literature search, for instance, focusing on studies published in the last 5-10 years?",
    rationale:
      "Clarifying the desired time frame will help in scoping the literature review, especially for rapidly evolving areas like clinical trials and MRI techniques.",
  },
];

/** Stage icons of the running view, in order (first = planning). */
const STAGES: readonly { readonly id: string; readonly label: string; readonly icon: CentralIconName }[] = [
  { id: "plan", label: "Planning", icon: "IconLab" },
  { id: "read", label: "Reading papers", icon: "IconFileText" },
  { id: "extract", label: "Extracting data", icon: "IconFocusSquare" },
  { id: "search", label: "Searching sources", icon: "IconMagnifyingGlass" },
  { id: "synth", label: "Synthesizing", icon: "IconGlobe" },
];

export const RESEARCH_FLOW = {
  toast: "Analyzing your query to create a focused research plan.",

  planning: {
    queryLabel: "Your Research Query",
    skip: "Skip planning",
    questionsTitle: "Help us understand your research goals",
    questionsSub: "Answer these questions to get a more focused research plan.",
    answerPlaceholder: "Type your answer here...",
    previous: "Previous",
    skipStep: "Skip",
    next: "Next",
    continueToPlan: "Continue to Plan",
    generating: "Generating your research plan...",
    planTitle: "Research Plan",
    planSub: "Review the plan and accept, or provide feedback to refine it.",
    objectiveLabel: "Research Objective",
    tasksLabel: "Initial Tasks",
    feedbackLabel: "Feedback (optional)",
    feedbackPlaceholder: "Want changes? Describe what you'd like to adjust...",
    feedbackHint: "Press Enter to send feedback, or click Accept to start research",
    accept: "Accept Plan",
    processing: "Processing...",
    taskTag: "Literature",
  },

  questions: QUESTIONS,

  run: {
    user: { pill: "Deep research", showMore: "Show more", showLess: "Show less" },
    statusRunning: "Researching..",
    statusDone: "Complete",
    planning: "Planning research",
    activityEyebrow: "Current activity",
    activityPhase: "Analyzing sources",
    activity: [
      "Extracting key insights from papers",
      "Searching literature databases",
      "Screening candidate sources",
      "Synthesizing findings",
    ] as readonly string[],
    stages: STAGES,
    composerRunning: "Please wait for research to complete...",
    composerDone: "Ask a follow-up question...",
    cost: "$20.00 USD",
    failedTitle: "Research failed",
    failedBody:
      "This research run failed before producing a final answer. Partial results from completed steps remain available.",
  },

  header: {
    togglePanelHide: "Hide progress panel",
    togglePanelShow: "Show progress panel",
    reportDisabledTip:
      "Paper generation requires at least 3 research iterations to generate discoveries. Continue your research to unlock this feature.",
    share: "Share",
    menu: {
      rename: "Rename",
      favorite: "Add to favorites",
      unfavorite: "Remove from favorites",
      copy: "Copy report",
      branch: "Branch off",
      delete: "Delete",
    },
    sharePopover: {
      title: "Share conversation",
      sub: "Includes messages and binder design results.",
      privateLabel: "Private",
      privateSub: "Only you can view",
      publicLabel: "Anyone with the link",
      publicSub: "Anyone with the link can view",
      copyLink: "Copy Link",
      copied: "Copied",
    },
  },

  panel: {
    overview: "Overview",
    overallObjective: "Overall objective",
    currentObjective: "Current objective",
    literature: "Literature",
    literatureTitle: "Literature Search",
    depth: "Depth 1",
    started: "Started",
    researchObjective: "Research objective",
  },

  timing: {
    analyzeMs: 1800,
    generateMs: 2600,
    acceptMs: 1400,
    activityMs: 2200,
    runMs: 9000,
  },
} as const;

/** First sentence of the query (at most `max` chars), so the objective stays a short paragraph. */
function gist(text: string, max: number): string {
  const flat = text.trim().replace(/\s+/g, " ");
  const sentence = flat.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? flat;
  const base = sentence.length > max ? `${sentence.slice(0, max).trimEnd()}...` : sentence;
  return base.replace(/[.:]+$/, "");
}

/**
 * Plan for a query. The objective restates the query and the user's answers to
 * the two clarifying questions (blank answers are left out); the two literature
 * tasks are generic enough to fit any topic.
 */
export function buildPlan(query: string, answers: readonly string[]): ResearchPlan {
  const [scope, time] = answers.map((a) => gist(a, 140));
  const parts = [
    `My goal is to produce a comprehensive scientific report on the following request: ${gist(query, 200)}.`,
    scope ? `Scope: ${scope}.` : "",
    time ? `Time frame: ${time}.` : "",
    "The final report will synthesize the evidence, compare the key studies and discuss limitations and unanswered questions in the field.",
  ].filter(Boolean);

  return {
    objective: parts.join(" "),
    tasks: [
      {
        id: "t1",
        kind: "literature",
        text: "Synthesize the foundational literature on the core mechanisms behind the request. Detail the key molecular and cellular pathways, including landmark papers alongside recent mechanistic studies, to establish the core biological context.",
      },
      {
        id: "t2",
        kind: "literature",
        text: "Review recent clinical and experimental studies relevant to the request. Collate the evidence linking the main biomarkers and interventions to outcomes, and note the study designs, cohort sizes and reported effect sizes.",
      },
    ],
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Header timestamp, e.g. `1 Oct, 17:30`. */
export function formatRunStamp(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Literature tab "Started" time, e.g. `17:31:03`. */
export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
