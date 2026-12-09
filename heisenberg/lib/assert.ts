// For invariants our own code produced; never for external input (see .claude/skills/tigerstyle §4).
export class AssertionError extends Error {
  name = "AssertionError"
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AssertionError(message)
}
