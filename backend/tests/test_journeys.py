from tests.conftest import hdr
from tests.helpers import P, STROKE_PREF, STROKE_REQ, add_hospital, all_caps
from tests.test_api import staff_for
from tests.test_matching import STROKE, rec

JB = lambda hid, **kw: {"category_code": "stroke", "hospital_id": hid, "latitude": P[0], "longitude": P[1], **kw}


def setup_world(client):
    a = add_hospital("A", 0.02, {**all_caps(STROKE_REQ), **all_caps(STROKE_PREF)})
    b = add_hospital("B", 0.05, all_caps(STROKE_REQ))
    c = add_hospital("C-unconfirmed", 0.01)
    return a, b, c


def test_full_flow_recommend_select_journey_staff_status(client, admin, patient, use_osrm):
    use_osrm(); a, b, c = setup_world(client)
    r = rec(client, patient); top = r["recommendations"][0]["hospital_id"]
    s = client.post("/journeys", json=JB(top, recommendation_id=r["recommendation_id"], patient_context={"age": 61}), headers=patient)
    assert s.status_code == 201, s.text
    j = s.json()
    assert j["status"] == "pending" and j["status_label"] == "REQUESTED" and j["hospital"]["id"] == top
    assert j["algorithm_version"] == r["algorithm_version"] and j["recommendation_context"]["selected_rank"] == 1
    assert j["recommendation_context"]["was_primary"] and j["warnings"] == []
    # integrated with the Phase 1 request workflow
    req = client.get(f"/requests/{j['request_id']}", headers=patient).json()
    assert req["hospital_id"] == top and req["status"] == "pending"
    staff = staff_for(client, admin, top)
    inc = client.get("/hospital/requests", headers=staff).json(); assert [x["id"] for x in inc] == [j["request_id"]]
    client.post(f"/hospital/requests/{j['request_id']}/respond", json={"decision": "accepted"}, headers=staff)
    assert client.get(f"/journeys/{j['id']}", headers=patient).json()["status_label"] == "HOSPITAL_ACCEPTED"
    p = client.post(f"/hospital/requests/{j['request_id']}/status", json={"status": "preparing"}, headers=staff).json()
    assert p["status"] == "preparing"
    for st, lab in (("en_route", "EN_ROUTE"), ("arrived", "ARRIVED"), ("completed", "COMPLETED")):
        client.post(f"/hospital/requests/{j['request_id']}/status", json={"status": st}, headers=staff)
        assert client.get(f"/journeys/{j['id']}", headers=patient).json()["status_label"] == lab
    assert client.get("/journeys/active", headers=patient).json() is None  # terminal -> no active journey


def test_route_alternatives_all_go_to_selected_hospital(client, patient, use_osrm):
    use_osrm(); a, *_ = setup_world(client)
    j = client.post("/journeys", json=JB(a), headers=patient).json()
    rt = j["route"]; assert rt["source"] == "osrm" and len(rt["routes"]) == 2 and rt["destination"]["hospital_id"] == a
    assert [r["is_primary"] for r in rt["routes"]] == [True, False] and rt["primary_route_id"] == "route-0"
    hosp = client.get(f"/hospitals/{a}").json()
    for r in rt["routes"]:
        assert r["geometry"]["coordinates"][-1] == [hosp["longitude"], hosp["latitude"]] and r["distance_km"] > 0 and r["duration_min"] > 0
    assert any("No live traffic" in w for w in rt["warnings"])
    pv = client.post("/routes/preview", json={"latitude": P[0], "longitude": P[1], "hospital_id": a, "alternatives": False}, headers=patient).json()
    assert len(pv["routes"]) == 1


def test_route_fallback_when_osrm_down_has_no_fake_geometry(client, patient, use_osrm):
    use_osrm("500"); a, *_ = setup_world(client)
    rt = client.post("/journeys", json=JB(a), headers=patient).json()["route"]
    assert rt["source"] == "fallback_estimate" and rt["routes"][0]["geometry"] is None
    assert rt["routes"][0]["direct_line"] and "Approximation" in rt["warnings"][0]


