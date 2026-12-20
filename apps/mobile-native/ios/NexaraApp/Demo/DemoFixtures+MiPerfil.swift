import Foundation

// El Perfil premium en la demostración (20-12-2026). Las formas son las de `mi-perfil.controller.ts`; nada es real y nada
// sale del teléfono.
//
//  · `GET    me/resumen-mes?mes=AAAA-MM` — «Mis números». Dirección (sin `NEXARA_DEMO_ROL`) NO se mide: `seMide: false`, como el
//    API. Con un rol de campo salen horas, puntualidad y actividades; un mes futuro contesta 400 «Ese mes todavía no llega.».
//  · `GET/PATCH me/avisos`              — categorías y «No molestar» (el parche se aplica y se conserva mientras dure el demo).
//  · `GET    me/dispositivos`, `DELETE me/dispositivos/:id` — este iPhone (actual) y dos equipos más; cerrar uno lo quita.
//  · `POST   me/foto`                   — acepta y contesta `avatarUrl: null` (el demo no guarda fotos).
//  · `POST   me/contrasena`             — acepta cualquier contraseña actual salvo «incorrecta1», que contesta
//    400 `CONTRASENA_ACTUAL_INCORRECTA` con intentos restantes (para ver el error junto al campo).
//
// Se vuelve a sembrar cuando cambia el `epoch` (en cada entrada al demo).

private final class MiPerfilDemoEstado {
    static let shared = MiPerfilDemoEstado()
    var epoch: Date?
    var apagados: Set<String> = ["chat_directo"]
    var silencioActivo = true
    var desde = "21:00"
    var hasta = "07:00"
    var cerrados: Set<Int> = []
}

extension DemoStore {

    // MARK: Ruteo

    /// `me/resumen-mes`, `me/avisos`, `me/dispositivos`, `me/foto` y `me/contrasena`. `nil` = esta ruta no es de aquí.
    func routeMiPerfil(method: String, parts: [String], query: [String: String], json: DemoJSON) -> DemoReply? {
        guard parts.count >= 2, parts[0] == "me" else { return nil }
        switch parts[1] {
        case "resumen-mes":
            guard parts.count == 2 else { return nil }
            miPerfilAsegurar()
            return miPerfilResumen(method: method, query: query)
        case "avisos":
            guard parts.count == 2 else { return nil }
            miPerfilAsegurar()
            return miPerfilAvisos(method: method, json: json)
        case "dispositivos":
            miPerfilAsegurar()
            return miPerfilDispositivos(method: method, parts: parts)
        case "foto":
            guard parts.count == 2 else { return nil }
            guard method == "POST" else { return miPerfilError(405, "Método no permitido") }
            return miPerfilJson(["avatarUrl": NSNull()])
        case "contrasena":
            guard parts.count == 2 else { return nil }
            guard method == "POST" else { return miPerfilError(405, "Método no permitido") }
            return miPerfilContrasena(json: json)
        default:
            return nil
        }
    }

    private func miPerfilAsegurar() {
        let estado = MiPerfilDemoEstado.shared
        guard estado.epoch != epoch else { return }
        estado.epoch = epoch
        estado.apagados = ["chat_directo"]
        estado.silencioActivo = true
        estado.desde = "21:00"
        estado.hasta = "07:00"
        estado.cerrados = []
    }

    // MARK: Mis números

