import Foundation

/// Cliente del padrón Core (`GET ventas/clientes`) — espejo de `SalesClient`
/// en `apps/web/lib/sales-api.ts`.
struct CoreSalesClient: Decodable, Identifiable, Hashable {
    struct Owner: Decodable, Hashable {
        let id: Int?
        let nombre: String?
        let email: String?
    }

    struct SectorRow: Decodable, Hashable {
        let id: Int?
        let sector: String
    }

    let id: Int
    let name: String
    let legalName: String?
    let taxId: String?
    let fiscalAddress: String?
    let fiscalZipCode: String?
    let fiscalRegime: String?
    let billingEmail: String?
    let billingPhone: String?
    let status: String?
    let notes: String?
    let owner: Owner?
    let sectors: [SectorRow]?
    let serviceClientId: Int?

    /// Sectores Core del cliente, en el orden de `ALL_CLIENT_SECTORS`.
    var clientSectors: [ClientSector] {
        let raw = Set((sectors ?? []).map { $0.sector.uppercased() })
        return ClientSector.allCases.filter { raw.contains($0.rawValue) }
    }

    /// «Inactivo» sin importar mayúsculas (`isInactiveClientStatus` del API).
    var isInactive: Bool {
        ["inactivo", "inactiva", "inactive"].contains((status ?? "").trimmingCharacters(in: .whitespaces).lowercased())
    }
}

/// `GET ventas/clientes/permisos`: qué puede hacer quien consulta con el padrón.
/// Agregar y editar: jefes con personal a cargo, administración y dirección.
/// Desactivar, reactivar y eliminar: solo Christian. La app solo esconde; decide el API.
struct CoreClientPermissions: Decodable, Equatable {
    var puedeAgregar: Bool
    var puedeEditar: Bool
    /// Corregir solo el contacto (teléfono, correo y dirección fiscal): verdadero para quien edita el padrón y para el
    /// vendedor (tanda 2, 20-12-2026). Con un API anterior, que no manda el campo, vale lo mismo que `puedeEditar`.
    var puedeEditarContacto: Bool
    var puedeDesactivar: Bool
    var puedeEliminar: Bool

    /// Mientras carga o si falla la consulta: nada visible.
    static let ninguno = CoreClientPermissions(puedeAgregar: false, puedeEditar: false, puedeDesactivar: false, puedeEliminar: false)

    init(
        puedeAgregar: Bool,
        puedeEditar: Bool,
        puedeEditarContacto: Bool = false,
        puedeDesactivar: Bool,
        puedeEliminar: Bool
    ) {
        self.puedeAgregar = puedeAgregar
        self.puedeEditar = puedeEditar
        self.puedeEditarContacto = puedeEditarContacto
        self.puedeDesactivar = puedeDesactivar
        self.puedeEliminar = puedeEliminar
    }

    private enum CodingKeys: String, CodingKey {
        case puedeAgregar, puedeEditar, puedeEditarContacto, puedeDesactivar, puedeEliminar
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        puedeAgregar = (try? container.decode(Bool.self, forKey: .puedeAgregar)) ?? false
        puedeEditar = (try? container.decode(Bool.self, forKey: .puedeEditar)) ?? false
        puedeEditarContacto = (try? container.decode(Bool.self, forKey: .puedeEditarContacto)) ?? puedeEditar
        puedeDesactivar = (try? container.decode(Bool.self, forKey: .puedeDesactivar)) ?? false
        puedeEliminar = (try? container.decode(Bool.self, forKey: .puedeEliminar)) ?? false
    }
}

/// `GET ventas/clientes/fiscal-lookup?rfc=` — `FiscalLookupResult` de la web.
struct CoreFiscalLookup: Decodable {
    struct Validation: Decodable {
        let rfc: String?
        let valid: Bool?
        let type: String?
        let errors: [String]?
    }

    struct Regime: Decodable, Hashable {
        let code: String
        let name: String
    }

    let validation: Validation?
    let regimes: [Regime]?
    let suggestedRegime: String?
    let legalName: String?
    let fiscalZipCode: String?
    let source: String?
    let message: String?
}

/// Proyecto operativo (`GET operational-projects`) — `OperationalProject` de la web.
struct CoreOperationalProject: Decodable, Identifiable {
    struct ClientRef: Decodable {
        let id: Int?
        let name: String?
    }

    let id: Int
    let title: String
    let status: String?
    let startDate: String?
    let client: ClientRef?

