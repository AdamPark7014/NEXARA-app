import Foundation

/// Lo que se mueve entre pedir un vehículo y devolverlo: pedir con fecha, más tiempo, soltar, reportar, asignar y quién trae cada uno.
/// Espejo de `VehiclesApi.kt` y `VehiclesRepository.kt`.

/// El regreso nuevo que pidió quien trae la unidad. `motivo` solo le llega a quien gestiona.
struct ExtensionPedida: Decodable, Hashable {
    var hasta: String?
    var motivo: String?
}

/// Una unidad para pedir con fecha: si anda afuera y hasta cuándo, sin decir con quién.
struct VehiculoPedible: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var placas: String?
    var disponible: Bool?
    var enRevision: Bool?
    var ocupadoHasta: String?
    var apartadoDesde: String?
    var apartadoHasta: String?
}

struct PersonaDeVehiculo: Decodable, Hashable {
    var id: Int
    var nombre: String?
    var telefono: String?
}

struct RevisionDeUnidad: Decodable, Hashable {
    var motivo: String?
    var incidenciaId: Int?
}

/// Una fila de `GET vehicles/estatus`. `estado`: `DISPONIBLE` · `PRESTADO` · `APARTADO` · `INACTIVO`.
struct FilaVehiculo: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var placas: String?
    var estado: String?
    var conQuien: PersonaDeVehiculo?
    var destinoNombre: String?
    /// `nil` en una salida directa de inventario: esa se recibe contra la unidad.
    var prestamoId: Int?
    var desde: String?
    var hasta: String?
    var atrasado: Bool?
    var revision: RevisionDeUnidad?
    var `extension`: ExtensionPedida?
    var kmActual: Double?
    /// El seguro o la verificación por vencer; solo le llega a quien lleva las unidades.
    var papel: PapelPorVencer?
}

struct PapelPorVencer: Decodable, Hashable {
    var texto: String?
    var vencido: Bool?
}

struct AccesoVehiculos: Decodable, Hashable {
    var gestiona: Bool?
    var inventario: Bool?
}

/// `GET vehicles/estatus`: dónde está cada unidad, con quién y hasta cuándo.
struct EstatusVehiculos: Decodable {
    var vehiculos: [FilaVehiculo]?
    var acceso: AccesoVehiculos?
}

/// Todo en línea: depende de quién tenga la unidad en ese momento, y una respuesta atrasada la apartaría dos veces.
extension VehiculosRepository {
    private var cliente: ApiClient { ApiClient.shared }

    func estatus() async throws -> EstatusVehiculos {
        let data = try await cliente.get("vehicles/estatus")
        do {
            return try JSONDecoder().decode(EstatusVehiculos.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// `POST vehicles/prestamos/asignar`: sale aprobado y apartado. Con `actividadId` el destino sale de la actividad y `destino` va `nil`.
    func asignar(
        vehicleId: Int, usuarioId: Int, actividadId: Int?, destino: DestinoElegido?, desde: Date, hasta: Date, nota: String
    ) async throws {
        struct Body: Encodable {
            let vehicleId: Int
            let usuarioId: Int
            let actividadId: Int?
            let destino: String?
            let proyectoId: Int?
            let servicioClienteId: Int?
            let desde: String
            let hasta: String
            let motivo: String?
        }
        try await mandar("vehicles/prestamos/asignar", Body(
            vehicleId: vehicleId,
            usuarioId: usuarioId,
            actividadId: actividadId,
            destino: destino?.destino.rawValue,
            proyectoId: destino?.proyectoId,
            servicioClienteId: destino?.servicioClienteId,
            desde: CoreFormat.isoString(desde),
            hasta: CoreFormat.isoString(hasta),
            motivo: nota.nilSiVacio
        ))
    }

    /// Mueve la salida y el regreso de lo que pedí y nadie ha firmado (02-01-2027).
    func cambiarHora(solicitudId: Int, desde: Date, hasta: Date) async throws {
        struct Body: Encodable { let desde: String; let hasta: String }
        try await mandar("vehicles/\(solicitudId)/cambiar-hora", Body(desde: CoreFormat.isoString(desde), hasta: CoreFormat.isoString(hasta)))
    }

    /// Quien trae la unidad pide regresarla más tarde.
    func pedirExtension(prestamoId: Int, hasta: Date, motivo: String) async throws {
        struct Body: Encodable { let hasta: String; let motivo: String? }
        try await mandar("vehicles/prestamos/\(prestamoId)/pedir-extension", Body(hasta: CoreFormat.isoString(hasta), motivo: motivo.nilSiVacio))
    }

    /// Quien gestiona mueve el regreso. 409: alguien más ya la tiene apartada en ese tiempo; con `aunqueChoque` se mueve igual.
    func extender(prestamoId: Int, hasta: Date, nota: String, aunqueChoque: Bool) async throws {
        struct Body: Encodable { let hasta: String; let nota: String?; let aunqueChoque: Bool? }
        try await mandar(
            "vehicles/prestamos/\(prestamoId)/extension",
            Body(hasta: CoreFormat.isoString(hasta), nota: nota.nilSiVacio, aunqueChoque: aunqueChoque ? true : nil)
        )
    }

    func negarExtension(prestamoId: Int, nota: String) async throws {
        struct Body: Encodable { let accion = "rechazar"; let nota: String? }
        try await mandar("vehicles/prestamos/\(prestamoId)/extension", Body(nota: nota.nilSiVacio))
    }

    /// Suelta un préstamo aprobado que nadie ha recogido.
    func liberar(prestamoId: Int, nota: String) async throws {
        struct Body: Encodable { let nota: String? }
        try await mandar("vehicles/prestamos/\(prestamoId)/liberar", Body(nota: nota.nilSiVacio))
    }

    /// Golpe, falla o multa, con hasta seis fotos.
    func reportar(vehicleId: Int, tipo: String, descripcion: String, fotos: [Data]) async throws {
        try await CoreRepository.requireOnline()
        let data = try await cliente.uploadMultipartFiles(
            "vehicles/unidades/\(vehicleId)/reportar",
            fields: ["tipo": tipo, "descripcion": descripcion.trimmingCharacters(in: .whitespacesAndNewlines)],
            files: fotos.enumerated().map { i, foto in
                (field: "fotos", data: foto, fileName: "reporte-\(i + 1).jpg", mimeType: "image/jpeg")
            }
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    private func mandar<Cuerpo: Encodable>(_ ruta: String, _ cuerpo: Cuerpo) async throws {
        try await CoreRepository.requireOnline()
        let data = try await cliente.postJSON(ruta, body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
