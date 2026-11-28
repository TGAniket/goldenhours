# GoldenHour dataset summary (updated 2026-11-28, after targeted enrichment)

Machine-readable: `backend/data/processed/dataset_summary.json`, `hospitals_export.csv|json` (DB state incl. capability evidence).

## Numbers (from the database)
| | |
|---|---|
| Hospitals in database | **135** (Raipur 134, Bhilai 1; Durg 0; Naya Raipur 0 labelled — one Raipur-district record, Uparwara) |
| Hospitals with capability evidence | **4** |
| Capability rows | **28** — all `present`, **0 `missing`**, **0 manually verified** |
| Hospitals with all capabilities unknown | **131** |
| With address / phone / website | 4 / 3 / 4 |
| Record status | `needs_review` 37 · `imported_unverified` 98 · `manually_verified` 0 |

## Hospitals with capability evidence (all evidence is documentary, none manually verified)
| Hospital | Capabilities marked present | Source type |
|---|---|---|
| AIIMS Raipur | emergency_24x7, icu_bed, ct_scan*, operating_theatre*, blood_bank, trauma_unit | Official site annual reports (*2015 report: dated) |
| Dr. B.R. Ambedkar Memorial Hospital | emergency_24x7, trauma_unit, icu_bed, operating_theatre, ct_scan, cath_lab, blood_bank, nicu | Official medical-college hospital page (undated) |
| Narayana MMI Hospital, Raipur | emergency_24x7, icu_bed, cath_lab, ct_scan | Narayana Health official page (identity matched by name+city) |
| Ramkrishna CARE Hospital | emergency_24x7, icu_bed, nicu, ct_scan, blood_bank, operating_theatre, cath_lab, oxygen, ventilator, neurologist | CARE Hospitals official pages |

Exact URLs and paraphrased evidence notes are in `backend/data/capability_evidence.csv` (and stored in the DB `hospital_capabilities.evidence`).
Everything not listed above is **unknown** (no row), including capabilities of these four that no source supported
(e.g. oxygen/ventilator for AIIMS, trauma_unit and burn_unit for CARE, NICU for AIIMS).

## Matching outcomes at Raipur centre (21.2514, 81.6296), prototype rules unchanged
| Emergency | Eligible | Who |
|---|---|---|
| Heart Attack | 4 | Ambedkar, CARE, Narayana, AIIMS |
| Stroke | 4 | Ambedkar, CARE, Narayana, AIIMS |
| Severe Accident | 3 | Ambedkar, CARE, AIIMS |
| Breathing Difficulty | 1 | CARE (only hospital with oxygen evidence; radius expands to 60 km) |
| Severe Bleeding | 3 | Ambedkar, AIIMS, CARE |
| Burns | 4 | Ambedkar, CARE, Narayana, AIIMS |
| Pregnancy Emergency | 3 | Ambedkar, CARE, AIIMS |
| Other | 4 | Ambedkar, CARE, Narayana, AIIMS |
No category currently returns zero eligible hospitals **at Raipur centre**. Away from these four hospitals (e.g. Bhilai) results are
far-away Raipur hospitals; nothing near Bhilai/Durg/Naya Raipur is evidenced.
Every result is "listed present, not manually verified"; the API says so in `warnings`.

## Still incomplete / limitations
- **Only 4 of 135 hospitals have capability evidence.** The target of 10–15 enriched hospitals was not reached (see ENRICHMENT_REPORT.md).
- Coordinates for 134 hospitals come from a third-party listing (origin not stated, not confirmed OSM) and are unverified; 134 lack address/phone.
- Evidence was read from search-engine excerpts of the cited pages, not by opening and archiving each page. Some is dated (AIIMS CT/OT: 2015 report).
  Facilities listed on a website can be out of service; nothing here proves current operation or availability.
- Coverage is Raipur city only. 21 Bhilai/Naya Raipur candidates without coordinates are in `data/raw/unlocated_candidates.csv`; Durg has none.
- Simulated: all resource availability (flagged `simulated`; none is currently seeded), hospital responses, journeys. No ambulance dispatch, no live traffic.
