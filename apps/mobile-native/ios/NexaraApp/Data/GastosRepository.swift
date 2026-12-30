import Foundation

/// Gastos administrativos de Core — espejo de `apps/api/src/expenses/expenses.controller.ts`
/// y de `GastosApi.kt` / `GastosRepository.kt` de Android:
///
/// | Qué                  | Endpoint                        | Permiso              |
/// |----------------------|---------------------------------|----------------------|
/// | Lista                | `GET expenses`                  | `contabilidad.view`  |
/// | Registrar con ticket | `POST expenses` (multipart)     | `contabilidad.view`  |
/// | Autorizar / rechazar | `PATCH expenses/:id/approve`    | `contabilidad.manage`|
/// | Marcar pagado        | `PATCH expenses/:id/pagado`     | `contabilidad.manage`|
///
/// Registrar pide **el mismo permiso que ver**: quien captura el gasto es quien
/// lo pagó de su bolsa, y quien lo autoriza es otro. Por eso la pantalla enseña
/// «Registrar» a todos y las decisiones solo a quien administra contabilidad; el
/// 403 del API sigue siendo la única autoridad.
///
/// El servidor filtra solo: quien administra ve toda la empresa y el resto su
/// departamento (`findByDepartment`). La app pinta lo que llega.
///
/// **Todo importe se guarda como texto.** `montoSolicitado` es un `Decimal` de
/// Prisma y llega unas veces como número JSON y otras como cadena; se lee de las
/// dos formas y quien necesita la cifra llama a `GastosRules.centavos`.

// MARK: - DTOs

/// Quien capturó o a quien se le repone el gasto. El nombre puede faltar en filas viejas.
struct GastoPersona: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var puesto: String?

    init(id: Int? = nil, nombre: String? = nil, puesto: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.puesto = puesto
    }

    private enum CodingKeys: String, CodingKey { case id, nombre, puesto }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.enteroFlexible(.id)
        nombre = try? c.decode(String.self, forKey: .nombre)
        puesto = try? c.decode(String.self, forKey: .puesto)
    }
}

/// La OT a la que se cargó. Los administrativos cuelgan de `SYS-ADMIN-GASTOS`.
struct GastoActividad: Decodable, Hashable {
    var id: Int?
    var anNumber: String?
    var titulo: String?

    private enum CodingKeys: String, CodingKey { case id, anNumber, titulo }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.enteroFlexible(.id)
        anNumber = try? c.decode(String.self, forKey: .anNumber)
        titulo = try? c.decode(String.self, forKey: .titulo)
    }
}

/// Lo que se dice al marcar pagado un gasto: el día (`AAAA-MM-DD`), la clave de la forma y la referencia, si hay.
struct PagoDeGasto: Encodable, Equatable {
    let fechaPago: String
    let formaPago: String
    let referenciaPago: String?

    /// Lo mismo para el envío con archivo.
    var campos: [String: String] {
        var campos: [String: String] = ["fechaPago": fechaPago, "formaPago": formaPago]
        if let referenciaPago { campos["referenciaPago"] = referenciaPago }
        return campos
    }
}

/// Una fila de `GET expenses`: el modelo `Expense` de Prisma tal cual, con
/// `usuario`, `actividad` y `createdBy` incluidos.
///
/// Todo campo es opcional: un registro viejo al que le falte el concepto deja
/// la fila incompleta, nunca tumba la pantalla.
struct Gasto: Decodable, Identifiable, Hashable {
    /// El `id` del servidor. Anulable como en Android (`GastoDto.id: Long?`).
    var idServidor: Int?
    var concepto: String?
    var razonGasto: String?
    var categoria: String?
    /// `Decimal(10,2)` de Prisma, como texto (llegue como número o como cadena).
    var montoSolicitado: String?
    /// `Pendiente` · `Aprobado` · `Pagado` · `Rechazado`.
    var estatusPago: String?
    var fechaGasto: String?
    var fechaSolicitud: String?
    var esRecurrente: Bool?
    var isAdministrative: Bool?
    var ticketEvidenciaUrl: String?
    /// Folio de la póliza; el API lo escribe al autorizar o al pagar.
    var contabilidadRef: String?
    /// Cuándo, con qué y quién lo pagó. Lo pagado antes del 30-12-2026 no los trae.
    var fechaPago: String?
    var formaPago: String?
    var referenciaPago: String?
    var pagadoPor: GastoPersona?
    var usuarioId: Int?
    /// Quién lo CREÓ (`createdById`): solo esa persona lo corrige o lo cancela mientras está pendiente. Puede ser distinta
    /// de `usuarioId` (a quien se le repone). `nil` en filas viejas o con una API anterior.
    var createdById: Int?
    /// De quién es el gasto (a quien se le repone).
    var usuario: GastoPersona?
    /// Quién lo capturó, si no fue el mismo.
    var createdBy: GastoPersona?
    var actividad: GastoActividad?
    /// De la API (494e2a8d2): si quien mira lo puede autorizar y, si no, por qué. Manda sobre la regla local.
    var puedeAutorizar: Bool?
    var motivoNoAutorizar: String?
    /// Autorizado, rechazado o pagado (20-12-2026): si quien mira puede regresar la decisión. Sin el dato, no se enseña.
    var puedeRegresar: RegresarViatico?

