import os
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest

# Isolate the database before the app is imported by test modules.
_database_dir = TemporaryDirectory(prefix="aura-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_database_dir.name) / 'test.db'}"
os.environ["AURA_SESSION_SECRET"] = "isolated-test-configuration-only-123456"
os.environ["AURA_DEV_MODE"] = "false"

from web.aura_api import main


@pytest.fixture(autouse=True)
def clean_database(monkeypatch):
    main.Base.metadata.drop_all(main.engine)
    main.Base.metadata.create_all(main.engine)
    main._rate_windows.clear()
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)


@pytest.fixture
def mailbox(monkeypatch):
    deliveries = {}
    monkeypatch.setattr(
        main,
        "deliver_code",
        lambda email, code, purpose: deliveries.update({(email, purpose): code}),
    )
    return deliveries
