"""WebSocket gateway.

Catch-up and live delivery are the same loop: send everything after the last
seq the client has, then wait for the next write. Nothing can fall between the
two, because the wake-up flag is cleared before each read.

Idle streams do not poll the database: every committed write wakes them
(db.on_commit). A slow check every FALLBACK_SECONDS still catches writes made
by another process sharing the database file.
"""

import asyncio
import logging
import threading

import anyio
from fastapi import APIRouter, WebSocket
from starlette.concurrency import run_in_threadpool

from . import auth, db
from .events import events_after

FALLBACK_SECONDS = 2.0
router = APIRouter()
log = logging.getLogger("finnexus.ws")

_waiting: set[tuple[asyncio.AbstractEventLoop, asyncio.Event]] = set()
_waiting_lock = threading.Lock()  # writes commit on worker threads


def _wake_streams() -> None:
    with _waiting_lock:
        waiting = list(_waiting)
    for loop, changed in waiting:
        try:
            loop.call_soon_threadsafe(changed.set)
        except RuntimeError:  # that stream's event loop has already closed
            pass


db.on_commit(_wake_streams)


@router.websocket("/ws")
async def stream(websocket: WebSocket, token: str = "", after_seq: int = 0):
    user = auth.verify(token)
    if user is None:
        await websocket.close(code=4401)
        return
    await websocket.accept()

    async with anyio.create_task_group() as tasks:

        async def send():
            last = after_seq
            changed = asyncio.Event()
            waiter = (asyncio.get_running_loop(), changed)
            with _waiting_lock:
                _waiting.add(waiter)
            try:
                while True:
                    changed.clear()  # before reading, so a write during the read is not missed
                    events = await run_in_threadpool(events_after, last, list(user.account_ids))
                    for event in events:
                        await websocket.send_json(event)
                        last = event["seq"]
                    if not events:
                        with anyio.move_on_after(FALLBACK_SECONDS):
                            await changed.wait()
            except Exception:  # the client vanished, or the database is unavailable
                log.debug("stream stopped", exc_info=True)
                try:
                    await websocket.close(code=1011)  # ask the client to reconnect
                except Exception:
                    pass
                tasks.cancel_scope.cancel()
            finally:
                with _waiting_lock:
                    _waiting.discard(waiter)

        tasks.start_soon(send)
        while (await websocket.receive())["type"] != "websocket.disconnect":
            pass
        tasks.cancel_scope.cancel()
