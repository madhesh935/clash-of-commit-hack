"""Run the whole demo path against a real server, including a hard kill.

    python scripts/demo_smoke.py

It starts its own backend on a temporary database, so your data is untouched.
Exit code 0 means every step passed.
"""

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

import httpx
from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parent.parent


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Server:
    def __init__(self, database: str):
        self.port = free_port()
        self.url = f"http://127.0.0.1:{self.port}"
        self.env = {**os.environ, "FINNEXUS_DB": database}
        self.process = None

    def start(self) -> None:
        self.process = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "core.main:app", "--port", str(self.port), "--log-level", "warning"],
            cwd=ROOT,
            env=self.env,
        )
        for _ in range(200):
            try:
                if httpx.get(f"{self.url}/health", timeout=1).status_code == 200:
                    return
            except httpx.HTTPError:
                time.sleep(0.1)
        raise RuntimeError("the server did not start")

    def kill(self) -> None:
        self.process.kill()  # no shutdown hooks: like pulling the plug
        self.process.wait(timeout=10)


def check(condition, label: str) -> None:
    if not condition:
        raise AssertionError(label)
    print(f"  PASS  {label}", flush=True)


def pay(account, rupees, merchant, **extra):
    return {
        "idempotency_key": uuid.uuid4().hex,
        "account_id": account,
        "amount_paise": rupees * 100,
        "merchant": merchant,
        **extra,
    }


class Feed:
    """The live event stream, remembering the last seq like the web app does."""

    def __init__(self, server: Server, token: str, after_seq: int):
        url = f"ws://127.0.0.1:{server.port}/ws?token={token}&after_seq={after_seq}"
        self.socket = connect(url, max_size=None).__enter__()
        self.last = after_seq
        self.seen: list[dict] = []

    def until(self, predicate, timeout: float = 15) -> dict:
        deadline = time.monotonic() + timeout
        while True:
            for event in self.seen:
                if predicate(event):
                    return event
            event = json.loads(self.socket.recv(timeout=max(0.1, deadline - time.monotonic())))
            assert event["seq"] > self.last, "events arrived out of order or twice"
            self.last = event["seq"]
            self.seen.append(event)

    def close(self) -> None:
        self.socket.close()


def run(server: Server) -> None:
    http = httpx.Client(base_url=server.url, timeout=30)

    def login(user_id):
        token = http.post("/auth/login", json={"user_id": user_id}).raise_for_status().json()["token"]
        return token, {"Authorization": f"Bearer {token}"}

    def get(path, headers):
        return http.get(path, headers=headers).raise_for_status().json()

    def post(path, headers, body=None):
        return http.post(path, headers=headers, json=body).raise_for_status().json()

    print("1. Command center")
    health = http.get("/health").json()
    check("stub" not in health["integrations"].values(), "family and business modules are installed")
    token, owner = login("user_owner")
    _, rohan = login("user_teen_03")
    snapshot = get("/snapshot", owner)
    check(len(snapshot["accounts"]) == 6 and snapshot["transactions"], "snapshot loads accounts and history")
    feed = Feed(server, token, snapshot["last_seq"])

    print("2. Live transactions arrive categorized")
    sent = [post("/demo/simulator/next", owner) for _ in range(3)]
    for item in sent:
        event = feed.until(
            lambda e: e["type"] == "txn.created"
            and e["payload"]["request_event_id"] == item["request_event_id"]
        )
        check(event["payload"]["category"] != "uncategorized", f"{item['merchant']} -> {event['payload']['category']}")

    print("3. Duplicate payment")
    check(post("/demo/anomaly", owner)["flagged"], "near-duplicate is flagged")
    flag = feed.until(lambda e: e["type"] == "anomaly.flagged")
    check(flag["payload"]["trace"]["steps"], "the flag explains itself")

    print("4. Teen request and parent approval")
    before = get("/family/overview", rohan)["teens"][0]["balance_paise"]
    held = post("/transactions", rohan, pay("acc_teen_03", 1900, "Hamleys", description="science fair robotics kit"))
    check(held["status"] == "held", "over-limit purchase waits for a parent")
    asked = feed.until(lambda e: e["type"] == "approval.requested")
    check(asked["payload"]["recommendation"], "the parent gets a recommendation")
    done = post(f"/family/approvals/{asked['payload']['approval_id']}/decision", owner, {"decision": "approved"})
    check(done["payment"]["status"] == "posted", "approval settles the payment")
    after = get("/family/overview", rohan)["teens"][0]["balance_paise"]
    check(after == before - 190_000, "the teen balance changed exactly once")
    check(get("/budgets", owner) and get("/goals", owner), "budgets and savings goals load")

    print("5. Overdue invoice, insight and shortage")
    overdue = get("/business/invoices?status=overdue&kind=receivable", owner)
    check(overdue, f"overdue invoice {overdue[0]['number']} ({overdue[0]['days_overdue']} days)")
    cards = get("/insights", owner)
    check(any(c["id"] == "overdue:receivable" for c in cards), "insight quotes the overdue money")
    scenario = post("/forecast/scenario", owner, {"account_id": "acc_business_01", "days": 60, "expense_change_pct": 5})
    check(scenario["shortage_date"], f"shortage expected around {scenario['shortage_date']}")

    print("6. Failure, hard kill, restart")
    total = {a["account_id"]: a["balance_paise"] for a in get("/accounts", owner)}
    post("/demo/payment-failure", owner)
    request = pay("acc_personal_01", 777, "City Cafe")
    response = http.post("/transactions", headers=owner, json=request)
    check(response.status_code == 503, "payment is interrupted part-way")
    request_id = response.json()["request_event_id"]
    check(
        {a["account_id"]: a["balance_paise"] for a in get("/accounts", owner)} == total,
        "no money moved",
    )
    feed.until(lambda e: e["type"] == "txn.categorized" and e["payload"]["request_event_id"] == request_id)
    resume_from = feed.last
    feed.close()
    server.kill()
    server.start()
    feed = Feed(server, token, resume_from)
    healed = feed.until(
        lambda e: e["type"] == "txn.created" and e["payload"]["request_event_id"] == request_id
    )
    check(healed["payload"]["trace"]["agent"] == "resilience", "restart finished the payment; screen catches up")
    again = post("/transactions", owner, request)
    check(again["request_event_id"] == request_id, "retrying the same key does not pay twice")
    balances = {a["account_id"]: a["balance_paise"] for a in get("/accounts", owner)}
    check(balances["acc_personal_01"] == total["acc_personal_01"] - 77_700, "charged exactly once")
    replayed = post("/demo/replay", owner)
    check(replayed["balances_match"], f"replayed {replayed['events_replayed']} events: balances match")

    print("7. Reset for the next run")
    post("/demo/reset", owner)
    feed.until(lambda e: e["type"] == "demo.reset")
    check(get("/family/approvals", owner) == [], "demo is clean again")
    feed.close()


def main() -> int:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        server = Server(str(Path(folder) / "smoke.db"))
        server.start()
        started = time.monotonic()
        try:
            run(server)
        except Exception as error:
            print(f"  FAIL  {type(error).__name__}: {error}")
            return 1
        finally:
            server.kill()
        print(f"All demo steps passed in {time.monotonic() - started:.1f}s")
        return 0


if __name__ == "__main__":
    sys.exit(main())
