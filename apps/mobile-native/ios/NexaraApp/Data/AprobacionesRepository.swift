import Foundation

/// Aprobaciones (workflow) en el teléfono — espejo de
/// `apps/api/src/workflow/workflow.controller.ts` y de `AprobacionesApi.kt` /
/// `AprobacionesRepository.kt` de Android:
///
/// | Pantalla | Endpoint                               |
/// |----------|----------------------------------------|
/// | Bandeja  | `GET workflow/my-pending`              |
/// | Decidir  | `POST workflow/approvals/{id}/decide`  |
/// | Lo que me toca decidir | `GET me/decisiones` y la ruta de cada módulo (`DecisionesRules.ruta`) |
///
/// **Permisos.** Los dos piden `workflow.view`, `workflow.manage` o
/// `console.admin`. `decide` además comprueba que quien aprueba sea el aprobador
/// de **ese** paso; un 403 es una respuesta legítima y se enseña tal cual.
///
/// **No es idempotente.** `decide` exige que la aprobación siga `PENDING`; si
/// no, 400 «Esta aprobación ya fue decidida» (dos directores con el mismo rol
/// ven la misma fila). Por eso la pantalla no borra nada hasta que el servidor
/// confirma, y por eso **no hay cola sin conexión**: una decisión que sale tarde
/// puede llegar cuando otro ya decidió.
///
/// **Delegación («cuando no esté»), API v2 §1.4.** Cada fila de `my-pending` puede traer `delegadoDe`
/// (`{ id, nombre, delegacionId, hasta }`, `null` si la aprobación te toca por ti mismo) y la respuesta de
/// `decide` agrega `enNombreDe` (`{ id, nombre }`) cuando decidió un delegado; en `instance.approvals[]`, cada
/// decisión por delegación trae el mismo `enNombreDe`. Apps viejas ignoran los campos nuevos y aquí todos son
/// opcionales: un servidor anterior sigue funcionando. Los errores nuevos de `decide` (403 «No puedes aprobar lo
/// que tú mismo solicitaste.», «La delegación ya no está vigente.»…; 400 «Esta aprobación ya fue decidida») llegan
/// con su `message` en español y se enseñan TAL CUAL (`toUserMessage`).
///
/// Reglas de los DTO: todo anulable con valor por omisión, y todo importe como
/// texto (un `Decimal` de Prisma llega como número o como cadena).

// MARK: - DTOs

/// Persona del flujo. El servidor usa `nombre`, no `name`.
struct WfPersona: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var role: WfRol?
    /// Foto de la persona (`avatarUrl`); `nil` si no tiene o con una API anterior.
    var avatarUrl: String? = nil

    init(id: Int? = nil, nombre: String? = nil, role: WfRol? = nil, avatarUrl: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.role = role
        self.avatarUrl = avatarUrl
    }

    private enum CodingKeys: String, CodingKey { case id, nombre, role, avatarUrl }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id)
        nombre = try? c.decode(String.self, forKey: .nombre)
        role = try? c.decode(WfRol.self, forKey: .role)
        avatarUrl = try? c.decode(String.self, forKey: .avatarUrl)
    }
}

struct WfRol: Decodable, Hashable {
    var nombre: String?

    init(nombre: String? = nil) { self.nombre = nombre }

    private enum CodingKeys: String, CodingKey { case nombre }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        nombre = try? c.decode(String.self, forKey: .nombre)
    }
}

/// Un paso de la definición del flujo. El aprobador es **o** un usuario
/// (`approverUser`) **o** un rol (`approverRole`), nunca los dos.
struct WfPaso: Decodable, Hashable {
    var id: Int?
    var stepNumber: Int?
    var name: String?
    var description: String?
    var approverRoleId: Int?
    var approverUserId: Int?
    var approverRole: WfRol?
    var approverUser: WfPersona?