    /// `formatOperationalProjectStatus`. `ON_HOLD` es lo que deja «Desactivar»: se lee «Inactivo».
    var statusLabel: String {
        switch (status ?? "").uppercased() {
        case "": return "—"
        case "ACTIVE": return "Activo"
        case "ON_HOLD": return "Inactivo"
        case "COMPLETED": return "Completado"
        default: return (status ?? "").replacingOccurrences(of: "_", with: " ")
        }
    }

    var isInactive: Bool { (status ?? "").uppercased() == "ON_HOLD" }
}

/// Cuerpo de `POST ventas/clientes` como lo arma Android (`CreateClientBody`):
/// lo que va vacío no se manda (`nil` se omite al codificar).
struct CoreSalesClientCreateBody: Encodable {
    var name: String
    var legalName: String?
    var taxId: String?
    var fiscalAddress: String?
    var fiscalZipCode: String?
    var fiscalRegime: String?
    var billingEmail: String?
    var billingPhone: String?
    var notes: String?
    var sectors: [String]
    var status: String = "Activo"
}

/// Cuerpo de `PATCH ventas/clientes/:id` para corregir el contacto (tanda 2, 20-12-2026): SOLO lo que cambió, con los
/// nombres de campo del API (`CLIENT_CONTACT_FIELDS`). Lo que va en `nil` no se manda (el codificador sintetizado omite
/// los opcionales vacíos); una cadena vacía sí se manda y borra el dato. Las reglas viven en `ClienteContactoRules`.
struct ClienteContactoCambios: Encodable, Equatable {
    var billingPhone: String? = nil
    var billingEmail: String? = nil
    var fiscalAddress: String? = nil
    // Lo que sigue solo lo manda quien edita el padrón (`DatosFiscalesReglas`).
    var name: String? = nil
    var legalName: String? = nil
    var taxId: String? = nil
    var fiscalZipCode: String? = nil
    var fiscalRegime: String? = nil

    /// Nada que mandar: el API contestaría 400 («Indica qué corregir»).
    var estaVacio: Bool { self == ClienteContactoCambios() }
}

/// Clientes de Core — mismas rutas que `apps/web/app/(panels)/erp/clientes`
/// (`ventas-clientes.controller.ts` y `operational-projects`).
final class ClientesRepository {
    static let shared = ClientesRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Decodifica fila por fila: un registro raro no vacía la lista entera.
    private func decodeEach<T: Decodable>(_ data: Data) -> [T] {
        ApiClient.decodeMapList(data).compactMap { row in
            guard let rowData = try? JSONSerialization.data(withJSONObject: row) else { return nil }
            return try? JSONDecoder().decode(T.self, from: rowData)
        }
    }

    /// `GET ventas/clientes?sector=PROYECTO|CORPORATIVO|COMERCIAL`.
    func list(sector: ClientSector) async throws -> [CoreSalesClient] {
        let data = try await api.get("ventas/clientes", query: ["sector": sector.rawValue])
        return decodeEach(data)
    }

    /// `GET ventas/clientes` sin sector: todo el padrón (asignar con formato).
    func listAll() async throws -> [CoreSalesClient] {
        let data = try await api.get("ventas/clientes")
        return decodeEach(data)
    }

    /// `POST ventas/clientes/:id/provision-service-client`: el cliente de servicio ligado, creándolo
    /// si no lo tenía. `nil` si no se pudo o quedó en la cola sin conexión.
    func provisionServiceClient(id: Int) async throws -> Int? {
        struct Body: Encodable {}
        let data = try await api.postJSON("ventas/clientes/\(id)/provision-service-client", body: Body())
        if CoreRepository.isQueuedOffline(data) { return nil }
        let servicio = ConsoleHelpers.decodeMap(data)["serviceClient"] as? [String: Any]
        return ActivityParse.int(servicio?["id"])
    }

    /// `GET ventas/clientes/:id`.
    func detail(id: Int) async throws -> CoreSalesClient {
        let data = try await api.get("ventas/clientes/\(id)")
        return try JSONDecoder().decode(CoreSalesClient.self, from: data)
    }

    /// `GET ventas/clientes/permisos`.
    func permissions() async throws -> CoreClientPermissions {
        let data = try await api.get("ventas/clientes/permisos")
        return try JSONDecoder().decode(CoreClientPermissions.self, from: data)
    }

