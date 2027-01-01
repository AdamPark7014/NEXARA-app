import Foundation

/// Cliente HTTP basado en URLSession. Paridad con `ApiClient` de Android (Retrofit).
/// La base URL termina en `/api` y cada request adjunta `Authorization: Bearer <token>`
/// si hay sesión activa.
enum ApiError: Error, LocalizedError {
    case invalidURL
    case http(Int, String?)
    case transport(Error)
    case decoding(Error)

    var errorDescription: String? {
        toUserMessage()
    }
}

final class ApiClient {
    static let shared = ApiClient()

    /// URL base del API. Cambia aquí según el entorno.
    /// Producción: https://api.nexara.com.mx/api
    /// Dev local: http://localhost:3001/api
    let baseURL: URL

    private let session: URLSession

    private init() {
        // TODO: pasar a xcconfig / Info.plist por entorno (Debug/Release).
        #if DEBUG
        self.baseURL = URL(string: "http://localhost:3001/api")!
        #else
        self.baseURL = URL(string: "https://api.nexara.com.mx/api")!
        #endif

        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 30
        cfg.timeoutIntervalForResource = 120
        self.session = URLSession(configuration: cfg)
    }

    // MARK: Requests

    func get(_ path: String, query: [String: String] = [:]) async throws -> Data {
        var req = try buildRequest(path, method: "GET", query: query)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        return try await perform(req)
    }

    /// Descarga binaria (PDF, imágenes) sin forzar JSON en Accept.
    func getBinary(_ path: String, query: [String: String] = [:]) async throws -> Data {
        var req = try buildRequest(path, method: "GET", query: query)
        req.setValue("*/*", forHTTPHeaderField: "Accept")
        return try await perform(req)
    }

    /// `idempotencyKey` va como `Idempotency-Key`: si el envío se corta sin saber si llegó y la cola lo
    /// reenvía, lleva la misma clave y el servidor no lo crea dos veces. El contrato fijo es el de las
    /// notas del Historial (`POST expediente/:tipo/:id/notas`): contesta la nota ya guardada.
    ///
    /// `soloEnLinea: true` marca ESTA petición para que no espere nunca en la cola sin conexión, aunque la misma ruta sí
    /// se encole desde otra pantalla (ver `cabeceraSoloEnLinea`).
    func postJSON<T: Encodable>(_ path: String, body: T, idempotencyKey: String? = nil, soloEnLinea: Bool = false) async throws -> Data {
        try await sendJSON(path, method: "POST", body: body, idempotencyKey: idempotencyKey, soloEnLinea: soloEnLinea)
    }

    func putJSON<T: Encodable>(_ path: String, body: T, soloEnLinea: Bool = false) async throws -> Data {
        try await sendJSON(path, method: "PUT", body: body, soloEnLinea: soloEnLinea)
    }

    func patchJSON<T: Encodable>(_ path: String, body: T, soloEnLinea: Bool = false) async throws -> Data {
        try await sendJSON(path, method: "PATCH", body: body, soloEnLinea: soloEnLinea)
    }

    func delete(_ path: String) async throws {
        _ = try await request(path, method: "DELETE")
    }

    /// `DELETE` que sí necesita la respuesta (p. ej. el mensaje de «Borrar para siempre»).
    func deleteData(_ path: String) async throws -> Data {
        try await request(path, method: "DELETE")
    }

