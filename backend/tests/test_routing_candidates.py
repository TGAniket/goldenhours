import httpx, pytest
from app.db import SessionLocal
from app.geo import haversine_km
from app.services.candidates import nearby_hospitals
from app.services.routing import FallbackEstimator, OSRMProvider, RoutingError, RoutingService
from tests.helpers import P, FakeOSRM, add_hospital


# ---- candidates ----
def test_haversine_raipur_bhilai(client):
    assert 20 < haversine_km(21.2514, 81.6296, 21.2094, 81.4285) < 23


def test_geographic_filter_and_ordering(client):
    near = add_hospital("near", 0.05); mid = add_hospital("mid", 0.2); far = add_hospital("far", 0.8)
    with SessionLocal() as db:
        r25 = nearby_hospitals(db, *P, 25); r100 = nearby_hospitals(db, *P, 100)
    assert [h.id for h, _ in r25] == [near, mid] and r25[0][1] < r25[1][1]
    assert {h.id for h, _ in r100} == {near, mid, far}


def test_bbox_corner_excluded_by_exact_distance(client):
    # inside the lat/lon bounding box of a 25 km radius, but ~35 km away diagonally
    add_hospital("corner", 0.22, dlon=0.23)
    with SessionLocal() as db:
        assert nearby_hospitals(db, *P, 25) == []


def test_empty_database_area(client):
    with SessionLocal() as db:
        assert nearby_hospitals(db, *P, 60) == []


# ---- OSRM provider ----
def test_osrm_route_success_with_alternatives_same_destination():
    f = FakeOSRM(); p = OSRMProvider("http://osrm.test", client=f.client)
    d = (P[0] + .1, P[1])
    routes = p.route_alternatives(P, d)
    assert len(routes) == 2 and routes[0].is_primary and not routes[1].is_primary
    for r in routes:
        assert r.source == "osrm" and r.geometry["type"] == "LineString"
        assert r.geometry["coordinates"][-1] == [d[1], d[0]]  # every alternative ends at the same destination


def test_osrm_matrix_one_request():
    f = FakeOSRM(); p = OSRMProvider("http://osrm.test", client=f.client)
    legs = p.distance_matrix(P, [(P[0] + .05, P[1]), (P[0] + .1, P[1])])
    assert f.calls == 1 and legs[0].duration_s < legs[1].duration_s and legs[0].source == "osrm"


@pytest.mark.parametrize("mode", ["500", "timeout", "html", "malformed"])
def test_osrm_failures_raise_routing_error(mode):
    p = OSRMProvider("http://osrm.test", client=FakeOSRM(mode).client)
    with pytest.raises(RoutingError):
        p.route(P, (P[0] + .1, P[1]))
    with pytest.raises(RoutingError):
        p.distance_matrix(P, [(P[0] + .1, P[1])])


# ---- service: fallback, cache, breaker ----
@pytest.mark.parametrize("mode", ["500", "timeout", "malformed"])
def test_service_falls_back_and_labels(mode):
    s = FakeOSRM(mode).service()
    legs = s.legs(P, [(P[0] + .1, P[1])]); assert legs[0].source == "fallback_estimate" and legs[0].distance_m > 11000
    r = s.route(P, (P[0] + .1, P[1]))[0]
    assert r.source == "fallback_estimate" and r.geometry is None  # no fabricated road geometry
    assert r.direct_line == [P, (P[0] + .1, P[1])]


def test_fallback_estimate_math():
    leg = FallbackEstimator().distance_matrix(P, [(P[0] + .1, P[1])])[0]
    km = haversine_km(*P, P[0] + .1, P[1]) * 1.35
    assert abs(leg.distance_m / 1000 - km) < .01 and abs(leg.duration_s / 3600 * 35 - km) < .01


def test_partial_leg_uses_per_item_fallback():
    s = FakeOSRM("partial").service()
    legs = s.legs(P, [(P[0] + .05, P[1]), (P[0] + .1, P[1])])
    assert [l.source for l in legs] == ["fallback_estimate", "osrm"]


def test_cache_avoids_repeat_requests_and_breaker_skips_dead_service():
    f = FakeOSRM(); s = f.service()
    d = [(P[0] + .1, P[1])]
    s.legs(P, d); s.legs(P, d); s.route(P, d[0]); s.route(P, d[0])
    assert f.calls == 2  # 1 matrix + 1 route, repeats served from cache
    f2 = FakeOSRM("500"); s2 = RoutingService(OSRMProvider("http://x", client=f2.client), breaker_seconds=60)
    s2.legs(P, d); s2.legs(P, [(P[0] + .2, P[1])]); s2.route(P, d[0])
    assert f2.calls == 1  # breaker open after first failure -> no more calls