    private func miPerfilResumen(method: String, query: [String: String]) -> DemoReply {
        guard method == "GET" else { return miPerfilError(405, "Método no permitido") }
        let actual = miPerfilMesActual()
        let pedido = query["mes"] ?? actual
        guard pedido.count == 7, pedido >= "2020-01" else {
            return miPerfilError(400, "Mes inválido. Usa AAAA-MM.")
        }
        guard pedido <= actual else { return miPerfilError(400, "Ese mes todavía no llega.") }
        let enCurso = pedido == actual
        if DemoMode.rol == nil {
            return miPerfilJson(["mes": pedido, "enCurso": enCurso, "seMide": false])
        }
        if enCurso {
            return miPerfilJson([
                "mes": pedido,
                "enCurso": true,
                "seMide": true,
                "horas": ["trabajadas": 98.5, "plan": 112.0, "pctDelMes": 88],
                "puntualidad": ["pct": 96, "puntuales": 23, "esperados": 24, "retardos": 1],
                "actividades": ["medidas": 12, "terminadas": 11, "aTiempo": 9, "tarde": 2, "sinEntregar": 1],
            ])
        }
        return miPerfilJson([
            "mes": pedido,
            "enCurso": false,
            "seMide": true,
            "horas": ["trabajadas": 166.0, "plan": 168.0, "pctDelMes": 99],
            "puntualidad": ["pct": 91, "puntuales": 20, "esperados": 22, "retardos": 2],
            "actividades": ["medidas": 18, "terminadas": 17, "aTiempo": 15, "tarde": 2, "sinEntregar": 1],
        ])
    }

    /// `AAAA-MM` del día del demo, en la zona de México.
    private func miPerfilMesActual() -> String {
        String(DemoClock.day(DemoClock.now).prefix(7))
    }

    // MARK: Avisos

    private func miPerfilAvisos(method: String, json: DemoJSON) -> DemoReply {
        let estado = MiPerfilDemoEstado.shared
        if method == "PATCH" {
            if let categorias = json["categorias"] as? [String: Any] {
                for (clave, valor) in categorias {
                    guard let activo = valor as? Bool else { continue }
                    if activo { estado.apagados.remove(clave) } else { estado.apagados.insert(clave) }
                }
            }
            if let silencio = json["noMolestar"] as? [String: Any] {
                let nuevoDesde = (silencio["desde"] as? String) ?? estado.desde
                let nuevoHasta = (silencio["hasta"] as? String) ?? estado.hasta
                if nuevoDesde == nuevoHasta {
                    return miPerfilError(400, "La hora de inicio y la de fin no pueden ser la misma.")
                }
                estado.desde = nuevoDesde
                estado.hasta = nuevoHasta
                if let activo = silencio["activo"] as? Bool { estado.silencioActivo = activo }
            }
        } else if method != "GET" {
            return miPerfilError(405, "Método no permitido")
        }
        func categoria(_ clave: String, _ grupo: String, _ grupoTitulo: String?, _ titulo: String, _ descripcion: String) -> [String: Any] {
            var fila: [String: Any] = [
                "clave": clave,
                "grupo": grupo,
                "titulo": titulo,
                "descripcion": descripcion,
                "activo": !estado.apagados.contains(clave),
            ]
            if let grupoTitulo { fila["grupoTitulo"] = grupoTitulo }
            return fila
        }
        let categorias: [[String: Any]] = [
            categoria("actividad_asignada", "actividades", "Actividades", "Te asignan una actividad", "Cuando alguien te encarga algo."),
            categoria("actividad_atraso", "actividades", nil, "Una actividad se atrasa", "Si una actividad tuya pasa de su fecha."),
            categoria("chat_directo", "chat", "Chat", "Mensajes directos", "Cuando alguien te escribe a ti."),
            categoria("chat_canal", "chat", nil, "Canales y equipos", "Menciones y mensajes de tus canales."),
            categoria("aprobacion_pendiente", "aprobaciones", "Aprobaciones y pagos", "Algo espera tu aprobación", "Gastos, viáticos y vehículos."),
        ]
        let ahora = DemoClock.now
        return miPerfilJson([
            "version": 1,
            "categorias": categorias,
            "noMolestar": [
                "activo": estado.silencioActivo,
                "desde": estado.desde,
                "hasta": estado.hasta,
                "ahoraActivo": false,
            ],
            "siempre": [
                ["clave": "llamadas", "titulo": "Llamadas"],
                ["clave": "seguridad", "titulo": "Alertas de seguridad"],
            ],
            "zonaHoraria": "America/Mexico_City",
            "generado": miPerfilIso(ahora),
        ])
    }

    // MARK: Dispositivos

