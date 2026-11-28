"""Additive endpoints used by the Phase 5 frontend dashboard: /hospital/me and /hospital/requests/{id}/journey."""
from tests.conftest import hdr
from tests.helpers import add_hospital, all_caps
from tests.test_api import staff_for
from tests.test_journeys import JB, setup_world
from tests.test_matching import rec


def _journey(client, patient):
    a, b, c = setup_world(client)
    r = rec(client, patient)
    top = r["recommendations"][0]["hospital_id"]
    j = client.post("/journeys", json=JB(top, recommendation_id=r["recommendation_id"]), headers=patient).json()
    return top, j


def test_hospital_me_is_scoped_and_role_restricted(client, admin, patient, use_osrm):
    use_osrm(); top, _ = _journey(client, patient)
    staff = staff_for(client, admin, top)
    me = client.get("/hospital/me", headers=staff)
    assert me.status_code == 200 and me.json()["id"] == top and "capabilities" in me.json()
    assert client.get("/hospital/me", headers=patient).status_code == 403
    assert client.get("/hospital/me").status_code == 401


def test_request_journey_isolation_and_consent_gating(client, admin, patient, use_osrm):
    use_osrm(); top, j = _journey(client, patient)
    staff = staff_for(client, admin, top)
    other = add_hospital("Other", 0.3, all_caps(["emergency_24x7"]))
    other_staff = staff_for(client, admin, other, email="other.staff@goldenhour.demo")
    got = client.get(f"/hospital/requests/{j['request_id']}/journey", headers=staff)
    assert got.status_code == 200 and got.json()["id"] == j["id"]
    assert got.json()["location_sharing"]["consent"] is False and "last_location" not in got.json()["location_sharing"]
    assert client.get(f"/hospital/requests/{j['request_id']}/journey", headers=other_staff).status_code == 403
    assert client.get(f"/hospital/requests/{j['request_id']}/journey", headers=patient).status_code == 403
    # after consent + a location update, the owning hospital sees the point
    client.put(f"/journeys/{j['id']}/location-consent", json={"granted": True}, headers=patient)
    client.put(f"/journeys/{j['id']}/location", json={"latitude": 21.25, "longitude": 81.63}, headers=patient)
    ls = client.get(f"/hospital/requests/{j['request_id']}/journey", headers=staff).json()["location_sharing"]
    assert ls["consent"] is True and ls["last_location"]["latitude"] == 21.25
