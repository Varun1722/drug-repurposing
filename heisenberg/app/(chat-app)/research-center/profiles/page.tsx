import type { Metadata } from "next";
import { ProfileComparisonView } from "@/components/profile-comparison";
import { assert } from "@/lib/assert";
import { parseProfileComparison } from "@/lib/profile-comparison";
import familyWithheld from "@/lib/recorded/profile-comparison.49cd7222fdb10536.family_withheld.json";
import universeFull from "@/lib/recorded/profile-comparison.49cd7222fdb10536.universe_full.json";

export const metadata: Metadata = {
  title: "Profile analogues",
  description: "One public profile compared with disease analogues (recorded, slice 007c).",
};

/**
 * `/research-center/profiles` — the two recorded 007c comparisons of one Gate B development profile,
 * parsed and re-checked on the server (a broken file fails the page, never renders). No service is
 * called: the comparison is a replay of pinned files.
 */
export default function Page() {
  const comparisons = {
    universe_full: parseProfileComparison(universeFull),
    family_withheld: parseProfileComparison(familyWithheld),
  };
  for (const [mode, comparison] of Object.entries(comparisons)) {
    assert(comparison.mode === mode, `the ${mode} file records mode ${comparison.mode}`);
  }
  return <ProfileComparisonView comparisons={comparisons} />;
}