    init(
        id: Int? = nil,
        stepNumber: Int? = nil,
        name: String? = nil,
        approverRole: WfRol? = nil,
        approverUser: WfPersona? = nil
    ) {
        self.id = id
        self.stepNumber = stepNumber
        self.name = name
        self.approverRole = approverRole
        self.approverUser = approverUser
    }

    private enum CodingKeys: String, CodingKey {
        case id, stepNumber, name, description, approverRoleId, approverUserId, approverRole, approverUser
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id)
        stepNumber = c.wfEntero(.stepNumber)
        name = try? c.decode(String.self, forKey: .name)
        description = try? c.decode(String.self, forKey: .description)
        approverRoleId = c.wfEntero(.approverRoleId)
        approverUserId = c.wfEntero(.approverUserId)
        approverRole = try? c.decode(WfRol.self, forKey: .approverRole)
        approverUser = try? c.decode(WfPersona.self, forKey: .approverUser)
    }
}

/// La definición del flujo, con su cadena de pasos ya ordenada por el servidor.
struct WfDefinicion: Decodable, Hashable {
    var name: String?
    var entityType: String?
    var steps: [WfPaso]?

    private enum CodingKeys: String, CodingKey { case name, entityType, steps }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try? c.decode(String.self, forKey: .name)
        entityType = try? c.decode(String.self, forKey: .entityType)
        steps = try? c.decode([WfPaso].self, forKey: .steps)
    }
}

/// A quién cubres: `delegadoDe` de una fila de `GET workflow/my-pending` (API v2 §1.4). Presente solo cuando la
/// aprobación le tocaba a otra persona (el delegador) y a ti te llega porque te delegó sus aprobaciones; `null` o
/// ausente cuando te toca por ti mismo. Todo opcional: un campo raro no tumba la fila.
struct WfDelegadoDe: Decodable, Hashable {
    /// Quién delegó (el delegador).
    var id: Int?
    var nombre: String?
    var delegacionId: Int?
    /// Último día de la delegación, `AAAA-MM-DD` en hora de México.
    var hasta: String?

    init(id: Int? = nil, nombre: String? = nil, delegacionId: Int? = nil, hasta: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.delegacionId = delegacionId
        self.hasta = hasta
    }

    private enum CodingKeys: String, CodingKey { case id, nombre, delegacionId, hasta }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id)
        nombre = try? c.decode(String.self, forKey: .nombre)
        delegacionId = c.wfEntero(.delegacionId)
        hasta = try? c.decode(String.self, forKey: .hasta)
    }
}

/// Una aprobación ya registrada en la instancia: sirve para dibujar la cadena.
struct WfAprobacion: Decodable, Hashable {
    var id: Int = 0
    var stepId: Int?
    var status: String?
    var comments: String?
    var decidedAt: String?
    var createdAt: String?
    var decidedBy: WfPersona?
    /// Solo si la decidió un delegado: la persona en cuyo nombre aprobó («Aprobó Sofía en nombre de Luis»).
    var enNombreDe: WfPersona?

    private enum CodingKeys: String, CodingKey {
        case id, stepId, status, comments, decidedAt, createdAt, decidedBy, enNombreDe
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id) ?? 0
        stepId = c.wfEntero(.stepId)
        status = try? c.decode(String.self, forKey: .status)
        comments = try? c.decode(String.self, forKey: .comments)
        decidedAt = try? c.decode(String.self, forKey: .decidedAt)
        createdAt = try? c.decode(String.self, forKey: .createdAt)
        decidedBy = try? c.decode(WfPersona.self, forKey: .decidedBy)
        enNombreDe = try? c.decode(WfPersona.self, forKey: .enNombreDe)
    }
}

/// La solicitud concreta sobre una entidad (el gasto #482, la cotización #77).
///
/// `amount` y `total` no los manda hoy `my-pending` (el `WorkflowInstance` no
/// guarda importe); se declaran por si el backend los incluye, como en Android.
struct WfInstancia: Decodable, Hashable {
    var id: Int = 0
    var entityId: Int?
    var entityType: String?
    var currentStep: Int?
    var isComplete: Bool = false
    var isCancelled: Bool = false
    var startedAt: String?
    var completedAt: String?
    var workflow: WfDefinicion?
    var startedBy: WfPersona?
    var approvals: [WfAprobacion]?
    var amount: String?
    var total: String?

