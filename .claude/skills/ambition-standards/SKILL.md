---
name: ambition-standards
description: Heisenberg's engineering bar for ambition and rigor. It is about bringing the repo's engineering and agentic workflows up to the best practice already available in the industry, not about doing new scientific research or inventing new methods. Use when shaping, planning, implementing or reviewing a Heisenberg slice, prompt, pipeline stage or report, and when the user says "raise the bar", "deeper, not bigger" or "is this good enough". Adapts Felix Rieseberg's "How to be more ambitious" (Oct 2026) to how we build, and adds guardrails the essay leaves out. It sets the standard the Rolling Wave skills work to; it does not replace them.
---

# Ambition Standards

Source: Felix Rieseberg, *How to be more ambitious: a tutorial for humans with models* (felixrieseberg.com, 13 Oct 2026). He describes four kinds of ambition: speed, altitude, depth and range. Speed is a given. This skill covers the other three, plus the checks that keep them honest.

**The stance:** build the way the best teams in the industry already build, and treat every result as unproven until something outside the model confirms it. Ambition without verification ships bad results. Verification without ambition ships mediocre ones. Domain specifics (data sources, the models we use) live in the project docs, not here.

**What this skill is and isn't**

- **It is** a quality bar for engineering and agentic work: how we plan slices, write prompts, run agents, test, review, and report. "Ambitious" means matching the best proven practice available, not settling for the first thing that works.
- **It isn't** a mandate for original research. We are not discovering new science or designing new algorithms. When a published method, model or tool already does the job (for example MATRIX or TxGNN), adopt it and integrate it well rather than reinventing it.
- **"Expert" and "top practitioner" below mean** the best engineering and ML-platform teams shipping similar systems, not academic researchers.
- **"Method" below means** a proven engineering or evaluation technique (tests, benchmarks, data versioning, statistics, review), not a new scientific method.
- If unsure what best practice is, look it up (docs, changelogs, reference implementations) or ask. Never guess, and never invent a novel approach just to look ambitious.

---

## 1. Altitude: delegate the outcome, not the task

A task is only a guess at how to reach an outcome. Before starting, ask **"what do we want to happen next?"**

- **State the outcome in the slice.** Every slice names the result a user would care about, not just the code change. "Fix this failure" becomes "keep this stage reliable and self-reporting".
- **Build the loop, not just the fix.** The agent should be able to fetch its own inputs and check its own outputs: readable run logs, each result traceable to the commit and data snapshot that produced it, and a reproducible environment. If a slice needs a human to copy-paste something, removing that step belongs in the slice.
- **Question the format.** If an output format is not the best way to reach the outcome, propose a better one, then run it **alongside** the old one (see §4) before replacing anything.
- **Stay within what can be verified.** Climb only as high as the result can still be checked.

## 2. Depth: methods, not vocabulary

The essay's main warning: asked to "act like an expert", **models change their vocabulary and keep their methods.** We don't accept that.

- **Raw inputs over summaries.** Work from primary records, not from a model's recollection or someone else's digest. Any claim produced by an LLM stage either traces back to a source record or is labelled unverified.
- **Real instruments.** Use proper data stores, statistics, calibrated scores and uncertainty, not markdown tables of impressions.
- **Specific, measurable targets.** Replace "better" with a number and a test that measures it, agreed before the work starts. The target is a goal to measure against, not something to hit by bending the method or the data.
- **Challenge our own assumptions.** State the belief a design rests on, then ask the agent to test it against the raw data, looking for evidence against it.
- **The "deeper, not bigger" check.** Before you rewrite a task, answer four questions:
  1. What would the best teams building this kind of system do here that we aren't asking for?
  2. What is the rawest input they would start from?
  3. What proven methods and tools would they use? (Prefer existing ones over building our own.)
  4. What, other than the model or us, would show the result is right?

## 3. Range: bring in other fields as methods, not role-play

