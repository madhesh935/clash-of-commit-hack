"""WebSocket gateway.

Catch-up and live delivery are the same loop: send everything after the last
seq the client has, then keep looking. Nothing can fall between the two.
"""

import asyncio

from fastapi import APIRouter, WebSocket
from starlette.concurrency import run_in_threadpool

from . import auth
from .events import events_after

POLL_SECONDS = 0.2
router = APIRouter()


@router.websocket("/ws")
async def stream(websocket: WebSocket, token: str = "", after_seq: int = 0):
    user = auth.verify(token)
    if user is None:
        await websocket.close(code=4401)
        return
    await websocket.accept()

    async def send():
        last = after_seq
        while True:
            events = await run_in_threadpool(events_after, last, list(user.account_ids))
            for event in events:
                await websocket.send_json(event)
                last = event["seq"]
            if not events:
                await asyncio.sleep(POLL_SECONDS)

    async def wait_for_disconnect():
        while (await websocket.receive())["type"] != "websocket.disconnect":
            pass

    tasks = [asyncio.create_task(send()), asyncio.create_task(wait_for_disconnect())]
    done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
    for task in done:
        task.exception()  # a send to a vanished client is not an error worth raising
    if tasks[0] in done:
        # The sender failed (for example the database is down): ask the client to reconnect.
        try:
            await websocket.close(code=1011)
        except RuntimeError:
            pass
