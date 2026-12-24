import Foundation

/// Personal: todo va en línea (`ApiClient.isOnlineOnly`). Una contraseña, una baja o un cargo nunca se quedan guardados en
/// el teléfono esperando señal. Android `PersonalRepository`.
enum PersonalRepository {
    private static let api = ApiClient.shared
    private struct Vacio: Encodable {}

    private static func campos(_ datos: [String: String?]) -> [String: String] {
        datos.compactMapValues { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.value.isEmpty }
    }

    private static func persona(_ ruta: String, _ metodo: String, _ datos: [String: String], _ foto: Data?) async throws -> Data {
        try await api.uploadMultipart(
            ruta,
            method: metodo,
            fields: datos,
            fileField: foto == nil ? nil : "avatar",
            fileData: foto,
            fileName: foto == nil ? nil : "avatar.jpg"
        )
    }

    // MARK: Cuentas

    static func contexto() async throws -> ContextoPersonal {
        try ApiClient.decodeOne(try await api.get("users/delegated/contexto"))
    }

    static func alta(_ datos: [String: String?], contrasena: String, foto: Data?) async throws -> PersonaCreada {
        var todos = campos(datos)
        todos["password"] = contrasena
        return try ApiClient.decodeOne(try await persona("users/delegated", "POST", todos, foto))
    }

    static func editar(_ id: Int, _ datos: [String: String?], foto: Data?) async throws {
        _ = try await persona("users/delegated/\(id)", "PATCH", campos(datos), foto)
    }

    static func activo(_ id: Int, _ activo: Bool) async throws {
        _ = try await api.patchJSON("users/delegated/\(id)/activo", body: ["activo": activo])
    }

    /// Cuántas cotizaciones suyas quedarían sin dueño. Quien no administra cuentas no puede verlo: cuenta como ninguna.
    static func cotizacionesAbiertas(_ id: Int) async -> Int {
        struct Fila: Decodable { var id: Int? }
        struct Respuesta: Decodable { var cotizaciones: [Fila]? }
        guard let data = try? await api.get("users/\(id)/cotizaciones-abiertas"),
              let r: Respuesta = try? ApiClient.decodeOne(data) else { return 0 }
        return r.cotizaciones?.count ?? 0
    }

    static func pasarCotizaciones(de: Int, a: Int) async throws {
        _ = try await api.postJSON("users/\(de)/cotizaciones-abiertas/pasar", body: ["aUserId": a])
    }

    static func desbloquear(_ id: Int) async throws { _ = try await api.postJSON("users/\(id)/unlock", body: Vacio()) }
    static func cerrarSesiones(_ id: Int) async throws { _ = try await api.postJSON("users/\(id)/sessions/revoke-all", body: Vacio()) }
    static func quitarDosPasos(_ id: Int) async throws { _ = try await api.postJSON("users/\(id)/mfa/quitar", body: Vacio()) }

    static func bajasPendientes() async -> [BajaPersonal] {
        guard let data = try? await api.get("users/bajas", query: ["estado": "PENDIENTE"]),
              let lista: [BajaPersonal] = try? ApiClient.decodeList(data) else { return [] }
        return lista
    }

    static func solicitarBaja(_ cuerpo: SolicitarBajaBody) async throws { _ = try await api.postJSON("users/bajas", body: cuerpo) }

    /// El organigrama: quien no tiene jefe (o lo tiene fuera del mapa) arriba, y su gente dentro. Lo lee todo el personal.
    static func organigrama() async throws -> [PersonaOrg] {
        try ApiClient.decodeList(try await api.get("users/orgchart"))
    }

    /// Con `nil` se queda sin jefe.
    static func cambiarJefe(_ id: Int, a jefe: Int?) async throws {
        let cuerpo: [String: Int?] = ["managerId": jefe]
        _ = try await api.patchJSON("users/\(id)/manager", body: cuerpo)
    }

    /// Con `nil` regresa a su lugar.
    static func colocarAlLado(_ id: Int, de otra: Int?) async throws {
        let cuerpo: [String: Int?] = ["lateralDeId": otra]
        _ = try await api.patchJSON("users/\(id)/lateral", body: cuerpo)
    }

    static func personal() async throws -> [EmpleadoRef] {
        let todos: [EmpleadoRef] = try ApiClient.decodeList(try await api.get("users/hr-staff"))
        return todos.filter { $0.isActive != false }
            .sorted { ($0.nombre ?? "").localizedCaseInsensitiveCompare($1.nombre ?? "") == .orderedAscending }
    }

    /// Guarda la foto o el PDF y devuelve su dirección. Con `firmado`, una foto queda en PDF.
    static func subir(_ archivo: ComprobanteAdjunto, firmado: Bool) async throws -> String {
        struct Respuesta: Decodable { var url: String }
        let data = try await api.uploadMultipart(
            "hr/archivos",
            fields: ["firmado": firmado ? "1" : "0"],
            fileField: "archivo",
            fileData: archivo.data,
            fileName: archivo.nombre,
            mimeType: archivo.mimeType
        )
        let r: Respuesta = try ApiClient.decodeOne(data)
        return r.url
    }

    // MARK: Incidencias