- **Describe the work as verbs, not nouns.** A report isn't a "document". It is getting a busy reader to trust a chain of evidence and make a decision. The verbs show which disciplines can help (statistics, editing, design, security, skeptical review).
- **Assemble the crew.** For important work, list the specialists you'd want, including an adversarial reviewer whose job is to find what's wrong.
- **No role-play.** Don't ask the model to *sound like* a specialist. Ask it to *do what that specialist does*: their checks, their methods, their failure analysis. Role-play makes transcripts stranger without improving results.
- Subagents and parallel reviewers are the practical way to get range. Give each one a narrow brief and a concrete deliverable.

## 4. Verification: nothing grades its own work

- **Never let the model judge its own output.** The judge must be external: tests, a runnable script, a reference dataset, a second independent reviewer, or a human. Prefer a check the agent can run itself for fast feedback.
- **Held-out validation.** Any claim that our pipeline, ranking or integration of an existing model "works" must be shown on data it never saw while being built or tuned (for example, reproducing a published benchmark on its held-out set). Fix the split before you look at results. Report the misses as well as the hits.
- **Run new beside old.** A new pipeline stage, ranking method or report format runs in parallel with the current one for at least one full cycle. It replaces the old one only after a side-by-side comparison shows it's better.
- **Reproducibility.** Every result records the commit, inputs, parameters and model versions needed to regenerate it.
- **Honest reporting.** Results say what was not checked and how confident we are. Negative and null results are kept and reported, not dropped.

## 5. Guardrails the essay leaves out

The essay says agents need a computer and data access. It says nothing about the cost of that. Our rules:

- **Least privilege.** Agents get read-only access by default. Write, delete, deploy and external-send actions need explicit approval each time. Credentials come from the environment and are never written into files, prompts or logs.
- **Cost ceilings.** Every long-running or multi-agent job has a stated budget (tokens, compute, wall-clock) and a stop condition. Pick the cheapest model that does the job well, per the org model-routing rules. Estimate cost before large runs or downloads, and say it up front.
- **Scope limits.** Ambition is about the quality and altitude of the result, never about getting around safeguards, permissions, rate limits or terms of service. When a tool, policy or reviewer says no, stop and raise it with a human.
- **Human decisions stay human.** Merges, deploys, and anything that could be read as a medical claim outside the team need human sign-off. The drug candidates Heisenberg shows users are hypotheses for them to investigate, not findings we claim, and are labelled as such.
- **Learn from failures.** Each incident or bad result gets a short note: what broke, why, and what check now catches it. Mistakes become checks, not folklore.

## 6. Review checklist

Use this at `prepare-next-slice` (plan) and `review-slice` (done). Every "no" needs a reason or a fix.

**Altitude**
- [ ] Does the slice state the outcome, not just the task?
- [ ] Can the agent fetch its own inputs and verify its own output, without a human in the loop?
- [ ] Is every result traceable to a commit and data snapshot?

**Depth**
- [ ] Does it work from raw inputs, and are unverified claims labelled?
- [ ] Is the target a measured number with an agreed test?
- [ ] Have the four "deeper, not bigger" questions been answered?

**Range**
- [ ] Did at least one other discipline's *method* (not voice) shape the work?
- [ ] Did we adopt an existing proven tool or method where one fits, instead of building our own?
- [ ] Did an adversarial reviewer look for what's wrong?

**Verification**
- [ ] Is the judge external to the model that produced the work?
- [ ] Are performance claims shown on held-out data, with the split fixed in advance?
- [ ] Does any replacement run alongside the old version before cut-over?
- [ ] Are misses, null results and limitations reported?

**Guardrails**
- [ ] Least-privilege access, with no secrets in code, prompts or logs?
- [ ] Is a budget and stop condition stated for expensive runs?
- [ ] Do human-only decisions (merge, deploy, external claims) stay with humans?
- [ ] Did any failure found become a check?