    /// Multipart para hero slides (campos de texto + imagen opcional).
    func uploadMultipart(
        _ path: String,
        method: String = "POST",
        fields: [String: String],
        fileField: String? = nil,
        fileData: Data? = nil,
        fileName: String? = nil,
        mimeType: String = "image/jpeg"
    ) async throws -> Data {
        let boundary = "NexaraBoundary\(UUID().uuidString)"
        var body = Data()
        // Siempre en el mismo orden: así el mismo envío repetido se reconoce como el mismo.
        for (key, value) in fields.sorted(by: { $0.key < $1.key }) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n".data(using: .utf8)!)
            body.append("\(value)\r\n".data(using: .utf8)!)
        }
        if let fileField, let fileData, let fileName {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(fileField)\"; filename=\"\(fileName)\"\r\n".data(using: .utf8)!)
            body.append("Content-Type: \(mimeType)\r\n\r\n".data(using: .utf8)!)
            body.append(fileData)
            body.append("\r\n".data(using: .utf8)!)
        }
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        var req = try buildRequest(path, method: method)
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.httpBody = body
        return try await perform(req)
    }

    /// Multipart con varios archivos (p. ej. evidencias de solicitud sucursal).
    func uploadMultipartFiles(
        _ path: String,
        method: String = "POST",
        fields: [String: String],
        files: [(field: String, data: Data, fileName: String, mimeType: String)]
    ) async throws -> Data {
        let boundary = "NexaraBoundary\(UUID().uuidString)"
        var body = Data()
        // Siempre en el mismo orden: así el mismo envío repetido se reconoce como el mismo.
        for (key, value) in fields.sorted(by: { $0.key < $1.key }) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n".data(using: .utf8)!)
            body.append("\(value)\r\n".data(using: .utf8)!)
        }
        for file in files {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(file.field)\"; filename=\"\(file.fileName)\"\r\n".data(using: .utf8)!)
            body.append("Content-Type: \(file.mimeType)\r\n\r\n".data(using: .utf8)!)
            body.append(file.data)
            body.append("\r\n".data(using: .utf8)!)
        }
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        var req = try buildRequest(path, method: method)
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.httpBody = body
        return try await perform(req)
    }

    // MARK: Helpers

    private func sendJSON<T: Encodable>(
        _ path: String,
        method: String,
        body: T,
        idempotencyKey: String? = nil,
        soloEnLinea: Bool = false
    ) async throws -> Data {
        var req = try buildRequest(path, method: method)
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        Self.aplicarClave(idempotencyKey, a: &req)
        if soloEnLinea { Self.marcarSoloEnLinea(&req) }
        do {
            // Siempre en el mismo orden: así el mismo envío repetido se reconoce como el mismo.
            let codificador = JSONEncoder()
            codificador.outputFormatting = [.sortedKeys]
            req.httpBody = try codificador.encode(body)
        } catch {
            throw ApiError.decoding(error)
        }
        return try await perform(req)
    }

    private func request(_ path: String, method: String, query: [String: String] = [:]) async throws -> Data {
        var req = try buildRequest(path, method: method, query: query)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        return try await perform(req)
    }

    private func buildRequest(_ path: String, method: String, query: [String: String] = [:]) throws -> URLRequest {
        var comps = URLComponents(url: baseURL.appendingPathComponent(path),
                                  resolvingAgainstBaseURL: false)
        if !query.isEmpty {
            comps?.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
            // `URLComponents` deja el «+» tal cual y el API (Express/qs) lo lee como espacio:
            // el código «AB+12» se buscaba como «AB 12». Android (OkHttp) lo manda como %2B.
            let consulta = comps?.percentEncodedQuery
            comps?.percentEncodedQuery = consulta?.replacingOccurrences(of: "+", with: "%2B")
        }
        guard let url = comps?.url else { throw ApiError.invalidURL }
        var req = URLRequest(url: url)
        req.httpMethod = method
        // Modelo y sistema del teléfono en cada petición (login incluido): el aviso de inicio de sesión
        // dice «desde iPhone 16 Pro Max (iOS 18.1)».
        DeviceIdentity.aplicar(a: &req)
        if let token = SessionStore.shared.token {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let companyId = SessionStore.shared.currentUser?.companyId, companyId > 0 {
            req.setValue(String(companyId), forHTTPHeaderField: "X-Company-Id")
        }
        return req
    }

    private static let mutatingMethods: Set<String> = ["POST", "PUT", "PATCH", "DELETE"]
    private static let queuedBody = Data("{\"queued\":true,\"offline\":true}".utf8)

    /// Cabecera con la que el API reconoce un envío repetido (`IdempotencyInterceptor`).
    static let cabeceraDeIdempotencia = "Idempotency-Key"
    /// El API rechaza una clave de más de 120 caracteres.
    static let claveDeIdempotenciaMaxima = 120

    /// La clave lista para mandar: sin espacios en los bordes, y `nil` si viene vacía o es muy larga.
    static func claveDeIdempotencia(_ cruda: String?) -> String? {
        guard let limpia = cruda?.trimmingCharacters(in: .whitespacesAndNewlines),
              !limpia.isEmpty,
              limpia.utf16.count <= claveDeIdempotenciaMaxima else { return nil }
        return limpia
    }

    /// Pone `Idempotency-Key` en la petición si hay una clave válida; si no, no toca nada.
    static func aplicarClave(_ cruda: String?, a req: inout URLRequest) {
        guard let clave = claveDeIdempotencia(cruda) else { return }
        req.setValue(clave, forHTTPHeaderField: cabeceraDeIdempotencia)
    }

    /// Marca interna de «esta petición solo vale en el momento» (20-12-2026, «Lo que me toca decidir»). Hay rutas que una
    /// pantalla encola a propósito y otra no: autorizar un gasto (`PATCH expenses/:id/approve`) puede esperar en la cola desde
    /// «Gastos», pero decidirlo desde la bandeja de Aprobaciones —un jefe mirando una lista que cambia— no. Como la regla por
    /// ruta (`isOnlineOnly`) no distingue quién pregunta, la pantalla que no quiere cola pone esta cabecera con
    /// `postJSON/patchJSON(soloEnLinea: true)`. Nunca sale al servidor: `performOnce` la quita antes de enviar.
    static let cabeceraSoloEnLinea = "X-Nexara-Solo-En-Linea"

    /// Pone la marca de «solo en línea» en la petición.
    static func marcarSoloEnLinea(_ req: inout URLRequest) {
        req.setValue("1", forHTTPHeaderField: cabeceraSoloEnLinea)
    }

    /// ¿Trae la marca de «solo en línea»? Esa petición nunca se encola, sea cual sea su ruta.
    static func esSoloEnLinea(_ req: URLRequest) -> Bool {
        req.value(forHTTPHeaderField: cabeceraSoloEnLinea) != nil
    }

    /// Rutas que NUNCA van a la cola sin conexión (paridad con `NOT_QUEUEABLE` de
    /// `OfflineHttpInterceptor.kt`): el acceso y el registro del teléfono se repiten
    /// solos, y encolar un login guardaba el correo y la CONTRASEÑA en claro en
    /// `nexara-offline/mutations.json`. Además, un login «encolado» contestaba
    /// `{"queued":true}`, `staffLogin` no encontraba token y la pantalla decía
    /// «Sesión expirada» en vez de «Sin conexión».
    static func isNeverQueued(path relative: String) -> Bool {
        let path = relative.trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
        return path == "auth"
            || path.hasPrefix("auth/")
            || path.hasPrefix("portal/login")
            || path.hasPrefix("devices/push-token")
            || path.hasPrefix("devices/voip-token")
            || isOnlineOnly(path: path)
    }

    /// Mutaciones que solo valen en el momento (paridad con `SOLO_EN_LINEA` de Android):
    /// pausar o reanudar el reloj, y lo que se registra con el escáner. Reenviadas horas
    /// después cambiarían la hora real o moverían inventario sobre un estado que ya no existe.
    private static func isOnlineOnly(path: String) -> Bool {
        if path.hasSuffix("/pausar") || path.hasSuffix("/reanudar") || path.hasSuffix("/por-codigo") {
            return true
        }
        // Corregir o borrar un lote del almacén: el servidor lo niega si ya tiene movimientos, y eso se tiene que ver.
        if path.hasPrefix("stock/lots/") { return true }
        // Caja fuerte: tu contraseña, el código y la ficha valen minutos; encolados, la contraseña quedaría en el
        // teléfono. El guardia de la sala revisa el texto en el momento de mandarlo.
        // Pasar un mensaje a otro carril: quien lo pasa revisa el texto y ve si salió; no se manda horas después.
        if path.hasPrefix("chat/messages/"), path.hasSuffix("/carril") || path.hasSuffix("/carril/propuesta") { return true }
        if path.hasPrefix("servicios/caja/") || path == "chat/guardia-cliente" { return true }
        // Servicios para quien gestiona (24-12-2026): el acceso al portal lleva una contraseña, que no debe quedar en el teléfono, y
        // asignar, cerrar, reabrir o cancelar los decide el servidor según cómo esté el ticket. La entrada, la salida, las fotos y el
        // «resuelto» del técnico en sitio sí se encolan (Android `GESTION_DE_SERVICIOS`).
        if path.hasPrefix("servicios/clientes") || path.hasPrefix("servicios/sucursales/") || path == "servicios/viaticos" || path == "servicios/tickets" {
            return true
        }
        if path.hasPrefix("servicios/tickets/"), ["/asignar", "/cerrar", "/reabrir", "/cancelar"].contains(where: { path.hasSuffix($0) }) {
            return true
        }
        // Asignar viáticos a varias personas y facturar un ticket (24-12-2026): se avisa a la gente y se factura una sola vez; encolados,
        // alguien los repetiría creyendo que no quedaron.
        if path == "viatics/assign/lote" || (path.hasPrefix("gestion-viaticos/tickets/") && path.hasSuffix("/facturar")) { return true }
        // Portal de servicio del cliente (18-12-2026): levantar un ticket, el visto bueno, un mensaje y la caja fuerte salen
        // en el momento o se avisa que no hay señal. Con un token de 12 h que no se renueva, encolados podrían caer ya
        // sin sesión; y la contraseña de la caja jamás se queda en el teléfono (Android `NOT_QUEUEABLE`).
        // Igual lo que el cliente escribe en la sala de su proyecto.
        if path.hasPrefix("servicios/portal/") || path.hasPrefix("client-portal/projects/") { return true }
        // «Deshacer» vale segundos (y el de la salida, 10 minutos): encolado, caería cuando ya no
        // aplica. Cubre `deshacer` y `attendance/salida/deshacer`.
        if path == "deshacer" || path.hasSuffix("/deshacer") { return true }
        // Cambiar la salida de alguien es de hoy: encolado, llegaría cuando ya se fue.
        if path.hasPrefix("attendance/horarios") { return true }
        // Corregir la asistencia de alguien del equipo (20-12-2026): poner una entrada o salida, cambiar su hora, deshacer una
        // salida de hoy o quitar una entrada. El API revisa quién es su jefe y qué hay ese día (y un 409 pide confirmar la
        // salida); encoladas llegarían horas después sobre una jornada que ya cambió y nadie vería el rechazo.
        if path == "attendance/registro-asistido" { return true }
        if path.hasPrefix("attendance/"),
           path.hasSuffix("/correccion") || path.hasSuffix("/deshacer-salida") || path.hasSuffix("/quitar-entrada")
            || path.hasSuffix("/uniforme") {
            return true
        }
        // El plan de un proyecto lo cambian varios: encolado, caería encima de lo que otro ya corrigió (24-12-2026).
        if path.hasPrefix("proyectos/") { return true }
        // «Corregir» de cada módulo: la API decide en el momento si todavía se puede (Android `SOLO_EN_LINEA`).
        if path.hasPrefix("correcciones/") { return true }
        // Facturación: timbrar, cancelar o cobrar encolado podría repetirse o llegar tarde ante el SAT.
        if path == "accounting/invoices" || path.hasPrefix("accounting/invoices/") { return true }
        // Mover el paso atrás con fotos encoladas las dejaría en el paso equivocado.
        if path.hasSuffix("/volver-paso") { return true }
        // Aplicar un formato necesita la respuesta: dice cuáles actividades quedaron.
        if path.hasSuffix("/aplicar") { return true }
        // La sugerencia de complejidad solo sirve mientras se llena el formulario: reenviada
        // después nadie la lee y gasta una llamada a la IA.
        if path == "ai/complejidad/sugerir" { return true }
        // Igual la evidencia sugerida (21-12-2026): solo sirve con el formulario abierto.
        if path == "ai/evidencia/sugerir" { return true }
        // Asignar con IA y por voz (v2): interpretar y transcribir son consultas del momento (el audio no se guarda en
        // el teléfono para reenviarlo horas después). Paridad con `SOLO_EN_LINEA` de Android.
        if path == "ai/asistente/interpretar" || path == "ai/voz/transcribir" { return true }
        // El trayecto toma la hora del servidor: encolado, la ida empezaría cuando vuelva la señal.
        if path.hasSuffix("/trayectos") || path.hasSuffix("/trayectos/terminar")
            || path.hasSuffix("/trayectos/punto") { return true }
        // Vista previa del tiempo de una autoasignación: solo sirve mientras se llena el alta.
        if path.hasSuffix("/tiempo-calculado") { return true }
        // Chat: el asistente de #general y las tarjetas de las ligas son consultas del momento
        // (Android `SOLO_EN_LINEA`). Encoladas, la respuesta llegaría a nadie.
        if path == "chat/asistente" || path == "chat/ligas" { return true }
        // Subir una foto, un audio o un video del chat, y crear, guardar o quitar un sticker: hace falta la respuesta (la
        // dirección del archivo). Encolada, nadie la usa y quedaba «por enviar»; así la grabación ofrece «Reintentar».
        if path == "chat/upload" || path == "chat/stickers" || path.hasPrefix("chat/stickers/") { return true }
        if path.hasPrefix("chat/messages/"), path.hasSuffix("/sticker") { return true }
        // Marcar leída una conversación: el servidor pone la hora en que le llega. Encolada, daría por leído lo que entró
        // mientras no había señal, y además salía como «Pendientes de enviar».
        if path.hasPrefix("chat/channels/"), path.hasSuffix("/read") { return true }
        // Borrar la conversación con el asistente: encolado, se borraría también lo que se pregunte después.
        if path.hasPrefix("chat/asistente/") { return true }
        // Mesa de clientes: la nota del hilo de un prospecto y quién entra o sale del hilo las decide el API en el
        // momento (¿sigue en el hilo?, ¿lleva la mesa?). Sin señal se avisa y la nota se queda en la caja.
        if path.hasPrefix("chat/mesa-clientes/") { return true }
        // Pagos a empleados mueve dinero: reenviado después daría por hecho un pago y una
        // póliza que el servidor todavía puede rechazar. Lo mismo decidir una cotización.
        if path.hasPrefix("employee-payments") { return true }
        // Vacaciones y permisos: una solicitud que sale horas después, o dos veces, es peor que saber que no se pudo.
        if path.hasPrefix("ausencias") { return true }
        // Precios y crédito de un proveedor: encolado, pisaría horas después lo que alguien ya corrigió.
        if path.hasPrefix("procurement/mayoristas") { return true }
        // Ventas: tomar un prospecto o moverlo de etapa lo gana quien llega primero; encolado, pisaría a otro.
        if path.hasPrefix("crm/") || path.hasPrefix("operativo/prospectos/") { return true }
        // Clientes finales: el servidor dice si ya existe; encolado, saldría repetido o rechazado sin que nadie lo vea.
        if path.hasPrefix("operativo/clientes") { return true }
        // Reglas de la empresa: movidas horas después, cambiarían cómo trabaja la gente sin que nadie lo note.
        if path == "control/ajuste" || path == "llamadas/config" || path.hasPrefix("parametros/") || path.hasPrefix("reglas-aprobacion/") { return true }
        // Horas extra: es dinero, y puede haberlo decidido alguien más o estar ya pagado.
        if path == "me/kpis/horas-extra" { return true }
        // Supervisión: el plan y el cierre valen en el momento.
        if path.hasPrefix("supervision") { return true }
        // Pedir una compra: encolada, saldría horas después o dos veces.
        if path.hasPrefix("me/pedidos-compra") { return true }
        // Firmar un recibo de nómina (20-12-2026): es un acuse con valor legal; encolada, la firma llegaría horas después, con
        // la persona sin saber si el servidor la aceptó (409 si ya se firmó o se anuló). Sale en el momento o se avisa.
        if path.hasPrefix("me/recibos-nomina"), path.hasSuffix("/firmar") { return true }
        // Perfil (20-12-2026): la foto, la contraseña, los avisos y cerrar la sesión de un equipo salen en el momento o fallan;
        // nunca a la cola. Encolada, una foto vieja pisaría una más nueva, y el cierre o la contraseña caerían horas después
        // sin que nadie viera el rechazo (`uploadMultipart` y `deleteData` no traen `soloEnLinea`; por eso va por ruta).
        if path == "me/foto" || path == "me/contrasena" || path == "me/avisos" || path.hasPrefix("me/dispositivos/") {
            return true
        }
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/marcar-enviada") || path.hasSuffix("/aprobar") {
            return true
        }
        // «La ganamos» crea el proyecto y «La perdimos» pide su motivo: las dos necesitan la respuesta del servidor.
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/ganar") || path.hasSuffix("/rechazar") {
            return true
        }
        // Marcar revisada, pasar a un compañero y retomar como borrador (`PUT cotizaciones/:id`): cambian a quién le toca
        // y en qué estado está; encoladas llegarían sobre una cotización que ya cambió.
        // Subir un plano va en multipart, que no trae `soloEnLinea`.
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/planos") { return true }
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/revisar") || path.hasSuffix("/asignar") {
            return true
        }
        if path.hasPrefix("cotizaciones/"), Int(path.dropFirst("cotizaciones/".count)) != nil { return true }
        // «Nueva cotización»: el folio sale del servidor (sin él no hay qué enseñar), la vista previa de totales solo sirve
        // mientras se arma y pedir revisión necesita la respuesta. Paridad con `apiSinCola` de Android.
        if path == "cotizaciones" || path == "cotizaciones/vista-previa" || path == "cotizaciones/interpretar" { return true }
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/pedir-revision") { return true }
        // «Nueva cotización»: el folio sale del servidor (sin él no hay qué enseñar), la vista previa de totales solo sirve
        // mientras se arma y pedir revisión necesita la respuesta. Paridad con `apiSinCola` de Android.
        if path == "cotizaciones" || path == "cotizaciones/vista-previa" { return true }
        if path.hasPrefix("cotizaciones/"), path.hasSuffix("/pedir-revision") { return true }
        // «Cuando no esté»: delegar o cancelar la delegación de aprobaciones solo vale con el servidor enterado
        // (el 409 de traslape y el 422 de permisos se enseñan tal cual); encoladas llegarían fuera de fecha.
        if path == "workflow/delegaciones" { return true }
        if path.hasPrefix("workflow/delegaciones/"), path.hasSuffix("/cancelar") { return true }
        // Cancelar o corregir lo propio (tanda 2, 20-12-2026): viático, gasto o solicitud de vehículo. El servidor revisa que
        // siga pendiente y sin tocar; encolado, llegaría cuando ya lo firmaron y nadie se enteraría del 400. `PATCH
        // expenses/:id` y `PATCH viatics/:id` son la corrección (la ruta es solo el id).
        if path.hasSuffix("/cancelar"), path.hasPrefix("expenses/") || path.hasPrefix("viatics/") || path.hasPrefix("vehicles/") {
            return true
        }
        // Regresar la decisión de un gasto o viático (20-12-2026): la API puede negarlo (lo pagado, solo el dueño).
        if path.hasSuffix("/revertir"), path.hasPrefix("expenses/") || path.hasPrefix("viatics/") { return true }
        if path.hasPrefix("expenses/"), Int(path.dropFirst("expenses/".count)) != nil { return true }
        if path.hasPrefix("viatics/"), Int(path.dropFirst("viatics/".count)) != nil { return true }
        // Decidir una solicitud y dar de alta una unidad necesitan saber si el servidor los aceptó. Es también lo que usa
        // «Lo que me toca decidir» de la bandeja de Aprobaciones (vehículos aquí; herramienta unas líneas abajo). El gasto
        // (`PATCH expenses/:id/approve`) NO está aquí a propósito: desde «Gastos» sí puede esperar en la cola (hay prueba que
        // lo cuida, `SolicitudPropiaTests`); la bandeja pide «solo en línea» por petición (`soloEnLinea`).
        // Aprobar o devolver la evidencia de alguien: pudo cambiarla o revisarla otro mientras tanto.
        if path.hasPrefix("me/activities/"), path.contains("/evidencias/"), path.hasSuffix("/revision") { return true }
        if path == "me/revisiones/aprobar-lote" { return true }
        if path == "vehicles/inventory" { return true }
        if path.hasPrefix("vehicles/"), path.hasSuffix("/approve") { return true }
        // Pedir o asignar herramienta: el servidor revisa si la pieza sigue libre. Encolado se enteraría tarde.
        if path == "tool-requests" || path == "tool-requests/asignar" { return true }
        // Material: apartar, entregar y recibir dependen de lo que haya en ese momento.
        if path == "stock/material" || path.hasPrefix("stock/material/") { return true }
        if path.hasPrefix("tool-requests/inventory") { return true }
        // Borrar un artículo para siempre (solo nivel alto): no se deshace, el API decide en el momento.
        if path.hasPrefix("stock/products/"), Int(path.dropFirst("stock/products/".count)) != nil { return true }
        if path.hasPrefix("tool-requests/") {
            return path.hasSuffix("/deliver") || path.hasSuffix("/return")
                || path.hasSuffix("/approve") || path.hasSuffix("/reject")
                || path.hasSuffix("/mover-devolucion") || path.hasSuffix("/recordar") || path.hasSuffix("/comprobar")
                // Los kits de la gente: asignar, regresar, revisar y dictaminar. «Reportar daño» sí espera en la cola.
                || path.hasSuffix("/assign") || path.hasSuffix("/regresar") || path.hasSuffix("/resolve")
                || path.hasSuffix("/inspeccion") || path.hasSuffix("/inspeccion-programada")
        }
        // Reuniones (20-12-2026): convocar, cerrar, cancelar, pasar lista y registrar acuerdos necesitan la respuesta
        // del servidor (a quién convoca, qué rol puede); encolados caerían horas después sobre una junta que ya cambió.
        // «Mis acuerdos» (`reuniones/mis-acuerdos/…`) sigue en la cola: es avanzar lo propio con un toque.
        if path == "reuniones" { return true }
        if path.hasPrefix("reuniones/"), !path.hasPrefix("reuniones/mis-acuerdos") { return true }
        // La grabación con IA: las partes de audio tienen su propia cola con archivos en disco (`MotorGrabacionReunion`),
        // y concluir, regenerar o enviar la minuta necesitan la respuesta.
        if path.hasPrefix("grabaciones-reuniones/") { return true }
        // Llamadas: llamar, contestar, colgar, invitar o subir su audio valen en el momento. Encolado, le sonaría a la gente
        // horas después (Android tampoco las encola: `withOffline = false`).
        if path == "llamadas" || path.hasPrefix("llamadas/") || path.hasPrefix("sala/") { return true }
        // Personal (24-12-2026): un alta lleva una contraseña, que no debe quedar en el teléfono; las bajas, incidencias, medidas y cargos
        // los decide el servidor en el momento.
        if path == "users/delegated" || path.hasPrefix("users/delegated/") || path == "users/bajas" { return true }
        if path.hasPrefix("users/"), ["/unlock", "/sessions/revoke-all", "/mfa/quitar", "/cotizaciones-abiertas/pasar", "/manager", "/lateral"].contains(where: { path.hasSuffix($0) }) {
            return true
        }
        // El expediente laboral también: lleva sueldo, CLABE y documentos.
        if path.hasPrefix("users/") && path.hasSuffix("/hr") { return true }
        if ["hr/archivos", "hr/expediente", "hr/incidencias", "hr/medidas-disciplinarias", "hr/cargos-perdida", "me/incidencias"].contains(where: { path == $0 || path.hasPrefix($0 + "/") }) {
            return true
        }
        return false
    }

    private static func esConsultaDeVoz(path: String) -> Bool {
        // «Cotizar con IA» busca en el catálogo y, si hace falta, pregunta a la IA: espera lo mismo que el dictado.
        path == "ai/asistente/interpretar" || path == "ai/voz/transcribir" || path == "ai/perfil/proponer" || path == "cotizaciones/interpretar" || path == "cotizaciones/redactar"
            // Enviar una cotización por correo arma el PDF y manda el correo antes de contestar.
            || (path.hasPrefix("cotizaciones/") && path.hasSuffix("/send"))
    }

    static func esperaAlSat(path: String, method: String) -> Bool {
        guard path.hasPrefix("accounting/invoices") else { return false }
        return method.uppercased() != "GET" || path.hasSuffix("/sat-status") || path.hasSuffix("/pac-conexion")
    }

    /// Ruta de la petición sin el prefijo del API (`/api`), en minúsculas y sin barras en los bordes.
    private func relativePath(of req: URLRequest) -> String {
        var path = req.url?.path ?? ""
        let basePath = baseURL.path
        if !basePath.isEmpty, basePath != "/", path.hasPrefix(basePath) {
            path = String(path.dropFirst(basePath.count))
        }
        return path.trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
    }

    /// `true` si esta petición puede esperar en la cola sin conexión.
    private func canQueueOffline(_ req: URLRequest) -> Bool {
        Self.puedeEncolarse(
            method: req.httpMethod ?? "GET",
            soloEnLinea: Self.esSoloEnLinea(req),
            path: relativePath(of: req)
        )
    }

    /// La regla de `canQueueOffline`, sin la petición (para probarla): solo lo que cambia datos espera en la cola, y no
    /// lo que `isNeverQueued` excluye por ruta ni lo que la pantalla marcó «solo en línea» (`soloEnLinea`, aunque su ruta
    /// se encole desde otra pantalla). `path` ya va sin el prefijo del API.
    static func puedeEncolarse(method: String, soloEnLinea: Bool, path: String) -> Bool {
        guard mutatingMethods.contains(method.uppercased()) else { return false }
        if soloEnLinea { return false }
        return !isNeverQueued(path: path)
    }

    /// Rutas cuyo 401 es la respuesta final: renovar la sesión no las arregla.
    /// Caja fuerte: el 401 es «esa no es tu contraseña» o «ese código no es»; renovar y reintentar gastaría un intento.
    private static let noRefreshPaths = [
        "/auth/login", "/portal/login", "/auth/session/refresh", "/auth/logout",
        "/servicios/caja/codigo", "/servicios/caja/abrir",
        // Entrada del portal de servicio: un 401 es «correo o contraseña que no son de aquí» y aún no hay sesión.
        "/servicios/portal/entrar",
    ]

    static func esCajaFuerte(_ url: String) -> Bool {
        (url.components(separatedBy: "?").first ?? url).contains("/caja")
    }

    /// Un 401 en una petición autenticada no cierra la sesión: se renueva el token
    /// (una sola renovación para todas las peticiones que fallen a la vez) y se
    /// reintenta UNA vez. Solo `SessionRefresher` cierra sesión, y solo si el
    /// servidor responde 401 a la renovación.
    /// El mismo envío repetido desde cualquier pantalla lleva la misma clave (Android `EnvioUnicoInterceptor`).
    private let claves = ClavesDeEnvio()

    private func perform(_ original: URLRequest) async throws -> Data {
        guard !DemoMode.isActive, original.value(forHTTPHeaderField: Self.cabeceraDeIdempotencia) == nil,
              let envio = ClavesDeEnvio.envio(
                metodo: original.httpMethod ?? "GET",
                url: original.url?.absoluteString ?? "",
                ruta: original.url?.path ?? "",
                contentType: original.value(forHTTPHeaderField: "Content-Type"),
                quien: SessionStore.shared.currentUser?.id ?? "",
                cuerpo: original.httpBody
              ) else {
            return try await performConSesion(original)
        }
        var req = original
        Self.aplicarClave(claves.para(envio), a: &req)
        do {
            let datos = try await performConSesion(req)
            // Lo que contestó la cola no es la respuesta del servidor: si se vuelve a tocar, es el mismo envío.
            if datos != Self.queuedBody { claves.contesto(envio, estado: 200) }
            return datos
        } catch let error as ApiError {
            // Si tronó la red, la clave se queda: el siguiente toque la vuelve a usar.
            if case .http(let estado, _) = error, estado > 0 { claves.contesto(envio, estado: estado) }
            throw error
        }
    }

    private func performConSesion(_ req: URLRequest) async throws -> Data {
        do {
            return try await performOnce(req)
        } catch let error as ApiError {
            guard case .http(let code, _) = error, code == 401,
                  let retry = await requestAfterSessionRefresh(req) else {
                throw error
            }
            // Un solo reintento: si vuelve a fallar, se lanza ese error tal cual.
            return try await performOnce(retry)
        }
    }

    /// Petición lista para reintentar con el token renovado, o `nil` si no aplica
    /// (sin token, login/refresh/logout, portal de cliente o sucursal, o la
    /// renovación no se logró).
    private func requestAfterSessionRefresh(_ req: URLRequest) async -> URLRequest? {
        guard let header = req.value(forHTTPHeaderField: "Authorization"), header.hasPrefix("Bearer ") else {
            return nil
        }
        let path = req.url?.path ?? ""
        guard !Self.noRefreshPaths.contains(where: { path.hasSuffix($0) || path.contains($0 + "/") || path.contains($0 + "-") }) else {
            return nil
        }
        guard let user = SessionStore.shared.currentUser else { return nil }
        // Portal de servicio del cliente (18-12-2026): su token de 12 h no se renueva y solo vale en `servicios/portal/*`.
        // Ahí un 401 es la sesión vencida; en cualquier otra ruta (avisos, llamadas del personal) es «aquí no aplica» y no
        // saca al cliente; y en la caja (`…/caja/abrir`, ver un secreto) es «contraseña incorrecta» o «la caja se cerró».
        // En ningún caso se intenta renovar. Paridad con `On401` de `SessionRefreshPolicy.kt`.
        if ServicioPortalRules.esSesion(user) {
            if ServicioPortalRules.respuesta401(path: path) == .sesionVencida {
                SessionExpiredNotice.shared.notify()
            }
            return nil
        }
        // El API solo renueva tokens de personal; a un token de portal un 401 en
        // la renovación lo sacaría sin que el servidor lo haya revocado. Como las
        // cuentas de portal no tienen segunda oportunidad, para ellas este 401 ya
        // es la palabra final: se avisa, igual que el `On401.NotifyExpired` de
        // Android, en vez de dejarlas mirando una pantalla que no carga.
        guard !user.isClient, !user.isBranchUser else {
            SessionExpiredNotice.shared.notify()
            return nil
        }
        let usedToken = String(header.dropFirst("Bearer ".count))
        // Otra petición ya renovó el token mientras esta viajaba: basta reintentar.
        if !user.token.isEmpty, user.token != usedToken {
            return Self.request(req, bearer: user.token)
        }
        switch await SessionRefresher.shared.refresh() {
        case .refreshed(let token):
            return Self.request(req, bearer: token)
        case .revoked, .failed:
            return nil
        }
    }

    private static func request(_ req: URLRequest, bearer token: String) -> URLRequest {
        var copy = req
        copy.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return copy
    }

    /// `POST auth/session/refresh` con el token vigente (puede estar vencido).
    /// Va directo por la red: sin cola offline (un refresh encolado no sirve de
    /// nada) y sin la renovación por 401 de `perform` (aquí el 401 es la respuesta).
    func refreshSessionToken(_ token: String) async throws -> Data {
        // Modo demostración: la sesión es local y no caduca; nada sale del teléfono.
        if DemoMode.isActive {
            return Data("{\"access_token\":\"demo-token\",\"expiresAt\":\"2099-01-01T00:00:00Z\"}".utf8)
        }
        var req = try buildRequest("auth/session/refresh", method: "POST")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.httpBody = Data("{}".utf8)
        do {
            let (data, response) = try await session.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                throw ApiError.http(-1, "Respuesta inválida")
            }
            guard (200..<300).contains(http.statusCode) else {
                throw ApiError.http(http.statusCode, String(data: data, encoding: .utf8))
            }
            return data
        } catch let e as ApiError {
            throw e
        } catch {
            throw ApiError.transport(error)
        }
    }

    /// Modo demostración: contesta `DemoBackend` en memoria, ANTES de `NetworkMonitor`,
    /// de la caché sin conexión y de la cola de mutaciones. Nunca hay red, nunca hay
    /// 401 y nunca se devuelve `queued:true`.
    private func demoResponse(for req: URLRequest) async throws -> Data {
        let method = (req.httpMethod ?? "GET").uppercased()
        var query: [String: String] = [:]
        if let url = req.url,
           let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems {
            for item in items { query[item.name] = item.value ?? "" }
        }
        let path = relativePath(of: req)
        if let result = await DemoBackend.handle(method: method, path: path, query: query, body: req.httpBody) {
            guard (200..<300).contains(result.status) else {
                throw ApiError.http(result.status, String(data: result.data, encoding: .utf8))
            }
            return result.data
        }
        return Data("{}".utf8)
    }

    /// Una lectura cuya conexión se cortó a medio camino se pide otra vez, una sola: un parpadeo de la red dejaba la pantalla en
    /// «No se pudo cargar». Lo que escribe no se repite (pudo haber llegado). En Android lo hace OkHttp.
    private func leerConReintento(_ req: URLRequest, metodo: String) async throws -> (Data, URLResponse) {
        do {
            return try await session.data(for: req)
        } catch let error as URLError where metodo == "GET" && Self.seReintenta(error.code) && !Task.isCancelled {
            try await Task.sleep(nanoseconds: 400_000_000)
            return try await session.data(for: req)
        }
    }

    /// La conexión se cayó en el camino; sin señal o sin tiempo, repetir solo alargaría la espera.
    nonisolated static func seReintenta(_ codigo: URLError.Code) -> Bool {
        codigo == .networkConnectionLost || codigo == .cannotConnectToHost
    }

    private func performOnce(_ req: URLRequest) async throws -> Data {
        var req = req
        // Un dictado largo tarda más de 30 s en transcribirse e interpretarse (Android usa 60 s).
        if Self.esConsultaDeVoz(path: relativePath(of: req)) { req.timeoutInterval = 60 }
        // Timbrar, cancelar o preguntarle al SAT espera al proveedor: el servidor corta a los 45 s por llamada.
        if Self.esperaAlSat(path: relativePath(of: req), method: req.httpMethod ?? "GET") { req.timeoutInterval = 100 }
        if DemoMode.isActive {
            return try await demoResponse(for: req)
        }
        let method = (req.httpMethod ?? "GET").uppercased()
        let urlStr = req.url?.absoluteString ?? ""
        let authTag = OfflineApiCache.cuenta(sesion: SessionStore.shared.currentUser, autorizacion: req.value(forHTTPHeaderField: "Authorization"))
        let online = await NetworkMonitor.shared.isOnline
        let queueable = canQueueOffline(req)
        // La marca de «solo en línea» es nuestra: ya se usó para decidir lo de la cola y no sale al servidor.
        req.setValue(nil, forHTTPHeaderField: Self.cabeceraSoloEnLinea)

        if !online {
            if method == "GET", let hit = OfflineApiCache.shared.get(url: urlStr, authTag: authTag) {
                return hit
            }
            if queueable {
                enqueueOffline(req: req, urlStr: urlStr)
                return Self.queuedBody
            }
            // Acceso (`auth/*`, `portal/login`): no se encola. Se intenta la red de
            // todos modos; si de verdad no hay, sale `ApiError.transport` («Sin conexión»).
        }

        let pedidaEn = ProcessInfo.processInfo.systemUptime
        do {
            let (data, response) = try await leerConReintento(req, metodo: method)
            guard let http = response as? HTTPURLResponse else {
                throw ApiError.http(-1, "Respuesta inválida")
            }
            // Un 502 lo contesta el intermediario, no el servidor.
            if http.statusCode < 500 { await NetworkMonitor.shared.contesto(pedidaEn: pedidaEn) }
            guard (200..<300).contains(http.statusCode) else {
                let msg = String(data: data, encoding: .utf8)
                throw ApiError.http(http.statusCode, msg)
            }
            // La caja fuerte del cliente no se guarda en el teléfono (ni etiquetas ni usuarios).
            if method == "GET", !Self.esCajaFuerte(urlStr) {
                OfflineApiCache.shared.put(url: urlStr, authTag: authTag, data: data)
            }
            return data
        } catch let e as ApiError {
            throw e
        } catch {
            if method == "GET", let hit = OfflineApiCache.shared.get(url: urlStr, authTag: authTag) {
                // Salir de la pantalla cancela la lectura: eso no es falta de señal.
                if !Task.isCancelled, (error as? URLError)?.code != .cancelled {
                    await NetworkMonitor.shared.leyoGuardado(ahora: ProcessInfo.processInfo.systemUptime)
                }
                return hit
            }
            if queueable {
                enqueueOffline(req: req, urlStr: urlStr)
                return Self.queuedBody
            }
            throw ApiError.transport(error)
        }
    }

    private static var ultimoGuardado = Date.distantPast
    /// La pantalla que esperaba el dato del servidor recibió la respuesta de la cola hace un momento.
    static var acabaDeGuardarSinSenal: Bool { Date().timeIntervalSince(ultimoGuardado) < 5 }

    private func enqueueOffline(req: URLRequest, urlStr: String) {
        Self.ultimoGuardado = Date()
        // Última defensa: un cuerpo de acceso (contraseña) jamás se persiste.
        guard !Self.isNeverQueued(path: relativePath(of: req)) else { return }
        let rawBody = req.httpBody.flatMap { String(data: $0, encoding: .utf8) }
        let bodyStr: String?
        if let binario = req.httpBody, rawBody == nil {
            // Multipart con fotos (bytes que no son UTF-8): se guarda tal cual en
            // disco, como Android; antes se encolaba sin cuerpo y la foto se perdía.
            bodyStr = OfflineMediaStore.shared.guardarBinario(binario)
        } else {
            bodyStr = OfflineMediaStore.shared.externalizeDataUrls(rawBody)
        }
        let ct = req.value(forHTTPHeaderField: "Content-Type") ?? "application/json"
        OfflineMutationQueue.shared.enqueue(QueuedMutation(
            id: UUID().uuidString,
            method: req.httpMethod ?? "POST",
            url: urlStr,
            body: bodyStr,
            contentType: ct,
            // De quién es: el reenvío solo se hace con la sesión de la misma cuenta.
            ownerKey: DuenoDeCola.clave(SessionStore.shared.currentUser),
            // La clave con la que ya salió el primer intento (solo quien la manda; el resto, como siempre).
            idempotencyKey: Self.claveDeIdempotencia(req.value(forHTTPHeaderField: Self.cabeceraDeIdempotencia))
        ))
    }

    static func decodeOne<T: Decodable>(_ data: Data) throws -> T {
        try JSONDecoder().decode(T.self, from: data)
    }

    // MARK: List helpers

    /// Decodifica `[T]` desde una respuesta que puede venir como array plano
    /// o paginada (`{items|data|results|rows: [...]}`).
    static func decodeList<T: Decodable>(_ data: Data) throws -> [T] {
        // Intento 1: array directo.
        if let arr = try? JSONDecoder().decode([T].self, from: data) {
            return arr
        }
        // Intento 2: objeto paginado.
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return []
        }
        for key in ["items", "data", "results", "rows"] {
            if let list = obj[key] as? [[String: Any]] {
                let subData = try JSONSerialization.data(withJSONObject: list)
                return (try? JSONDecoder().decode([T].self, from: subData)) ?? []
            }
        }
        return []
    }

    /// Variante genérica para pantallas sin DTO específico.
    static func decodeMapList(_ data: Data) -> [[String: Any]] {
        if let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] {
            return arr
        }
        if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            for key in ["items", "data", "results", "rows"] {
                if let list = obj[key] as? [[String: Any]] { return list }
            }
        }
        return []
    }
}
