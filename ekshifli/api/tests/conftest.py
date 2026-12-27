import os
import tempfile

# مخطط مستقل لكل عملية، فتعمل الاختبارات بالتوازي (pytest -n auto) على قاعدة واحدة
SCHEMA = "test_" + os.getenv("PYTEST_XDIST_WORKER", "main")
_URL = os.getenv("TEST_DATABASE_URL", "postgresql+psycopg://ekshifli:ekshifli@localhost:5432/ekshifli_test")
os.environ["DATABASE_URL"] = f"{_URL}?options=-csearch_path%3D{SCHEMA}"
os.environ["COOKIE_SECURE"] = "false"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["MEDIA_DIR"] = tempfile.mkdtemp()
os.environ.pop("ANTHROPIC_API_KEY", None)

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app import security
from app.db import Base, SessionLocal, engine
from app.main import app
from app.models import CarModel, User
from app.seed import seed_base


@pytest.fixture(scope="session", autouse=True)
def schema():
    with engine.begin() as c:
        c.execute(text(f"drop schema if exists {SCHEMA} cascade"))
        c.execute(text(f"create schema {SCHEMA}"))
    Base.metadata.create_all(engine)


@pytest.fixture(autouse=True)
def clean(schema):
    with engine.begin() as c:
        c.execute(text("truncate " + ", ".join(t.name for t in Base.metadata.sorted_tables) + " restart identity cascade"))
    with SessionLocal() as db:
        seed_base(db)


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


class Client(TestClient):
    def __init__(self):
        super().__init__(app, headers={"X-Requested-With": "ekshifli"})

    def ok(self, method, url, status=None, **kw):
        r = self.request(method, url, **kw)
        assert (r.status_code == status) if status else r.status_code < 300, f"{r.status_code}: {r.text}"
        return r.json()


_n = 0


@pytest.fixture
def signup():
    def make(role="customer", name="مستخدم", approve=True, **business):
        global _n
        _n += 1
        c = Client()
        c.phone = f"092{_n:07d}"
        c.user = c.ok("POST", "/api/auth/register", json={"name": name, "phone": c.phone, "password": "password-1", "role": role, "accept_terms": True})
        if role != "customer":
            body = {"name": f"{name} {_n}", "city": "طرابلس", "phone": c.phone} | business
            c.business = c.ok("PUT", "/api/partner/business", json=body)
            if approve:
                from app.models import Business

                with SessionLocal() as s:
                    s.get(Business, c.business["id"]).status = "approved"
                    s.commit()
        return c

    return make


@pytest.fixture
def admin():
    with SessionLocal() as s:
        s.add(User(name="مدير", phone="0999999999", password_hash=security.hash_password("password-1"), role="admin"))
        s.commit()
    c = Client()
    c.ok("POST", "/api/auth/login", json={"phone": "0999999999", "password": "password-1"})
    return c


@pytest.fixture
def guest():
    return Client()


@pytest.fixture
def elantra(db):
    return db.scalar(select(CarModel.id).where(CarModel.name_en == "Elantra"))
