"""
OSM hospital import pipeline (Raipur region, ~70 km).
  python -m scripts.import_hospitals --fetch            # query Overpass, save raw JSON to data/osm_raw.json, import
  python -m scripts.import_hospitals --file data/osm_raw.json   # import from saved Overpass JSON
Records are normalized, deduplicated, tagged with provenance, and imported idempotently.
Manually verified hospitals are never overwritten. Nothing is fabricated; capabilities stay unknown.
"""
import argparse, json, re, sys
from datetime import datetime, timezone
import httpx
from app.db import SessionLocal
from app.geo import haversine_km
from app.models import Hospital

CENTER = (21.2514, 81.6296)
RADIUS_M = 70000
OVERPASS = "https://overpass-api.de/api/interpreter"
QUERY = f"""[out:json][timeout:90];
(nwr["amenity"="hospital"](around:{RADIUS_M},{CENTER[0]},{CENTER[1]});
 nwr["healthcare"="hospital"](around:{RADIUS_M},{CENTER[0]},{CENTER[1]}););
out center tags;"""


def fetch() -> dict:
    r = httpx.post(OVERPASS, data={"data": QUERY}, timeout=120, headers={"User-Agent": "GoldenHour-hackathon/0.1"})
    r.raise_for_status()
    return r.json()


def norm_name(n: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", n.lower()).strip()


def normalize(el: dict) -> dict | None:
    t = el.get("tags", {})
    name = (t.get("name:en") or t.get("name") or "").strip()
    lat = el.get("lat") or el.get("center", {}).get("lat")
    lon = el.get("lon") or el.get("center", {}).get("lon")
    if not name or lat is None or lon is None:
        return None  # unnamed/unlocated records are skipped, never invented
    addr = ", ".join(filter(None, [t.get("addr:housenumber"), t.get("addr:street"), t.get("addr:suburb"),
                                   t.get("addr:city"), t.get("addr:postcode")])) or t.get("addr:full")
    phone = t.get("phone") or t.get("contact:phone")
    web = t.get("website") or t.get("contact:website")
    needs_review = not addr or not phone
    return dict(name=name, latitude=float(lat), longitude=float(lon), address=addr, city=t.get("addr:city"),
                phone=phone, website=web, source="osm", source_ref=f"{el['type']}/{el['id']}",
                verification_status="needs_review" if needs_review else "imported_unverified")


def dedupe(records: list[dict]) -> tuple[list[dict], int]:
    kept, dropped = [], 0
    for r in records:
        dup = next((k for k in kept if norm_name(k["name"]) == norm_name(r["name"]) and
                    haversine_km(k["latitude"], k["longitude"], r["latitude"], r["longitude"]) < 0.15), None)
        if dup:
            dropped += 1
            for f in ("address", "phone", "website", "city"):  # fill gaps only
                dup[f] = dup[f] or r[f]
        else:
            kept.append(r)
    return kept, dropped


def run(raw: dict, db) -> dict:
    now = datetime.now(timezone.utc)
    recs = [r for r in (normalize(e) for e in raw.get("elements", [])) if r]
    skipped = len(raw.get("elements", [])) - len(recs)
    recs, dups = dedupe(recs)
    s = dict(raw_elements=len(raw.get("elements", [])), skipped_unusable=skipped, duplicates_merged=dups,
             inserted=0, updated=0, protected_manual=0, needs_review=0)
    for r in recs:
        h = db.query(Hospital).filter_by(source="osm", source_ref=r["source_ref"]).first()
        if h:
            if h.verification_status == "manually_verified":
                s["protected_manual"] += 1
                continue
            for k, v in r.items():
                if k != "verification_status" and v is not None:
                    setattr(h, k, v)
            h.verification_status, h.collected_at = r["verification_status"], now
            s["updated"] += 1
        else:
            db.add(Hospital(**r, collected_at=now)); s["inserted"] += 1
        s["needs_review"] += r["verification_status"] == "needs_review"
    db.commit()
    return s


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true"); ap.add_argument("--file")
    a = ap.parse_args()
    if a.fetch:
        raw = fetch(); json.dump(raw, open("data/osm_raw.json", "w"))
    elif a.file:
        raw = json.load(open(a.file))
    else:
        sys.exit("Use --fetch or --file")
    with SessionLocal() as db:
        print(json.dumps(run(raw, db), indent=2))
