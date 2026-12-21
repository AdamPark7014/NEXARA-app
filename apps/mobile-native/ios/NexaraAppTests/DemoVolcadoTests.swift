import XCTest
@testable import NexaraApp

/// No es una prueba: vuelca el demo de iOS (`DemoBackend`) a archivos JSON para que las capturas de Google Play cuenten la
/// misma operación ficticia que las de App Store. Solo corre con `VOLCADO_DIR` y `VOLCADO_RUTAS` en el entorno (las pone
/// `android-capturas.yml`); en el CI de siempre se salta.
final class DemoVolcadoTests: XCTestCase {
    func testVolcarDemo() async throws {
        let entorno = ProcessInfo.processInfo.environment
        guard let carpeta = entorno["VOLCADO_DIR"], let lista = entorno["VOLCADO_RUTAS"] else {
            throw XCTSkip("Solo con VOLCADO_DIR y VOLCADO_RUTAS")
        }
        DemoMode.prepareForLaunch()
        let destino = URL(fileURLWithPath: carpeta, isDirectory: true)
        try FileManager.default.createDirectory(at: destino, withIntermediateDirectories: true)

        var indice: [[String: Any]] = []
        func guardar(_ metodo: String, _ ruta: String, _ cuerpo: Data?) async throws {
            let partes = ruta.split(separator: "?", maxSplits: 1).map(String.init)
            var consulta: [String: String] = [:]
            for par in (partes.count > 1 ? partes[1] : "").split(separator: "&") {
                let kv = par.split(separator: "=", maxSplits: 1).map(String.init)
                consulta[kv[0]] = kv.count > 1 ? kv[1] : ""
            }
            guard let r = await DemoBackend.handle(method: metodo, path: partes[0], query: consulta, body: cuerpo) else { return }
            let nombre = String(format: "%04d.json", indice.count)
            try r.data.write(to: destino.appendingPathComponent(nombre))
            indice.append(["metodo": metodo, "ruta": ruta, "estado": r.status, "archivo": nombre])
        }

        for renglon in try String(contentsOfFile: lista, encoding: .utf8).split(separator: "\n").map(String.init) {
            let limpio = renglon.trimmingCharacters(in: .whitespaces)
            if limpio.isEmpty || limpio.hasPrefix("#") { continue }
            if limpio.hasPrefix("POST ") {
                let p = limpio.dropFirst(5).split(separator: " ", maxSplits: 1).map(String.init)
                try await guardar("POST", p[0], p.count > 1 ? Data(p[1].utf8) : nil)
                continue
            }
            let lados = limpio.components(separatedBy: " <- ")
            guard lados.count == 2 else { try await guardar("GET", limpio, nil); continue }
            let fuente = await DemoBackend.handle(method: "GET", path: lados[1], query: [:], body: nil)
            let json = fuente.flatMap { try? JSONSerialization.jsonObject(with: $0.data) } ?? [Any]()
            for id in Self.ids(json).prefix(60) {
                try await guardar("GET", lados[0].replacingOccurrences(of: "{id}", with: String(id)), nil)
            }
        }

        let u = DemoMode.sessionUser()
        let sesion: [String: Any] = [
            "id": DemoMode.meId, "nombre": u.nombre, "email": u.email, "role": u.role ?? "", "department": u.department ?? "",
            "permissions": u.permissions, "isSuperAdmin": u.isSuperAdmin,
            "roleKey": DemoMode.rol?.roleKey ?? "ceo", "orgRoleKey": DemoMode.rol?.roleKey ?? "ceo",
        ]
        try JSONSerialization.data(withJSONObject: ["ahora": DemoClock.iso(DemoClock.now), "sesion": sesion, "respuestas": indice], options: [.prettyPrinted])
            .write(to: destino.appendingPathComponent("indice.json"))
        XCTAssertGreaterThan(indice.count, 100)
    }

    /// Los `id` de una respuesta, en orden y sin repetir, a cualquier profundidad.
    private static func ids(_ json: Any) -> [Int] {
        var vistos: [Int] = []
        func recorrer(_ x: Any) {
            if let lista = x as? [Any] { lista.forEach(recorrer) }
            if let d = x as? [String: Any] {
                if let id = d["id"] as? Int, !vistos.contains(id) { vistos.append(id) }
                d.sorted { $0.key < $1.key }.forEach { recorrer($0.value) }
            }
        }
        recorrer(json)
        return vistos
    }
}
