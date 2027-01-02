import Foundation

// MARK: - Perfil premium (20-12-2026): los siete endpoints de `apps/api/src/me/mi-perfil.controller.ts`
//
// Contratos exactos en `uiux-movil-2026-12-19/api-perfil.md`. TODO trabaja solo con la persona de la sesión: nada manda un id
// de usuario. Espejo de `MiPerfilApi.kt` de Android (mismos nombres de campo y mismos textos en las reglas).
//
// Lo que NUNCA pasa aquí (ver `MiPerfilRepository`): una contraseña, una foto o el cierre de un equipo no se encolan en la
// cola sin conexión ni se contestan con un «guardado» falso. Sin señal fallan y la pantalla ofrece reintentar. Las respuestas
// se leen a mano y tolerantes (`[String: Any]`), como el resto de los repositorios: un campo nuevo o ausente no rompe la
// pantalla, y el modo demostración (que contesta `{}` a lo que no conoce) no la tumba.

// MARK: Mis números del mes

struct MiResumenMes: Equatable {
    struct Horas: Equatable {
        var trabajadas: Double
        /// Lo que le tocaba en todo el mes.
        var plan: Double
        /// Trabajadas contra `plan` (la barra del mes); `nil` sin jornada fija.
        var pctDelMes: Int?
        /// Las trabajadas en minutos exactos; un servidor anterior no lo manda.
        var trabajadasMin: Int? = nil
    }

    struct Puntualidad: Equatable {
        /// `nil` mientras no haya días que medir.
        var pct: Int?
        var puntuales: Int
        var esperados: Int
        var retardos: Int
    }

    struct Actividades: Equatable {
        var medidas: Int
        var terminadas: Int
        var aTiempo: Int
        var tarde: Int
        var sinEntregar: Int
    }

    /// `AAAA-MM`.
    var mes: String
    /// El mes todavía corre: las cifras llegan hasta hoy.
    var enCurso: Bool
    /// `false` = la cuenta no se mide en Desempeño: la tarjeta NO se muestra (no son ceros). `nil` = el servidor no lo dijo.
    var seMide: Bool?
    var horas: Horas?
    var puntualidad: Puntualidad?
    var actividades: Actividades?
}

// MARK: Avisos y No molestar

struct MiAvisoCategoria: Equatable {
    var clave: String
    var grupo: String
    /// Solo viene en la primera categoría de cada grupo.
    var grupoTitulo: String?
    var titulo: String
    var descripcion: String?
    var activo: Bool
}

struct MiNoMolestar: Equatable {
    var activo: Bool
    /// `HH:MM`, hora de México.
    var desde: String
    var hasta: String
    /// En este momento está en silencio.
    var ahoraActivo: Bool
}

struct MiAvisos: Equatable {
    var categorias: [MiAvisoCategoria]
    var noMolestar: MiNoMolestar
    /// Títulos de lo que suena siempre, aunque haya silencio (llamadas, alertas de seguridad).
    var siempre: [String]
}

/// `PATCH me/avisos`: parcial. Lo que va en `nil` no viaja (el `Encodable` sintetizado omite los opcionales vacíos).
struct MiAvisosParche: Encodable, Equatable {
    var categorias: [String: Bool]?
    var noMolestar: MiNoMolestarParche?

    /// El API rechaza un cuerpo vacío (400): no se manda.
    var vacio: Bool {
        (categorias ?? [:]).isEmpty && noMolestar == nil
    }
}

struct MiNoMolestarParche: Encodable, Equatable {
    var activo: Bool?
    var desde: String?
    var hasta: String?
}

// MARK: Dispositivos con sesión

/// Una SESIÓN (no un aparato): si inicia sesión dos veces en el mismo teléfono salen dos filas.
struct MiDispositivo: Equatable, Identifiable {
    let id: Int
    var nombre: String
    /// «Móvil», «Tablet» o «Escritorio».
    var tipo: String
    var plataforma: String
    var esApp: Bool
    /// La sesión con la que se está usando esto: no se puede cerrar desde aquí.
    var actual: Bool
    var inicio: String?
    var ultimoUso: String?
    /// Con el último tramo oculto (`189.203.14.*`).
    var ip: String?
}

