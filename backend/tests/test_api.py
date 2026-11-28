from tests.conftest import hdr

H = {"name": "TEST Hospital A", "latitude": 21.25, "longitude": 81.63, "address": "Test Rd"}


def mk_hospital(client, admin, **kw):
    r = client.post("/hospitals", json={**H, **kw}, headers=admin); assert r.status_code == 201, r.text
    return r.json()


def staff_for(client, admin, hid, email="staff@t.demo"):
    assert client.post(f"/hospitals/{hid}/staff", json={"email": email, "password": "password123"}, headers=admin).status_code == 201
    return hdr(client.post("/auth/login", json={"email": email, "password": "password123"}).json()["access_token"])


def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "database": "ok"}


def test_auth_flow(client):
    r = client.post("/auth/register", json={"email": "a@b.co", "password": "password123"}); assert r.status_code == 201
    assert client.post("/auth/register", json={"email": "a@b.co", "password": "password123"}).status_code == 409
    assert client.post("/auth/login", json={"email": "a@b.co", "password": "wrongpass1"}).status_code == 401
    t = r.json()
    assert client.get("/auth/me", headers=hdr(t["access_token"])).json()["role"] == "patient"
    r2 = client.post("/auth/refresh", json={"refresh_token": t["refresh_token"]}); assert r2.status_code == 200
    assert client.post("/auth/refresh", json={"refresh_token": t["refresh_token"]}).status_code == 401  # rotated
    g = client.post("/auth/guest").json(); assert g["role"] == "guest"
    assert client.get("/auth/me").status_code == 401


def test_hospital_crud_nearby_and_rbac(client, admin):
    p = client.post("/auth/guest").json()["access_token"]
    assert client.post("/hospitals", json=H, headers=hdr(p)).status_code == 403
    h = mk_hospital(client, admin)
    mk_hospital(client, admin, name="TEST Far", latitude=23.5, longitude=81.63)
    assert client.get(f"/hospitals/{h['id']}").json()["name"] == "TEST Hospital A"
    assert client.patch(f"/hospitals/{h['id']}", json={"phone": "123"}, headers=admin).json()["phone"] == "123"
    near = client.get("/hospitals/nearby", params={"lat": 21.25, "lon": 81.6, "radius_km": 70}).json()
    assert [n["name"] for n in near] == ["TEST Hospital A"] and near[0]["distance_km"] > 0
    assert client.delete(f"/hospitals/{h['id']}", headers=admin).status_code == 204
    assert client.get(f"/hospitals/{h['id']}").status_code == 404


def test_capabilities_and_resources(client, admin):
    h = mk_hospital(client, admin); hid = h["id"]
    s = staff_for(client, admin, hid)
    other = mk_hospital(client, admin, name="TEST B", latitude=21.3)
    assert client.put(f"/hospitals/{other['id']}/capabilities", json={"capability_code": "icu_bed", "status": "present"}, headers=s).status_code == 403
    assert client.put(f"/hospitals/{hid}/capabilities", json={"capability_code": "bogus", "status": "present"}, headers=s).status_code == 422
    c = client.put(f"/hospitals/{hid}/capabilities", json={"capability_code": "icu_bed", "status": "unknown"}, headers=s)
    assert c.json()["status"] == "unknown"  # unknown stays unknown
    r = client.put(f"/hospitals/{hid}/resources", json={"resource_code": "icu_bed", "available": 3, "total": 10}, headers=s).json()
    assert r["simulated"] is True and "SIMULATED" in r["label"]
    client.put(f"/hospitals/{hid}/resources", json={"resource_code": "icu_bed", "available": 2, "total": 10}, headers=s)
    assert len(client.get(f"/hospitals/{hid}/resources/history").json()) == 2
    assert client.get(f"/hospitals/{hid}").json()["resources"][0]["available"] == 2


def test_request_lifecycle(client, admin):
    hid = mk_hospital(client, admin)["id"]; s = staff_for(client, admin, hid)
    other = mk_hospital(client, admin, name="TEST B", latitude=21.3)["id"]
    s_other = staff_for(client, admin, other, "s2@t.demo")
    pt = hdr(client.post("/auth/guest").json()["access_token"])
    assert len(client.get("/categories").json()) == 8
    body = {"category_code": "stroke", "hospital_id": hid, "latitude": 21.2, "longitude": 81.6, "patient_context": {"age": 60}}
    assert client.post("/requests", json={**body, "category_code": "nope"}, headers=pt).status_code == 422
    rq = client.post("/requests", json=body, headers=pt); assert rq.status_code == 201
    rid = rq.json()["id"]; assert rq.json()["status"] == "pending" and "112" in rq.json()["notice"]
    assert len(client.get("/hospital/requests", headers=s).json()) == 1
    assert client.get("/hospital/requests", headers=s_other).json() == []
    assert client.post(f"/hospital/requests/{rid}/respond", json={"decision": "accepted"}, headers=s_other).status_code == 403
    assert client.post(f"/hospital/requests/{rid}/status", json={"status": "arrived"}, headers=s).status_code == 409  # not accepted yet
    a = client.post(f"/hospital/requests/{rid}/respond", json={"decision": "accepted", "note": "Ready"}, headers=s).json()
    assert a["status"] == "accepted" and a["responses"][0]["note"] == "Ready"
    assert client.post(f"/hospital/requests/{rid}/respond", json={"decision": "declined"}, headers=s).status_code == 409
    for st in ("en_route", "arrived", "completed"):
        assert client.post(f"/hospital/requests/{rid}/status", json={"status": st}, headers=s).json()["status"] == st
    assert client.get(f"/requests/{rid}", headers=pt).json()["status"] == "completed"
    stranger = hdr(client.post("/auth/guest").json()["access_token"])
    assert client.get(f"/requests/{rid}", headers=stranger).status_code == 403
    rid2 = client.post("/requests", json=body, headers=pt).json()["id"]
    assert client.post(f"/requests/{rid2}/cancel", headers=pt).json()["status"] == "cancelled"
    assert client.post(f"/hospital/requests/{rid2}/respond", json={"decision": "declined"}, headers=s).status_code == 409


def test_websocket_updates(client, admin):
    hid = mk_hospital(client, admin)["id"]; s = staff_for(client, admin, hid)
    ptok = client.post("/auth/guest").json()["access_token"]; stok = s["Authorization"].split()[1]
    rid = client.post("/requests", json={"category_code": "burns", "hospital_id": hid, "latitude": 21.2, "longitude": 81.6}, headers=hdr(ptok)).json()["id"]
    with client.websocket_connect(f"/ws/requests/{rid}?token={ptok}") as wp, \
         client.websocket_connect(f"/ws/hospitals/{hid}?token={stok}") as wh:
        client.post(f"/hospital/requests/{rid}/respond", json={"decision": "accepted"}, headers=s)
        assert wp.receive_json()["status"] == "accepted"
        assert wh.receive_json()["event"] == "request.responded"
