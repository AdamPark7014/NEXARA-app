import Foundation

// Correcciones de asistencia para jefes, dirección y RH (Adam, 20-12-2026: «que no pudieron poner entrada o salida,
// o se les cerró la jornada y hay que reabrirla… que los más altos mandos puedan hacerlo tanto en web como en móvil»).
// Espejo de `apps/web/app/(panels)/erp/asistencias/page.tsx` y de `RegistroAsistido.tsx`. La regla vive en el API
// (`attendance/correccion/permisos`): la app solo enseña lo que esa ruta diga y vuelve a mostrar el mensaje del servidor
// si lo rechaza.

/// Qué correcciones puede hacer quien pregunta (`GET attendance/correccion/permisos`).
struct PermisosCorreccion: Hashable {
    /// Poner una entrada o salida que faltó (a su equipo).
    let registrar: Bool
    /// Deshacer una salida de hoy y dejar la jornada abierta.
    let deshacerSalida: Bool
    /// Cambiar la hora de una checada de cualquier día.
    let corregirHora: Bool
    /// Quitar una entrada mal puesta (con su salida si la tiene).
    let quitarEntrada: Bool
    /// Hasta cuántos días atrás se puede quitar una entrada.
    let diasAtras: Int

    /// Los 62 días que fija el API (`DIAS_ATRAS_CORRECCION`) si una versión vieja no manda el número.
    static let diasAtrasPorOmision = 62

    /// Sin permiso para nada: lo que se usa mientras no se sabe o si la ruta falla (versión vieja del API).
    static let ninguno = PermisosCorreccion(
        registrar: false, deshacerSalida: false, corregirHora: false, quitarEntrada: false,
        diasAtras: diasAtrasPorOmision
    )

    /// Alguna acción disponible: sin esto no se pinta el botón «Corregir».
    var hayAlgo: Bool { registrar || deshacerSalida || corregirHora || quitarEntrada }

    init(registrar: Bool, deshacerSalida: Bool, corregirHora: Bool, quitarEntrada: Bool, diasAtras: Int) {
        self.registrar = registrar
        self.deshacerSalida = deshacerSalida
        self.corregirHora = corregirHora
        self.quitarEntrada = quitarEntrada
        self.diasAtras = diasAtras > 0 ? diasAtras : Self.diasAtrasPorOmision
    }

    init(raw: [String: Any]) {
        self.init(
            registrar: Self.flag(raw["registrar"]),
            deshacerSalida: Self.flag(raw["deshacerSalida"]),
            corregirHora: Self.flag(raw["corregirHora"]),
            quitarEntrada: Self.flag(raw["quitarEntrada"]),
            diasAtras: StockParse.int(raw["diasAtras"]) ?? Self.diasAtrasPorOmision
        )
    }

    private static func flag(_ value: Any?) -> Bool {
        if let b = value as? Bool { return b }
        if let n = value as? NSNumber { return n.boolValue }
        if let s = value as? String { return s.lowercased() == "true" }
        return false
    }
}

/// Un renglón de «Cambios de este día» (`GET attendance/correccion/bitacora`).
struct EventoBitacoraAsistencia: Hashable {
    /// `registrada` | `hora` | `salida_deshecha` | `entrada_quitada`.
    let tipo: String
    let at: String
    /// Quién lo hizo; vacío si el API no lo sabe.
    let por: String
    let texto: String
    let motivo: String

    init(raw: [String: Any]) {
        tipo = StockParse.str(raw["tipo"])
        at = StockParse.str(raw["at"])
        por = StockParse.str(raw["por"])
        texto = StockParse.str(raw["texto"])
        motivo = StockParse.str(raw["motivo"])
    }

    /// «Christian · «Marcó su salida por error»»; sin autor, «Sistema» (igual que la web).
    var detalle: String {
        let quien = por.trimmingCharacters(in: .whitespacesAndNewlines)
        let razon = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        return (quien.isEmpty ? "Sistema" : quien) + (razon.isEmpty ? "" : " · «\(razon)»")
    }