def test_idempotency_and_duplicate_protection(client, patient):
    a, b, _ = setup_world(client)
    h = {**patient, "Idempotency-Key": "abc123"}
    j1 = client.post("/journeys", json=JB(a), headers=h); j2 = client.post("/journeys", json=JB(a), headers=h)
    assert (j1.status_code, j2.status_code) == (201, 200) and j1.json()["id"] == j2.json()["id"]
    j3 = client.post("/journeys", json=JB(a), headers=patient)  # no key, same hospital -> same active journey
    assert j3.status_code == 200 and j3.json()["id"] == j1.json()["id"]
    assert len(client.get("/requests/mine", headers=patient).json()) == 1
    j4 = client.post("/journeys", json=JB(b), headers=patient)  # different hospital -> must use explicit change
    assert j4.status_code == 409 and "change-destination" in str(j4.json())


def test_unconfirmed_selection_allowed_but_warned(client, patient):
    a, b, c = setup_world(client)
    r = rec(client, patient)
    assert c not in [x["hospital_id"] for x in r["recommendations"]]
    j = client.post("/journeys", json=JB(c, recommendation_id=r["recommendation_id"]), headers=patient)
    assert j.status_code == 201
    assert any("not in the recommendation list" in w or "NOT confirmed" in w for w in j.json()["warnings"])
    assert j.json()["recommendation_context"]["selected_eligibility"] == "not_listed"


def test_bad_inputs(client, patient):
    a, *_ = setup_world(client)
    assert client.post("/journeys", json=JB(9999), headers=patient).status_code == 404
    assert client.post("/journeys", json={**JB(a), "category_code": "nope"}, headers=patient).status_code == 422
    assert client.post("/journeys", json={**JB(a), "recommendation_id": "missing"}, headers=patient).status_code == 404
    other = hdr(client.post("/auth/guest").json()["access_token"])
    r = rec(client, other)
    assert client.post("/journeys", json=JB(a, recommendation_id=r["recommendation_id"]), headers=patient).status_code == 404  # not yours
    assert client.post("/journeys", json=JB(a, recommendation_id=r["recommendation_id"], category_code="burns"), headers=other).status_code == 422


def test_destination_never_changes_automatically_only_explicitly(client, admin, patient):
    a, b, _ = setup_world(client)
    r = rec(client, patient)
    j = client.post("/journeys", json=JB(a, recommendation_id=r["recommendation_id"]), headers=patient).json()
    sa = staff_for(client, admin, a); sb = staff_for(client, admin, b, "sb@t.demo")
    client.post(f"/hospital/requests/{j['request_id']}/respond", json={"decision": "accepted", "note": "come"}, headers=sa)
    # availability/capability changes elsewhere and at the destination do not move the journey
    client.put(f"/hospitals/{a}/capabilities", json={"capability_code": "icu_bed", "status": "missing"}, headers=sa)
    client.put(f"/hospitals/{b}/resources", json={"resource_code": "icu_bed", "available": 9, "total": 9}, headers=sb)
    rec(client, patient)  # re-running matching changes nothing on the journey
    cur = client.get(f"/journeys/{j['id']}", headers=patient).json()
    assert cur["hospital"]["id"] == a and cur["status"] == "accepted"
    assert client.get(f"/hospital/requests", headers=sb).json() == []
    # deliberate change
    assert client.post(f"/journeys/{j['id']}/change-destination", json={"hospital_id": a}, headers=patient).status_code == 409
    c = client.post(f"/journeys/{j['id']}/change-destination", json={"hospital_id": b, "reason": "ICU full per phone call"}, headers=patient)
    assert c.status_code == 200, c.text
    c = c.json()
    assert c["hospital"]["id"] == b and c["request_id"] == j["request_id"] and c["status"] == "pending"
    assert c["route"]["destination"]["hospital_id"] == b
    h = c["destination_history"][0]; assert (h["from_hospital_id"], h["to_hospital_id"], h["reason"]) == (a, b, "ICU full per phone call")
    assert h["previous_hospital_responses"][0]["note"] == "come"
    req = client.get(f"/requests/{j['request_id']}", headers=patient).json()
    assert req["hospital_id"] == b and req["responses"] == []  # new hospital does not inherit A's acceptance
    assert client.get("/hospital/requests", headers=sa).json() == []
    assert len(client.get("/hospital/requests", headers=sb).json()) == 1
    assert client.post(f"/hospital/requests/{j['request_id']}/respond", json={"decision": "accepted"}, headers=sa).status_code == 403


