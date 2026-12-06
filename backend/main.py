"""Local and Render ASGI entry point. The implementation also ships on Vercel."""

if not __package__:
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from web.aura_api.main import app as app
