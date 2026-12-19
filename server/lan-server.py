#!/usr/bin/env python3
"""
Servidor LAN Offline (HTTP + WebSocket RFC 6455) para AIX vs REDSCAR 2P.
Zero dependências externas (apenas biblioteca padrão do Python 3).
- Serve todos os arquivos do jogo e controller.html
- Expõe /api/info com o IP real da rede Wi-Fi / Cabo / Hotspot para o QR Code automático
- Faz relay de baixa latência em /ws entre PC Host, Celular Controle (controller.html) e 2º PC na rede
"""

import base64
import hashlib
import json
import mimetypes
import os
import socket
import struct
import sys
import threading
import urllib.parse

PORT = int(os.environ.get("PORT", "8080"))
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

ROOMS = {}
ROOMS_LOCK = threading.Lock()


def get_lan_ip():
    ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
    except Exception:
        try:
            ip = socket.gethostbyname(socket.gethostname())
        except Exception:
            ip = "127.0.0.1"
    return ip


def ws_encode_text(text):
    data = text.encode("utf-8")
    n = len(data)
    if n < 126:
        header = struct.pack("!BB", 0x81, n)
    elif n < 65536:
        header = struct.pack("!BBH", 0x81, 126, n)
    else:
        header = struct.pack("!BBQ", 0x81, 127, n)
    return header + data


def ws_recv_exact(conn, size):
    buf = bytearray()
    while len(buf) < size:
        chunk = conn.recv(size - len(buf))
        if not chunk:
            return None
        buf.extend(chunk)
    return bytes(buf)


def ws_read_frame(conn):
    hdr = ws_recv_exact(conn, 2)
    if not hdr:
        return None, None
    b1, b2 = hdr[0], hdr[1]
    opcode = b1 & 0x0F
    masked = (b2 & 0x80) != 0
    length = b2 & 0x7F
    if length == 126:
        ext = ws_recv_exact(conn, 2)
        if not ext:
            return None, None
        length = struct.unpack("!H", ext)[0]
    elif length == 127:
        ext = ws_recv_exact(conn, 8)
        if not ext:
            return None, None
        length = struct.unpack("!Q", ext)[0]
    mask_key = ws_recv_exact(conn, 4) if masked else b""
    payload = ws_recv_exact(conn, length) if length > 0 else b""
    if payload is None:
        return None, None
    if masked and mask_key:
        payload = bytes(payload[i] ^ mask_key[i & 3] for i in range(length))
    return opcode, payload


def broadcast_room(room_id, sender, payload_dict):
    raw = ws_encode_text(json.dumps(payload_dict, separators=(",", ":")))
    with ROOMS_LOCK:
        peers = list(ROOMS.get(room_id, []))
    for peer in peers:
        if peer is sender:
            continue
        try:
            peer["conn"].sendall(raw)
        except Exception:
            pass


def handle_websocket(conn, headers):
    key = headers.get("sec-websocket-key", "")
    accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("ascii")).digest()).decode("ascii")
    resp = (
        "HTTP/1.1 101 Switching Protocols\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
    )
    conn.sendall(resp.encode("ascii"))

    client = {"conn": conn, "room": None, "role": "guest", "clientType": "game", "slot": 2}
    try:
        while True:
            opcode, payload = ws_read_frame(conn)
            if opcode is None or opcode == 0x8:
                break
            if opcode == 0x9:
                conn.sendall(b"\x8a\x00")
                continue
            if opcode != 0x1:
                continue
            try:
                msg = json.loads(payload.decode("utf-8"))
            except Exception:
                continue

            mtype = msg.get("type")
            if mtype == "ping":
                conn.sendall(ws_encode_text(json.dumps({"type": "pong", "t": msg.get("t", 0)})))
                continue

            if mtype == "join":
                room_id = str(msg.get("room", "RX-0000")).upper()
                client["room"] = room_id
                client["role"] = msg.get("role", "guest")
                client["clientType"] = msg.get("clientType", "game")
                client["slot"] = int(msg.get("slot", 2))
                with ROOMS_LOCK:
                    lst = ROOMS.setdefault(room_id, [])
                    if client not in lst:
                        lst.append(client)
                    existing = [p for p in lst if p is not client]
                broadcast_room(room_id, client, {
                    "type": "peer_joined",
                    "room": room_id,
                    "role": client["role"],
                    "clientType": client["clientType"],
                    "slot": client["slot"],
                })
                for p in existing:
                    try:
                        conn.sendall(ws_encode_text(json.dumps({
                            "type": "peer_joined",
                            "room": room_id,
                            "role": p["role"],
                            "clientType": p["clientType"],
                            "slot": p["slot"],
                        })))
                    except Exception:
                        pass
                continue

            if client["room"]:
                broadcast_room(client["room"], client, msg)
    except Exception:
        pass
    finally:
        room_id = client["room"]
        if room_id:
            with ROOMS_LOCK:
                lst = ROOMS.get(room_id, [])
                if client in lst:
                    lst.remove(client)
                if not lst and room_id in ROOMS:
                    del ROOMS[room_id]
            broadcast_room(room_id, client, {"type": "peer_left", "room": room_id, "slot": client["slot"]})
        try:
            conn.close()
        except Exception:
            pass