    /// Clave estable de lista y de la hoja abierta.
    var id: String {
        if let idServidor { return "gasto-\(idServidor)" }
        return "gasto-sin-id-\(fechaSolicitud ?? "")-\(concepto ?? razonGasto ?? "")"
    }

    init(
        idServidor: Int? = nil,
        concepto: String? = nil,
        razonGasto: String? = nil,
        categoria: String? = nil,
        montoSolicitado: String? = nil,
        estatusPago: String? = nil,
        fechaGasto: String? = nil,
        fechaSolicitud: String? = nil,
        esRecurrente: Bool? = nil,
        ticketEvidenciaUrl: String? = nil,
        contabilidadRef: String? = nil,
        usuario: GastoPersona? = nil,
        createdBy: GastoPersona? = nil,
        createdById: Int? = nil,
        usuarioId: Int? = nil
    ) {
        self.idServidor = idServidor
        self.concepto = concepto
        self.razonGasto = razonGasto
        self.categoria = categoria
        self.montoSolicitado = montoSolicitado
        self.estatusPago = estatusPago
        self.fechaGasto = fechaGasto
        self.fechaSolicitud = fechaSolicitud
        self.esRecurrente = esRecurrente
        self.ticketEvidenciaUrl = ticketEvidenciaUrl
        self.contabilidadRef = contabilidadRef
        self.usuario = usuario
        self.createdBy = createdBy
        self.createdById = createdById
        self.usuarioId = usuarioId
    }

    private enum CodingKeys: String, CodingKey {
        case idServidor = "id"
        case concepto, razonGasto, categoria, montoSolicitado, estatusPago
        case fechaGasto, fechaSolicitud, esRecurrente, isAdministrative
        case ticketEvidenciaUrl, contabilidadRef, usuarioId, createdById, usuario, createdBy, actividad
        case puedeAutorizar, motivoNoAutorizar, puedeRegresar
        case fechaPago, formaPago, referenciaPago, pagadoPor
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        idServidor = c.enteroFlexible(.idServidor)
        concepto = try? c.decode(String.self, forKey: .concepto)
        razonGasto = try? c.decode(String.self, forKey: .razonGasto)
        categoria = try? c.decode(String.self, forKey: .categoria)
        montoSolicitado = c.textoONumero(.montoSolicitado)
        estatusPago = try? c.decode(String.self, forKey: .estatusPago)
        fechaGasto = try? c.decode(String.self, forKey: .fechaGasto)
        fechaSolicitud = try? c.decode(String.self, forKey: .fechaSolicitud)
        esRecurrente = try? c.decode(Bool.self, forKey: .esRecurrente)
        isAdministrative = try? c.decode(Bool.self, forKey: .isAdministrative)
        puedeAutorizar = try? c.decode(Bool.self, forKey: .puedeAutorizar)
        motivoNoAutorizar = try? c.decode(String.self, forKey: .motivoNoAutorizar)
        puedeRegresar = try? c.decode(RegresarViatico.self, forKey: .puedeRegresar)
        ticketEvidenciaUrl = try? c.decode(String.self, forKey: .ticketEvidenciaUrl)
        contabilidadRef = try? c.decode(String.self, forKey: .contabilidadRef)
        fechaPago = try? c.decode(String.self, forKey: .fechaPago)
        formaPago = try? c.decode(String.self, forKey: .formaPago)
        referenciaPago = try? c.decode(String.self, forKey: .referenciaPago)
        pagadoPor = try? c.decode(GastoPersona.self, forKey: .pagadoPor)
        usuarioId = c.enteroFlexible(.usuarioId)
        createdById = c.enteroFlexible(.createdById)
        usuario = try? c.decode(GastoPersona.self, forKey: .usuario)
        createdBy = try? c.decode(GastoPersona.self, forKey: .createdBy)
        actividad = try? c.decode(GastoActividad.self, forKey: .actividad)
    }
}

