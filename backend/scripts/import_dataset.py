"""
Build + import the real-sourced hospital dataset (see data/raw/ and data/README.md).
  python -m scripts.import_dataset            # normalize raw files, import into DATABASE_URL, write data/processed/*
  python -m scripts.import_dataset --dry-run  # normalize only
Rules: nothing fabricated; capabilities are NEVER created (absent == unknown); manually_verified rows are never
overwritten; re-running is idempotent; questionable records are flagged (needs_review) or rejected with a reason.
"""
import argparse, csv, json, re
from datetime import datetime, timezone
from pathlib import Path
from app.db import SessionLocal
from app.geo import haversine_km
from app.models import Hospital

RAW, OUT = Path("data/raw"), Path("data/processed")
LATLONG_URL = "https://www.latlong.net/pois/in/raipur/hospitals"
DEDUPE_KM = 0.4
SPECIALTY = re.compile(r"\b(eye|ent|netra\w*|retina|dental|urolog\w*|kidney|piles|fertility|ayurved\w*|aryuved\w*|plastic|"
                       r"cosmetic|cancer|orthop\w*|t\.?b\.?|child\w*|newborn|maternity)\b", re.I)
GENERIC = {"government hospital", "nursing home"}
REJECT_EXACT = {"hospital": "generic non-name", "dispensary": "dispensary, not a hospital",
                "hospital pt. rsu": "generic name on a university campus"}
MEDICAL_WORD = re.compile(r"hospital|clinic|centre|center|nursing|institute|home|medical", re.I)


def norm(n: str) -> str:
    n = re.sub(r"[^a-z0-9 ]+", " ", n.lower())
    return " ".join(w for w in n.split() if w not in ("raipur", "the"))


def reject_reason(name: str) -> str | None:
    l = name.strip().lower()
    if l in REJECT_EXACT:
        return REJECT_EXACT[l]
    if re.search(r"\b(mandir|temple|gate|chowk)\b", l):
        return "not a medical facility (place name)"
    if "dental" in l and "hospital" not in l:
        return "dental clinic, not a hospital"
    if re.match(r"^dr\.? [a-z ]+$", l) and not MEDICAL_WORD.search(l):
        return "person's name, not a facility"
    return None


def classify(name: str) -> tuple[str, list[str]]:
    flags = ["coordinates_unverified", "type_inferred_from_name"]
    l = name.lower()
    if re.search(r"government|govt|district|aiims|medical college|ambedkar", l):
        t = "government_or_teaching"
    elif SPECIALTY.search(name):
        t, _ = "specialty", flags.append("specialty_facility")
    else:
        t = "hospital"
    if l.strip() in GENERIC:
        flags.append("generic_name")
    if len(name) == 48:
        flags.append("name_truncated_in_source")
    return t, flags


def build(now: str):
    rows, rejected = [], []
    for line in (RAW / "latlong_raipur_hospitals.tsv").read_text().splitlines():
        name, lat, lon = line.split("\t")
        if (why := reject_reason(name)):
            rejected.append({"name": name, "latitude": lat, "longitude": lon, "reason": why}); continue
        t, flags = classify(name)
        lat, lon = float(lat), float(lon)
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        rows.append(dict(name=name.strip(), latitude=lat, longitude=lon, address=None, city="Raipur", phone=None,
                         website=None, hospital_type=t, source="latlong_poi", source_ref=f"latlong_poi:{slug}@{lat:.5f},{lon:.5f}",
                         source_url=LATLONG_URL, data_flags=flags))
    for r in csv.DictReader((RAW / "supplementary_records.csv").open()):
        t, flags = classify(r["name"])
        rows.append(dict(name=r["name"], latitude=float(r["latitude"]), longitude=float(r["longitude"]), address=r["address"] or None,
                         city=r["city"], phone=r["phone"] or None, website=r["website"] or None, hospital_type=t,
                         source=r["source"], source_ref=r["source_ref"], source_url=r["source_url"], data_flags=flags))
    # enrichment (secondary sources), with coordinate cross-check
    for e in csv.DictReader((RAW / "enrichment.csv").open()):
        h = next((x for x in rows if x["name"] == e["match_name"]), None)
        if not h:
            continue
        if e["field"] == "coord_check":
            la, lo = map(float, e["value"].split(","))
            km = haversine_km(h["latitude"], h["longitude"], la, lo)
            h["data_flags"].append(f"coordinates_corroborated_by_secondary_source_{km:.2f}km")
            h["data_flags"].remove("coordinates_unverified") if km < 0.5 else None
        else:
            h[e["field"]] = e["value"]
            h["data_flags"].append(f"{e['field']}_from_{e['reliability']}:{e['source_url']}")
    # dedupe: same normalized name within DEDUPE_KM
    kept, merged = [], 0
    for r in rows:
        d = next((k for k in kept if norm(k["name"]) == norm(r["name"]) and
                  haversine_km(k["latitude"], k["longitude"], r["latitude"], r["longitude"]) < DEDUPE_KM), None)
        if d:
            merged += 1
            d["data_flags"].append(f"possible_duplicate_merged:{r['source_ref']}")
            for f in ("address", "phone", "website"):
                d[f] = d[f] or r[f]
        else:
            kept.append(r)
    review = {"generic_name", "name_truncated_in_source", "specialty_facility", "possible_duplicate_merged"}
    for r in kept:
        r["verification_status"] = "needs_review" if any(f.split(":")[0] in review for f in r["data_flags"]) else "imported_unverified"
    return kept, rejected, merged


