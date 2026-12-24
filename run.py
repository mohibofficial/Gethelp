"""Single-command launcher for Gethelp (FastAPI + SQLite + Frontend)."""

from __future__ import annotations

import os

import uvicorn


if __name__ == "__main__":
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    print(f"Starting Gethelp at http://{host}:{port} (API docs: http://{host}:{port}/docs)")
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)
