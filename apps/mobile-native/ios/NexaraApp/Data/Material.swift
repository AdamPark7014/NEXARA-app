import Foundation

/// Material del almacén para una persona (`apps/api/src/warehouse/material`): se pide y se aprueba, o se asigna ya apartado; se entrega,
/// se comprueba en qué se usó y lo que sobra regresa. Espejo de `MaterialApi.kt` y `MaterialRepository.kt`.

struct MaterialPersona: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var avatarUrl: String?
}

struct MaterialActividad: Decodable, Hashable {
    var id: Int?
    var folio: String?
    var titulo: String?
}

struct RenglonMaterial: Decodable, Identifiable, Hashable {
    var id: Int
    var productId: Int
    var nombre: String?
    var sku: String?
    /// «m», «pz» o la del catálogo.
    var unidad: String?
    var imagenUrl: String?
    var pedida: Double?
    var apartada: Double?
    var usada: Double?
    var devuelta: Double?
}

struct SolicitudMaterial: Decodable, Identifiable, Hashable {
    var id: Int
    /// PENDIENTE | APARTADO | ENTREGADO | POR_DEVOLVER | CERRADO | RECHAZADO | CANCELADO.
    var estatus: String?
    var usuario: MaterialPersona?
    var asignadoPor: MaterialPersona?
    var motivoRechazo: String?
    var creadoAt: String?
    var paraCuando: String?
    var nota: String?
    var actividad: MaterialActividad?
    /// «Proyecto · Cámaras Plantel Norte», «Operativo»…
    var para: String?
    var entregaFotos: [String]?
    var comprobacionFotos: [String]?
    var comprobacionNota: String?
    var items: [RenglonMaterial]?
    /// Cuánto hay libre de cada artículo, por `productId`; solo viene en lo que está por aprobar.
    var disponibles: [String: Double]?
}

struct ArticuloMaterial: Decodable, Hashable {
    var productId: Int
    var nombre: String?
    var sku: String?
    var unidad: String?
    var imagenUrl: String?
    var disponible: Double?
}

/// Pedir, y asignar con `usuarioId`.
struct PedidoMaterial: Encodable {
    struct Renglon: Encodable {
        let productId: Int
        let cantidad: Double
    }

    let items: [Renglon]
    var usuarioId: Int?
    var actividadId: Int?
    var destino: String?
    var proyectoId: Int?
    var servicioClienteId: Int?
    var paraCuando: String?
    var nota: String?
}

/// Sin cola: apartar, entregar y recibir dependen de lo que haya en ese momento, y el servidor contesta ahí mismo.
final class MaterialRepository {
    static let shared = MaterialRepository()
    private let api = ApiClient.shared

    private init() {}

    private struct Cantidad: Encodable {
        let id: Int
        let cantidad: Double
    }

    private struct Cantidades: Encodable { let items: [Cantidad] }

    private struct Motivo: Encodable { let motivo: String }

    private struct SinCuerpo: Encodable {}

    func buscar(_ consulta: String) async throws -> [ArticuloMaterial] {
        try await leer("stock/material/catalogo", ["q": consulta.trimmingCharacters(in: .whitespacesAndNewlines)])
    }

    func mio() async throws -> [SolicitudMaterial] { try await leer("stock/material/mio") }

    /// Quien opera el almacén.
    func deTodos(soloAbiertas: Bool) async throws -> [SolicitudMaterial] {
        try await leer("stock/material", ["ver": soloAbiertas ? "abiertas" : "todas"])
    }

    func pedir(_ pedido: PedidoMaterial) async throws { try await enviar("stock/material", pedido) }

    func asignar(_ pedido: PedidoMaterial) async throws { try await enviar("stock/material/asignar", pedido) }

    func aprobar(id: Int, cantidades: [Int: Double]) async throws {
        try await enviar("stock/material/\(id)/aprobar", Cantidades(items: Self.lista(cantidades)))
    }

    func rechazar(id: Int, motivo: String) async throws {
        try await enviar("stock/material/\(id)/rechazar", Motivo(motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    func cancelar(id: Int) async throws { try await enviar("stock/material/\(id)/cancelar", SinCuerpo()) }

    func recibir(id: Int, cantidades: [Int: Double]) async throws {
        try await enviar("stock/material/\(id)/recibir", Cantidades(items: Self.lista(cantidades)))
    }

    func entregar(id: Int, fotos: [CapturedGeoPhoto]) async throws {
        try await subir("stock/material/\(id)/entregar", campos: [:], fotos: fotos, nombre: "material")
    }

    func comprobar(id: Int, usadas: [Int: Double], nota: String, fotos: [CapturedGeoPhoto]) async throws {
        let items = try JSONEncoder().encode(Self.lista(usadas))
        var campos = ["items": String(decoding: items, as: UTF8.self)]
        if let nota = nota.nilSiVacio { campos["nota"] = nota }
        try await subir("stock/material/\(id)/comprobar", campos: campos, fotos: fotos, nombre: "uso")
    }

    private static func lista(_ cantidades: [Int: Double]) -> [Cantidad] {
        cantidades.sorted { $0.key < $1.key }.map { Cantidad(id: $0.key, cantidad: $0.value) }
    }

    /// Una respuesta que no se entiende es un error: «no tienes material» sobre algo que no se pudo leer sería mentira.
    private func leer<T: Decodable>(_ ruta: String, _ consulta: [String: String] = [:]) async throws -> [T] {
        let data = try await api.get(ruta, query: consulta)
        do {
            return try JSONDecoder().decode([T].self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    private func enviar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws {
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(ruta, body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    private func subir(_ ruta: String, campos: [String: String], fotos: [CapturedGeoPhoto], nombre: String) async throws {
        try await CoreRepository.requireOnline()
        let archivos: [(field: String, data: Data, fileName: String, mimeType: String)] = fotos.enumerated().map { indice, foto in
            (field: "fotos", data: foto.jpeg, fileName: "\(nombre)-\(indice + 1).jpg", mimeType: "image/jpeg")
        }
        let data = try await api.uploadMultipartFiles(ruta, fields: campos, files: archivos)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