/// Lectura tolerante de números del API: un `Decimal` de Prisma llega como
/// número o como texto, y un id a veces como cadena.
fileprivate extension KeyedDecodingContainer {
    func textoONumero(_ key: Key) -> String? {
        if let texto = try? decode(String.self, forKey: key) { return texto }
        if let entero = try? decode(Int.self, forKey: key) { return String(entero) }
        if let doble = try? decode(Double.self, forKey: key), doble.isFinite { return String(doble) }
        return nil
    }

    func enteroFlexible(_ key: Key) -> Int? {
        if let entero = try? decode(Int.self, forKey: key) { return entero }
        if let texto = try? decode(String.self, forKey: key) {
            return Int(texto.trimmingCharacters(in: .whitespaces))
        }
        return nil
    }
}

// MARK: - Repositorio

/// Registrar gastos con el ticket, autorizarlos y marcarlos pagados.
///
/// Los importes entran y salen de la pantalla en **centavos enteros** y solo se
/// vuelven texto aquí, al armar la petición — igual que en Viáticos.
final class GastosRepository {
    static let shared = GastosRepository()
    private let api = ApiClient.shared
    private init() {}

    /// ¿Le enseñamos los botones de decidir?
    ///
    /// Es una pista para no ofrecer lo que casi seguro va a fallar, **no** la
    /// autoridad: manda `contabilidad.manage` del servidor, y su 403 se enseña
    /// tal cual. Misma lista que `GastosRepository.administraGastos()` de Android.
    static func administraGastos() -> Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        if user.isSuperAdmin { return true }
        return user.permissions.contains {
            $0 == "contabilidad.manage" || $0 == "console.admin" || $0 == "CONSOLE_ADMIN"
        }
    }

    /// El historial de un gasto es de la lista roja: el API solo se lo enseña a administradores de la consola
    /// (`esAdministradorConsola`). A los demás no se les ofrece un botón que contesta «no puedes».
    static func veHistorial() -> Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        return user.isSuperAdmin || user.permissions.contains { $0 == "console.admin" || $0 == "CONSOLE_ADMIN" }
    }

    /// `GET expenses` — sin `limit`, el controlador devuelve el arreglo completo.
    ///
    /// Con `limit` contestaría `{ data, meta }` y toparía en 100 filas
    /// (`PaginationQueryDto`). Aquí se pide entero y se filtra en el teléfono.
    func lista() async throws -> [Gasto] {
        let data = try await api.get("expenses")
        do {
            return try JSONDecoder().decode([Gasto].self, from: data)
        } catch {
            // Por si algún día el API pagina sin que se lo pidan.
            let paginada = (try? (ApiClient.decodeList(data) as [Gasto])) ?? []
            if !paginada.isEmpty { return paginada }
            throw ApiError.decoding(error)
        }
    }

    /// `POST expenses` (multipart) — alta con la foto del ticket.
    ///
    /// El servidor exige comprobante («Debes adjuntar el comprobante del gasto»).
    /// `fecha` viaja como `YYYY-MM-DD` y el servidor la lee a mediodía, así que el
    /// día que se captura es el día que se guarda.
    ///
    /// Devuelve `true` si se quedó en la cola sin conexión: un alta sí se puede
    /// encolar (es del propio interesado y no mueve dinero por sí sola).
    func registrar(
        concepto: String,
        centavos: Int,
        categoria: String,
        esRecurrente: Bool,
        fecha: String,
        ticket: CapturedGeoPhoto
    ) async throws -> Bool {
        let campos: [String: String] = [
            "concepto": concepto.trimmingCharacters(in: .whitespacesAndNewlines),
            // `Number(body.monto)`: una coma de millares lo volvería `NaN`.
            "monto": Dinero.textoApi(centavos),
            "categoria": categoria.trimmingCharacters(in: .whitespacesAndNewlines),
            "esRecurrente": esRecurrente ? "true" : "false",
            "fecha": fecha,
        ]
        let data = try await api.uploadMultipartFiles(
            "expenses",
            fields: campos,
            files: [(field: "ticketEvidencia", data: ticket.jpeg, fileName: "ticket-gasto.jpg", mimeType: "image/jpeg")]
        )
        return CoreRepository.isQueuedOffline(data)
    }

    /// `PATCH expenses/:id/approve` — autoriza o rechaza; solo sobre pendientes.
    ///
    /// Devuelve `true` si se quedó en la cola: a diferencia de los viáticos, esta
    /// ruta **sí** se encola sin conexión (igual que en Android), y la pantalla lo
    /// dice con esas palabras en vez de dar por hecho un dinero que nadie autorizó.
    func resolver(id: Int, aprobar: Bool, nota: String?) async throws -> Bool {
        struct Body: Encodable {
            let action: String
            let note: String?
        }
        let limpia = nota?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = Body(
            action: aprobar ? "approve" : "reject",
            note: (limpia?.isEmpty ?? true) ? nil : limpia
        )
        let data = try await api.patchJSON("expenses/\(id)/approve", body: body)
        return CoreRepository.isQueuedOffline(data)
    }

    /// `PATCH expenses/:id/pagado` — marca el pago y levanta la póliza contable.
    /// En el cuerpo, cuándo y con qué se pagó. Mismo aviso de cola que `resolver`.
    ///
    /// Con `comprobante` (20-12-2026: el PDF o la imagen de la transferencia, opcional) va como multipart en el campo
    /// `comprobante`, con su tipo real; sin él, igual que siempre.
    func marcarPagado(id: Int, pago: PagoDeGasto, comprobante: ComprobanteAdjunto? = nil) async throws -> Bool {
        guard let comprobante else {
            let data = try await api.patchJSON("expenses/\(id)/pagado", body: pago)
            return CoreRepository.isQueuedOffline(data)
        }
        let data = try await api.uploadMultipartFiles(
            "expenses/\(id)/pagado",
            method: "PATCH",
            fields: pago.campos,
            files: [comprobante.parte(campo: "comprobante")]
        )
        return CoreRepository.isQueuedOffline(data)
    }

    /// `POST expenses/:id/revertir` (20-12-2026) — contabilidad o dirección regresan la decisión; lo pagado, solo el
    /// dueño. Motivo de al menos 10 letras. Solo con señal: el servidor puede negarlo.
    func revertir(id: Int, motivo: String) async throws {
        struct Body: Encodable { let motivo: String }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "expenses/\(id)/revertir",
            body: Body(motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `DELETE expenses/:id` — contabilidad quita uno mal capturado y sin pagar (lo pagado ya tiene póliza). Solo con señal.
    func borrar(id: Int) async throws {
        try await CoreRepository.requireOnline()
        let data = try await api.deleteData("expenses/\(id)")
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST expenses/:id/cancelar` (tanda 2, 20-12-2026) — quien CREÓ el gasto lo retira mientras siga pendiente y sin
    /// tocar. El servidor hace un borrado lógico (estado «Cancelado», queda en el historial) y contesta 403 si no es suyo
    /// y 400 si ya lo revisaron. Solo con señal: encolado, llegaría cuando contabilidad ya pudo aprobarlo.
    func cancelar(id: Int, motivo: String?) async throws {
        struct Body: Encodable { let motivo: String? }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "expenses/\(id)/cancelar",
            body: Body(motivo: SolicitudPropiaRules.motivoLimpio(motivo))
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `PATCH expenses/:id` — quien creó el gasto corrige concepto, importe, categoría, fecha, si se repite y, si da una foto
    /// nueva, el comprobante, mientras siga pendiente y sin tocar. Sin foto va como JSON; con foto, como multipart.
    /// `fecha` (`YYYY-MM-DD`) solo viaja si cambió. Nunca se encola: el servidor decide si todavía se puede.
    func editar(
        id: Int,
        concepto: String,
        centavos: Int,
        categoria: String,
        esRecurrente: Bool,
        fecha: String?,
        ticket: CapturedGeoPhoto?
    ) async throws {
        try await CoreRepository.requireOnline()
        let conceptoLimpio = concepto.trimmingCharacters(in: .whitespacesAndNewlines)
        let categoriaLimpia = categoria.trimmingCharacters(in: .whitespacesAndNewlines)
        let data: Data
        if let ticket {
            var campos: [String: String] = [
                "concepto": conceptoLimpio,
                "monto": Dinero.textoApi(centavos),
                "categoria": categoriaLimpia,
                "esRecurrente": esRecurrente ? "true" : "false",
            ]
            if let fecha, !fecha.isEmpty { campos["fecha"] = fecha }
            data = try await api.uploadMultipartFiles(
                "expenses/\(id)",
                method: "PATCH",
                fields: campos,
                files: [(field: "ticketEvidencia", data: ticket.jpeg, fileName: "ticket-gasto.jpg", mimeType: "image/jpeg")]
            )
        } else {
            struct Body: Encodable {
                let concepto: String
                let monto: Double
                let categoria: String
                let esRecurrente: Bool
                let fecha: String?
            }
            data = try await api.patchJSON(
                "expenses/\(id)",
                body: Body(
                    concepto: conceptoLimpio,
                    monto: Dinero.aApi(centavos),
                    categoria: categoriaLimpia,
                    esRecurrente: esRecurrente,
                    fecha: (fecha?.isEmpty ?? true) ? nil : fecha
                )
            )
        }
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// El reporte de gastos en PDF, tal cual sale en la web. Pide `contabilidad.view`.
    func reporte(desde: String, hasta: String) async throws -> Data {
        try await api.getBinary("expenses/report.pdf", query: ["from": desde, "to": hasta])
    }
}
