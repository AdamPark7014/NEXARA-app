import Foundation

// Ventas (`apps/api/src/crm`, reestructura 9.1 y 9.2) y los prospectos de Operativo (5.4) — espejo de `VentasApi.kt`. La API
// decide quién entra, qué ve y a quién reconoce como cliente. Todo opcional: un campo que falte no tumba la pantalla.

struct ResumenVentas: Decodable, Hashable {
    var prospectosMios: Int?
    var prospectosSinDueno: Int?
    var oportunidades: Int?
    var valorAbierto: Double?
    /// Seguimientos de hoy o atrasados.
    var seguimientosHoy: Int?
    var veEquipo: Bool?
}

struct PersonaVenta: Decodable, Hashable {
    var id: Int?
    var nombre: String?
}

/// Un cliente que ya existe y que la API cree que es el mismo que escribió.
struct ClienteReconocido: Decodable, Hashable {
    /// `proyecto` · `servicio`.
    var vertiente: String?
    var id: Int?
    var nombre: String?
    /// `correo` · `telefono` · `nombre` · `dominio`.
    var por: String?
}

/// A qué puede mandar un prospecto quien mira.
struct PuedesMandar: Decodable, Hashable {
    var proyecto: Bool?
    var servicio: Bool?
}

/// El siguiente contacto pendiente con un prospecto o una oportunidad.
struct SeguimientoVenta: Decodable, Hashable {
    var id: Int?
    /// `llamada` · `whatsapp` · `correo` · `visita` · `reunion` · `otro`.
    var tipo: String?
    var cuando: String?
    var nota: String?
}

struct ProspectoVenta: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var empresa: String?
    var correo: String?
    var telefono: String?
    var origen: String?
    /// `NEW` · `NURTURING` · `QUALIFIED` · `LOST` · `CONVERTED`.
    var estado: String?
    var mensaje: String?
    var creado: String?
    var tomadoPor: PersonaVenta?
    /// Solo en Ventas; Operativo no lo manda.
    var mio: Bool?
    var yaEsCliente: [ClienteReconocido]?
    var seguimiento: SeguimientoVenta?
}

struct ProspectosVenta: Decodable {
    var veEquipo: Bool?
    var puedes: PuedesMandar?
    var filas: [ProspectoVenta]?
}

struct OportunidadVenta: Decodable, Hashable, Identifiable {
    var id: Int
    var titulo: String?
    var valor: Double?
    var cierre: String?
    var quien: String?
    var correo: String?
    var telefono: String?
    var lleva: PersonaVenta?
    var mia: Bool?
    var seguimiento: SeguimientoVenta?
}

struct ColumnaEmbudo: Decodable, Hashable {
    var etapa: String?
    var etiqueta: String?
    var cuantas: Int?
    var total: Double?
    var oportunidades: [OportunidadVenta]?
}

struct SumaEmbudo: Decodable, Hashable {
    var cuantas: Int?
    var total: Double?
    var esperado: Double?
}

struct EmbudoVentas: Decodable {
    var veEquipo: Bool?
    var abierto: SumaEmbudo?
    var columnas: [ColumnaEmbudo]?
    /// Las ganadas del mes en curso.
    var ganadas: SumaEmbudo?
}

/// Un seguimiento de hoy o atrasado, con a quién buscar.
struct SeguimientoPendiente: Decodable, Hashable, Identifiable {
    var id: Int
    var tipo: String?
    var cuando: String?
    var nota: String?
    var quien: String?
    var de: String?
    var telefono: String?
    var correo: String?
    var lleva: PersonaVenta?
    var mio: Bool?
}

struct ProspectoMandado: Decodable, Hashable {
    var destino: String?
    var id: Int?
    var folio: String?
}

struct NuevoProspecto: Encodable, Hashable {
    var nombre = ""
    var empresa = ""
    var telefono = ""
    var correo = ""
    var origen = "recomendacion"
    var notas = ""
}

/// `cuando` lleva su huso (`2026-12-26T12:00:00-06:00`).
struct NuevoSeguimiento: Encodable, Hashable {
    var tipo: String
    var cuando: String
    var nota: String
}

/// Sin cola (`ApiClient.isOnlineOnly`): tomar un prospecto o moverlo de etapa lo gana quien llega primero al servidor.
final class VentasRepository {
    static let shared = VentasRepository()

    private init() {}

    private struct Vacio: Encodable {}

    private struct CambiarProspecto: Encodable {
        let accion: String
        let motivo: String?
    }

    private struct Convertir: Encodable {
        let titulo: String
        let valor: Double
        let cierre: String
    }

