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

    struct Especificacion: Decodable {
        var marca: String?
        var modelo: String?
        var anio: Double?
        var numeroSerie: String?
        var combustible: String?
        var rendimientoOficial: Double?
        var tanqueLitros: Double?
        var odometroAlta: Double?
    }

    /// El precio de compra, del que sale lo que cuesta cada kilómetro. Solo llega a quien ve costos.
    struct Costos: Decodable {
        struct Ficha: Decodable { var valor: Double? }
        var ficha: Ficha?
    }

    var vehiculo: Vehiculo?
    var especificacion: Especificacion?
    var costos: Costos?
    var odometro: Odometro?
    var programa: [ConceptoDePrograma]?
    var proximoServicio: ProximoServicioFicha?
    var servicios: [ServicioFicha]?
    var documentos: [DocumentoDeVehiculo]?
    var acceso: Acceso?
}

/// Lo que se usa de `GET vehicles/ficha/omisiones`: el programa con el que arranca una unidad.
private struct EstandarDeUnidades: Decodable { var plan: [ConceptoDelEstandar]? }

private struct ConceptoDelEstandar: Codable {
    var concepto: String
    var cadaKm: Double?
    var cadaMeses: Double?
}

private struct CuerpoDeFicha: Encodable {
    let cambios: [String: FichaDeUnidadReglas.Valor]
    let precio: Double?
    let plan: [ConceptoDelEstandar]?
    let version: String?

    private struct Clave: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init(_ texto: String) { stringValue = texto }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Clave.self)
        for (clave, valor) in cambios { try c.encode(valor, forKey: Clave(clave)) }
        if let precio { try c.encode(["valor": precio], forKey: Clave("costo")) }
        try c.encodeIfPresent(plan, forKey: Clave("plan"))
        try c.encodeIfPresent(version, forKey: Clave("versionEsperada"))
    }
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

    /// `cambios`: solo lo que se corrigió. `precio`: el de compra, en pesos. `conPrograma`: la unidad arranca con el programa de
    /// mantenimiento de la empresa. `version`: el `updatedAt` que se leyó; si alguien guardó antes, la API contesta 409.
    func guardarFicha(
        vehicleId: Int, cambios: [String: FichaDeUnidadReglas.Valor], precio: Double?, conPrograma: Bool, version: String?
    ) async throws -> MantenimientoDeUnidad {
        try await CoreRepository.requireOnline()
        var plan: [ConceptoDelEstandar]?
        if conPrograma {
            let estandar: EstandarDeUnidades = try ApiClient.decodeOne(try await cliente.get("vehicles/ficha/omisiones"))
            plan = estandar.plan?.isEmpty == false ? estandar.plan : nil
        }
        let cuerpo = CuerpoDeFicha(cambios: cambios, precio: precio, plan: plan, version: version)
        return try leer(try await cliente.putJSON("vehicles/ficha/\(vehicleId)", body: cuerpo, soloEnLinea: true))
    }

    private func leer(_ data: Data) throws -> MantenimientoDeUnidad {
        do {
            return try ApiClient.decodeOne(data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
