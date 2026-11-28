"""
Export the CURRENT database state (hospitals + capability evidence) and a matching-outcome summary.
  python -m scripts.export_dataset
Writes data/processed/hospitals_export.{csv,json} and data/processed/dataset_summary.json
Matching outcomes are computed by the real matching service with the OFFLINE routing fallback (no network).
"""
import csv, json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy.orm import selectinload
from app.constants import EMERGENCY_CATEGORIES
from app.db import SessionLocal
from app.models import Hospital
from app.services.matching import recommend
from app.services.routing import RoutingService

OUT = Path("data/processed")
CENTER = (21.2514, 81.6296)  # Raipur centre


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with SessionLocal() as db:
        hs = db.query(Hospital).options(selectinload(Hospital.capabilities)).order_by(Hospital.id).all()
        recs = []
        for h in hs:
            caps = {c.capability_code: c for c in h.capabilities}
            recs.append(dict(
                id=h.id, name=h.name, latitude=h.latitude, longitude=h.longitude, address=h.address, city=h.city,
                phone=h.phone, website=h.website, hospital_type=h.hospital_type, verification_status=h.verification_status,
                source=h.source, source_ref=h.source_ref, source_url=h.source_url, data_flags=h.data_flags or [],
                capabilities=[dict(code=c.capability_code, status=c.status, verified=c.verified, evidence=c.evidence)
                              for c in sorted(h.capabilities, key=lambda c: c.capability_code)],
                capabilities_present=sorted(k for k, c in caps.items() if c.status == "present"),
                capabilities_missing=sorted(k for k, c in caps.items() if c.status == "missing"),
                capability_status_for_all_others="unknown"))
        match = {}
        svc = RoutingService(None)
        for code, label, req, pref in EMERGENCY_CATEGORIES:
            r = recommend(db, svc, *CENTER, code)
            match[code] = dict(label=label, required=r.emergency_category.required, eligible_count=r.eligible_count,
                               candidate_count=r.candidate_count, search_radius_km=r.search_radius_km,
                               eligible=[x.name for x in r.recommendations],
                               fallback_shown=[x.name for x in r.fallback_hospitals][:3])
    cols = ["id", "name", "latitude", "longitude", "address", "city", "phone", "website", "hospital_type", "verification_status",
            "source", "source_ref", "source_url", "capabilities_present", "capabilities_missing", "data_flags"]
    with (OUT / "hospitals_export.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, cols); w.writeheader()
        for r in recs:
            w.writerow({**{c: r[c] for c in cols}, "capabilities_present": ";".join(r["capabilities_present"]),
                        "capabilities_missing": ";".join(r["capabilities_missing"]), "data_flags": ";".join(r["data_flags"])})
    (OUT / "hospitals_export.json").write_text(json.dumps(recs, indent=1, ensure_ascii=False))
    ev = [r for r in recs if r["capabilities"]]
    summ = dict(
        generated_at=datetime.now(timezone.utc).isoformat(), hospitals_in_database=len(recs),
        hospitals_with_capability_evidence=len(ev), capability_rows=sum(len(r["capabilities"]) for r in recs),
        capability_rows_present=sum(c["status"] == "present" for r in recs for c in r["capabilities"]),
        capability_rows_missing=sum(c["status"] == "missing" for r in recs for c in r["capabilities"]),
        capability_rows_manually_verified=sum(c["verified"] for r in recs for c in r["capabilities"]),
        hospitals_all_capabilities_unknown=len(recs) - len(ev),
        hospitals_with_address=sum(bool(r["address"]) for r in recs), hospitals_with_phone=sum(bool(r["phone"]) for r in recs),
        hospitals_with_website=sum(bool(r["website"]) for r in recs),
        by_verification_status=dict(Counter(r["verification_status"] for r in recs)),
        evidenced_hospitals={r["name"]: r["capabilities_present"] for r in ev},
        categories_with_eligible=[k for k, v in match.items() if v["eligible_count"]],
        categories_without_eligible=[k for k, v in match.items() if not v["eligible_count"]], matching_at_raipur_centre=match)
    (OUT / "dataset_summary.json").write_text(json.dumps(summ, indent=1))
    print(json.dumps({k: v for k, v in summ.items() if k != "matching_at_raipur_centre"}, indent=1))


if __name__ == "__main__":
    main()
