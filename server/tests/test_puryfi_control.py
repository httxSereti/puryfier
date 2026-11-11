"""E2E tests for the manual PuryFi Control Center endpoint."""

from __future__ import annotations

import time

import pytest
from test_extensions import make_chaster_response, make_self_lock_response

from models.connection_manager import manager

SESSION_ID = "control-session"
KEYHOLDER_ID = "keyholder-1"
WEARER_ID = "wearer-1"


def seed_control_session(
    seed_lock_configuration,
    *,
    session_id: str = SESSION_ID,
    link_token: str | None = "token-1",
    keyholder_id: str | None = KEYHOLDER_ID,
    wearer_id: str | None = WEARER_ID,
    **overrides,
):
    return seed_lock_configuration(
        session_id=session_id,
        link_token=link_token,
        keyholder_id=keyholder_id,
        wearer_id=wearer_id,
        config=overrides.pop(
            "config",
            {
                "puryfi_permissions": {"wearer_can_control": None},
            },
        ),
        **overrides,
    )


def queued_messages(mongo_db, link_token: str = "token-1") -> list[dict]:
    return list(
        mongo_db["queued_messages"]
        .find({"link_token": link_token})
        .sort("_id", 1)
    )


class TestPuryfiControlPermissions:
    def test_keyholder_can_enable_puryfi(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["action"] == "enable"
        assert body["status"] == "queued"
        assert body["session"]["role"] == "keyholder"
        assert body["session"]["is_online"] is False

        messages = queued_messages(mongo_db)
        assert len(messages) == 1
        assert messages[0]["msg_type"] == "setState"
        assert messages[0]["payload"] == {"path": "enabled", "value": True}

    def test_keyholder_can_disable_puryfi(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "disable"},
        )

        assert response.status_code == 200, response.text
        messages = queued_messages(mongo_db)
        assert messages[0]["payload"] == {"path": "enabled", "value": False}

    def test_wearer_is_denied_without_permission(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(
            seed_lock_configuration,
            config={"puryfi_permissions": {"wearer_can_control": False}},
        )
        mock_chaster_api(
            make_chaster_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 403
        assert queued_messages(mongo_db) == []

    def test_wearer_can_control_when_the_keyholder_allows_it(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(
            seed_lock_configuration,
            config={"puryfi_permissions": {"wearer_can_control": True}},
        )
        mock_chaster_api(
            make_chaster_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 200, response.text
        assert response.json()["session"]["role"] == "wearer"

    def test_self_lock_wearer_is_allowed_by_default(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(
            seed_lock_configuration,
            keyholder_id=None,
            config={},
        )
        mock_chaster_api(
            make_self_lock_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 200, response.text
        assert response.json()["session"]["is_self_lock"] is True

    def test_self_lock_can_explicitly_deny_the_wearer(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(
            seed_lock_configuration,
            keyholder_id=None,
            config={"puryfi_permissions": {"wearer_can_control": False}},
        )
        mock_chaster_api(
            make_self_lock_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 403

    def test_unknown_role_is_denied(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="viewer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 403


class TestPuryfiControlLock:
    def test_keyholder_lock_generates_and_returns_a_password(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "lock"},
        )

        assert response.status_code == 200, response.text
        password = response.json()["session"]["lock_password"]
        assert isinstance(password, str) and password

        stored = mongo_db["users_lock_configurations"].find_one(
            {"session_id": SESSION_ID}
        )
        assert stored["lock_password"] == password

        messages = queued_messages(mongo_db)
        assert messages[0]["msg_type"] == "setState"
        assert messages[0]["payload"]["path"] == "lockConfiguration"
        assert messages[0]["payload"]["value"]["password"] == {
            "secret": password
        }
        assert messages[0]["payload"]["value"]["timer"] is None

    def test_wearer_lock_never_reveals_the_password(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(
            seed_lock_configuration,
            config={"puryfi_permissions": {"wearer_can_control": True}},
        )
        mock_chaster_api(
            make_chaster_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "lock"},
        )

        assert response.status_code == 200, response.text
        assert response.json()["session"]["lock_password"] is None
        stored = mongo_db["users_lock_configurations"].find_one(
            {"session_id": SESSION_ID}
        )
        assert isinstance(stored["lock_password"], str)
        assert stored["lock_password"]

    def test_lock_reuses_the_stored_password(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(
            seed_lock_configuration,
            lock_password="stored-secret",
        )
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "lock"},
        )

        assert response.status_code == 200, response.text
        assert response.json()["session"]["lock_password"] == "stored-secret"
        assert queued_messages(mongo_db)[0]["payload"]["value"]["password"] == {
            "secret": "stored-secret"
        }

    def test_lock_applies_the_requested_timer(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )
        before = int(time.time() * 1000)

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "lock", "timer_seconds": 600},
        )

        assert response.status_code == 200, response.text
        after = int(time.time() * 1000)
        timer = queued_messages(mongo_db)[0]["payload"]["value"]["timer"]
        assert timer is not None
        assert before + 600_000 <= timer["endTime"] <= after + 600_000

    def test_unlock_uses_the_stored_password(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(
            seed_lock_configuration,
            lock_password="stored-secret",
        )
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "unlock"},
        )

        assert response.status_code == 200, response.text
        messages = queued_messages(mongo_db)
        assert messages[0]["msg_type"] == "enterLockPassword"
        assert messages[0]["payload"] == {"secret": "stored-secret"}

    def test_unlock_without_a_stored_password_is_a_conflict(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration, lock_password=None)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "unlock"},
        )

        assert response.status_code == 409
        assert "password" in response.json()["detail"].lower()
        assert queued_messages(mongo_db) == []


class TestPuryfiControlValidation:
    def test_missing_link_token_is_a_conflict(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(seed_lock_configuration, link_token=None)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json={"action": "enable"},
        )

        assert response.status_code == 409

    @pytest.mark.parametrize(
        "payload",
        [
            {"action": "restart"},
            {"action": ""},
            {"action": "lock", "timer_seconds": 0},
            {"action": "lock", "timer_seconds": -1},
            {"action": "lock", "timer_seconds": 2_592_001},
        ],
    )
    def test_invalid_payloads_are_rejected(
        self, client, seed_lock_configuration, mock_chaster_api, payload
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.post(
            "/api/session/main-token/control",
            json=payload,
        )

        assert response.status_code == 422


WB_LIST_PAYLOAD = {
    "mode": "blacklist",
    "whitelist": [{"mode": "text", "value": "https://example.com"}],
    "blacklist": [{"mode": "regex", "value": ".*porn.*"}],
}


class TestPuryfiWblist:
    def test_keyholder_replaces_the_whole_configuration(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.put(
            "/api/session/main-token/wblist",
            json=WB_LIST_PAYLOAD,
        )

        assert response.status_code == 200, response.text
        assert response.json() == {
            "status": "queued",
            "configuration": WB_LIST_PAYLOAD,
        }

        messages = queued_messages(mongo_db)
        assert len(messages) == 1
        assert messages[0]["msg_type"] == "setState"
        assert messages[0]["payload"] == {
            "path": "wblistConfiguration",
            "value": WB_LIST_PAYLOAD,
        }

    def test_live_connection_acknowledges_the_update(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        class FakeConnection:
            ready = True
            intents_granted = True

            def __init__(self):
                self.flush_calls = 0

            async def flush_queue(self) -> bool:
                self.flush_calls += 1
                return True

        connection = FakeConnection()
        manager._connections["token-1"] = connection
        try:
            response = client.put(
                "/api/session/main-token/wblist",
                json=WB_LIST_PAYLOAD,
            )
        finally:
            manager._connections.pop("token-1", None)

        assert response.status_code == 200, response.text
        assert response.json()["status"] == "success"
        assert connection.flush_calls == 1

    def test_wearer_is_denied_without_permission(
        self, client, seed_lock_configuration, mock_chaster_api, mongo_db
    ):
        seed_control_session(
            seed_lock_configuration,
            config={"puryfi_permissions": {"wearer_can_control": False}},
        )
        mock_chaster_api(
            make_chaster_response(role="wearer", session_id=SESSION_ID)
        )

        response = client.put(
            "/api/session/main-token/wblist",
            json=WB_LIST_PAYLOAD,
        )

        assert response.status_code == 403
        assert queued_messages(mongo_db) == []

    def test_missing_link_token_is_a_conflict(
        self, client, seed_lock_configuration, mock_chaster_api
    ):
        seed_control_session(seed_lock_configuration, link_token=None)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.put(
            "/api/session/main-token/wblist",
            json=WB_LIST_PAYLOAD,
        )

        assert response.status_code == 409

    @pytest.mark.parametrize(
        "payload",
        [
            {"whitelist": [], "blacklist": []},
            {"mode": "unknown", "whitelist": [], "blacklist": []},
            {"mode": "whitelist"},
            {"mode": "whitelist", "whitelist": [{"mode": "text"}]},
            {
                "mode": "whitelist",
                "whitelist": [{"mode": "unknown", "value": "x"}],
            },
            {
                "mode": "whitelist",
                "whitelist": [{"mode": "text", "value": ""}],
            },
            {
                "mode": "blacklist",
                "blacklist": [{"mode": "text", "value": "x" * 1001}],
            },
        ],
    )
    def test_invalid_configurations_are_rejected(
        self, client, seed_lock_configuration, mock_chaster_api, payload
    ):
        seed_control_session(seed_lock_configuration)
        mock_chaster_api(
            make_chaster_response(role="keyholder", session_id=SESSION_ID)
        )

        response = client.put(
            "/api/session/main-token/wblist",
            json=payload,
        )

        assert response.status_code == 422