    private func miPerfilDispositivos(method: String, parts: [String]) -> DemoReply {
        let estado = MiPerfilDemoEstado.shared
        if method == "GET", parts.count == 2 {
            let ahora = DemoClock.now
            var lista: [[String: Any]] = [
                [
                    "id": 7001, "nombre": "iPhone de la demostración", "tipo": "Móvil", "plataforma": "iOS", "esApp": true,
                    "actual": true, "inicio": miPerfilIso(ahora.addingTimeInterval(-3 * 86_400)),
                    "ultimoUso": miPerfilIso(ahora), "ip": "189.203.14.*",
                ],
                [
                    "id": 7002, "nombre": "Chrome en Windows", "tipo": "Escritorio", "plataforma": "Web", "esApp": false,
                    "actual": false, "inicio": miPerfilIso(ahora.addingTimeInterval(-9 * 86_400)),
                    "ultimoUso": miPerfilIso(ahora.addingTimeInterval(-2 * 3_600)), "ip": "201.141.8.*",
                ],
                [
                    "id": 7003, "nombre": "Android de oficina", "tipo": "Móvil", "plataforma": "Android", "esApp": true,
                    "actual": false, "inicio": miPerfilIso(ahora.addingTimeInterval(-20 * 86_400)),
                    "ultimoUso": miPerfilIso(ahora.addingTimeInterval(-5 * 86_400)), "ip": "189.203.14.*",
                ],
            ]
            lista = lista.filter { fila in
                guard let id = fila["id"] as? Int else { return true }
                return !estado.cerrados.contains(id)
            }
            return miPerfilJson(["dispositivos": lista])
        }
        if method == "DELETE", parts.count == 3, let id = Int(parts[2]) {
            if id == 7001 { return miPerfilError(400, "Para cerrar esta sesión usa «Cerrar sesión».") }
            let yaCerrada = estado.cerrados.contains(id) || ![7002, 7003].contains(id)
            estado.cerrados.insert(id)
            return miPerfilJson(["ok": true, "yaCerrada": yaCerrada, "avisosQuitados": yaCerrada ? 0 : 1])
        }
        return miPerfilError(405, "Método no permitido")
    }

    // MARK: Contraseña

    private func miPerfilContrasena(json: DemoJSON) -> DemoReply {
        let actual = (json["actual"] as? String) ?? ""
        let nueva = (json["nueva"] as? String) ?? ""
        if actual.isEmpty { return miPerfilCodigo(400, "FALTA_CONTRASENA_ACTUAL", "Escribe tu contraseña actual.") }
        if nueva.isEmpty { return miPerfilCodigo(400, "FALTA_CONTRASENA_NUEVA", "Escribe tu contraseña nueva.") }
        if actual == "incorrecta1" {
            return miPerfilJson(
                [
                    "statusCode": 400,
                    "code": "CONTRASENA_ACTUAL_INCORRECTA",
                    "message": "La contraseña actual no es correcta.",
                    "intentosRestantes": 3,
                ],
                status: 400
            )
        }
        if actual == nueva { return miPerfilCodigo(400, "CONTRASENA_IGUAL", "La contraseña nueva debe ser distinta de la actual.") }
        return miPerfilJson(["ok": true, "sesionesCerradas": 2])
    }

    // MARK: Respuestas

    private func miPerfilJson(_ payload: [String: Any], status: Int = 200) -> DemoReply {
        if JSONSerialization.isValidJSONObject(payload),
           let data = try? JSONSerialization.data(withJSONObject: payload, options: []) {
            return DemoReply(status: status, data: data)
        }
        return DemoReply(status: status, data: Data("{}".utf8))
    }

    private func miPerfilError(_ status: Int, _ mensaje: String) -> DemoReply {
        miPerfilJson(["statusCode": status, "message": mensaje], status: status)
    }

    private func miPerfilCodigo(_ status: Int, _ codigo: String, _ mensaje: String) -> DemoReply {
        miPerfilJson(["statusCode": status, "code": codigo, "message": mensaje], status: status)
    }

    private func miPerfilIso(_ fecha: Date) -> String {
        let formato = ISO8601DateFormatter()
        formato.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formato.string(from: fecha)
    }
}
