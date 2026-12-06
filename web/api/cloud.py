"""A single ASGI function for the Vercel frontend and its account API."""

import os
from urllib.parse import parse_qs

from fastapi.responses import JSONResponse

# Never use an ephemeral function filesystem for student accounts.
database_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL") or ""
configured = database_url.startswith(
    ("postgres://", "postgresql://", "postgresql+psycopg://")
)
if configured:
    os.environ["DATABASE_URL"] = database_url
    from aura_api.main import app as api


async def app(scope, receive, send):
    if scope["type"] != "http":
        if configured:
            await api(scope, receive, send)
        elif scope["type"] == "lifespan":
            while True:
                event = await receive()
                if event["type"] == "lifespan.startup":
                    await send({"type": "lifespan.startup.complete"})
                elif event["type"] == "lifespan.shutdown":
                    await send({"type": "lifespan.shutdown.complete"})
                    return
        return
    query = parse_qs(scope.get("query_string", b"").decode("ascii", errors="replace"))
    path = query.get("route", [scope["path"]])[0]
    if not configured:
        if path == "/config":
            response = JSONResponse(
                {"accounts": False, "handles": False, "email": False, "gemini": False}
            )
        elif path == "/health":
            response = JSONResponse(
                {"status": "healthy", "cloud_storage": "unconnected"}
            )
        else:
            response = JSONResponse(
                {"detail": "Cloud storage is not connected to this deployment."},
                status_code=503,
            )
        response.headers["Cache-Control"] = "private, no-store"
        await response(scope, receive, send)
        return
    if path not in {
        "/workspace",
        "/config",
        "/health",
        "/chat",
    } and not path.startswith("/auth/"):
        await JSONResponse({"detail": "Unknown API endpoint."}, status_code=404)(
            scope, receive, send
        )
        return
    scope = {
        **scope,
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
    }

    async def private_send(message):
        if message["type"] == "http.response.start":
            message["headers"] = [
                (k, v)
                for k, v in message.get("headers", [])
                if k.lower() != b"cache-control"
            ] + [(b"cache-control", b"private, no-store")]
        await send(message)

    await api(scope, receive, private_send)