    /// Solo viaja lo que no es nil: la API distingue «no lo cambies» de «bórralo» (`cierre` vacío).
    private struct CambiarOportunidad: Encodable {
        var etapa: String?
        var motivo: String?
        var titulo: String?
        var valor: Double?
        var cierre: String?
    }

    private struct Mandar: Encodable {
        let destino: String
        let clienteId: Int
        let titulo: String
    }

    private struct Programar: Encodable {
        let tipo: String
        let cuando: String
        let nota: String
        let prospectoId: Int?
        let oportunidadId: Int?
    }

    private struct Hecho: Encodable {
        let resultado: String
        let siguiente: NuevoSeguimiento?
    }

    private struct Seguimientos: Decodable { var filas: [SeguimientoPendiente]? }

    func resumen() async throws -> ResumenVentas {
        try ApiClient.decodeOne(try await ApiClient.shared.get("crm/resumen"))
    }

    func prospectos(vista: String, estado: String, buscar: String) async throws -> ProspectosVenta {
        var consulta = ["vista": vista, "estado": estado]
        let texto = buscar.trimmingCharacters(in: .whitespacesAndNewlines)
        if !texto.isEmpty { consulta["buscar"] = texto }
        return try ApiClient.decodeOne(try await ApiClient.shared.get("crm/prospectos", query: consulta))
    }

    func embudo(vista: String) async throws -> EmbudoVentas {
        try ApiClient.decodeOne(try await ApiClient.shared.get("crm/embudo", query: ["vista": vista]))
    }

    func seguimientos(vista: String) async throws -> [SeguimientoPendiente] {
        let r: Seguimientos = try ApiClient.decodeOne(try await ApiClient.shared.get("crm/seguimientos", query: ["vista": vista]))
        return r.filas ?? []
    }

    func crearProspecto(_ datos: NuevoProspecto) async throws { _ = try await mandar("crm/prospectos", datos) }

    func tomar(_ id: Int) async throws { _ = try await mandar("crm/prospectos/\(id)/tomar", Vacio()) }

    func cambiarProspecto(_ id: Int, accion: String, motivo: String? = nil) async throws {
        try await cambiar("crm/prospectos/\(id)", CambiarProspecto(accion: accion, motivo: motivo))
    }

    func convertir(_ id: Int, titulo: String, valor: Double, cierre: String) async throws {
        _ = try await mandar("crm/prospectos/\(id)/oportunidad", Convertir(titulo: titulo, valor: valor, cierre: cierre))
    }

    func mandarACliente(_ id: Int, destino: String, clienteId: Int, titulo: String) async throws -> ProspectoMandado {
        try ApiClient.decodeOne(
            try await mandar("crm/prospectos/\(id)/mandar", Mandar(destino: destino, clienteId: clienteId, titulo: titulo))
        )
    }

    func moverOportunidad(_ id: Int, etapa: String, motivo: String? = nil) async throws {
        try await cambiar("crm/oportunidades/\(id)", CambiarOportunidad(etapa: etapa, motivo: motivo))
    }

    func corregirOportunidad(_ id: Int, titulo: String, valor: Double, cierre: String) async throws {
        try await cambiar("crm/oportunidades/\(id)", CambiarOportunidad(titulo: titulo, valor: valor, cierre: cierre))
    }

    func programar(_ s: NuevoSeguimiento, prospectoId: Int?, oportunidadId: Int?) async throws {
        _ = try await mandar(
            "crm/seguimientos",
            Programar(tipo: s.tipo, cuando: s.cuando, nota: s.nota, prospectoId: prospectoId, oportunidadId: oportunidadId)
        )
    }

    func seguimientoHecho(_ id: Int, resultado: String, siguiente: NuevoSeguimiento?) async throws {
        _ = try await mandar("crm/seguimientos/\(id)/hecho", Hecho(resultado: resultado, siguiente: siguiente))
    }

    // MARK: Operativo (5.4)

    func prospectosDeOperativo() async throws -> ProspectosVenta {
        try ApiClient.decodeOne(try await ApiClient.shared.get("operativo/prospectos"))
    }

    func mandarDesdeOperativo(_ id: Int, destino: String, clienteId: Int, titulo: String) async throws -> ProspectoMandado {
        try ApiClient.decodeOne(
            try await mandar("operativo/prospectos/\(id)/mandar", Mandar(destino: destino, clienteId: clienteId, titulo: titulo))
        )
    }

    private func mandar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws -> Data {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON(ruta, body: cuerpo, soloEnLinea: true)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return data
    }

    private func cambiar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.patchJSON(ruta, body: cuerpo, soloEnLinea: true)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
