// ChEMBL client: how far a compound has got in drug development.
//
// Looked up by InChIKey (from PubChem), not by name: a name search for
// "metformin" returns 32 records including salts, and misses brand names and
// code names such as "LY294002" (ChEMBL writes "LY-294002"). The key is exact.
//
//   max_phase  4 approved, 3 / 2 / 1 phase 3 / 2 / 1, 0.5 early phase 1, -1 a
//              clinical candidate whose phase ChEMBL could not work out, and
//              null "in ChEMBL, but no record of a trial" (usually a research compound)
//   Not in ChEMBL (or not a valid key): "unknown". It is not "preclinical":
//   ChEMBL not having a compound says nothing about its testing.
//   Withdrawn: ChEMBL's withdrawn flag means "withdrawn in at least one country"
//   (thalidomide carries it for a 1963 withdrawal in Finland and is on sale
//   today), so the drug_warning records decide: worldwide, or in the United
//   States. A flagged drug with no country in them at all is "unknown": it may
//   be off the market (trovafloxacin) or on it (ergotamine), and calling it
//   approved would offer a pulled drug as a repurposing candidate.
//   max_phase 4 means approved by any regulator, not only the FDA.
//
// A failed call throws ExternalCallError, so an outage is not read as an answer.

import { fetchWithRetry, responseJson } from "./retry"
import type { Lookup, Stage } from "./types"

const CHEMBL_BASE = "https://www.ebi.ac.uk/chembl/api/data"
const INCHIKEY = /^[A-Z]{14}-[A-Z]{10}-[A-Z]$/
const WITHDRAWN_WHERE_IT_MATTERS = /worldwide|united states/i

type Molecule = { molecule_chembl_id: string; max_phase: string | number | null; withdrawn_flag: boolean }

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetchWithRetry(url, {}, { source: "chembl", allowStatus: [404], timeoutMs: 15_000 })
  if (res.status === 404) return null
  return responseJson<T>(res, "chembl")
}

/** ChEMBL sends max_phase as a string ("4.0") or null. */
export function stageFromMaxPhase(maxPhase: string | number | null | undefined): Stage {
  if (maxPhase === null) return "preclinical"
  switch (Number(maxPhase)) {
    case 4:
      return "approved"
    case 3:
      return "phase-3"
    case 2:
      return "phase-2"
    case 1:
    case 0.5:
      return "phase-1"
    default:
      return "unknown"
  }
}

/** The countries ChEMBL's withdrawal records name (one record can list several, "Peru; United Kingdom; United States"). */
async function withdrawalCountries(chemblId: string): Promise<string[]> {
  const data = await getJson<{ drug_warnings?: { warning_country?: string | null }[] }>(
    `${CHEMBL_BASE}/drug_warning.json?molecule_chembl_id=${encodeURIComponent(chemblId)}&warning_type=Withdrawn&limit=100&only=warning_country`
  )
  return (data?.drug_warnings ?? []).map((w) => w.warning_country ?? "").filter(Boolean)
}

/**
 * The stage of the compound with this standard InChIKey.
 * shortcuts: takes the first record for the key (a full key matched one record
 * every time in a 20-drug check), so a second record with a different phase is
 * ignored; and a withdrawal only in other markets (the EU, say: rimonabant) stays
 * "approved". Upgrade the first to the highest max_phase if it turns up, the
 * second by adding the markets that matter to WITHDRAWN_WHERE_IT_MATTERS.
 * A key ChEMBL registered under another form (a salt, a stereoisomer) misses and
 * is "unknown": trovafloxacin's PubChem key is not the one ChEMBL holds.
 */
export async function lookupStage(inchiKey: string): Promise<Stage> {
  const found = (await lookupStages([inchiKey])).get(inchiKey)
  if (found && "error" in found) throw found.error
  return found?.value ?? "unknown"
}

/** Keys per batched ChEMBL call: about 1.4 KB of answer each, so one call stays small. */
export const CHEMBL_BATCH = 50

/**
 * The stages of up to CHEMBL_BATCH compounds in one call (`..._key__in=`), the same rules as lookupStage:
 * the first record per key, a key ChEMBL does not hold is "unknown", and a withdrawn molecule costs one
 * more call for where it was withdrawn. A failed batch call throws ExternalCallError; a failed withdrawal
 * check is an error for that compound only.
 */
export async function lookupStages(inchiKeys: string[]): Promise<Map<string, Lookup<Stage>>> {
  const keys = [...new Set(inchiKeys.filter((k) => INCHIKEY.test(k)))].slice(0, CHEMBL_BATCH)
  const stages = new Map<string, Lookup<Stage>>(inchiKeys.map((k) => [k, { value: "unknown" as Stage }]))
  if (keys.length === 0) return stages
  type Keyed = Molecule & { molecule_structures?: { standard_inchi_key?: string } | null }
  const data = await getJson<{ molecules?: Keyed[] }>(
    `${CHEMBL_BASE}/molecule.json?molecule_structures__standard_inchi_key__in=${keys.join(",")}` +
      // ChEMBL's largest page, so a key with several records cannot push another key off the page.
      `&only=molecule_chembl_id,max_phase,withdrawn_flag,molecule_structures&limit=1000`
  )
  const firstByKey = new Map<string, Molecule>()
  for (const m of data?.molecules ?? []) {
    const key = m.molecule_structures?.standard_inchi_key
    if (key && !firstByKey.has(key)) firstByKey.set(key, m)
  }
  for (const [key, molecule] of firstByKey) {
    stages.set(key, { value: stageFromMaxPhase(molecule.max_phase) })
    if (!molecule.withdrawn_flag) continue
    try {
      const countries = await withdrawalCountries(molecule.molecule_chembl_id)
      if (countries.length === 0) stages.set(key, { value: "unknown" })
      else if (countries.some((country) => WITHDRAWN_WHERE_IT_MATTERS.test(country))) stages.set(key, { value: "withdrawn" })
    } catch (error) {
      // Not knowing where it was withdrawn must not read as "approved".
      stages.set(key, { error })
    }
  }
  return stages
}
