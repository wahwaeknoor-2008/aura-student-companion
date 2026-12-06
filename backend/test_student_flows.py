from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from web.aura_api import main

client = TestClient(main.app)
EMAIL = "learner@university.edu"
PASSWORD = "a-long-test-passphrase"
DATA = dict(
    name="Learner",
    courseList=[],
    tasks=[],
    sessions=[],
    habits=[],
    memories=[],
    memoryOn=False,
    focusMinutes=25,
    reducedMotion=True,
)


def register(mailbox, email=EMAIL):
    assert client.post("/auth/register", json={"email": email}).status_code == 200
    verified = client.post(
        "/auth/verify", json={"email": email, "code": mailbox[email, "signup"]}
    )
    assert verified.status_code == 200
    return verified.json()["ticket"]


def account(mailbox, email=EMAIL):
    ticket = register(mailbox, email)
    assert (
        client.post(
            "/auth/complete-registration",
            json={"email": email, "password": PASSWORD, "ticket": ticket},
        ).status_code
        == 200
    )
    token = client.post(
        "/auth/login", json={"email": email, "password": PASSWORD}
    ).json()["access_token"]
    return {"Authorization": "Bearer " + token}


def test_verification_and_reset(mailbox):
    headers = account(mailbox)
    assert client.get("/auth/me", headers=headers).json()["email"] == EMAIL
    assert (
        client.post("/auth/forgot-password", json={"email": EMAIL}).status_code == 200
    )
    code = mailbox[EMAIL, "reset"]
    assert (
        client.post("/auth/verify", json={"email": EMAIL, "code": code}).status_code
        == 400
    )
    payload = {
        "email": EMAIL,
        "code": code,
        "new_password": "a-different-long-password",
    }
    assert client.post("/auth/reset-password", json=payload).status_code == 200
    assert client.post("/auth/reset-password", json=payload).status_code == 400
    assert client.get("/auth/me", headers=headers).status_code == 401
    assert (
        client.post(
            "/auth/login", json={"email": EMAIL, "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login", json={"email": EMAIL, "password": payload["new_password"]}
        ).status_code
        == 200
    )


def test_registration_requires_single_use_verified_ticket(mailbox):
    ticket = register(mailbox)
    payload = {"email": EMAIL, "password": PASSWORD}
    assert client.post("/auth/complete-registration", json=payload).status_code == 422
    payload["ticket"] = ticket
    assert client.post("/auth/complete-registration", json=payload).status_code == 200
    assert client.post("/auth/complete-registration", json=payload).status_code == 400


def test_workspace_isolation_and_conflict(mailbox):
    owner = account(mailbox)
    other = account(mailbox, "classmate@university.edu")
    assert client.get("/workspace").status_code == 401
    assert client.get("/workspace", headers=owner).json() == {
        "revision": 0,
        "data": None,
    }
    payload = {"revision": 0, "data": DATA}
    assert client.put("/workspace", headers=owner, json=payload).json() == {
        "revision": 1
    }
    assert client.put("/workspace", headers=owner, json=payload).status_code == 409
    assert client.get("/workspace", headers=other).json()["data"] is None
    payload.update(revision=1, data={**DATA, "name": "Updated"})
    assert client.put("/workspace", headers=owner, json=payload).json() == {
        "revision": 2
    }
    assert client.get("/workspace", headers=owner).json()["data"]["name"] == "Updated"
    assert client.put("/workspace", headers=owner, json=payload).status_code == 409


def test_email_unavailable_rolls_back():
    assert client.post("/auth/register", json={"email": EMAIL}).status_code == 503
    with main.SessionLocal() as db:
        assert db.query(main.Student).count() == 0
        assert db.query(main.Challenge).count() == 0


def test_code_attempt_limit(mailbox):
    assert client.post("/auth/register", json={"email": EMAIL}).status_code == 200
    code = mailbox[EMAIL, "signup"]
    wrong = "999999" if code != "999999" else "111111"
    for _ in range(5):
        assert (
            client.post(
                "/auth/verify", json={"email": EMAIL, "code": wrong}
            ).status_code
            == 400
        )
    assert (
        client.post("/auth/verify", json={"email": EMAIL, "code": code}).status_code
        == 400
    )


def test_chat_configuration_and_context(mailbox, monkeypatch):
    owner = account(mailbox)
    req = {
        "message": "Plan a study block",
        "memories": ["Show a worked example"],
        "planner": [
            {"title": "Review integration", "due": "2026-12-08", "priority": "High"}
        ],
    }
    assert client.post("/chat", json=req).status_code == 401
    assert client.post("/chat", headers=owner, json=req).status_code == 503
    monkeypatch.setenv("GEMINI_API_KEY", "test-placeholder")
    provider = MagicMock()
    provider.__enter__.return_value = provider
    provider.models.generate_content.return_value = SimpleNamespace(
        text="Begin with one worked example."
    )
    monkeypatch.setattr(main.genai, "Client", lambda **kw: provider)
    assert client.post("/chat", headers=owner, json=req).json() == {
        "reply": "Begin with one worked example."
    }
    contents = provider.models.generate_content.call_args.kwargs["contents"]
    assert "Review integration" in contents[-1].parts[0].text
    assert "Show a worked example" in contents[-1].parts[0].text
    provider.models.generate_content.return_value = SimpleNamespace(text="")
    assert client.post("/chat", headers=owner, json=req).status_code == 502


def test_handle_account_sync_recovery_and_isolation():
    created = client.post(
        "/auth/signup-username", json={"username": "River", "password": PASSWORD}
    )
    assert created.status_code == 201
    first = created.json()
    assert first["student"]["username"] == "river"
    assert first["student"]["email"] is None
    assert (
        client.post(
            "/auth/signup-username", json={"username": "river", "password": PASSWORD}
        ).status_code
        == 409
    )
    second = client.post(
        "/auth/login", json={"email": "RIVER", "password": PASSWORD}
    ).json()
    first_headers = {"Authorization": "Bearer " + first["access_token"]}
    second_headers = {"Authorization": "Bearer " + second["access_token"]}
    assert (
        client.put(
            "/workspace", headers=first_headers, json={"revision": 0, "data": DATA}
        ).status_code
        == 200
    )
    assert (
        client.get("/workspace", headers=second_headers).json()["data"]["name"]
        == "Learner"
    )
    assert (
        client.post(
            "/auth/recover-username",
            json={
                "username": "river",
                "recovery_key": "invalid" * 8,
                "new_password": PASSWORD,
            },
        ).status_code
        == 400
    )
    reset = {
        "username": "river",
        "recovery_key": first["recovery_key"],
        "new_password": "a-new-test-passphrase",
    }
    recovered = client.post("/auth/recover-username", json=reset)
    assert recovered.status_code == 200
    assert recovered.json()["recovery_key"] != first["recovery_key"]
    assert client.post("/auth/recover-username", json=reset).status_code == 400
    assert client.get("/workspace", headers=first_headers).status_code == 401
    assert (
        client.get(
            "/workspace",
            headers={"Authorization": "Bearer " + recovered.json()["access_token"]},
        ).json()["data"]["name"]
        == "Learner"
    )
