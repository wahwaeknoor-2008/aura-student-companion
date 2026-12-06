from fastapi.testclient import TestClient

from web.aura_api import main, tutor

client = TestClient(main.app)


class TestModel:
    def tokenize(self, data, **kwargs):
        return list(data)

    def create_completion(self, *, prompt, **kwargs):
        self.stops = kwargs["stop"]
        self.prompt = bytes(prompt).decode()
        return {"choices": [{"text": "A generated reply."}]}


def test_guest_can_ask_a_follow_up_without_a_provider_key(monkeypatch):
    model = TestModel()
    monkeypatch.setattr(tutor, "load_model", lambda: model)
    response = client.post(
        "/tutor",
        json={
            "history": [
                {"role": "user", "content": "I am studying cells."},
                {"role": "assistant", "content": "Which organelle?"},
            ],
            "message": "Explain mitochondria.",
            "local_date": "2027-01-10",
            "planner": [
                {"title": "Biology quiz", "due": "2027-01-12", "priority": "High"}
            ],
        },
    )
    assert response.status_code == 200
    assert response.json()["reply"] == "A generated reply."
    assert (
        model.prompt.index("studying cells")
        < model.prompt.index("Which organelle")
        < model.prompt.index("Explain mitochondria")
    )
    assert "Biology quiz" in model.prompt
    assert "2027-01-10" in model.prompt


def test_tutor_keeps_question_when_old_turns_fill_context(monkeypatch):
    model = TestModel()
    monkeypatch.setattr(tutor, "load_model", lambda: model)
    response = client.post(
        "/tutor",
        json={
            "history": [{"role": "user", "content": "a" * 3800}],
            "message": "Give me a fresh example.",
        },
    )
    assert response.status_code == 200
    assert "aaa" not in model.prompt
    assert "Give me a fresh example." in model.prompt
    assert client.post("/tutor", json={"message": " "}).status_code == 422
    assert client.post("/tutor", json={"message": "b" * 4001}).status_code == 422


def test_open_ended_quiz_stops_for_the_students_answer(monkeypatch):
    model = TestModel()
    monkeypatch.setattr(tutor, "load_model", lambda: model)
    assert (
        client.post("/tutor", json={"message": "Quiz me on evaporation."}).status_code
        == 200
    )
    assert "?" in model.stops
    assert (
        client.post(
            "/tutor",
            json={"message": "Quiz me on evaporation with multiple-choice options."},
        ).status_code
        == 200
    )
    assert "?" not in model.stops