struct MiCierreDispositivo: Equatable {
    /// Doble toque: ya estaba cerrada.
    var yaCerrada: Bool
    /// Cuántos avisos (push) de ese equipo se quitaron; `nil` = no se pudo, repetir el cierre lo reintenta.
    var avisosQuitados: Int?
}

// MARK: Contraseña

struct MiCambioContrasena: Equatable {
    /// `nil` NO es 0: no se pudieron cerrar las otras sesiones (la contraseña sí cambió).
    var sesionesCerradas: Int?
    /// Si algo del cierre falló: qué pasó y qué hacer. Hay que mostrarlo.
    var avisoSesiones: String?
}

private struct MiContrasenaCuerpo: Encodable {
    let actual: String
    let nueva: String
}

// MARK: Errores propios

/// Lo que el repositorio dice sin haber llegado al servidor.
enum MiPerfilError: Error, Equatable {
    /// No hay señal: no se mandó nada.
    case sinConexion
    /// El cliente de red guardó la petición en la cola sin conexión (se cortó a medias): NO está hecha.
    case enCola
}

// MARK: Lectura tolerante

enum MiPerfilParser {
    static func resumenMes(_ data: Data) -> MiResumenMes {
        let m = ConsoleHelpers.decodeMap(data)
        var horas: MiResumenMes.Horas?
        if let h = m["horas"] as? [String: Any] {
            horas = MiResumenMes.Horas(
                trabajadas: decimal(h["trabajadas"]) ?? 0,
                plan: decimal(h["plan"]) ?? 0,
                pctDelMes: entero(h["pctDelMes"]),
                trabajadasMin: entero(h["trabajadasMin"])
            )
        }
        var puntualidad: MiResumenMes.Puntualidad?
        if let p = m["puntualidad"] as? [String: Any] {
            puntualidad = MiResumenMes.Puntualidad(
                pct: entero(p["pct"]),
                puntuales: entero(p["puntuales"]) ?? 0,
                esperados: entero(p["esperados"]) ?? 0,
                retardos: entero(p["retardos"]) ?? 0
            )
        }
        var actividades: MiResumenMes.Actividades?
        if let a = m["actividades"] as? [String: Any] {
            actividades = MiResumenMes.Actividades(
                medidas: entero(a["medidas"]) ?? 0,
                terminadas: entero(a["terminadas"]) ?? 0,
                aTiempo: entero(a["aTiempo"]) ?? 0,
                tarde: entero(a["tarde"]) ?? 0,
                sinEntregar: entero(a["sinEntregar"]) ?? 0
            )
        }
        return MiResumenMes(
            mes: texto(m["mes"]) ?? "",
            enCurso: (m["enCurso"] as? Bool) ?? false,
            seMide: m["seMide"] as? Bool,
            horas: horas,
            puntualidad: puntualidad,
            actividades: actividades
        )
    }

    /// `nil` = la respuesta no trae lo mínimo (el demo contesta `{}`): la pantalla dice «no disponible», no inventa.
    static func avisos(_ data: Data) -> MiAvisos? {
        let m = ConsoleHelpers.decodeMap(data)
        guard let lista = m["categorias"] as? [[String: Any]] else { return nil }
        var categorias: [MiAvisoCategoria] = []
        for c in lista {
            guard let clave = texto(c["clave"]) else { continue }
            categorias.append(
                MiAvisoCategoria(
                    clave: clave,
                    grupo: texto(c["grupo"]) ?? "otros",
                    grupoTitulo: texto(c["grupoTitulo"]),
                    titulo: texto(c["titulo"]) ?? clave,
                    descripcion: texto(c["descripcion"]),
                    // Sin el campo cuenta como encendido: el API manda siempre el valor, y apagar por error sería peor.
                    activo: (c["activo"] as? Bool) ?? true
                )
            )
        }
        guard !categorias.isEmpty else { return nil }
        let nm = m["noMolestar"] as? [String: Any]
        let noMolestar = MiNoMolestar(
            activo: (nm?["activo"] as? Bool) ?? false,
            desde: texto(nm?["desde"]) ?? "21:00",
            hasta: texto(nm?["hasta"]) ?? "07:00",
            ahoraActivo: (nm?["ahoraActivo"] as? Bool) ?? false
        )
        let siempre = (m["siempre"] as? [[String: Any]] ?? []).compactMap { texto($0["titulo"]) }
        return MiAvisos(categorias: categorias, noMolestar: noMolestar, siempre: siempre)
    }

