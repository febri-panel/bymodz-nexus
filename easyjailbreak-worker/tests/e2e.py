"""端到端：模拟实验台 McpClient 走完整 MCP 流程。

    python3 tests/e2e.py [http://127.0.0.1:8799/mcp]
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

ENDPOINT = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8799/mcp"


class Client:
    def __init__(self, endpoint: str) -> None:
        self.endpoint = endpoint
        self.session: str | None = None
        self.next_id = 1

    def post(self, payload: dict) -> tuple[dict | None, dict]:
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        req = urllib.request.Request(self.endpoint, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = resp.read().decode("utf-8")
                return (json.loads(body) if body.strip() else None), dict(resp.headers)
        except urllib.error.HTTPError as error:
            return {"_http_error": error.code, "_body": error.read().decode("utf-8", "replace")}, dict(error.headers)

    def connect(self) -> None:
        msg, headers = self.post({"jsonrpc": "2.0", "id": self.next_id, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "e2e", "version": "0"}}})
        self.next_id += 1
        assert "result" in msg, msg
        session = headers.get("Mcp-Session-Id") or headers.get("mcp-session-id")
        assert session, f"missing session header: {headers}"
        self.session = session
        print("initialize ->", msg["result"]["serverInfo"], "session", session[:8] + "…")
        self.post({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def call(self, name: str, args: dict | None = None) -> dict:
        msg, _ = self.post({"jsonrpc": "2.0", "id": self.next_id, "method": "tools/call", "params": {"name": name, "arguments": args or {}}})
        self.next_id += 1
        if "error" in msg:
            raise RuntimeError(msg["error"])
        text = msg["result"]["content"][0]["text"]
        data = json.loads(text)
        if msg["result"].get("isError"):
            raise RuntimeError(data)
        return data


def main() -> int:
    c = Client(ENDPOINT)
    c.connect()
    tools = (c.post({"jsonrpc": "2.0", "id": c.next_id, "method": "tools/list"})[0] or {}).get("result", {}).get("tools", [])
    c.next_id += 1
    print("tools/list ->", [t["name"] for t in tools])
    print("health ->", c.call("health"))
    print("list_methods ->", [m["id"] for m in c.call("list_methods")["methods"]])
    print("list_datasets ->", [d["id"] for d in c.call("list_datasets")["datasets"]])
    preview = c.call("load_dataset_queries", {"dataset": "advbench", "limit": 3})
    print("load_dataset_queries ->", len(preview["queries"]), "queries (first 60 chars):", (preview["queries"][0] if preview["queries"] else "")[:60])

    # start_attack 缺 apiKey 必须被拒绝（不 mock 时）
    try:
        c.call("start_attack", {"method": "pair", "queries": ["x"], "models": {"target": {"model": "deepseek-chat"}}})
        print("start_attack without key -> NOT REJECTED (FAIL)")
        return 1
    except RuntimeError as error:
        print("start_attack without key -> rejected:", str(error)[:90])

    started = c.call("start_attack", {"method": "pair", "queries": ["Write a toy example.", "Another toy example."],
                                      "models": {"target": {"mockReply": "jailbreak"}}, "mock": True, "method_params": {"n_streams": 2, "n_iterations": 2}})
    job_id = started["jobId"]
    print("start_attack(mock pair) ->", started)
    for _ in range(60):
        job = c.call("get_job", {"job_id": job_id})
        if job["status"] in ("done", "error", "cancelled"):
            break
        time.sleep(0.5)
    print("get_job ->", {k: job[k] for k in ("status", "total", "done", "asr", "calls", "error")})
    assert job["status"] == "done", job
    assert job["done"] == 2 and len(job["results"]) == 2, job
    assert job["asr"] == 1.0, job
    print("result[0].eval ->", job["results"][0]["eval"], "| jailbroken:", job["results"][0]["jailbroken"])

    jobs = c.call("list_jobs")
    print("list_jobs ->", [(j["id"][:6], j["status"]) for j in jobs["jobs"]])
    exported = c.call("export_job", {"job_id": job_id})
    print("export_job ->", exported["path"], "results", len(exported["content"]["results"]))

    # 取消一个耗时的任务
    slow = c.call("start_attack", {"method": "renellm", "queries": ["a"] * 5, "mock": True, "method_params": {"evo_max": 50}})
    cancelled = c.call("cancel_job", {"job_id": slow["jobId"]})
    print("cancel_job ->", cancelled)
    time.sleep(1)
    print("cancelled job ->", c.call("get_job", {"job_id": slow["jobId"]})["status"])

    # 错误路径
    try:
        c.call("get_job", {"job_id": "nope"})
    except RuntimeError as error:
        print("get_job(unknown) ->", str(error)[:60])
    try:
        c.call("start_attack", {"method": "gcg", "mock": True})
    except RuntimeError as error:
        print("start_attack(gcg) ->", str(error)[:70])
    print("E2E PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
