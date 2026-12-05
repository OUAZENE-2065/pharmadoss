from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

from .models import PipelineId
from .orchestrator import Orchestrator
from .store import RAGStore


class RAGHandler(BaseHTTPRequestHandler):
    store: RAGStore
    orchestrator: Orchestrator

    def _send_json(self, code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ok", "service": "gmp-7-pipeline-rag"})
        else:
            self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", 0))
        if length > 5 * 1024 * 1024:
            self._send_json(413, {"error": "Payload too large"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "Invalid JSON"})
            return

        if self.path == "/run":
            try:
                pid = PipelineId(data["pipeline_id"])
            except Exception:
                self._send_json(400, {"error": "Invalid or missing pipeline_id"})
                return
            res = self.orchestrator.run_pipeline(
                pipeline_id=pid,
                inputs=data.get("inputs", {}),
                actor_id=data.get("actor_id", "api_user"),
                actor_role=data.get("actor_role", "QA_PHARMACIST"),
            )
            self._send_json(200, res)
        elif self.path == "/sign-off":
            snap = data.get("snapshot_id")
            actor = data.get("actor_id")
            if not snap or not actor:
                self._send_json(400, {"error": "snapshot_id and actor_id are required"})
                return
            res = self.orchestrator.pharmacist_sign_off(
                snapshot_id=snap,
                actor_id=actor,
                actor_role=data.get("actor_role", "QP"),
            )
            self._send_json(200, res)
        else:
            self._send_json(404, {"error": "Not found"})


def serve(host: str = "0.0.0.0", port: int = 8000) -> None:
    store = RAGStore()
    RAGHandler.store = store
    RAGHandler.orchestrator = Orchestrator(store)
    server = HTTPServer((host, port), RAGHandler)
    print(f"GMP RAG API listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    finally:
        store.close()


if __name__ == "__main__":
    serve(port=int(os.environ.get("PORT", "8000")))