    static func dispositivos(_ data: Data) -> [MiDispositivo] {
        let m = ConsoleHelpers.decodeMap(data)
        let lista = m["dispositivos"] as? [[String: Any]] ?? []
        var salida: [MiDispositivo] = []
        for d in lista {
            guard let id = entero(d["id"]) else { continue }
            salida.append(
                MiDispositivo(
                    id: id,
                    nombre: texto(d["nombre"]) ?? "Equipo",
                    tipo: texto(d["tipo"]) ?? "",
                    plataforma: texto(d["plataforma"]) ?? "",
                    esApp: (d["esApp"] as? Bool) ?? false,
                    actual: (d["actual"] as? Bool) ?? false,
                    inicio: texto(d["inicio"]),
                    ultimoUso: texto(d["ultimoUso"]),
                    ip: texto(d["ip"])
                )
            )
        }
        return salida
    }

    static func cierre(_ data: Data) -> MiCierreDispositivo {
        let m = ConsoleHelpers.decodeMap(data)
        return MiCierreDispositivo(
            yaCerrada: (m["yaCerrada"] as? Bool) ?? false,
            avisosQuitados: entero(m["avisosQuitados"])
        )
    }

    static func avatarUrl(_ data: Data) -> String? {
        texto(ConsoleHelpers.decodeMap(data)["avatarUrl"])
    }

    static func cambioContrasena(_ data: Data) -> MiCambioContrasena {
        let m = ConsoleHelpers.decodeMap(data)
        return MiCambioContrasena(
            sesionesCerradas: entero(m["sesionesCerradas"]),
            avisoSesiones: texto(m["avisoSesiones"])
        )
    }

    // MARK: Helpers

    /// Un entero; `NSNull`, ausente o texto que no es número → `nil` (NO 0: `sesionesCerradas: null` ≠ 0).
    static func entero(_ valor: Any?) -> Int? {
        if let n = valor as? NSNumber { return n.intValue }
        if let s = valor as? String { return Int(s.trimmingCharacters(in: .whitespaces)) }
        return nil
    }

    static func decimal(_ valor: Any?) -> Double? {
        if let n = valor as? NSNumber { return n.doubleValue }
        if let s = valor as? String { return Double(s.trimmingCharacters(in: .whitespaces)) }
        return nil
    }

    static func texto(_ valor: Any?) -> String? {
        guard let s = valor as? String else { return nil }
        let limpio = s.trimmingCharacters(in: .whitespacesAndNewlines)
        return limpio.isEmpty ? nil : limpio
    }
}

// MARK: Cuerpo de error del API

/// `{ statusCode, code, message, intentosRestantes, minutos }` (el cuerpo que `ApiError.http` trae como texto).
struct MiPerfilCuerpoError: Equatable {
    var code: String?
    var message: String?
    var intentosRestantes: Int?
    var minutos: Int?

    static func leer(_ cuerpo: String?) -> MiPerfilCuerpoError {
        guard let cuerpo,
              let datos = cuerpo.trimmingCharacters(in: .whitespacesAndNewlines).data(using: .utf8),
              let mapa = (try? JSONSerialization.jsonObject(with: datos)) as? [String: Any]
        else { return MiPerfilCuerpoError() }
        var mensaje = MiPerfilParser.texto(mapa["message"])
        if mensaje == nil, let lista = mapa["message"] as? [String] {
            let unido = lista.filter { !$0.isEmpty }.joined(separator: ". ")
            mensaje = unido.isEmpty ? nil : unido
        }
        return MiPerfilCuerpoError(
            code: MiPerfilParser.texto(mapa["code"]),
            message: mensaje,
            intentosRestantes: MiPerfilParser.entero(mapa["intentosRestantes"]),
            minutos: MiPerfilParser.entero(mapa["minutos"])
        )
    }
}