    private enum CodingKeys: String, CodingKey {
        case id, entityId, entityType, currentStep, isComplete, isCancelled, startedAt, completedAt
        case workflow, startedBy, approvals, amount, total
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id) ?? 0
        entityId = c.wfEntero(.entityId)
        entityType = try? c.decode(String.self, forKey: .entityType)
        currentStep = c.wfEntero(.currentStep)
        isComplete = (try? c.decode(Bool.self, forKey: .isComplete)) ?? false
        isCancelled = (try? c.decode(Bool.self, forKey: .isCancelled)) ?? false
        startedAt = try? c.decode(String.self, forKey: .startedAt)
        completedAt = try? c.decode(String.self, forKey: .completedAt)
        workflow = try? c.decode(WfDefinicion.self, forKey: .workflow)
        startedBy = try? c.decode(WfPersona.self, forKey: .startedBy)
        approvals = try? c.decode([WfAprobacion].self, forKey: .approvals)
        amount = c.wfTexto(.amount)
        total = c.wfTexto(.total)
    }
}

/// De qué es y de cuánto (`resumen` de `listMyPending`, armado por
/// `apps/api/src/workflow/entity-summary.ts`). Ausente en API antiguos y en
/// tipos sin resumen (vacaciones, contratación…).
struct WfResumen: Decodable, Hashable {
    var titulo: String?
    var detalle: String?
    /// Importe en la moneda de la entidad; `nil` si el tipo no lo tiene.
    var monto: String?
    var moneda: String?

    private enum CodingKeys: String, CodingKey { case titulo, detalle, monto, moneda }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        titulo = try? c.decode(String.self, forKey: .titulo)
        detalle = try? c.decode(String.self, forKey: .detalle)
        monto = c.wfTexto(.monto)
        moneda = try? c.decode(String.self, forKey: .moneda)
    }
}

/// Una fila de `GET workflow/my-pending`: tu paso pendiente y su instancia.
struct AprobacionPendiente: Decodable, Hashable {
    var id: Int = 0
    var stepId: Int?
    var status: String?
    var comments: String?
    var createdAt: String?
    var step: WfPaso?
    var instance: WfInstancia?
    var resumen: WfResumen?
    /// A quién cubres con esta aprobación (delegación); `nil` si te toca por ti mismo o el servidor es anterior.
    var delegadoDe: WfDelegadoDe?

    private enum CodingKeys: String, CodingKey {
        case id, stepId, status, comments, createdAt, step, instance, resumen, delegadoDe
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.wfEntero(.id) ?? 0
        stepId = c.wfEntero(.stepId)
        status = try? c.decode(String.self, forKey: .status)
        comments = try? c.decode(String.self, forKey: .comments)
        createdAt = try? c.decode(String.self, forKey: .createdAt)
        step = try? c.decode(WfPaso.self, forKey: .step)
        instance = try? c.decode(WfInstancia.self, forKey: .instance)
        resumen = try? c.decode(WfResumen.self, forKey: .resumen)
        // `null` y ausente caen igual: sin delegación.
        delegadoDe = try? c.decode(WfDelegadoDe.self, forKey: .delegadoDe)
    }
}

/// Respuesta del `decide`. Tres formas que no significan lo mismo:
///  · rechazo               → `{ decided, complete: true, cancelled: true }`
///  · aprobado, quedan pasos → `{ decided, complete: false, nextStep: N }`
///  · aprobado y cerrado     → `{ decided, complete: true }`
/// Si decidió un delegado, cualquiera de las tres agrega `enNombreDe: { id, nombre }` (la persona a la que cubre).
struct DecisionRespuesta: Decodable, Hashable {
    var decided: Bool = false
    var complete: Bool = false
    var cancelled: Bool = false
    var nextStep: Int?
    /// Solo si decidió un delegado («Aprobada en nombre de Luis»); `nil` si decidió quien tenía el paso.
    var enNombreDe: WfPersona?

