import { defineConfig } from "drizzle-kit"

// drizzle-kit does not read .env by itself. CI has no .env file: the variables come from the environment.
try {
  process.loadEnvFile(".env")
} catch {
  // No .env file: CI's case, where the variables already come from the environment.
}

// Migrations use Neon's direct (not pooled) connection string: a pooled one can fail on schema changes.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db-schema.ts",
  out: "./drizzle",
  ...(url ? { dbCredentials: { url } } : {}),
})
