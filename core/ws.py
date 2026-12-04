"""WebSocket gateway.

Catch-up and live delivery are the same loop: send everything after the last
seq the client has, then keep looking. Nothing can fall between the two.
"""

import logging

import anyio
from fastapi import APIRouter, WebSocket
from starlette.concurrency import run_in_threadpool

from . import auth
from .events import events_after

POLL_SECONDS = 0.2
router = APIRouter()
log = logging.getLogger("finnexus.ws")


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
            try:
                while True:
                    events = await run_in_threadpool(events_after, last, list(user.account_ids))
                    for event in events:
                        await websocket.send_json(event)
                        last = event["seq"]
                    if not events:
                        await anyio.sleep(POLL_SECONDS)
            except Exception:  # the client vanished, or the database is unavailable
                log.debug("stream stopped", exc_info=True)
                try:
                    await websocket.close(code=1011)  # ask the client to reconnect
                except Exception:
                    pass
                tasks.cancel_scope.cancel()

        tasks.start_soon(send)
        while (await websocket.receive())["type"] != "websocket.disconnect":
            pass
        tasks.cancel_scope.cancel()
