import Foundation

// Textos de la propuesta con IA, plantillas y versiones de una cotización (`cotizaciones.controller.ts`). Android: `CotizacionesApi.kt`.

/// Una partida para «Redactar con IA» (`PartidaParaRedactarDto`).
struct PartidaRedactarCuerpo: Encodable, Equatable {
    var name: String
    var description: String?
    var brand: String?
    var model: String?
    var unit: String?
    var grupo: String?
    var qty: Int
    var unitPrice: Double
    var laborHours: Double?
    var laborRate: Double?
}

struct RedactarCotizacionCuerpo: Encodable, Equatable {
    var partidas: [PartidaRedactarCuerpo]
    var segmento: String?
    var indicacion: String?
}

/// `via`: `ia` · `general` (la IA no respondió y son los textos de siempre).
struct CotizacionRedactadaDto: Decodable {
    struct Objetivo: Decodable {
        var intro: String?
        var beneficios: [String]?
        var cierre: String?
    }
    var via: String?
    var proyecto: String?
    var objetivo: Objetivo?
    var bloques: [AsistenteJson]?
}

/// Una fila de `GET cotizaciones/plantillas-guardadas`.
struct PlantillaCotizacionDto: Decodable, Identifiable, Equatable {
    var id: Int
    var nombre: String?
    var conPartidas: Bool?
    var partidas: Int?
    var projectName: String?
    /// `MXN` · `USD`; `nil` si la API todavía no lo manda.
    var currency: String?
}

struct PlantillaCompletaDto: Decodable {
    struct Partida: Decodable {
        var name: String?
        var description: String?
        var unit: String?
        var qty: Double?
        var unitPrice: Double?
        var discount: Double?
        var tax: Double?
        var grupo: String?
        var brand: String?
        var model: String?
        var imagenUrl: String?
    }
    struct Contenido: Decodable {
        var segmento: String?
        var projectName: String?
        var scope: String?
        var objetivo: String?
        var alcanceBloques: [AsistenteJson]?
        var note: String?
        var depositPercent: Double?
        var currency: String?
        var opciones: AsistenteJson?
        var items: [Partida]?
    }
    var id: Int
    var nombre: String?
    var contenido: Contenido?
}

/// Lo que vio el cliente antes de un cambio (`GET cotizaciones/:id/versiones`).
struct CotizacionVersionDto: Decodable {
    struct Persona: Decodable { var nombre: String? }
    var version: Int?
    var note: String?
    var at: String?
    var por: Persona?
    var total: Double?
}

struct PlantillaErrorLegible: LocalizedError {
    let mensaje: String
    var errorDescription: String? { mensaje }
}

/// Todo solo con señal: son consultas y decisiones que necesitan la respuesta del servidor.
extension CotizacionesRepository {
    private struct Nada: Encodable {}

    /// «Redactar con IA»: propone los textos con las partidas del borrador; no guarda nada.
    func redactar(_ cuerpo: RedactarCotizacionCuerpo) async throws -> CotizacionRedactadaDto {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/redactar", body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(CotizacionRedactadaDto.self, from: data)
    }

    func plantillas() async throws -> [PlantillaCotizacionDto] {
        try JSONDecoder().decode([PlantillaCotizacionDto].self, from: await ApiClient.shared.get("cotizaciones/plantillas-guardadas"))
    }

    func plantilla(_ id: Int) async throws -> PlantillaCompletaDto {
        try JSONDecoder().decode(PlantillaCompletaDto.self, from: await ApiClient.shared.get("cotizaciones/plantillas-guardadas/\(id)"))
    }

    /// De una cotización ya guardada, sin su cliente ni su folio.
    func guardarPlantilla(nombre: String, cotizacionId: Int, conPartidas: Bool) async throws {
        struct Cuerpo: Encodable { let nombre: String; let cotizacionId: Int; let conPartidas: Bool }
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON(
            "cotizaciones/plantillas-guardadas",
            body: Cuerpo(nombre: nombre, cotizacionId: cotizacionId, conPartidas: conPartidas),
            soloEnLinea: true
        )
    }

    /// La quita de la lista de toda la empresa; las cotizaciones hechas con ella no cambian.
    func archivarPlantilla(_ id: Int) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("cotizaciones/plantillas-guardadas/\(id)/archivar", body: Nada(), soloEnLinea: true)
    }

    /// Cada edición sobre una enviada deja una.
    func versiones(id: Int) async throws -> [CotizacionVersionDto] {
        try JSONDecoder().decode([CotizacionVersionDto].self, from: await ApiClient.shared.get("cotizaciones/\(id)/versiones"))
    }
}
