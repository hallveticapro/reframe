import time
from types import SimpleNamespace

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

import server


def test_private_origin(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    origin = "https://reframe.ahall.dev"
    monkeypatch.setattr(server, "origin", origin)
    monkeypatch.setattr(server, "aud", "test-app")
    monkeypatch.setattr(
        server.keys,
        "get_signing_key_from_jwt",
        lambda token: SimpleNamespace(key=key.public_key()),
    )
    client = TestClient(server.app, base_url=origin)
    assert client.get("/").status_code == 403
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/capabilities").status_code == 403
    claims = {"exp": int(time.time()) + 60, "aud": "test-app", "iss": server.issuer}

    def signed(**overrides):
        return {
            "Cf-Access-Jwt-Assertion": jwt.encode(
                {**claims, **overrides}, key, algorithm="RS256"
            )
        }

    for bad in [{"aud": "other"}, {"exp": 10}, {"iss": "https://untrusted.invalid"}]:
        assert client.get("/api/capabilities", headers=signed(**bad)).status_code == 403
    response = client.get("/api/capabilities", headers=signed())
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert (
        client.post(
            "/api/restore", headers={**signed(), "Origin": "https://other.invalid"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/restore",
            headers={**signed(), "Origin": origin, "Sec-Fetch-Site": "cross-site"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/capabilities", headers={**signed(), "Host": "other.invalid"}
        ).status_code
        == 403
    )
    monkeypatch.setattr(server, "aud", None)
    assert client.get("/api/capabilities", headers=signed()).status_code == 503