def send_http(conn, status, content_type, body_bytes):
    hdr = (
        f"HTTP/1.1 {status}\r\n"
        f"Content-Type: {content_type}\r\n"
        f"Content-Length: {len(body_bytes)}\r\n"
        "Cache-Control: no-cache\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii")
    conn.sendall(hdr + body_bytes)


def handle_client(conn):
    try:
        conn.settimeout(15.0)
        raw = b""
        while b"\r\n\r\n" not in raw and len(raw) < 16384:
            chunk = conn.recv(4096)
            if not chunk:
                conn.close()
                return
            raw += chunk
        conn.settimeout(None)

        head = raw.split(b"\r\n\r\n", 1)[0].decode("latin1")
        lines = head.split("\r\n")
        if not lines:
            conn.close()
            return
        parts = lines[0].split(" ")
        path = parts[1] if len(parts) > 1 else "/"
        headers = {}
        for ln in lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if headers.get("upgrade", "").lower() == "websocket":
            handle_websocket(conn, headers)
            return

        parsed = urllib.parse.urlparse(path)
        req_path = urllib.parse.unquote(parsed.path)

        if req_path == "/api/info":
            lan_ip = get_lan_ip()
            info = json.dumps({
                "lanIp": lan_ip,
                "port": PORT,
                "wsUrl": f"ws://{lan_ip}:{PORT}/ws",
                "gameUrl": f"http://{lan_ip}:{PORT}/index.html",
                "controllerUrl": f"http://{lan_ip}:{PORT}/controller.html",
            }).encode("utf-8")
            send_http(conn, "200 OK", "application/json; charset=utf-8", info)
            conn.close()
            return

        if req_path in ("/", ""):
            req_path = "/index.html"
        rel = req_path.lstrip("/").replace("/", os.sep)
        full = os.path.abspath(os.path.join(ROOT_DIR, rel))
        if not full.startswith(os.path.abspath(ROOT_DIR)) or not os.path.isfile(full):
            send_http(conn, "404 Not Found", "text/plain; charset=utf-8", b"404 Not Found")
            conn.close()
            return

        mime, _ = mimetypes.guess_type(full)
        if not mime:
            if full.endswith(".js"):
                mime = "application/javascript; charset=utf-8"
            elif full.endswith(".css"):
                mime = "text/css; charset=utf-8"
            elif full.endswith(".json"):
                mime = "application/json; charset=utf-8"
            else:
                mime = "application/octet-stream"
        elif mime.startswith("text/") or mime in ("application/javascript", "application/json"):
            mime += "; charset=utf-8"

        with open(full, "rb") as f:
            data = f.read()
        send_http(conn, "200 OK", mime, data)
        conn.close()
    except Exception:
        try:
            conn.close()
        except Exception:
            pass


def main():
    lan_ip = get_lan_ip()
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", PORT))
    srv.listen(64)

    print("============================================================")
    print("  AIX vs REDSCAR — SERVIDOR LAN / WI-FI / CONTROLE MOBILE")
    print("============================================================")
    print(f"  Jogo neste PC   : http://localhost:{PORT}")
    print(f"  Jogo na Rede LAN: http://{lan_ip}:{PORT}")
    print(f"  Controle Celular: http://{lan_ip}:{PORT}/controller.html")
    print("  (Mantenha esta janela aberta enquanto jogar em 2P / LAN)")
    print("============================================================")

    while True:
        conn, _ = srv.accept()
        t = threading.Thread(target=handle_client, args=(conn,), daemon=True)
        t.start()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
