"""POST /feedback and feedback.clean()."""

import feedback


def test_clean_trims_strips_control_characters_and_caps_length():
    assert feedback.clean("  hi\x00 there\n ok \x07", 100) == "hi there\n ok"
    assert feedback.clean("x" * 50, 10) == "x" * 10
    assert feedback.clean("   ", 10) is None and feedback.clean(None, 10) is None


class TestEndpoint:
    def test_stores_an_idea(self, client, db_router):
        db_router.when("insert into feedback", None)
        response = client.post("/feedback", json={"kind": "idea", "message": "  Add a playoff bracket!  ",
                                                  "contact": "@fan", "page": "/playoffs"})
        assert response.status_code == 200 and response.json() == {"ok": True}
        sql, params = db_router.calls[-1]
        assert params == ("idea", "Add a playoff bracket!", "@fan", "/playoffs")

    def test_a_filled_honeypot_is_thanked_but_not_stored(self, client, db_router):
        response = client.post("/feedback", json={"kind": "bug", "message": "buy pills", "website": "spam.example"})
        assert response.status_code == 200 and db_router.calls == []

    def test_rejects_bad_input(self, client, db_router):
        assert client.post("/feedback", json={"kind": "rant", "message": "hello"}).status_code == 422
        assert client.post("/feedback", json={"kind": "idea", "message": "hi"}).status_code == 422
        assert client.post("/feedback", json={"kind": "idea", "message": "\x00\x00\x00 "}).status_code == 400
        assert db_router.calls == []

    def test_is_rate_limited(self, client, db_router):
        db_router.when("insert into feedback", None)
        codes = [client.post("/feedback", json={"kind": "idea", "message": f"idea {i}"}).status_code for i in range(6)]
        assert codes == [200] * 5 + [429]


class TestPushToVerre:
    """New feedback reaches Verre (Atelier HQ), signed, without the contact details."""

    class Post:
        def __init__(self, status=200, fail=False):
            self.calls, self.status, self.fail = [], status, fail

        def __call__(self, url, data, timeout, headers):
            if self.fail:
                raise OSError("down")
            self.calls.append((url, data, headers))
            return type("R", (), {"status_code": self.status})()

    def test_off_unless_configured(self, monkeypatch):
        monkeypatch.delenv("VERRE_EVIDENCE_URL", raising=False)
        post = self.Post()
        assert feedback.push_to_verre("idea", "Add brackets", "/", post=post) is False and post.calls == []

    def test_signed_and_without_contact(self, monkeypatch):
        import hashlib, hmac, json
        monkeypatch.setenv("VERRE_EVIDENCE_URL", "https://hq.example/evidence/puckpulse")
        monkeypatch.setenv("VERRE_EVIDENCE_SECRET", "s3cret")
        post = self.Post()
        assert feedback.push_to_verre("bug", "Standings are wrong", "/standings", post=post) is True
        url, data, headers = post.calls[0]
        sent = json.loads(data)
        assert url.endswith("/evidence/puckpulse") and "contact" not in sent
        assert sent["kind"] == "bug" and sent["message"] == "Standings are wrong" and sent["page"] == "/standings"
        assert headers["X-Evidence-Signature"] == "sha256=" + hmac.new(b"s3cret", data, hashlib.sha256).hexdigest()

    def test_a_failure_never_raises(self, monkeypatch):
        monkeypatch.setenv("VERRE_EVIDENCE_URL", "https://hq.example/evidence/puckpulse")
        monkeypatch.setenv("VERRE_EVIDENCE_SECRET", "s3cret")
        assert feedback.push_to_verre("idea", "x y z", None, post=self.Post(fail=True)) is False
        assert feedback.push_to_verre("idea", "x y z", None, post=self.Post(status=401)) is False

    def test_the_endpoint_pushes_after_storing(self, client, db_router, monkeypatch):
        pushed = []
        monkeypatch.setattr(feedback, "push_to_verre", lambda *a: pushed.append(a))
        db_router.when("insert into feedback", None)
        client.post("/feedback", json={"kind": "idea", "message": "Add a playoff bracket!", "contact": "@fan",
                                       "page": "/playoffs"})
        assert pushed == [("idea", "Add a playoff bracket!", "/playoffs")]
