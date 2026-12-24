import Foundation

/// `GET proyectos/:id/ocupacion/:userId`. `puedesTraerla`: solo quien lleva el proyecto o dirección la saca de otro.
struct OcupacionDePersona: Decodable, Equatable {
    var puedesTraerla: Bool?
    var proyectos: [OtroProyecto]?
}

/// `seCruza` nil = falta alguna fecha. `diasDeAtrasoSiSale` nil = aquel proyecto no tiene plan con qué calcularlo.
struct OtroProyecto: Decodable, Equatable {
    let proyectoId: Int
    var titulo: String?
    var cliente: String?
    var inicioPlaneado: String?
    var finPlaneado: String?
    var seCruza: Bool?
    var actividadesAbiertas: Int?
    var enEquipo: Bool?
    var esResponsable: Bool?
    var diasDeAtrasoSiSale: Int?
}

/// `GET proyectos/:id/programacion`: las etapas con el periodo que les toca y lo que ya tienen programado.
struct PropuestaProgramacion: Decodable {
    struct Proyecto: Decodable {
        var inicio: String?
        var fin: String?
        var siteCount: Int?
        /// Hoy según el servidor (día de México): los días anteriores no se programan.
        var hoy: String?
    }

    var proyecto: Proyecto?
    var etapas: [EtapaPropuesta]?
}

struct EtapaPropuesta: Decodable, Identifiable {
    let hitoId: Int
    var nombre: String?
    var responsableId: Int?
    var inicio: String?
    var fin: String?
    var programadas: [ProyectoActividad]?

    var id: Int { hitoId }
    var titulo: String { (nombre ?? "").isEmpty ? "Etapa" : (nombre ?? "") }
}

struct ResultadoProgramacion: Decodable {
    /// `activityId` nil = ese día ya pasó; con id = ya estaba programado.
    struct Pendiente: Decodable { var activityId: Int? }

    var creadas: [ProyectoActividad]?
    var omitidas: [Pendiente]?
    var fallidas: [Pendiente]?
    var apoyosFallidos: [Pendiente]?
    let proyecto: ProyectoDetalle
}

/// Editar el plan de un proyecto (`proyectos/:id/…`). La API contesta siempre el proyecto ya cambiado. Nada de esto se encola
/// sin conexión (`ApiClient.isOnlineOnly`).
final class EdicionProyectoRepository {
    static let shared = EdicionProyectoRepository()
    private let api = ApiClient.shared

    func aplicar(_ id: Int, _ c: EdicionProyectoReglas.Cambio) async throws -> ProyectoDetalle {
        let ruta = "proyectos/\(id)/\(c.ruta)"
        let data: Data
        switch c.metodo {
        case .agregar: data = try await api.postJSON(ruta, body: c.cuerpo)
        case .cambiar: data = try await api.patchJSON(ruta, body: c.cuerpo)
        case .quitar: data = try await api.deleteData(ruta)
        }
        return try ApiClient.decodeOne(data)
    }

    /// Guarda la ficha y, si cambió quien lo lleva, deja al anterior como coordinador (si eso falla, la ficha ya quedó).
    func guardarFicha(_ id: Int, _ cuerpo: [String: EdicionProyectoReglas.Valor], anterior: Int?) async throws -> ProyectoDetalle {
        let data = try await api.patchJSON("proyectos/\(id)", body: cuerpo)
        let despues: ProyectoDetalle = try ApiClient.decodeOne(data)
        guard let ajuste = EdicionProyectoReglas.anteriorACoordinador(
            anterior, responsable: despues.responsable?.id, miembros: despues.members ?? []
        ) else { return despues }
        return (try? await aplicar(id, ajuste)) ?? despues
    }

    func programacion(_ id: Int) async throws -> PropuestaProgramacion {
        try ApiClient.decodeOne(try await api.get("proyectos/\(id)/programacion"))
    }

    /// Una actividad por día de trabajo de la etapa. Repetirla no duplica: solo crea los días que faltan.
    func programar(_ id: Int, _ cuerpo: ProgramarProyectoReglas.Cuerpo) async throws -> ResultadoProgramacion {
        try ApiClient.decodeOne(try await api.postJSON("proyectos/\(id)/programar-actividades", body: cuerpo))
    }

    /// Del mismo cliente, sin proyecto y dentro de las fechas planeadas: las que se pueden ligar a este.
    func actividadesSinProyecto(_ id: Int) async throws -> [ProyectoActividad] {
        try ApiClient.decodeList(try await api.get("proyectos/\(id)/actividades-sin-proyecto"))
    }

    func ocupacion(_ id: Int, persona: Int) async throws -> OcupacionDePersona {
        let data = try await api.get("proyectos/\(id)/ocupacion/\(persona)")
        return try JSONDecoder().decode(OcupacionDePersona.self, from: data)
    }

    /// Hasta 10 archivos de 25 MB; `nombre` solo cuenta cuando va uno.
    func subirDocumentos(_ id: Int, _ archivos: [ActivityAdjuntoArchivo], tipo: String, nombre: String) async throws -> ProyectoDetalle {
        var campos = ["kind": tipo]
        let limpio = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        if archivos.count == 1, !limpio.isEmpty { campos["nombre"] = limpio }
        let data = try await api.uploadMultipartFiles(
            "proyectos/\(id)/documentos",
            fields: campos,
            files: archivos.map { (field: "files", data: $0.data, fileName: $0.nombre, mimeType: $0.mimeType) }
        )
        return try ApiClient.decodeOne(data)
    }
}