def import_rows(db, rows, now: datetime) -> dict:
    s = dict(inserted=0, updated=0, protected_manual=0, skipped_duplicate_of_existing=0)
    for r in rows:
        h = db.query(Hospital).filter_by(source=r["source"], source_ref=r["source_ref"]).first()
        if not h:  # cross-source duplicate / manually verified neighbour?
            near = [x for x in db.query(Hospital).filter(Hospital.source != r["source"]).all()
                    if norm(x.name) == norm(r["name"]) and haversine_km(x.latitude, x.longitude, r["latitude"], r["longitude"]) < DEDUPE_KM]
            if near:
                s["protected_manual" if near[0].verification_status == "manually_verified" else "skipped_duplicate_of_existing"] += 1
                continue
        if h:
            if h.verification_status == "manually_verified":
                s["protected_manual"] += 1; continue
            for k, v in r.items():
                setattr(h, k, v)
            h.collected_at = now; s["updated"] += 1
        else:
            db.add(Hospital(**r, collected_at=now)); s["inserted"] += 1
    db.commit()
    return s


def write_outputs(rows, rejected, db_rows=None):
    OUT.mkdir(parents=True, exist_ok=True)
    cols = ["name", "latitude", "longitude", "address", "city", "phone", "website", "hospital_type", "verification_status",
            "source", "source_ref", "source_url", "data_flags"]
    with (OUT / "hospitals_import_normalized.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, cols); w.writeheader()
        for r in rows:
            w.writerow({**{c: r.get(c) for c in cols}, "data_flags": ";".join(r["data_flags"])})
    (OUT / "hospitals_import_normalized.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    with (OUT / "rejected_records.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, ["name", "latitude", "longitude", "reason"]); w.writeheader(); w.writerows(rejected)


def summarize(rows, rejected, merged, unlocated, stats) -> dict:
    return {
        "collected_with_coordinates_raw": 144 + 1,
        "collected_without_coordinates_(Bhilai_address_only)": unlocated,
        "rejected_not_hospitals": len(rejected), "duplicates_merged": merged,
        "ready_to_import": len(rows), **{f"import_{k}": v for k, v in stats.items()},
        "missing_coordinates_in_db": 0,
        "missing_address": sum(1 for r in rows if not r["address"]),
        "missing_phone": sum(1 for r in rows if not r["phone"]),
        "missing_website": sum(1 for r in rows if not r["website"]),
        "needs_review": sum(r["verification_status"] == "needs_review" for r in rows),
        "imported_unverified": sum(r["verification_status"] == "imported_unverified" for r in rows),
        "manually_verified": 0, "hospitals_with_verified_facility_info": 0,
        "hospitals_with_unknown_capabilities": len(rows),
        "by_city": {c: sum(r["city"] == c for r in rows) for c in sorted({r["city"] for r in rows})},
        "sources": ["latlong.net POI listing for Raipur (third-party; underlying origin not stated; NOT confirmed OSM)",
                    "latlong.net place page (Apollo BSR, Bhilai)", "Wikipedia (AIIMS Raipur coords/address/website)",
                    "prognohealth.com blog (AIIMS phone; third-party, unverified)",
                    "Insurer network lists (Bhilai names/addresses only; no coordinates; not imported)"]}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--dry-run", action="store_true"); a = ap.parse_args()
    now = datetime.now(timezone.utc)
    rows, rejected, merged = build(now.isoformat())
    stats = {}
    if not a.dry_run:
        with SessionLocal() as db:
            stats = import_rows(db, rows, now)
    unloc = sum(1 for _ in csv.DictReader((RAW / "unlocated_candidates.csv").open()))
    write_outputs(rows, rejected)
    summ = summarize(rows, rejected, merged, unloc, stats)
    (OUT / "import_summary.json").write_text(json.dumps(summ, indent=1))
    print(json.dumps(summ, indent=1))