    init(
        decided: Bool = false,
        complete: Bool = false,
        cancelled: Bool = false,
        nextStep: Int? = nil,
        enNombreDe: WfPersona? = nil
    ) {
        self.decided = decided
        self.complete = complete
        self.cancelled = cancelled
        self.nextStep = nextStep
        self.enNombreDe = enNombreDe
    }

    private enum CodingKeys: String, CodingKey { case decided, complete, cancelled, nextStep, enNombreDe }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        decided = (try? c.decode(Bool.self, forKey: .decided)) ?? false
        complete = (try? c.decode(Bool.self, forKey: .complete)) ?? false
        cancelled = (try? c.decode(Bool.self, forKey: .cancelled)) ?? false
        nextStep = c.wfEntero(.nextStep)
        enNombreDe = try? c.decode(WfPersona.self, forKey: .enNombreDe)
    }
}

// MARK: - Lo que me toca decidir (`GET me/decisiones`)

/// Los grupos que junta `apps/api/src/me/decisiones.service.ts` (desde el 21-12-2026, todo lo que se aprueba). Un grupo con
/// otra clave (de una API más nueva) entra como `otra` si dice con qué ruta se decide; si no, se ignora.
enum ClaveDecision: String, Hashable, CaseIterable {
    case gastos, vehiculos, herramientas, cotizaciones
    case viaticos, multas, firmas, rhSolicitudes, bajas, solicitudes, renovaciones, requisiciones, motivos
    case evidencias, cargos, incidencias, materiales
    /// Un tipo que esta versión no conoce.
    case otra

    /// El título si el servidor no lo manda.
    var tituloPorOmision: String {
        switch self {
        case .gastos: return "Gastos por aprobar"
        case .vehiculos: return "Préstamos de vehículo"
        case .herramientas: return "Herramienta por aprobar"
        case .materiales: return "Material por aprobar"
        case .cotizaciones: return "Cotizaciones por revisar"
        case .viaticos: return "Viáticos por aprobar"
        case .multas: return "Multas por aprobar"
        case .firmas: return "Firmas pendientes"
        case .rhSolicitudes: return "Permisos y cambios"
        case .bajas: return "Bajas por aprobar"
        case .solicitudes: return "Peticiones de tus compañeros"
        case .renovaciones: return "Renovaciones de herramienta"
        case .requisiciones: return "Requisiciones por aprobar"
        case .motivos: return "Motivos de asistencia"
        case .evidencias: return "Evidencias por revisar"
        case .cargos: return "Cargos por pérdida"
        case .incidencias: return "Incidencias por decidir"
        case .otra: return "Por decidir"
        }
    }
}

/// Un valor del cuerpo de una decisión, tal como lo pide la API: `"approve"`, `true`…
enum ValorDecision: Codable, Hashable, ExpressibleByStringLiteral, ExpressibleByBooleanLiteral {
    case texto(String)
    case booleano(Bool)
    case numero(Double)

    init(stringLiteral value: String) { self = .texto(value) }
    init(booleanLiteral value: Bool) { self = .booleano(value) }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let b = try? c.decode(Bool.self) {
            self = .booleano(b)
        } else if let n = try? c.decode(Double.self) {
            self = .numero(n)
        } else {
            self = .texto(try c.decode(String.self))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .texto(let t): try c.encode(t)
        case .booleano(let b): try c.encode(b)
        case .numero(let n): try c.encode(n)
        }
    }

    /// El valor suelto, para `JSONSerialization`.
    var valor: Any {
        switch self {
        case .texto(let t): return t
        case .booleano(let b): return b
        case .numero(let n): return n
        }
    }
}

