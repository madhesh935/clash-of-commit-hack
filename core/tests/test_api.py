import uuid

import pytest
from starlette.websockets import WebSocketDisconnect

from core import append_event
from core.events import events_after


def last_seq():
    return events_after(0, limit=100_000)[-1]["seq"]


def body(account="acc_personal_01", **extra):
    return {
        "idempotency_key": uuid.uuid4().hex,
        "account_id": account,
        "amount_paise": 10_000,
        "merchant": "City Cafe",
        **extra,
    }


def test_requires_a_valid_token(client):
    assert client.get("/accounts").status_code == 401
    bad = {"Authorization": "Bearer user_owner.forged"}
    assert client.get("/accounts", headers=bad).status_code == 401


def test_teen_sees_and_spends_only_their_own_account(client, login):
    teen = login("user_teen_01")
    assert [a["account_id"] for a in client.get("/accounts", headers=teen).json()] == ["acc_teen_01"]
    assert client.get("/transactions?account_id=acc_teen_02", headers=teen).status_code == 403
    assert client.post("/transactions", json=body(), headers=teen).status_code == 403
    credit = body("acc_teen_01", direction="credit")
    assert client.post("/transactions", json=credit, headers=teen).status_code == 403
    assert client.post("/demo/replay", headers=teen).status_code == 403
    for event in client.get("/events?limit=5000", headers=teen).json():
        assert "acc_teen_01" in (event["account_id"], event["counterparty_account_id"])


def test_bad_requests_are_rejected(client, login):
    owner = login()
    for change in ({"amount_paise": 10.5}, {"amount_paise": -1}, {"amount_paise": "100"}):
        assert client.post("/transactions", json=body(**change), headers=owner).status_code == 422
    unknown = body(counterparty_account_id="acc_nobody")
    assert client.post("/transactions", json=unknown, headers=owner).status_code == 400
    first = body()
    client.post("/transactions", json=first, headers=owner)
    reused = {**first, "account_id": "acc_business_01"}
    assert client.post("/transactions", json=reused, headers=owner).status_code == 409


def test_transaction_history_is_from_the_accounts_point_of_view(client, login):
    owner = login()
    allowance = body("acc_parent_01", counterparty_account_id="acc_teen_02", merchant="Allowance")
    assert client.post("/transactions", json=allowance, headers=owner).json()["status"] == "posted"
    [mine] = client.get("/transactions?account_id=acc_teen_02&limit=1", headers=owner).json()
    assert (mine["direction"], mine["counterparty_account_id"]) == ("credit", "acc_parent_01")


def test_failure_demo_returns_503(client, login):
    owner = login()
    assert client.post("/demo/payment-failure", headers=owner).json() == {"armed": True}
    response = client.post("/transactions", json=body(), headers=owner)
    assert response.status_code == 503 and response.json()["request_event_id"]
    assert client.post("/transactions", json=body(), headers=owner).json()["status"] == "posted"


def test_anomaly_demo(client, login):
    owner = login()
    assert client.post("/demo/anomaly", headers=owner).json()["flagged"] is True
    [flag] = client.get("/anomalies?account_id=acc_business_01", headers=owner).json()
    assert flag["payload"]["kind"] == "near_duplicate"


def test_forecast_is_repeatable_and_follows_the_sliders(client, login):
    owner = login()
    url = "/forecast?account_id=acc_business_01&days=30"
    base = client.get(url, headers=owner).json()
    assert client.get(url, headers=owner).json() == base
    assert base["shortage_date"] is not None
    assert len(base["p10"]) == len(base["p50"]) == len(base["p90"]) == 30
    assert all(a <= b <= c for a, b, c in zip(base["p10"], base["p50"], base["p90"]))

    def scenario(**sliders):
        request = {"account_id": "acc_business_01", "days": 30, **sliders}
        return client.post("/forecast/scenario", json=request, headers=owner).json()

    assert scenario()["p50"] == base["p50"]
    assert scenario(income_change_pct=40)["p50"][-1] > base["p50"][-1]
    assert scenario(income_change_pct=40)["shortage_date"] is None
    assert scenario(expense_change_pct=20)["p50"][-1] < base["p50"][-1]
    assert scenario(invoice_delay_days=60)["p50"][-1] < base["p50"][-1]


def test_paid_invoice_is_no_longer_expected(client, login):
    owner = login()
    url = "/forecast?account_id=acc_business_01"
    before = client.get(url, headers=owner).json()["p50"][-1]
    append_event(
        {
            "type": "invoice.updated",
            "account_id": "acc_business_01",
            "payload": {"id": "inv_001", "status": "paid"},
        }
    )
    assert client.get(url, headers=owner).json()["p50"][-1] == before - 8_400_000


def test_websocket_catches_up_then_streams_live(client, login):
    owner = login()
    token = owner["Authorization"].split()[1]
    start = last_seq()
    client.post("/transactions", json=body(), headers=owner)  # while "disconnected"

    with client.websocket_connect(f"/ws?token={token}&after_seq={start}") as socket:
        caught_up = [socket.receive_json() for _ in range(3)]
        assert [e["type"] for e in caught_up] == ["txn.requested", "txn.categorized", "txn.created"]
        seqs = [e["seq"] for e in caught_up]
        assert seqs == sorted(seqs) and seqs[0] > start

        append_event({"type": "insight.created", "account_id": "acc_personal_01"})
        types = []
        while "insight.created" not in types:
            event = socket.receive_json()
            assert event["seq"] > seqs[-1]
            seqs.append(event["seq"])
            types.append(event["type"])


def test_websocket_rejects_a_bad_token(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws?token=nope"):
            pass
