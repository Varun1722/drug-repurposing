ALTER TABLE "docking_results" ADD COLUMN "dock_settings" jsonb;-- 002c: how each docked pose was produced (lib/dock-settings.ts). Nullable and not back-filled: rows saved
-- before this migration never recorded their settings, so they stay null and read as unknown.