    static func lista(_ data: Data) -> [EventoBitacoraAsistencia] {
        ApiClient.decodeMapList(data)
            .map { EventoBitacoraAsistencia(raw: $0) }
            .filter { !$0.texto.isEmpty }
    }
}

/// Las rutas de corrección. Todas son SOLO EN LÍNEA: encoladas llegarían horas después sobre una jornada que ya cambió
/// (y el 409 de «quitar entrada» nunca se vería). Por eso van antes por `CoreRepository.requireOnline()` y, en
/// `ApiClient`, fuera de la cola (`isOnlineOnly`).
final class CorreccionAsistenciaRepository {
    static let shared = CorreccionAsistenciaRepository()
    private let api = ApiClient.shared
    private init() {}

    /// `GET attendance/correccion/permisos`.
    func permisos() async throws -> PermisosCorreccion {
        let data = try await api.get("attendance/correccion/permisos")
        return PermisosCorreccion(raw: ConsoleHelpers.decodeMap(data))
    }

    /// `GET attendance/correccion/bitacora?userId=&fecha=YYYY-MM-DD`.
    func bitacora(userId: Int, fecha: String) async throws -> [EventoBitacoraAsistencia] {
        let data = try await api.get(
            "attendance/correccion/bitacora",
            query: ["userId": String(userId), "fecha": fecha]
        )
        return EventoBitacoraAsistencia.lista(data)
    }

    /// `POST attendance/registro-asistido` — una entrada o salida que faltó. No lleva foto ni GPS: nace en «Revisar».
    @discardableResult
    func ponerChecada(userId: Int, tipo: String, timestamp: String, motivo: String) async throws -> String? {
        struct Body: Encodable {
            let userId: Int
            let type: String
            let timestamp: String
            let motivo: String
        }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "attendance/registro-asistido",
            body: Body(userId: userId, type: tipo, timestamp: timestamp, motivo: motivo)
        )
        return try Self.mensaje(de: data)
    }

    /// `PATCH attendance/:id/correccion` — cambiar la hora de una checada (queda el antes, el después y quién).
    @discardableResult
    func corregirHora(id: Int, timestamp: String, motivo: String) async throws -> String? {
        struct Body: Encodable {
            let timestamp: String
            let motivo: String
        }
        try await CoreRepository.requireOnline()
        let data = try await api.patchJSON(
            "attendance/\(id)/correccion",
            body: Body(timestamp: timestamp, motivo: motivo)
        )
        return try Self.mensaje(de: data)
    }

    /// `POST attendance/:id/deshacer-salida` — deshacer la salida de HOY: la jornada vuelve a quedar abierta.
    @discardableResult
    func deshacerSalida(id: Int, motivo: String) async throws -> String? {
        struct Body: Encodable { let motivo: String }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("attendance/\(id)/deshacer-salida", body: Body(motivo: motivo))
        return try Self.mensaje(de: data)
    }

    /// `POST attendance/:id/quitar-entrada` — quitar una entrada mal puesta. Con salida en la jornada, el API contesta 409
    /// hasta que se manda `conSalida: true` (nadie borra una salida sin verla).
    @discardableResult
    func quitarEntrada(id: Int, motivo: String, conSalida: Bool) async throws -> String? {
        struct Body: Encodable {
            let motivo: String
            let conSalida: Bool
        }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "attendance/\(id)/quitar-entrada",
            body: Body(motivo: motivo, conSalida: conSalida)
        )
        return try Self.mensaje(de: data)
    }

    /// `message` de la respuesta; si el cliente de red la dejó en cola (no debería: son rutas solo en línea) es un error.
    private static func mensaje(de data: Data) throws -> String? {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        let texto = StockParse.str(ConsoleHelpers.decodeMap(data)["message"])
        return texto.isEmpty ? nil : texto
    }
}