/// Con qué ruta se aprueba o se rechaza. `ruta` es relativa a la API y lleva `{id}`; el motivo va en `campoMotivo`.
struct RutaDeGrupo: Decodable, Hashable {
    var metodo: String
    var ruta: String
    var cuerpo: [String: ValorDecision] = [:]
    var campoMotivo: String?

    init(metodo: String, ruta: String, cuerpo: [String: ValorDecision] = [:], campoMotivo: String? = nil) {
        self.metodo = metodo
        self.ruta = ruta
        self.cuerpo = cuerpo
        self.campoMotivo = campoMotivo
    }

    private enum CodingKeys: String, CodingKey { case metodo, ruta, cuerpo, campoMotivo }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        metodo = try c.decode(String.self, forKey: .metodo)
        ruta = try c.decode(String.self, forKey: .ruta)
        cuerpo = try c.decodeIfPresent([String: ValorDecision].self, forKey: .cuerpo) ?? [:]
        campoMotivo = try c.decodeIfPresent(String.self, forKey: .campoMotivo)
    }
}

struct ComoSeDecide: Decodable, Hashable {
    var aprobar: RutaDeGrupo
    var rechazar: RutaDeGrupo
}

/// Uno de los elementos de un grupo: lo necesario para decidir de un toque. Todo tolerante: un campo raro no tumba la fila,
/// salvo el `id` (sin él no hay a qué ruta decidir). `aprobable` ausente cuenta como «no se aprueba aquí».
struct ElementoDecision: Decodable, Hashable, Identifiable {
    /// Un dato con su nombre («Cuándo», «Motivo»).
    struct Dato: Decodable, Hashable {
        var nombre: String
        var valor: String
    }

    var id: Int = 0
    var titulo: String = ""
    var detalle: String = ""
    /// Quién lo pidió.
    var persona: String?
    /// Importe en centavos de pesos (el API manda un número); `nil` si el elemento no trae dinero.
    var montoCentavos: Int?
    var fecha: String?
    var href: String = ""
    /// Se puede decidir aquí mismo. Si no, `motivoNo` dice por qué.
    var aprobable: Bool = false
    var motivoNo: String?
    /// Lo que pasa al aprobar, cuando hay que confirmarlo antes (una baja cierra la cuenta).
    var confirmar: String?
    /// La foto del ticket de un gasto: se mira antes de aprobar.
    var comprobante: String?
    /// Lo que cambia la decisión («Ocupado: lo tiene Ana»): va aparte y en ámbar, ya fuera de `detalle`.
    var alerta: String?
    /// El detalle con el nombre de cada dato; vacío con una API anterior.
    var datos: [Dato] = []

    init(
        id: Int = 0,
        titulo: String = "",
        detalle: String = "",
        persona: String? = nil,
        montoCentavos: Int? = nil,
        fecha: String? = nil,
        href: String = "",
        aprobable: Bool = false,
        motivoNo: String? = nil,
        confirmar: String? = nil,
        comprobante: String? = nil,
        alerta: String? = nil,
        datos: [Dato] = []
    ) {
        self.id = id
        self.datos = datos
        self.titulo = titulo
        self.detalle = detalle
        self.persona = persona
        self.montoCentavos = montoCentavos
        self.fecha = fecha
        self.href = href
        self.aprobable = aprobable
        self.motivoNo = motivoNo
        self.confirmar = confirmar
        self.comprobante = comprobante
        self.alerta = alerta
    }

    /// El detalle sin la alerta que ya se enseña aparte: la API la manda en los dos para las versiones que no la leen.
    static func sinAlerta(_ detalle: String, _ alerta: String?) -> String {
        guard let alerta, !alerta.isEmpty else { return detalle }
        if detalle == alerta { return "" }
        if detalle.hasPrefix(alerta + " · ") { return String(detalle.dropFirst(alerta.count + 3)) }
        guard let r = detalle.range(of: " · " + alerta) else { return detalle }
        return detalle.replacingCharacters(in: r, with: "")
    }

