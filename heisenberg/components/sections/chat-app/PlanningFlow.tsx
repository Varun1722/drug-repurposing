"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { CentralIcon } from "./icons";
import { RESEARCH_FLOW } from "./research-content";
import {
  acceptPlan,
  continueToPlan,
  goToStep,
  setAnswer,
  setFeedback,
  skipPlanning,
  submitFeedback,
  usePlanning,
  type Planning,
} from "./research-store";

/**
 * In-place planning screens of the Scientific Report flow on `/chat`:
 * clarifying questions → "Generating your research plan..." → plan review →
 * Accept ("Processing..."). Driven entirely by `usePlanning()`; the store owns
 * the phase transitions (docs/specs/chat-research-flow.spec.md § 1, § 6).
 */

const COPY = RESEARCH_FLOW.planning;

const SECTION_LABEL = "font-medium text-muted-foreground text-xs uppercase tracking-wider";
const TEXTAREA =
  "w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 disabled:opacity-60";
/** shadcn `Button` default variant, size default (verbatim from the live Accept Plan button). */
const PRIMARY_BTN =
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 gap-2";
/** shadcn `Button` ghost, size sm (the live "Skip planning" button). */
const SKIP_BTN =
  "inline-flex items-center justify-center whitespace-nowrap text-sm font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive h-8 rounded-md px-3 hover:bg-accent dark:hover:bg-accent/50 flex-shrink-0 gap-1 text-muted-foreground hover:text-foreground";
/** shadcn `Textarea` (the live plan-feedback box). */
const FEEDBACK_TEXTAREA =
  "field-sizing-content flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40 min-h-[60px] resize-none pr-12";
const PRIORITY: Record<"high" | "medium", string> = {
  high: "border-destructive/40 text-destructive",
  medium: "border-orange-500/40 text-orange-500",
};

function Arrow({ dir = "right", className = "h-4 w-4" }: { dir?: "left" | "right"; className?: string }) {
  return (
    <CentralIcon name="IconArrowRight" className={`${className} ${dir === "left" ? "rotate-180" : ""}`} />
  );
}

function Spinner({ className }: { className: string }) {
  return <CentralIcon name="IconLoader" className={`animate-spin ${className}`} />;
}

const isBlank = (text: string) => text.trim().length === 0;

function QueryCard({
  query,
  skipDisabled,
  onAccepted,
}: {
  query: string;
  skipDisabled: boolean;
  onAccepted: (convId: string) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-muted/50 p-4">
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <p className={`mb-1 ${SECTION_LABEL}`}>{COPY.queryLabel}</p>
          <p className="line-clamp-3 text-foreground text-sm">{query}</p>
        </div>
      </div>
      <button
        type="button"
        disabled={skipDisabled}
        onClick={() => skipPlanning(onAccepted)}
        className={SKIP_BTN}
      >
        {COPY.skip}
        <Arrow className="h-3 w-3" />
      </button>
    </div>
  );
}

function QuestionStep({ planning }: { planning: Planning }) {
  const { step, answers } = planning;
  const questions = RESEARCH_FLOW.questions;
  const question = questions[step];
  const answer = answers[step] ?? "";
  const answered = answers.filter((a) => !isBlank(a)).length;
  const isLast = step === questions.length - 1;
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [step]);

  const advance = () => (isLast ? continueToPlan() : goToStep(step + 1));
  const primaryLabel = isLast ? COPY.continueToPlan : isBlank(answer) ? COPY.skipStep : COPY.next;

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-sm font-medium text-foreground">{COPY.questionsTitle}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{COPY.questionsSub}</p>
      </div>

      <div className="flex items-center gap-2" role="img" aria-label={`Question ${step + 1} of ${questions.length}`}>
        {questions.map((q, i) => (
          <span
            key={q.id}
            className={i === step ? "h-1.5 w-8 rounded-full bg-primary" : "h-1.5 w-1.5 rounded-full bg-muted-foreground/40"}
          />
        ))}
        <span className="ml-1 text-xs text-muted-foreground">
          {step + 1} of {questions.length}
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
            {step + 1}
          </span>
          <span className="rounded-full border border-foreground/80 px-2 py-0.5 text-xs text-foreground">
            {question.category}
          </span>
          <span
            className={`ml-auto rounded-full border px-2 py-0.5 text-xs uppercase ${PRIORITY[question.priority]}`}
          >
            {question.priority}
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-foreground">{question.text}</p>
        <p className="mt-2 text-xs italic text-muted-foreground">{question.rationale}</p>
        <textarea
          ref={inputRef}
          value={answer}
          onChange={(e) => setAnswer(step, e.target.value)}
          placeholder={COPY.answerPlaceholder}
          aria-label={`Answer to question ${step + 1}`}
          className={`${TEXTAREA} mt-3 min-h-[78px]`}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => goToStep(step - 1)}
          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        >
          <Arrow dir="left" />
          {COPY.previous}
        </button>
        {answered > 0 && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <CentralIcon name="IconCheckmark1" className="h-3 w-3" />
            {answered} answered
          </span>
        )}
        <button type="button" onClick={advance} className={PRIMARY_BTN}>
          {primaryLabel}
          <Arrow />
        </button>
      </div>
    </section>
  );
}

