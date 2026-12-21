"""API ficticia para las capturas de Google Play: contesta con el demo de iOS volcado a JSON (`DemoVolcadoTests`).

La app Android corre tal cual (debug, `DEV_API_BASE_URL=http://10.0.2.2:4000/api`): no toca la API real ni usa cuentas reales.
    python servidor.py <carpeta de datos> [puerto]
`<datos>/<rol>/indice.json`; el rol se cambia con `GET /__rol/<rol>`. Lo que no tenga respuesta queda en `<datos>/pedidos.log`.
"""
import json
import re
import sys
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DATOS = Path(sys.argv[1])
PUERTO = int(sys.argv[2]) if len(sys.argv) > 2 else 4000
# Rostros sintéticos del demo de iOS (`DemoRetratos.swift`): personas que no existen.
RETRATOS = Path(__file__).resolve().parents[3] / "apps/mobile-native/ios/Resources/Assets.xcassets"
VENCE = "2099-01-01T00:00:00.000Z"
estado = {"rol": sorted(p.parent.name for p in DATOS.glob("*/indice.json"))[0]}


def cargar(rol):
    d = json.loads((DATOS / rol / "indice.json").read_text(encoding="utf-8"))
    d["mapa"] = {(r["metodo"], r["ruta"]): (r["estado"], (DATOS / rol / r["archivo"]).read_bytes()) for r in d["respuestas"]}
    return d


ROLES = {p.parent.name: cargar(p.parent.name) for p in DATOS.glob("*/indice.json")}


def retrato(nombre):
    n = unicodedata.normalize("NFD", str(nombre)).encode("ascii", "ignore").decode().lower().split()
    if n and (RETRATOS / f"Retrato-{n[0]}.imageset").is_dir():
        return f"/uploads/retratos/{n[0]}.jpg"
    return None


def con_retratos(x):
    if isinstance(x, list):
        return [con_retratos(i) for i in x]
    if not isinstance(x, dict):
        return x
    x = {k: con_retratos(v) for k, v in x.items()}
    nombre = x.get("nombre") or x.get("name")
    foto = retrato(nombre) if nombre else None
    if foto and not x.get("avatarUrl"):
        x["avatarUrl"] = foto
    return x


class Api(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def anotar(self, que):
        with open(DATOS / "pedidos.log", "a", encoding="utf-8") as f:
            f.write(f"{estado['rol']}\t{que}\t{self.command}\t{self.path}\n")

    def mandar(self, codigo, cuerpo, tipo="application/json; charset=utf-8"):
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def json(self, x, codigo=200):
        self.mandar(codigo, json.dumps(x, ensure_ascii=False).encode())

    def atender(self):
        largo = int(self.headers.get("Content-Length") or 0)
        if largo:
            self.rfile.read(largo)
        ruta, _, consulta = self.path.partition("?")
        if ruta.startswith("/__rol/"):
            estado["rol"] = ruta.split("/")[2]
            return self.json(estado)
        m = re.fullmatch(r"/uploads/retratos/([a-z]+)\.jpg", ruta)
        if m:
            return self.mandar(200, (RETRATOS / f"Retrato-{m[1]}.imageset/retrato-{m[1]}.jpg").read_bytes(), "image/jpeg")
        if not ruta.startswith("/api/"):
            self.anotar("fuera")
            return self.json({"message": "no existe"}, 404)
        clave = ruta[5:].strip("/")
        rol = ROLES[estado["rol"]]
        if clave == "auth/login":
            usuario = dict(rol["sesion"], avatarUrl=retrato(rol["sesion"]["nombre"]))
            return self.json({"access_token": "demo", "expiresAt": VENCE, "user": usuario})
        if clave.startswith("auth/session"):
            return self.json({"access_token": "demo", "expiresAt": VENCE})
        r = rol["mapa"].get((self.command, f"{clave}?{consulta}")) or rol["mapa"].get((self.command, clave))
        if r is None:
            self.anotar("SIN DATOS")
            # Una escritura no cambia nada; una lectura sin datos se ve como «no existe», no como una lista rota.
            return self.json({}) if self.command != "GET" else self.json({"message": "Sin datos en la demostración"}, 404)
        self.anotar("ok" if r[1].strip() not in (b"{}", b"") else "VACIO")
        try:
            return self.json(con_retratos(json.loads(r[1])), r[0])
        except ValueError:
            return self.mandar(r[0], r[1], "application/octet-stream")

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = atender


if __name__ == "__main__":
    print("roles:", {k: len(v["mapa"]) for k, v in ROLES.items()}, flush=True)
    ThreadingHTTPServer(("0.0.0.0", PUERTO), Api).serve_forever()
