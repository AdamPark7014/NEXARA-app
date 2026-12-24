import Foundation

/// Un renglón del programa de mantenimiento: «Cambio de aceite».
struct ConceptoDePrograma: Decodable, Hashable, Identifiable {
    var id: Int
    var concepto: String?
}

/// `tipo`: `MANUAL` | `TARJETA` | `POLIZA` | `VERIFICACION` | `OTRO`. `estado`: `VENCIDO` | `PRONTO` | `VIGENTE` | `SIN_FECHA`.
struct DocumentoDeVehiculo: Decodable, Hashable, Identifiable {
    var id: Int
    var tipo: String?
    var nombre: String?
    var url: String?
    var venceEl: String?
    var estado: String?
}

/// `GET vehicles/ficha/:id` para quien lleva las unidades: servicios, papeles y datos.
struct MantenimientoDeUnidad: Decodable {
    struct Vehiculo: Decodable {
        var id: Int?
        var nombre: String?
        var placas: String?
        var updatedAt: String?
    }

    struct Odometro: Decodable { var km: Double? }
    struct Acceso: Decodable { var veCostos: Bool? }

    var vehiculo: Vehiculo?
    var odometro: Odometro?
    var programa: [ConceptoDePrograma]?
    var proximoServicio: ProximoServicioFicha?
    var servicios: [ServicioFicha]?
    var documentos: [DocumentoDeVehiculo]?
    var acceso: Acceso?
}

/// Todo en línea: lleva archivos y contesta con la ficha ya al día.
extension VehiculosRepository {
    private var cliente: ApiClient { ApiClient.shared }

    func mantenimiento(vehicleId: Int) async throws -> MantenimientoDeUnidad {
        try leer(try await cliente.get("vehicles/ficha/\(vehicleId)"))
    }

    func registrarServicio(vehicleId: Int, campos: [String: String], comprobante: ComprobanteAdjunto?) async throws -> MantenimientoDeUnidad {
        try await CoreRepository.requireOnline()
        return try leer(try await cliente.uploadMultipartFiles(
            "vehicles/ficha/\(vehicleId)/servicios",
            fields: campos,
            files: comprobante.map { [$0.parte(campo: "comprobante")] } ?? []
        ))
    }

    func agregarDocumento(vehicleId: Int, campos: [String: String], archivo: ComprobanteAdjunto) async throws -> MantenimientoDeUnidad {
        try await CoreRepository.requireOnline()
        return try leer(try await cliente.uploadMultipartFiles(
            "vehicles/ficha/\(vehicleId)/documentos",
            fields: campos,
            files: [archivo.parte(campo: "archivo")]
        ))
    }

    /// `venceEl` vacío quita el vencimiento: viaja como `null`, no se omite.
    func corregirVencimiento(vehicleId: Int, documentoId: Int, venceEl: String) async throws -> MantenimientoDeUnidad {
        struct Cuerpo: Encodable {
            let venceEl: String?
            enum CodingKeys: String, CodingKey { case venceEl }

            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(venceEl, forKey: .venceEl)
            }
        }
        try await CoreRepository.requireOnline()
        return try leer(try await cliente.patchJSON(
            "vehicles/ficha/\(vehicleId)/documentos/\(documentoId)", body: Cuerpo(venceEl: venceEl.nilSiVacio), soloEnLinea: true
        ))
    }

    /// `version`: el `updatedAt` que se leyó; si alguien guardó antes, la API contesta 409.
    func corregirUnidad(vehicleId: Int, nombre: String, placas: String, version: String?) async throws {
        struct Cuerpo: Encodable {
            let nombre: String
            let placas: String
            let versionEsperada: String?
        }
        try await CoreRepository.requireOnline()
        _ = try await cliente.patchJSON(
            "vehicles/inventory/\(vehicleId)",
            body: Cuerpo(
                nombre: nombre.trimmingCharacters(in: .whitespacesAndNewlines),
                placas: placas.trimmingCharacters(in: .whitespacesAndNewlines),
                versionEsperada: version
            ),
            soloEnLinea: true
        )
    }

    private func leer(_ data: Data) throws -> MantenimientoDeUnidad {
        do {
            return try ApiClient.decodeOne(data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
