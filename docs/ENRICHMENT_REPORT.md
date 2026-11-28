# Enrichment report (2026-11-28)

## Method and honesty note
Sources were reached via web search/fetch tools. For most pages I saw only **search-engine excerpts** of the cited page (not the full page);
only the Wikipedia (AIIMS) and latlong.net pages were fetched in full. The sandbox cannot reach OSM/Overpass. Evidence notes are paraphrased and
tagged "[excerpt via search; not independently opened; not manually verified]". `verified_by` is blank for every row: no one has verified anything.

## Hospitals investigated
| Hospital | Outcome |
|---|---|
| AIIMS Raipur | **6 capabilities present** (official annual reports); address/website/phone enrichment |
| Dr. B.R. Ambedkar Memorial Hospital | **8 present** (official college-run hospital page); website, address (news article: "Jail Road") |
| Narayana MMI Hospital, Raipur | **4 present** (Narayana Health official page); website, helpline 1800-309-0309 |
| Ramkrishna CARE Hospital | **10 present** (CARE official pages); address, website |
| Lifeworth Super Speciality Hospital | Address/phone only (two third-party directories, unverified). **No capability evidence found.** |
| Shree Narayana Hospital (Pandri) | NOT applied: only a third-party directory (myupchar) claims 24h emergency, ICU, OTs, blood bank, CT, cath. Needs official confirmation. |
| DKS Super Speciality Hospital | NOT applied: only aggregator listings (ICU/OT/24x7). |
| Apollo BSR Hospital (Bhilai) | No evidence found (search returned Apollo *Bilaspur*, a different hospital, which was discarded). |
| District Hospital Raipur | No hospital-specific evidence found (CAG audit text is state-wide/ambiguous, not used). |
| Saroj Super Speciality Hospital (Naya Raipur) | Press release (future tense: "will offer"); no coordinates → logged in `unlocated_candidates.csv`, not imported, claims not applied. |
| Not searched | Rajdhani, JLN Hospital Bhilai, any Durg hospital, and the remaining ~120 records. |

**Result: 4 hospitals with capability evidence + 1 with contact info only — below the 10–15 target.** Time was limited and many hospitals have no accessible official facility pages.

## Deliberate non-claims
- Ambedkar emergency_24x7 is based on the college-run page's statement of a 24-hour casualty and trauma unit. The page is undated, and a 2024 court filing (LiveLaw PIL 76/2024) and a July 2026 news report mention operational problems at the hospital (on-call emergency cover on Sundays; an emergency-ward fire). These were **not** treated as evidence of "missing" capabilities. Phone-verify before relying on it.
- Nothing was marked `missing`: no source affirmatively stated a facility is absent.
- Capabilities not stated by a source stay unknown (e.g. AIIMS oxygen/ventilator/cath lab; CARE trauma_unit/burn_unit; Narayana OT/blood bank).
- Hospital reputation or name was never used as evidence.

## How it was applied
1. Enrichment fields (address/website/phone) → `data/raw/enrichment.csv` → `python -m scripts.import_dataset` (135 updated, 0 manual-protected).
2. Capability evidence → `data/capability_evidence.csv` → existing `python -m scripts.apply_capability_evidence` → `{applied: 28, skipped: 0}`.
3. Small hardening: the evidence importer now refuses to overwrite a manually verified capability with unverified CSV data (`skipped_protected_verified`).
4. DB confirmed: 135 hospitals, 28 capability rows, 0 verified, 0 without evidence text; 131 hospitals still fully unknown.