    static func incidencias(semana: String) async throws -> [IncidenciaPersonal] {
        try ApiClient.decodeList(try await api.get("hr/incidencias", query: ["semana": semana]))
    }

    static func crearIncidencia(_ cuerpo: IncidenciaPersonalBody) async throws { _ = try await api.postJSON("hr/incidencias", body: cuerpo) }

    static func cambiarIncidencia(_ id: Int, _ cuerpo: IncidenciaCambioBody) async throws {
        _ = try await api.patchJSON("hr/incidencias/\(id)", body: cuerpo)
    }

    /// Cuántas pasaron a prenómina.
    static func aplicarSemana(_ semana: String) async throws -> Int {
        struct Respuesta: Decodable { var aplicadas: Int? }
        let r: Respuesta = try ApiClient.decodeOne(try await api.postJSON("hr/incidencias/aplicar-semana", body: ["semana": semana]))
        return r.aplicadas ?? 0
    }

    // MARK: Medidas

    static func medidas() async throws -> [MedidaPersonal] {
        try ApiClient.decodeList(try await api.get("hr/medidas-disciplinarias"))
    }

    static func crearMedida(_ cuerpo: MedidaPersonalBody) async throws -> MedidaPersonal {
        try ApiClient.decodeOne(try await api.postJSON("hr/medidas-disciplinarias", body: cuerpo))
    }

    static func moverMedida(_ id: Int, estado: String, pdfUrl: String? = nil) async throws {
        var cuerpo = ["estado": estado]
        cuerpo["pdfUrl"] = pdfUrl
        _ = try await api.patchJSON("hr/medidas-disciplinarias/\(id)/estado", body: cuerpo)
    }

    // MARK: Evaluaciones

    static func evaluaciones() async throws -> [EvaluacionPersonal] {
        try ApiClient.decodeList(try await api.get("hr/reviews"))
    }

    static func crearEvaluacion(_ cuerpo: EvaluacionPersonalBody) async throws {
        _ = try await api.postJSON("hr/reviews", body: cuerpo, soloEnLinea: true)
    }

    static func corregirEvaluacion(_ id: Int, _ cuerpo: EvaluacionPersonalBody) async throws {
        _ = try await api.patchJSON("hr/reviews/\(id)", body: cuerpo, soloEnLinea: true)
    }

    /// `paso`: `submit` (enviar) | `acknowledge` (confirmar que se recibió).
    static func avanzarEvaluacion(_ id: Int, paso: String) async throws {
        _ = try await api.patchJSON("hr/reviews/\(id)/\(paso)", body: [String: String](), soloEnLinea: true)
    }

    // MARK: Cargos por pérdida

    static func cargos() async throws -> [CargoPerdida] {
        try ApiClient.decodeList(try await api.get("hr/cargos-perdida"))
    }

    static func crearCargo(_ cuerpo: CargoPerdidaBody) async throws { _ = try await api.postJSON("hr/cargos-perdida", body: cuerpo) }

    static func conformidad(_ id: Int, pdfUrl: String) async throws {
        _ = try await api.patchJSON("hr/cargos-perdida/\(id)/conformidad", body: ["pdfUrl": pdfUrl])
    }

    static func enviarCargo(_ id: Int) async throws { _ = try await api.postJSON("hr/cargos-perdida/\(id)/enviar", body: Vacio()) }

    static func decidirCargo(_ id: Int, accion: String, motivo: String? = nil) async throws {
        var cuerpo = ["accion": accion]
        cuerpo["motivo"] = motivo
        _ = try await api.postJSON("hr/cargos-perdida/\(id)/decidir", body: cuerpo)
    }

    // MARK: Expediente laboral

    static func ficha(_ userId: Int) async throws -> FichaLaboral {
        try ApiClient.decodeOne(try await api.get("hr/expediente/\(userId)"))
    }

    /// Solo lo que cambió; vacío borra el dato.
    static func guardarDatos(_ userId: Int, _ datos: [String: String]) async throws {
        _ = try await api.patchJSON("hr/expediente/\(userId)/sensibles", body: datos)
    }

    static func guardarContrato(_ userId: Int, _ cuerpo: ContratoBody) async throws {
        _ = try await api.patchJSON("users/\(userId)/hr", body: cuerpo)
    }

    static func guardarFinDeContrato(_ userId: Int, _ dia: String) async throws {
        _ = try await api.patchJSON("hr/expediente/\(userId)/perfil", body: ["contratoVenceAt": dia])
    }

    static func pedirCambio(_ cuerpo: CambioLaboralBody) async throws -> CambioLaboral {
        try ApiClient.decodeOne(try await api.postJSON("hr/expediente/cambios", body: cuerpo))
    }

    static func cancelarCambio(_ id: Int) async throws { _ = try await api.postJSON("hr/expediente/solicitudes/\(id)/cancelar", body: Vacio()) }

    static func agregarDocumento(_ cuerpo: DocumentoLaboralBody) async throws { _ = try await api.postJSON("hr/expediente/documentos", body: cuerpo) }

    static func quitarDocumento(_ id: Int) async throws { try await api.delete("hr/expediente/documentos/\(id)") }
}
