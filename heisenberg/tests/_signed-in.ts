// Importing this signs the test process in, for tests that call the real route
// handlers (every handler starts with requireUser, see lib/auth.ts). Not a test file.

import { setAuthResolver } from "../lib/auth"

setAuthResolver(async () => ({ isAuthenticated: true, userId: "user_test" }))
