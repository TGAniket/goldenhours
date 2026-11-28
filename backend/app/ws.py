from collections import defaultdict
from fastapi import WebSocket


class Hub:
    """Simple in-process pub/sub keyed by channel (single-instance prototype)."""
    def __init__(self):
        self.channels: dict[str, set[WebSocket]] = defaultdict(set)

    async def join(self, channel: str, ws: WebSocket):
        await ws.accept()
        self.channels[channel].add(ws)

    def leave(self, channel: str, ws: WebSocket):
        self.channels[channel].discard(ws)

    async def publish(self, channel: str, message: dict):
        for ws in list(self.channels.get(channel, ())):
            try:
                await ws.send_json(message)
            except Exception:
                self.channels[channel].discard(ws)


hub = Hub()
