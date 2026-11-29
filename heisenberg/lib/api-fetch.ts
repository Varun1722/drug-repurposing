// fetch for the app's own /api routes: a 401 means the Clerk session ended, which the
// pipeline's catch blocks show as the error message instead of "... API error: 401".

export const SESSION_EXPIRED_MESSAGE = "Your session expired. Sign in again."

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init)
  if (res.status === 401) throw new Error(SESSION_EXPIRED_MESSAGE)
  return res
}
