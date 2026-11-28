"""Replaceable routing layer. OSRM provider (public demo server by default) + explicit fallback estimator.
No live traffic, no ambulance-specific times: every number here is a static-network ESTIMATE."""
from __future__ import annotations
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
import httpx
from ..config import settings
from ..geo import haversine_km

Coord = tuple[float, float]  # (lat, lon)
DISCLAIMER = ("Estimate based on a static road network. No live traffic, road conditions or ambulance "
              "priority are considered. Actual travel time will differ.")
FALLBACK_NOTE = ("Approximation from straight-line distance (routing service unavailable). "
                 "Not a road route; real distance and time will be longer.")


class RoutingError(Exception):
    pass


@dataclass
class RouteOption:
    id: str
    distance_m: float
    duration_s: float
    geometry: dict | None          # GeoJSON LineString ([lon, lat] order) — None when not a real road route
    source: str                    # "osrm" | "fallback_estimate"
    is_primary: bool = False
    direct_line: list[Coord] | None = None  # fallback only: straight line hint, NOT a road route


@dataclass
class Leg:
    distance_m: float
    duration_s: float
    source: str


class RoutingProvider(ABC):
    @abstractmethod
    def route(self, origin: Coord, dest: Coord, alternatives: bool = False) -> list[RouteOption]: ...

    @abstractmethod
    def distance_matrix(self, origin: Coord, dests: list[Coord]) -> list[Leg | None]: ...

    def route_alternatives(self, origin: Coord, dest: Coord) -> list[RouteOption]:
        return self.route(origin, dest, alternatives=True)


class FallbackEstimator(RoutingProvider):
    CIRCUITY = 1.35   # road distance ≈ 1.35 × straight line (rough prototype constant)
    SPEED_KMH = 35.0

    def _leg(self, a: Coord, b: Coord) -> Leg:
        km = haversine_km(*a, *b) * self.CIRCUITY
        return Leg(km * 1000, km / self.SPEED_KMH * 3600, "fallback_estimate")

    def route(self, origin, dest, alternatives=False):
        leg = self._leg(origin, dest)
        return [RouteOption("route-0", leg.distance_m, leg.duration_s, None, "fallback_estimate", True,
                            direct_line=[origin, dest])]

    def distance_matrix(self, origin, dests):
        return [self._leg(origin, d) for d in dests]


class OSRMProvider(RoutingProvider):
    def __init__(self, base_url: str | None = None, timeout: float | None = None, client: httpx.Client | None = None):
        self.base = (base_url or settings.osrm_base_url).rstrip("/")
        self.client = client or httpx.Client(timeout=timeout or settings.osrm_timeout_s,
                                             headers={"User-Agent": "GoldenHour-hackathon/0.2"})

    @staticmethod
    def _coords(points: list[Coord]) -> str:
        return ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in points)

    def _get(self, path: str, params: dict) -> dict:
        try:
            r = self.client.get(f"{self.base}{path}", params=params)
            r.raise_for_status()
            data = r.json()
        except (httpx.HTTPError, ValueError) as e:
            raise RoutingError(f"OSRM request failed: {type(e).__name__}") from e
        if not isinstance(data, dict) or data.get("code") != "Ok":
            raise RoutingError("OSRM returned a non-Ok response")
        return data

    def route(self, origin, dest, alternatives=False):
        data = self._get(f"/route/v1/driving/{self._coords([origin, dest])}",
                         {"overview": "full", "geometries": "geojson", "alternatives": "true" if alternatives else "false"})
        out = []
        try:
            for i, r in enumerate(data["routes"]):
                geom = r["geometry"]
                if geom.get("type") != "LineString" or len(geom["coordinates"]) < 2:
                    raise ValueError
                out.append(RouteOption(f"route-{i}", float(r["distance"]), float(r["duration"]), geom, "osrm", i == 0))
        except (KeyError, TypeError, ValueError, AttributeError) as e:
            raise RoutingError("Malformed OSRM route response") from e
        if not out:
            raise RoutingError("OSRM returned no routes")
        return out

    def distance_matrix(self, origin, dests):
        n = len(dests)
        if n == 0:
            return []
        data = self._get(f"/table/v1/driving/{self._coords([origin, *dests])}",
                         {"sources": "0", "destinations": ";".join(str(i) for i in range(1, n + 1)),
                          "annotations": "duration,distance"})
        try:
            durs, dists = data["durations"][0], data["distances"][0]
            if len(durs) != n or len(dists) != n:
                raise ValueError
            return [Leg(float(d), float(t), "osrm") if d is not None and t is not None else None
                    for t, d in zip(durs, dists)]
        except (KeyError, TypeError, ValueError, IndexError) as e:
            raise RoutingError("Malformed OSRM table response") from e


class RoutingService:
    """Primary provider with TTL cache, failure circuit-breaker and per-item fallback."""
    def __init__(self, primary: RoutingProvider | None, fallback: RoutingProvider | None = None,
                 cache_ttl: float | None = None, breaker_seconds: float = 30.0):
        self.primary, self.fallback = primary, fallback or FallbackEstimator()
        self.ttl = settings.route_cache_ttl_s if cache_ttl is None else cache_ttl
        self.breaker_seconds = breaker_seconds
        self._cache: dict = {}
        self._down_until = 0.0

    @staticmethod
    def _k(c: Coord) -> tuple[float, float]:
        return (round(c[0], 4), round(c[1], 4))

    def _primary_ok(self) -> bool:
        return self.primary is not None and time.monotonic() >= self._down_until

    def _cached(self, key):
        hit = self._cache.get(key)
        if hit and time.monotonic() - hit[0] < self.ttl:
            return hit[1]
        return None

    def _fail(self):
        self._down_until = time.monotonic() + self.breaker_seconds

    def route(self, origin: Coord, dest: Coord, alternatives: bool = True) -> list[RouteOption]:
        key = ("route", self._k(origin), self._k(dest), alternatives)
        if (c := self._cached(key)):
            return c
        if self._primary_ok():
            try:
                res = self.primary.route(origin, dest, alternatives)
                self._cache[key] = (time.monotonic(), res)
                return res
            except RoutingError:
                self._fail()
        return self.fallback.route(origin, dest, alternatives)

    def legs(self, origin: Coord, dests: list[Coord]) -> list[Leg]:
        """One matrix request for all destinations; any missing/failed leg is replaced by a labelled fallback."""
        key = ("matrix", self._k(origin), tuple(self._k(d) for d in dests))
        if (c := self._cached(key)):
            return c
        legs: list[Leg | None] = [None] * len(dests)
        if dests and self._primary_ok():
            try:
                legs = self.primary.distance_matrix(origin, dests)
            except RoutingError:
                self._fail()
        fb = self.fallback.distance_matrix(origin, dests)
        out = [l if l is not None else fb[i] for i, l in enumerate(legs)]
        if any(l is not None and l.source == "osrm" for l in legs):
            self._cache[key] = (time.monotonic(), out)
        else:
            self._cache.pop(key, None)
        return out


_service: RoutingService | None = None


def get_routing_service() -> RoutingService:
    global _service
    if _service is None:
        _service = RoutingService(OSRMProvider())
    return _service
