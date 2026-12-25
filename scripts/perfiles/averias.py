"""Se pone entre la app y el servidor y hace lo que pasa en la calle: el servidor falla, la señal se corta, la respuesta se pierde.
    python averias.py <puerto donde escucha> <puerto de la API> <carpeta>
La prueba escribe en `<carpeta>/averia` un renglón «<número> <modo>»; cada número nuevo empieza de cero. Modos:
    bien      pasa todo
    caido     lo que se manda recibe un 502 con HTML, como el de nginx, y no llega a la API
    lecturas  lo que se consulta recibe ese 502
    corte     la conexión se cierra sin contestar y nada llega a la API
    perdida   lo que se manda SÍ llega a la API, pero la respuesta se pierde
    lento     lo que se manda tarda 4 segundos
    vencida   las sesiones que ya existían dejan de valer: la app tiene que renovarla
Lo que se manda queda en `<carpeta>/envios.jsonl`, para saber si algo salió dos veces.
"""
import hashlib
import http.client
import json
import re
import select
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Lo que la app hace por su cuenta: entrar, el teléfono para avisos y la ubicación.
APARTE = re.compile(r"^/api/(auth|devices|gps|health)\b")
HTML_502 = b"<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n"
SALTO = {"connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "proxy-connection", "content-length"}
candado = threading.Lock()


class Estado:
    def __init__(self, carpeta):
        self.archivo, self.envios = carpeta / "averia", carpeta / "envios.jsonl"
        self.numero, self.modo = "", "bien"
        self.vistas, self.vencidas = set(), set()

    def leer(self, sesion):
        with candado:
            try:
                numero, modo = self.archivo.read_text().split()
            except (OSError, ValueError):
                numero, modo = self.numero, self.modo
            if numero != self.numero:
                self.numero, self.modo = numero, modo
                if modo == "vencida":
                    self.vencidas |= self.vistas
            if sesion:
                self.vistas.add(sesion)
            return self.modo

    def anotar(self, **dato):
        with candado, self.envios.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"n": self.numero, "modo": self.modo, **dato}, ensure_ascii=False) + "\n")


def huella(tipo, cuerpo):
    """El mismo contenido da la misma huella: sin el separador de los archivos ni la marca `offline` de la cola."""
    corte = re.search(r"boundary=\"?([^\";]+)", tipo or "")
    if corte:
        cuerpo = cuerpo.replace(corte.group(1).encode(), b"")
    try:
        dato = json.loads(cuerpo)
        if isinstance(dato, dict):
            dato.pop("offline", None)
        cuerpo = json.dumps(dato, sort_keys=True).encode()
    except ValueError:
        pass
    return hashlib.sha256(cuerpo).hexdigest()[:16]


class Paso(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    estado, api = None, 0

    def log_message(self, *_):
        pass

    def cuerpo(self):
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            partes = []
            while True:
                n = int(self.rfile.readline().split(b";")[0], 16)
                parte = self.rfile.read(n)
                self.rfile.readline()
                if not n:
                    return b"".join(partes)
                partes.append(parte)
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def contestar(self, codigo, tipo, cuerpo):
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(cuerpo)

    def colgar(self):
        self.close_connection = True
        try:
            self.connection.shutdown(2)
        except OSError:
            pass

    def atender(self):
        """Lo que tarda más de 3 segundos se anota: dice si una pantalla que no acaba de abrir espera al servidor o se quedó sola."""
        inicio = time.time()
        try:
            self.pasar()
        finally:
            tardo = time.time() - inicio
            if tardo > 3 and (self.headers.get("Upgrade") or "").lower() != "websocket":
                with candado, (self.estado.envios.parent / "lentas.txt").open("a", encoding="utf-8") as f:
                    f.write(f"{time.strftime('%H:%M:%S')} {tardo:.1f} s {self.estado.modo} {self.command} {self.path.split('?')[0]}\n")

    def pasar(self):
        sesion = self.headers.get("Authorization")
        modo = self.estado.leer(sesion)
        ruta = self.path.split("?")[0]
        propia, manda = not APARTE.match(ruta), self.command not in ("GET", "HEAD", "OPTIONS")
        if (self.headers.get("Upgrade") or "").lower() == "websocket":
            return self.colgar() if modo == "corte" else self.tunel()
        cuerpo = self.cuerpo()
        if modo == "corte":
            return self.colgar()
        if propia and sesion in self.estado.vencidas:
            return self.contestar(401, "application/json", b'{"statusCode":401,"message":"Unauthorized"}')
        dato = dict(metodo=self.command, ruta=ruta, huella=huella(self.headers.get("Content-Type"), cuerpo), clave=self.headers.get("Idempotency-Key"))
        if propia and ((modo == "caido" and manda) or (modo == "lecturas" and not manda)):
            if manda:
                self.estado.anotar(**dato, estado=502, repetida=False)
            return self.contestar(502, "text/html", HTML_502)
        if propia and manda and modo == "lento":
            time.sleep(4)
        con = http.client.HTTPConnection("127.0.0.1", self.api, timeout=120)
        try:
            con.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
            for k, v in self.headers.items():
                if k.lower() not in SALTO:
                    con.putheader(k, v)
            if cuerpo or manda:
                con.putheader("Content-Length", str(len(cuerpo)))
            con.endheaders(cuerpo or None)
            r = con.getresponse()
            if propia and manda:
                self.estado.anotar(**dato, estado=r.status, repetida=r.getheader("Idempotent-Replayed") == "true")
            if propia and manda and modo == "perdida":
                r.read()
                return self.colgar()
            largo = r.getheader("Content-Length")
            sin_cuerpo = self.command == "HEAD" or r.status in (204, 304)
            self.send_response_only(r.status, r.reason)
            for k, v in r.getheaders():
                if k.lower() not in SALTO:
                    self.send_header(k, v)
            if largo is not None:
                self.send_header("Content-Length", largo)
            elif not sin_cuerpo:
                self.send_header("Transfer-Encoding", "chunked")
            self.end_headers()
            while not sin_cuerpo:
                parte = r.read1(65536)
                if not parte:
                    break
                self.wfile.write(parte if largo is not None else b"%x\r\n%s\r\n" % (len(parte), parte))
                self.wfile.flush()
            if largo is None and not sin_cuerpo:
                self.wfile.write(b"0\r\n\r\n")
        except (OSError, http.client.HTTPException):
            self.colgar()
        finally:
            con.close()

    def tunel(self):
        import socket
        self.close_connection = True
        with socket.create_connection(("127.0.0.1", self.api)) as otro:
            cabeza = f"{self.command} {self.path} HTTP/1.1\r\n" + "".join(f"{k}: {v}\r\n" for k, v in self.headers.items()) + "\r\n"
            otro.sendall(cabeza.encode("latin-1"))
            pares = {self.connection: otro, otro: self.connection}
            try:
                while self.estado.leer(None) != "corte":
                    for s in select.select(list(pares), [], [], 2)[0]:
                        dato = s.recv(65536)
                        if not dato:
                            return
                        pares[s].sendall(dato)
            except OSError:
                pass

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = atender


class Servidor(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64

    def handle_error(self, *_):  # un teléfono que cuelga a la mitad no es noticia
        pass


if __name__ == "__main__":
    carpeta = Path(sys.argv[3])
    carpeta.mkdir(parents=True, exist_ok=True)
    Paso.estado, Paso.api = Estado(carpeta), int(sys.argv[2])
    Servidor(("127.0.0.1", int(sys.argv[1])), Paso).serve_forever()