// MARK: Repositorio

final class MiPerfilRepository {
    static let shared = MiPerfilRepository()
    private let api = ApiClient.shared
    private init() {}

    /// `mes = AAAA-MM`; sin él, el mes de hoy. Mes futuro o mal escrito → 400 con su motivo.
    func resumenMes(_ mes: String?) async throws -> MiResumenMes {
        var consulta: [String: String] = [:]
        if let mes, !mes.isEmpty { consulta["mes"] = mes }
        return MiPerfilParser.resumenMes(try await api.get("me/resumen-mes", query: consulta))
    }

    /// `nil` = el servidor no contestó con categorías (versión vieja o demostración).
    func avisos() async throws -> MiAvisos? {
        MiPerfilParser.avisos(try await api.get("me/avisos"))
    }

    /// Parcial e idempotente: repetir el mismo parche es seguro. Nunca se encola (`soloEnLinea`): un cambio de avisos
    /// reenviado horas después pisaría lo que la persona cambió mientras tanto.
    func cambiarAvisos(_ parche: MiAvisosParche) async throws -> MiAvisos? {
        try await exigirEnLinea()
        let datos = try await api.patchJSON("me/avisos", body: parche, soloEnLinea: true)
        if CoreRepository.isQueuedOffline(datos) { throw MiPerfilError.enCola }
        return MiPerfilParser.avisos(datos)
    }

    func dispositivos() async throws -> [MiDispositivo] {
        MiPerfilParser.dispositivos(try await api.get("me/dispositivos"))
    }

    /// Cierra esa sesión. 404 = no es suya o ya no existe; 400 = es la sesión que se está usando.
    /// `deleteData` no trae `soloEnLinea`, pero `ApiClient.isOnlineOnly` marca `me/dispositivos/*`, `me/foto`, `me/contrasena` y
    /// `me/avisos` por ruta: el cliente de red nunca las encola. Aquí queda además la revisión de señal (mensaje claro, sin
    /// esperar el tiempo de espera) y la de que la respuesta no sea la de la cola (defensa por si cambia esa regla).
    func cerrarDispositivo(id: Int) async throws -> MiCierreDispositivo {
        try await exigirEnLinea()
        let datos = try await api.deleteData("me/dispositivos/\(id)")
        if CoreRepository.isQueuedOffline(datos) { throw MiPerfilError.enCola }
        return MiPerfilParser.cierre(datos)
    }

    /// Multipart, campo `foto`, JPG/PNG/WebP de hasta 8 MB (413 si pasa). Devuelve el `avatarUrl` nuevo.
    func cambiarFoto(_ jpeg: Data) async throws -> String? {
        try await exigirEnLinea()
        let datos = try await api.uploadMultipart(
            "me/foto",
            fields: [:],
            fileField: "foto",
            fileData: jpeg,
            fileName: "foto.jpg",
            mimeType: "image/jpeg"
        )
        if CoreRepository.isQueuedOffline(datos) { throw MiPerfilError.enCola }
        return MiPerfilParser.avatarUrl(datos)
    }

    /// `{ actual, nueva }`. La contraseña va en el cuerpo y jamás en la cola del teléfono (`soloEnLinea`). 400
    /// `CONTRASENA_ACTUAL_INCORRECTA` NO es sesión vencida; 429 `CUENTA_BLOQUEADA`.
    func cambiarContrasena(actual: String, nueva: String) async throws -> MiCambioContrasena {
        try await exigirEnLinea()
        let datos = try await api.postJSON(
            "me/contrasena",
            body: MiContrasenaCuerpo(actual: actual, nueva: nueva),
            soloEnLinea: true
        )
        if CoreRepository.isQueuedOffline(datos) { throw MiPerfilError.enCola }
        return MiPerfilParser.cambioContrasena(datos)
    }

    /// Sin señal no se manda nada. En el modo demostración todo es local: siempre «hay señal».
    private func exigirEnLinea() async throws {
        if DemoMode.isActive { return }
        let hayRed = await NetworkMonitor.shared.isOnline
        if !hayRed { throw MiPerfilError.sinConexion }
    }
}
