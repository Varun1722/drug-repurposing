import { withSentryConfig } from "@sentry/nextjs/config"

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  }
}

// Uploads source maps to Sentry when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set
// (Vercel builds); without them the build carries on and skips the upload.
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  widenClientFileUpload: true,
})
