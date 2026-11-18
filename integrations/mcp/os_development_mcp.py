#!/usr/bin/env python3
"""Connect Codex development records to the live OS MCP using its existing OS login."""

import argparse
import importlib.util
import json
import os
from pathlib import Path
import sys
from urllib.error import URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID


OS_HOST = "brandyaction-os.vercel.app"
TOOLS = frozenset({
    "list_skills", "get_skill", "get_project_context", "get_record",
    "create_development_log", "record_deployment",
})


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def existing_connection(module_path, env_file):
    os.environ["OS_KNOWLEDGE_ENV"] = str(env_file)
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("os_development_credentials", module_path)
    if spec is None or spec.loader is None:
        raise ValueError("기존 OS 연결 프로그램을 읽을 수 없습니다.")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    configured = urlsplit(module.KNOWLEDGE_API_URL)
    if configured.scheme != "https" or configured.netloc != OS_HOST:
        raise ValueError("기존 인증의 대상이 운영 OS인지 확인해 주세요.")
    organization_id = str(UUID(module.ORG_UUID))
    if not module.AGENT_PAT.startswith("bos_pat_"):
        raise ValueError("기존 OS 연결 인증이 없습니다.")
    return organization_id, module.AGENT_PAT


def remote_transport(organization_id, token):
    url = f"https://{OS_HOST}/api/mcp?{urlencode({'organizationId': organization_id})}"
    opener = build_opener(NoRedirect)

    def forward(message):
        request = Request(url, data=json.dumps(message).encode(), headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }, method="POST")
        with opener.open(request, timeout=20) as response:
            return json.load(response)

    return forward


def handle(message, forward):
    if "id" not in message:
        return None
    request_id = message["id"]
    method = message.get("method")
    reply = {"jsonrpc": "2.0", "id": request_id}
    if method == "initialize":
        return {**reply, "result": {
            "protocolVersion": "2025-06-18",
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "brandy-os-development", "version": "1.0.0"},
            "instructions": (
                "os-knowledge의 운영 정본을 먼저 읽으세요. 이 연결은 운영 OS의 개발 이력을 조회·기록합니다. "
                "기록 전 같은 프로젝트·커밋을 조회하고, 기록 후 저장 결과를 다시 조회하세요."
            ),
        }}
    if method == "ping":
        return {**reply, "result": {}}
    if method == "tools/list":
        response = forward({**reply, "method": method})
        if "result" in response:
            response["result"] = {"tools": [
                tool for tool in response["result"]["tools"] if tool["name"] in TOOLS
            ]}
        return response
    if method == "tools/call":
        params = message.get("params")
        if not isinstance(params, dict) or params.get("name") not in TOOLS:
            return {**reply, "error": {"code": -32602, "message": "개발 이력 연결에 없는 도구입니다."}}
        return forward(message)
    return {**reply, "error": {"code": -32601, "message": "지원하지 않는 MCP 메서드입니다."}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--credentials-module", type=Path, required=True)
    parser.add_argument("--credentials-env-file", type=Path, required=True)
    args = parser.parse_args()
    try:
        forward = remote_transport(*existing_connection(args.credentials_module, args.credentials_env_file))
    except (AttributeError, OSError, ValueError):
        print("운영 OS 개발 이력 연결에 사용할 기존 인증을 확인해 주세요.", file=sys.stderr)
        return 1

    for line in sys.stdin:
        message = None
        try:
            message = json.loads(line)
            if not isinstance(message, dict):
                raise ValueError("invalid MCP message")
            response = handle(message, forward)
        except (URLError, TimeoutError):
            response = {"jsonrpc": "2.0", "id": message.get("id"), "error": {
                "code": -32000,
                "message": "운영 OS 응답을 받지 못했습니다. 기록을 다시 제출하기 전에 프로젝트 이력을 확인하세요.",
            }}
        except (KeyError, TypeError, ValueError):
            response = {"jsonrpc": "2.0", "id": message.get("id") if isinstance(message, dict) else None,
                        "error": {"code": -32602, "message": "MCP 요청 또는 응답 형식을 확인해 주세요."}}
        if response is not None:
            print(json.dumps(response, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