    private enum CodingKeys: String, CodingKey {
        case id, titulo, detalle, persona, monto, fecha, href, aprobable, motivoNo, confirmar, comprobante, alerta, datos
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guard let id = c.wfEntero(.id) else {
            throw DecodingError.dataCorruptedError(forKey: .id, in: c, debugDescription: "El elemento no trae id")
        }
        self.id = id
        datos = ((try? c.decode([Dato].self, forKey: .datos)) ?? []).filter { !$0.nombre.isEmpty && !$0.valor.isEmpty }
        titulo = (try? c.decode(String.self, forKey: .titulo)) ?? ""
        let aviso = (try? c.decode(String.self, forKey: .alerta)).flatMap { $0.isEmpty ? nil : $0 }
        alerta = aviso
        detalle = Self.sinAlerta((try? c.decode(String.self, forKey: .detalle)) ?? "", aviso)
        persona = try? c.decode(String.self, forKey: .persona)
        montoCentavos = DineroApi.centavos(c.wfTexto(.monto))
        fecha = try? c.decode(String.self, forKey: .fecha)
        href = (try? c.decode(String.self, forKey: .href)) ?? ""
        aprobable = (try? c.decode(Bool.self, forKey: .aprobable)) ?? false
        motivoNo = try? c.decode(String.self, forKey: .motivoNo)
        confirmar = try? c.decode(String.self, forKey: .confirmar)
        comprobante = (try? c.decode(String.self, forKey: .comprobante)).flatMap { $0.isEmpty ? nil : $0 }
    }
}

/// Un grupo de «Lo que me toca decidir»: gastos, viáticos, permisos, préstamos de vehículo…
/// `cantidad` puede ser mayor que `elementos.count`: el API manda como máximo 20 por grupo.
struct GrupoDecision: Decodable, Hashable, Identifiable {
    var clave: ClaveDecision
    var titulo: String
    var cantidad: Int
    /// Suma en centavos (solo la traen los que son dinero).
    var importeCentavos: Int?
    var href: String
    var elementos: [ElementoDecision]
    /// La clave tal como la mandó la API: distingue entre sí los tipos que esta versión no conoce.
    var claveApi: String
    /// El verbo del botón que aprueba («Autorizar», «Aceptar»), si la API lo dijo.
    var accion: String?
    /// Con qué ruta se decide, si la API lo dijo; si no, la de siempre de su módulo.
    var decision: ComoSeDecide?

    var id: String { claveApi }

    init(
        clave: ClaveDecision,
        titulo: String? = nil,
        cantidad: Int? = nil,
        importeCentavos: Int? = nil,
        href: String = "",
        elementos: [ElementoDecision] = [],
        claveApi: String? = nil,
        accion: String? = nil,
        decision: ComoSeDecide? = nil
    ) {
        self.clave = clave
        self.claveApi = claveApi ?? clave.rawValue
        self.accion = accion
        self.decision = decision
        self.titulo = titulo ?? clave.tituloPorOmision
        self.cantidad = cantidad ?? elementos.count
        self.importeCentavos = importeCentavos
        self.href = href
        self.elementos = elementos
    }

