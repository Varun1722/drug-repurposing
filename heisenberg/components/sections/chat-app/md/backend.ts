import { createMockMdBackend } from "./mock-backend";

/** The one line to change when the MD tool gets a real service. */
export const mdBackend = createMockMdBackend();

const failingBackend = createMockMdBackend({ fail: true });

/** Mock only: a prompt starting with `/fail` replays the live "MD backend not configured" failure. */
export const mdBackendFor = (query: string) => (query.startsWith("/fail") ? failingBackend : mdBackend);