def test_cancel_and_terminal_rules(client, patient):
    a, b, _ = setup_world(client)
    j = client.post("/journeys", json=JB(a), headers=patient).json()
    c = client.post(f"/journeys/{j['id']}/cancel", headers=patient).json(); assert c["status_label"] == "CANCELLED"
    assert client.post(f"/journeys/{j['id']}/cancel", headers=patient).status_code == 409
    assert client.post(f"/journeys/{j['id']}/change-destination", json={"hospital_id": b}, headers=patient).status_code == 409
    assert client.post(f"/journeys/{j['id']}/depart", headers=patient).status_code == 409
    n = client.post("/journeys", json=JB(b), headers=patient); assert n.status_code == 201  # can start a new one after cancel


def test_access_control(client, admin, patient):
    a, b, _ = setup_world(client)
    j = client.post("/journeys", json=JB(a), headers=patient).json()
    stranger = hdr(client.post("/auth/guest").json()["access_token"])
    assert client.get(f"/journeys/{j['id']}", headers=stranger).status_code == 403
    assert client.post(f"/journeys/{j['id']}/cancel", headers=stranger).status_code == 403
    sb = staff_for(client, admin, b)
    assert client.get(f"/journeys/{j['id']}", headers=sb).status_code == 403  # other hospital's staff
    sa = staff_for(client, admin, a, "sa@t.demo")
    assert client.get(f"/journeys/{j['id']}", headers=sa).status_code == 200
    assert client.post(f"/journeys/{j['id']}/cancel", headers=sa).status_code == 403  # staff can't cancel for patient
    assert client.get(f"/journeys/{j['id']}/route", headers=sa).status_code == 200


def test_depart_and_location_requires_consent(client, admin, patient, use_osrm):
    use_osrm(); a, *_ = setup_world(client); sa = staff_for(client, admin, a)
    j = client.post("/journeys", json=JB(a), headers=patient).json(); jid = j["id"]
    d = client.post(f"/journeys/{jid}/depart", headers=patient).json()
    assert d["patient_departed"] and d["status"] == "pending"  # departure does not fake a hospital response
    loc = {"latitude": P[0] + .005, "longitude": P[1]}
    assert client.put(f"/journeys/{jid}/location", json=loc, headers=patient).status_code == 403  # no consent
    assert client.put(f"/journeys/{jid}/location-consent", json={"granted": True}, headers=patient).json()["location_sharing"]["consent"]
    with client.websocket_connect(f"/ws/hospitals/{a}?token={sa['Authorization'].split()[1]}") as ws:
        out = client.put(f"/journeys/{jid}/location", json=loc, headers=patient).json()
        assert out["location_sharing"]["last_location"]["latitude"] == loc["latitude"]
        assert ws.receive_json()["event"] == "journey.location"
    rt = client.get(f"/journeys/{jid}/route?refresh=true", headers=patient).json()
    assert rt["origin"]["latitude"] == loc["latitude"]  # refreshed from consented current location
    assert client.put(f"/journeys/{jid}/location", json={"latitude": 200, "longitude": 0}, headers=patient).status_code == 422
    rev = client.put(f"/journeys/{jid}/location-consent", json={"granted": False}, headers=patient).json()
    assert "last_location" not in rev["location_sharing"]  # revoking erases stored position
    assert client.put(f"/journeys/{jid}/location", json=loc, headers=patient).status_code == 403