    private enum CodingKeys: String, CodingKey { case clave, titulo, cantidad, importe, href, elementos, accion, decision }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let decision = (try? c.decode(ComoSeDecide.self, forKey: .decision)).flatMap { DecisionesRules.sirve($0) ? $0 : nil }
        guard let texto = try? c.decode(String.self, forKey: .clave), !texto.isEmpty else {
            throw DecodingError.dataCorruptedError(forKey: .clave, in: c, debugDescription: "Grupo de decisión sin clave")
        }
        let conocida = ClaveDecision(rawValue: texto) ?? .otra
        // Un tipo que esta versión no conoce solo se puede enseñar si la API dice cómo se decide.
        guard conocida != .otra || decision != nil else {
            throw DecodingError.dataCorruptedError(forKey: .clave, in: c, debugDescription: "Grupo de decisión desconocido")
        }
        clave = conocida
        claveApi = texto
        self.decision = decision
        accion = (try? c.decode(String.self, forKey: .accion)).flatMap { $0.isEmpty ? nil : $0 }
        let crudos = (try? c.decode([DecisionTolerante<ElementoDecision>].self, forKey: .elementos)) ?? []
        elementos = crudos.compactMap(\.valor)
        let titulo = (try? c.decode(String.self, forKey: .titulo))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        // La API dice «por autorizar»; en la app hay un solo verbo.
        self.titulo = titulo.isEmpty ? conocida.tituloPorOmision : AprobacionesRules.nombreLegible(titulo)
        cantidad = c.wfEntero(.cantidad) ?? elementos.count
        importeCentavos = DineroApi.centavos(c.wfTexto(.importe))
        href = (try? c.decode(String.self, forKey: .href)) ?? ""
    }
}

/// `GET me/decisiones` → `{ grupos, total, cubre }`. Los grupos o elementos que no se entienden se descartan uno por uno.
struct DecisionesRespuesta: Decodable, Hashable {
    var grupos: [GrupoDecision] = []
    var total: Int = 0
    /// Lo que esta API ya junta aquí, aunque hoy venga vacío: quien lo lee también de su módulo no lo cuenta otra vez.
    var cubre: [String] = []

    init(grupos: [GrupoDecision] = [], total: Int? = nil, cubre: [String] = []) {
        self.grupos = grupos
        self.cubre = cubre
        self.total = total ?? grupos.reduce(0) { $0 + $1.cantidad }
    }

    private enum CodingKeys: String, CodingKey { case grupos, total, cubre }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let crudos = (try? c.decode([DecisionTolerante<GrupoDecision>].self, forKey: .grupos)) ?? []
        // Un grupo sin nada que decidir no se pinta.
        grupos = crudos.compactMap(\.valor).filter { $0.cantidad > 0 && !$0.elementos.isEmpty }
        total = c.wfEntero(.total) ?? grupos.reduce(0) { $0 + $1.cantidad }
        cubre = (try? c.decode([String].self, forKey: .cubre)) ?? []
    }
}

/// Decodifica un elemento de una lista sin tumbar la lista entera si ese elemento no se entiende.
private struct DecisionTolerante<T: Decodable>: Decodable {
    let valor: T?

    init(from decoder: Decoder) throws {
        valor = try? T(from: decoder)
    }
}

fileprivate extension KeyedDecodingContainer {
    /// Importe como texto, llegue como número JSON o como cadena.
    func wfTexto(_ key: Key) -> String? {
        if let texto = try? decode(String.self, forKey: key) { return texto }
        if let entero = try? decode(Int.self, forKey: key) { return String(entero) }
        if let doble = try? decode(Double.self, forKey: key), doble.isFinite { return String(doble) }
        return nil
    }

    func wfEntero(_ key: Key) -> Int? {
        if let entero = try? decode(Int.self, forKey: key) { return entero }
        if let texto = try? decode(String.self, forKey: key) {
            return Int(texto.trimmingCharacters(in: .whitespaces))
        }
        return nil
    }
}

// MARK: - Repositorio

/// Aprobaciones de Core: cargar la bandeja y decidir. Lo demás del flujo
/// —definir pasos, elegir aprobadores— sigue en la computadora.
final class AprobacionesRepository {
    static let shared = AprobacionesRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Los dos únicos valores que acepta el controlador.
    private static let decisionAprobar = "APPROVED"
    private static let decisionRechazar = "REJECTED"