    /// `PATCH ventas/clientes/:id` con SOLO el teléfono, el correo y la dirección fiscal que cambiaron. Nunca va a la cola
    /// sin conexión: quien corrige un dato necesita saber si el API lo aceptó (403 si el cliente es de otro encargado o si
    /// llegara otro campo; 400 si no hay nada que corregir). La respuesta no se lee: la ficha vuelve a pedir el cliente.
    func actualizarContacto(id: Int, cambios: ClienteContactoCambios) async throws {
        try await requireOnline()
        let data = try await api.patchJSON("ventas/clientes/\(id)", body: cambios)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// Desactivar, reactivar y eliminar no van a la cola sin conexión: solo Christian
    /// puede hacerlos y, si el API los rechaza al reenviarlos, nadie se entera.
    private func requireOnline() async throws {
        try await CoreRepository.requireOnline()
    }

    /// `POST ventas/clientes/:id/desactivar` (queda «Inactivo»). `nil` si la respuesta no se pudo leer.
    func deactivate(id: Int) async throws -> CoreSalesClient? {
        try await setActive(id: id, active: false)
    }

    /// `POST ventas/clientes/:id/reactivar` (vuelve a «Activo»). `nil` si la respuesta no se pudo leer.
    func reactivate(id: Int) async throws -> CoreSalesClient? {
        try await setActive(id: id, active: true)
    }

    private func setActive(id: Int, active: Bool) async throws -> CoreSalesClient? {
        struct Body: Encodable {}
        try await requireOnline()
        let data = try await api.postJSON("ventas/clientes/\(id)/\(active ? "reactivar" : "desactivar")", body: Body())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return try? JSONDecoder().decode(CoreSalesClient.self, from: data)
    }

    /// `DELETE ventas/clientes/:id`.
    func delete(id: Int) async throws {
        try await requireOnline()
        try await api.delete("ventas/clientes/\(id)")
    }

    /// `POST ventas/clientes`. `nil` = sin red: quedó en la cola offline.
    func create(_ body: CoreSalesClientCreateBody) async throws -> CoreSalesClient? {
        let data = try await api.postJSON("ventas/clientes", body: body)
        if CoreRepository.isQueuedOffline(data) { return nil }
        return try JSONDecoder().decode(CoreSalesClient.self, from: data)
    }

    /// `POST ventas/clientes/:id/sectors` `{ sector }`. `nil` = en cola offline.
    func addSector(clientId: Int, sector: ClientSector) async throws -> CoreSalesClient? {
        struct Body: Encodable { let sector: String }
        let data = try await api.postJSON("ventas/clientes/\(clientId)/sectors", body: Body(sector: sector.rawValue))
        if CoreRepository.isQueuedOffline(data) { return nil }
        return try JSONDecoder().decode(CoreSalesClient.self, from: data)
    }

    /// `GET ventas/clientes/fiscal-lookup?rfc=`.
    func fiscalLookup(rfc: String) async throws -> CoreFiscalLookup {
        let clean = rfc.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let data = try await api.get("ventas/clientes/fiscal-lookup", query: ["rfc": clean])
        return try JSONDecoder().decode(CoreFiscalLookup.self, from: data)
    }

    /// Proyectos del cliente de servicio: `GET operational-projects?clientId=` como
    /// Android (el API filtra; antes se bajaban TODOS los proyectos de la empresa).
    /// Se vuelve a filtrar por `client.id` por si un servidor viejo ignora el parámetro.
    func projects(serviceClientId: Int) async throws -> [CoreOperationalProject] {
        let data = try await api.get("operational-projects", query: ["clientId": String(serviceClientId)])
        let all: [CoreOperationalProject] = decodeEach(data)
        return all.filter { $0.client?.id == nil || $0.client?.id == serviceClientId }
    }

    /// `POST operational-projects/:id/desactivar` (queda `ON_HOLD`) o `.../reactivar` (`ACTIVE`).
    /// Mismo permiso que el cliente (`puedeDesactivar`).
    func setProjectActive(id: Int, active: Bool) async throws {
        struct Body: Encodable {}
        try await requireOnline()
        let data = try await api.postJSON("operational-projects/\(id)/\(active ? "reactivar" : "desactivar")", body: Body())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `DELETE operational-projects/:id` → `{ ok: true }`. Borrado lógico: las actividades
    /// conservan su historial. Mismo permiso que el cliente (`puedeEliminar`).
    func deleteProject(id: Int) async throws {
        try await requireOnline()
        try await api.delete("operational-projects/\(id)")
    }

    /// `POST operational-projects` con `projectType: "OTRO"`, como el detalle web.
    func createProject(title: String, serviceClientId: Int, vendorId: Int, startDate: String) async throws {
        struct Body: Encodable {
            let title: String
            let clientId: Int
            let vendorId: Int
            let startDate: String
            let projectType: String
        }
        _ = try await api.postJSON("operational-projects", body: Body(
            title: title,
            clientId: serviceClientId,
            vendorId: vendorId,
            startDate: startDate,
            projectType: "OTRO"
        ))
    }
}
