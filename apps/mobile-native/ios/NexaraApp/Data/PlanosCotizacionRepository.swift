import Foundation

// Planos y anexos, paquetes y folio de una cotización, espejo de `CotizacionesApi.kt`. Nada se encola: el servidor
// rechaza los cambios si ya salió al cliente, y quien los hace tiene que verlo en el momento.

/// Un plano o anexo. `origen` `actividad` = viene del levantamiento y se cambia en la actividad.
struct PlanoCotizacion: Decodable, Hashable {
    var url: String?
    var nombre: String?
    /// `pdf` · `imagen`.
    var tipo: String?
    var origen: String?
}

struct PlanoOrdenado: Encodable, Equatable {
    let url: String
    var nombre: String
}

/// Un conjunto de partidas ya armado («Cámara bala instalada»).
struct PaqueteCotizacion: Decodable, Hashable {
    struct Partida: Decodable, Hashable { var name: String? }

    var clave: String?
    var titulo: String?
    var descripcion: String?
    var partidas: [Partida]?
}

extension CotizacionesRepository {
    func subirPlano(id: Int, archivo: ComprobanteAdjunto, nombre: String) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.uploadMultipartFiles(
            "cotizaciones/\(id)/planos",
            fields: ["nombre": nombre],
            files: [archivo.parte(campo: "file")]
        )
    }

    func quitarPlano(id: Int, url: String) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("cotizaciones/\(id)/planos/quitar", body: ["url": url], soloEnLinea: true)
    }

    /// Solo reordena y renombra los que ya están.
    func ordenarPlanos(id: Int, planos: [PlanoOrdenado]) async throws {
        struct Cuerpo: Encodable { let planos: [PlanoOrdenado] }
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.putJSON("cotizaciones/\(id)", body: Cuerpo(planos: planos), soloEnLinea: true)
    }

    func paquetes() async throws -> [PaqueteCotizacion] {
        try JSONDecoder().decode([PaqueteCotizacion].self, from: await ApiClient.shared.get("cotizaciones/paquetes"))
    }

    /// Pone las partidas de N paquetes; si ya estaba, las reemplaza con la cantidad nueva.
    func agregarPaquete(id: Int, clave: String, cantidad: Int) async throws {
        struct Cuerpo: Encodable { let clave: String; let cantidad: Int }
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("cotizaciones/\(id)/paquetes", body: Cuerpo(clave: clave, cantidad: cantidad), soloEnLinea: true)
    }

    /// Cuánto cambió hoy en CT cada partida que cambió, en fracción (`0.12` = 12 % más cara).
    func costosDeHoy(id: Int) async throws -> [Double] {
        struct Costo: Decodable { var diferencia: Double? }
        let data = try await ApiClient.shared.get("cotizaciones/\(id)/costos-de-hoy")
        return try JSONDecoder().decode([String: Costo].self, from: data).values.compactMap(\.diferencia)
    }

    /// Le da folio con nomenclatura a un borrador viejo; el anterior queda en sus versiones.
    func refoliar(id: Int) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("cotizaciones/\(id)/refoliar", body: [String: String](), soloEnLinea: true)
    }
}