function GeneratingPlan() {
  return (
    <div className="flex flex-col items-center gap-3 py-16" role="status">
      <Spinner className="h-6 w-6 text-primary" />
      <p className="text-sm text-muted-foreground">{COPY.generating}</p>
    </div>
  );
}

function PlanReview({
  planning,
  onAccepted,
}: {
  planning: Planning;
  onAccepted: (convId: string) => void;
}) {
  const { plan, feedback, phase } = planning;
  const accepting = phase === "accepting";
  if (!plan) return null;

  const onFeedbackKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitFeedback();
    }
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h3 className="font-medium text-foreground text-sm">{COPY.planTitle}</h3>
        <p className="text-muted-foreground text-xs">{COPY.planSub}</p>
      </div>

      <div className="space-y-2">
        <h4 className={SECTION_LABEL}>{COPY.objectiveLabel}</h4>
        <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
          <p className="text-foreground text-sm leading-relaxed">{plan.objective}</p>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className={SECTION_LABEL}>
          {COPY.tasksLabel} ({plan.tasks.length})
        </h4>
        <div className="space-y-2">
          {plan.tasks.map((task) => (
            <div
              key={task.id}
              className="flex items-start gap-3 rounded-md border border-border bg-muted/50 p-3"
            >
              <div className="mt-0.5 flex-shrink-0">
                <CentralIcon name="IconBook" className="h-4 w-4 text-blue-500" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 font-medium text-xs bg-blue-500/10 text-blue-600 uppercase">
                    {COPY.taskTag}
                  </span>
                </div>
                <p className="text-foreground text-sm">{task.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <h4 className={SECTION_LABEL}>{COPY.feedbackLabel}</h4>
        <div className="relative">
          <textarea
            data-slot="textarea"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={onFeedbackKey}
            disabled={accepting}
            placeholder={COPY.feedbackPlaceholder}
            aria-label="Feedback on the research plan"
            className={FEEDBACK_TEXTAREA}
          />
        </div>
        <p className="text-muted-foreground text-xs">{COPY.feedbackHint}</p>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          data-slot="button"
          disabled={accepting}
          onClick={() => acceptPlan(onAccepted)}
          className={PRIMARY_BTN}
        >
          {accepting ? (
            <>
              <Spinner className="h-4 w-4" />
              {COPY.processing}
            </>
          ) : (
            <>
              {COPY.accept}
              <Arrow />
            </>
          )}
        </button>
      </div>
    </section>
  );
}

export function PlanningFlow({ onAccepted }: { onAccepted: (convId: string) => void }) {
  const planning = usePlanning();
  if (!planning || planning.phase === "analyzing") return null;

  const { phase } = planning;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="px-4 pt-10 pb-10 sm:px-6">
        <div className="mx-auto w-full max-w-2xl space-y-4">
          <QueryCard
            query={planning.query}
            skipDisabled={phase === "generating" || phase === "accepting"}
            onAccepted={onAccepted}
          />
          {phase === "questions" && <QuestionStep planning={planning} />}
          {phase === "generating" && <GeneratingPlan />}
          {(phase === "plan" || phase === "accepting") && (
            <PlanReview planning={planning} onAccepted={onAccepted} />
          )}
        </div>
      </div>
    </div>
  );
}
