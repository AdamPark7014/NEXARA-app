import Foundation

/// Operativo en el iPhone (reestructura 14-12) — Android `OperativoRepository`. Lee `operativo/**`
/// (`apps/api/src/operativo`): tareas de la oficina, actividades comerciales y clientes finales. La API filtra y valida.
struct OperativoResumen: Decodable {
    var comercialAbiertas: Int?
    var tareasAbiertas: Int?
    var clientesFinales: Int?
    var clientesArchivados: Int?
    var prospectos: Int?
}

struct OperativoRef: Decodable, Hashable {
    var id: Int?
    var nombre: String?
}

struct OperativoCotizacion: Decodable, Hashable {
    var id: Int?
    var folio: String?
    var total: Double?
    var estado: String?
}

struct OperativoActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var estatus: String?
    var abierta: Bool?
    /// comercial · tarea
    var tipo: String?
    var entrega: String?
    var responsable: OperativoRef?
    var clienteFinal: OperativoRef?
    /// Solo si quien mira puede verla en Cotizaciones.
    var cotizacion: OperativoCotizacion?
}

/// Lo más reciente con un cliente: `que` = venta · cotizacion.
struct UltimoMovimiento: Decodable, Hashable {
    var que: String?
    var fecha: String?
    var estado: String?
}

struct ClienteFinalFila: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var contacto: String?
    var telefono: String?
    var correo: String?
    var rfc: String?
    var ventas: Int?
    var cotizaciones: Int?
    var ultimo: UltimoMovimiento?
}

struct ClienteFinalActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var anNumber: String?
    var titulo: String?
    var estatus: String?
    var abierta: Bool?
    /// false = cancelada: se ve, pero no cuenta como venta.
    var cuenta: Bool?
    var fechaEntregaEsperada: String?
    var fechaFinalizacion: String?
    var responsable: OperativoRef?
}

struct ClienteFinalCotizacion: Decodable, Hashable, Identifiable {
    var id: Int
    var quoteNumber: String?
    var projectName: String?
    var status: String?
    var total: Double?
    var issueDate: String?
    var sentAt: String?
}

struct ClienteFinalDocumento: Decodable, Hashable, Identifiable {
    var id: Int
    var folio: String?
    var titulo: String?
    var tipo: String?
    var estado: String?
    var createdAt: String?
    var emitidoAt: String?
}

struct ClienteFinal: Decodable, Hashable {
    var id: Int
    var nombre: String?
    var contacto: String?
    var telefono: String?
    var correo: String?
    var rfc: String?
    var notas: String?
    var archivadoAt: String?
    var createdAt: String?
    var actividades: [ClienteFinalActividad]?
    var cotizaciones: [ClienteFinalCotizacion]?
    var documentos: [ClienteFinalDocumento]?
}

/// Alta y edición. Un campo borrado viaja vacío: la API lo deja sin dato.
struct DatosDeClienteFinal: Encodable, Hashable {
    var nombre = ""
    var contacto = ""
    var telefono = ""
    var correo = ""
    var rfc = ""
    var notas = ""
}

/// Uno que ya existe y se parece al que se quiere dar de alta.
struct ClienteFinalParecido: Decodable, Hashable, Identifiable {
    var id: Int
    var nombre: String?
    var contacto: String?
    var archivado: Bool?
    var porque: String?
}

final class OperativoRepository {
    static let shared = OperativoRepository()
    private let api = ApiClient.shared
    private init() {}

    /// `POST operativo/actividades`: una venta suelta (`comercial`) o una tarea.
    private struct Alta: Encodable {
        let tipo: String
        let titulo: String
        let descripcion: String?
        let responsableId: Int?
        let fecha: String
        let clienteFinalId: Int?
    }

    private struct Creada: Decodable { var folio: String? }

    private struct Vacio: Encodable {}

    func resumen() async throws -> OperativoResumen {
        try ApiClient.decodeOne(try await api.get("operativo/resumen"))
    }

    func actividades(tipo: String, terminadas: Bool) async throws -> [OperativoActividad] {
        // La API ya filtra por tipo; el filtro de aquí solo cuida a la demostración, que no lee la consulta.
        let consulta = ["tipo": tipo, "estado": terminadas ? "terminadas" : "abiertas"]
        let lista: [OperativoActividad] = try ApiClient.decodeList(try await api.get("operativo/actividades", query: consulta))
        return lista.filter { $0.tipo == nil || $0.tipo == tipo }
    }

    func clientes(archivados: Bool) async throws -> [ClienteFinalFila] {
        try ApiClient.decodeList(try await api.get("operativo/clientes", query: archivados ? ["archivados": "1"] : [:]))
    }

    func cliente(_ id: Int) async throws -> ClienteFinal {
        try ApiClient.decodeOne(try await api.get("operativo/clientes/\(id)"))
    }

    /// ¿Ya existe? También busca entre los archivados.
    func parecidos(nombre: String, rfc: String) async throws -> [ClienteFinalParecido] {
        var consulta = ["nombre": nombre]
        if !rfc.isEmpty { consulta["rfc"] = rfc }
        return try ApiClient.decodeList(try await api.get("operativo/clientes/parecidos", query: consulta))
    }

    func crearCliente(_ datos: DatosDeClienteFinal) async throws -> OperativoRef {
        try ApiClient.decodeOne(try await api.postJSON("operativo/clientes", body: datos))
    }

    func editarCliente(_ id: Int, _ datos: DatosDeClienteFinal) async throws {
        _ = try await api.patchJSON("operativo/clientes/\(id)", body: datos)
    }

    func archivarCliente(_ id: Int, archivar: Bool) async throws {
        _ = try await api.postJSON("operativo/clientes/\(id)/\(archivar ? "archivar" : "reactivar")", body: Vacio())
    }

    /// El folio, o nil si quedó guardada en el teléfono esperando señal.
    func crear(_ n: OperativoRules.Nueva) async throws -> String? {
        let nota = n.nota.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await api.postJSON(
            "operativo/actividades",
            body: Alta(
                tipo: n.comercial ? "comercial" : "tarea",
                titulo: n.titulo.trimmingCharacters(in: .whitespacesAndNewlines),
                descripcion: nota.isEmpty ? nil : nota,
                responsableId: n.responsableId,
                fecha: n.fecha,
                clienteFinalId: n.comercial ? n.clienteId : nil
            )
        )
        if CoreRepository.isQueuedOffline(data) { return nil }
        return (try? JSONDecoder().decode(Creada.self, from: data))?.folio
    }

    /// A quién se le puede dar; vacía si solo puede llevarla uno mismo.
    func asignables() async throws -> [PersonaAsignable] {
        let lista: [OperativoRef] = try ApiClient.decodeList(try await api.get("users/assignable"))
        return lista.compactMap { p in p.id.map { PersonaAsignable(id: $0, nombre: p.nombre ?? "") } }
    }
}
