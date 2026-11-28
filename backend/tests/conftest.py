import os, tempfile
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"
import pytest
from fastapi.testclient import TestClient
from app.db import Base, SessionLocal, engine
from app.main import app
from scripts.seed import seed
from app.services.routing import RoutingService, get_routing_service


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine); Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed(db)
    with TestClient(app) as c:
        yield c


def hdr(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture()
def admin(client):
    r = client.post("/auth/login", json={"email": "admin@goldenhour.demo", "password": "admin12345"})
    return hdr(r.json()["access_token"])


@pytest.fixture(autouse=True)
def offline_routing():
    """Default: no network. Tests needing OSRM override with tests.helpers.FakeOSRM."""
    app.dependency_overrides[get_routing_service] = lambda: _OFFLINE
    yield
    app.dependency_overrides.pop(get_routing_service, None)


_OFFLINE = RoutingService(None)


@pytest.fixture()
def use_osrm():
    from tests.helpers import FakeOSRM
    def _use(mode="ok", **kw):
        f = FakeOSRM(mode, **kw); svc = f.service()
        app.dependency_overrides[get_routing_service] = lambda: svc
        return f
    return _use


@pytest.fixture()
def patient(client):
    return hdr(client.post("/auth/guest").json()["access_token"])
