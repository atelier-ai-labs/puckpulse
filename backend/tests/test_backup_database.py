"""backup_database.py -- pg_dump, Azure, and the network are faked. scripts/check_backup.py does a real restore."""

import base64
import hashlib
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import backup_database as b

URL = "postgresql://someone:s3cret@ep-x-1-pooler.c-2.us-west-2.aws.neon.tech/main?sslmode=require&channel_binding=require"
NOW = datetime(2027, 1, 2, 6, 30, tzinfo=timezone.utc)


def _listing(tables):
    return "\n".join(["; header", "215; 1259 16500 TABLE public players owner"] + [f"40{i}; 0 165 TABLE DATA public {t} owner" for i, t in enumerate(tables)])


@pytest.fixture
def pg(monkeypatch):
    """pg_dump writes a file, and pg_restore lists every table that matters."""
    calls = []

    def run(command, env=None):
        calls.append((command, env))
        if command[0] == "pg_dump":
            open(command[-1].removeprefix("--file="), "wb").write(b"the dump")
            return ""
        return _listing(b.MUST_HAVE)

    monkeypatch.setattr(b, "run", run)
    return calls


def test_connects_directly_and_keeps_the_password_off_the_command_line(pg, tmp_path):
    b.dump(URL, tmp_path / "x")

    command, env = pg[0]
    assert "s3cret" not in " ".join(command)
    assert env["PGPASSWORD"] == "s3cret"
    assert env["PGHOST"] == "ep-x-1.c-2.us-west-2.aws.neon.tech"  # not the pooler
    assert env["PGSSLMODE"] == env["PGCHANNELBINDING"] == "require"


def test_a_dump_without_a_table_that_matters_is_refused(monkeypatch):
    monkeypatch.setattr(b, "run", lambda *a: _listing(t for t in b.MUST_HAVE if t != "pickem_picks"))

    with pytest.raises(b.BackupError, match="pickem_picks"):
        b.check("x")


def test_failures_of_the_program_are_reported():
    with pytest.raises(b.BackupError, match="isn't installed"):
        b.run(["no-such-program-here"])
    with pytest.raises(b.BackupError, match="sh failed: oh no"):
        b.run(["sh", "-c", "echo oh no >&2; exit 3"])


def test_uploads_a_nightly_and_a_monthly_copy(pg, monkeypatch):
    sent = []
    monkeypatch.setattr(b, "storage_token", lambda: "tok")
    monkeypatch.setattr(b, "upload", lambda *a: sent.append(a))

    b.back_up(URL, "https://x.blob.core.windows.net/database", now=NOW)

    assert [s[1] for s in sent] == ["daily/puckpulse-2027-01-02.dump", "monthly/puckpulse-2027-01.dump"]
    assert all(s[2] == b"the dump" and s[3] == "tok" for s in sent)


def test_nothing_is_uploaded_when_the_check_fails(pg, monkeypatch):
    def refuse(path):
        raise b.BackupError("bad")

    monkeypatch.setattr(b, "check", refuse)
    monkeypatch.setattr(b, "upload", lambda *a: pytest.fail("uploaded"))

    with pytest.raises(b.BackupError):
        b.back_up(URL, "https://x", now=NOW)


def test_upload_sends_a_checksum_and_needs_a_201():
    seen = {}

    def put(url, data, headers, timeout):
        seen.update(url=url, **headers)
        return SimpleNamespace(status_code=201, headers={})

    b.upload("https://x/database/", "daily/a.dump", b"abc", "tok", put=put)
    assert seen["url"] == "https://x/database/daily/a.dump"
    assert seen["Authorization"] == "Bearer tok"
    assert base64.b64decode(seen["Content-MD5"]) == hashlib.md5(b"abc").digest()

    with pytest.raises(b.BackupError, match="403 AuthorizationPermissionMismatch"):
        b.upload("https://x", "a", b"abc", "tok", put=lambda *a, **k: SimpleNamespace(status_code=403, headers={"x-ms-error-code": "AuthorizationPermissionMismatch"}))


def test_token_comes_from_the_managed_identity(monkeypatch):
    monkeypatch.delenv("IDENTITY_ENDPOINT", raising=False)
    with pytest.raises(b.BackupError, match="managed identity"):
        b.storage_token()

    monkeypatch.setenv("IDENTITY_ENDPOINT", "http://localhost/token")
    monkeypatch.setenv("IDENTITY_HEADER", "h")

    def get(url, params, headers, timeout):
        assert (url, params["resource"], headers) == ("http://localhost/token", "https://storage.azure.com/", {"X-IDENTITY-HEADER": "h"})
        return SimpleNamespace(status_code=200, json=lambda: {"access_token": "tok"})

    assert b.storage_token(get) == "tok"
    with pytest.raises(b.BackupError, match="500"):
        b.storage_token(lambda *a, **k: SimpleNamespace(status_code=500))


def test_a_folder_copy_is_private(pg, tmp_path):
    b.back_up(URL, folder=tmp_path / "backups", now=NOW)

    (copy,) = (tmp_path / "backups").iterdir()
    assert copy.read_bytes() == b"the dump"
    assert copy.stat().st_mode & 0o777 == 0o600


class TestMain:
    def test_does_nothing_until_it_is_set_up(self, monkeypatch):
        monkeypatch.setattr(b.sys, "argv", ["backup_database.py"])
        monkeypatch.delenv("BACKUP_CONTAINER_URL", raising=False)
        monkeypatch.setattr(b, "back_up", lambda *a: pytest.fail("ran"))

        b.main()

    def test_exits_non_zero_when_it_fails(self, monkeypatch):
        monkeypatch.setattr(b.sys, "argv", ["backup_database.py"])
        monkeypatch.setenv("BACKUP_CONTAINER_URL", "https://x")
        monkeypatch.setenv("DATABASE_URL", URL)

        def fail(*args):
            raise b.BackupError("no")

        monkeypatch.setattr(b, "back_up", fail)
        with pytest.raises(SystemExit) as exc:
            b.main()
        assert exc.value.code == 1