    /// Lo que espera tu aprobación (la tuya y, si te delegaron, la de quien cubres), con la cadena completa de cada
    /// solicitud.
    func pendientes() async throws -> [AprobacionPendiente] {
        let data = try await api.get("workflow/my-pending")
        do {
            return try JSONDecoder().decode([AprobacionPendiente].self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Aprobar o rechazar un paso.
    ///
    /// Exige señal: sin conexión falla a la vista (`requireOnline`) en vez de
    /// quedar en la cola dando por aprobado algo que el servidor todavía puede
    /// rechazar. El motivo solo viaja si trae algo. Los 400/403 del servidor suben como `ApiError.http` con su
    /// `message` en español; quien llama lo enseña con `toUserMessage`, sin reescribirlo.
    func decidir(aprobacionId: Int, aprobar: Bool, motivo: String?) async throws -> DecisionRespuesta {
        struct Body: Encodable {
            let decision: String
            let comments: String?
        }
        try await CoreRepository.requireOnline()
        let limpio = motivo?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = Body(
            decision: aprobar ? Self.decisionAprobar : Self.decisionRechazar,
            comments: (limpio?.isEmpty ?? true) ? nil : limpio
        )
        let data = try await api.postJSON("workflow/approvals/\(aprobacionId)/decide", body: body)
        if CoreRepository.isQueuedOffline(data) {
            throw CoreError.message("Sin conexión: la decisión no se registró, inténtalo cuando regrese la señal.")
        }
        do {
            return try JSONDecoder().decode(DecisionRespuesta.self, from: data)
        } catch {
            // El servidor confirmó con 2xx aunque el cuerpo no se entienda: la
            // decisión sí quedó; se cuenta como «Aprobada./Rechazada.» sin más.
            return DecisionRespuesta(decided: true)
        }
    }

    // MARK: Lo que me toca decidir

    /// `GET me/decisiones`: todo lo que espera la decisión de esta persona (viáticos, gastos, permisos, vehículos…). El API ya filtró por permiso y quitó lo propio. Un 403 (sin permiso para nada de esto) o un 404 (API
    /// anterior) es «no hay grupos», no un error: la bandeja sigue con lo demás.
    func decisiones() async throws -> DecisionesRespuesta {
        let data: Data
        do {
            data = try await api.get("me/decisiones")
        } catch let error as ApiError {
            if case .http(let codigo, _) = error, DecisionesRules.sinGrupos(codigoHttp: codigo) { return DecisionesRespuesta() }
            throw error
        }
        do {
            return try JSONDecoder().decode(DecisionesRespuesta.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Aprobar o rechazar un elemento de «Lo que me toca decidir» con la ruta de su módulo (`DecisionesRules.ruta`, la
    /// misma de la web). **Solo en línea**: sin señal falla a la vista (`requireOnline`) y la petición nunca entra a la
    /// cola (`soloEnLinea`, además de `ApiClient.isOnlineOnly` para vehículos y herramientas): una decisión que llega
    /// horas después puede caer sobre algo que otro ya decidió. Rechazar exige motivo de `DecisionesRules.motivoMinimo`
    /// letras. Los 400/403/404/409 del servidor suben con su mensaje en español; quien llama lo enseña tal cual.
    func decidirElemento(grupo: GrupoDecision, id: Int, aprobar: Bool, motivo: String?) async throws -> String? {
        if !aprobar && !DecisionesRules.motivoValido(motivo) {
            throw CoreError.message(DecisionesRules.faltaMotivoTexto)
        }
        guard let ruta = DecisionesRules.ruta(grupo: grupo, id: id, aprobar: aprobar, motivo: motivo) else {
            throw CoreError.message(DecisionesRules.seDecideAbriendola)
        }
        try await CoreRepository.requireOnline()
        let data: Data
        switch ruta.metodo {
        case .patch:
            data = try await api.patchJSON(ruta.ruta, body: ruta.cuerpo, soloEnLinea: true)
        case .post:
            data = try await api.postJSON(ruta.ruta, body: ruta.cuerpo, soloEnLinea: true)
        }
        if CoreRepository.isQueuedOffline(data) {
            throw CoreError.message(DecisionesRules.sinSenalAlDecidir)
        }
        return DecisionesRules.avisoDelServidor(data)
    }
}
