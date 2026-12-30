import Foundation

// Reglas de «Asignar con IA y por voz» (dirección v2, punto 4). Sin SwiftUI ni red: se prueban en
// `AsistenteIaRulesTests`. Espejo de `AsistenteIaRules.kt` (Android) y de `payloadFinal` / `bloqueos` de
// `apps/web/lib/asistente-ia-api.ts`. La IA solo PROPONE; aquí se arma lo que la persona puede corregir en la
// tarjeta y el cuerpo final de `POST activities`, con las mismas reglas de «Asignar actividad». La regla de
// negocio vive en la API: aquí solo se evita mandar lo que ya se sabe que ella rechaza.

// MARK: - Tipos del modelo

/// Una persona o un cliente tal como lo muestra una tarjeta.
struct AsistenteReferencia: Equatable, Hashable {
    let id: Int
    let nombre: String
}

/// Cómo va la creación de UNA propuesta.
enum AsistenteCreacion: Equatable {
    case pendiente
    case creando
    case creada(Int)
    /// Sin señal: quedó en la cola y se manda al volver.
    case enCola
    /// No se creó: se le pidió a quien da de alta el cliente o el proyecto.
    case solicitada(String)
    case fallo(String)
}

/// Qué se sabe de si esta persona puede usar el asistente.
enum AsistenteAcceso: Equatable {
    /// Todavía no se pregunta, o no se pudo (sin señal).
    case desconocido
    /// La API dice que no (403, o `disponible: false` sin más).
    case sinAcceso
    case disponible
    /// Reestructura 3.17: no tiene gente a cargo; lo usa solo para autoasignarse («Asignarme con IA»).
    case paraMi
    /// Puede usarlo, pero la IA no está ahora (la API trae una frase en español).
    case sinIa(mensaje: String?)

    /// El botón «Asignar» solo se pinta cuando se sabe que sí.
    var muestraBoton: Bool {
        switch self {
        case .disponible, .paraMi: return true
        default: return false
        }
    }
}

/// Un tipo de servicio (mismos valores que `ticketType` de la API).
struct AsistenteTipoServicio: Identifiable, Equatable {
    let id: String
    let etiqueta: String
}

/// «Encargo» según quien recibe: la hace él mismo o la reparte a su equipo.
struct AsistenteEncargoRegla: Equatable {
    var valor: CoreAssignmentCharge?
    /// El encargo ya viene fijado por la regla (Luis o Antonio con un servicio, Luis con una tarea…).
    var fijo: Bool
    /// La persona que recibe puede elegir entre ejecutar y repartir.
    var ofrecer: Bool
}

/// Lo que «Asignar» hace después de crear: sumar al equipo (`POST activities/:id/team`).
struct AsistentePasoEquipo: Equatable {
    let userId: Int
    let rol: String
    let horasPlan: Double
    let indicaciones: String?
}

/// El tipo con su área fija.
struct AsistenteTipoUnico: Equatable {
    var clave: String
    var nombre: String
    let area: String
    let areaNombre: String
}

/// Lo que quien asigna puede dar de alta; `a` = a quién se lo pide en cada área.
struct AsistenteAltas: Equatable {
    var cliente = true
    var proyecto = true
    var a: [String: AsistenteReferencia] = [:]
}

/// Lo que no puede crear y a quién se lo pide (`a` nil = nadie puede: hay que elegir uno que exista).
struct AsistenteSolicitud: Equatable {
    let esCliente: Bool
    let nombre: String
    let a: AsistenteReferencia?
}

/// Lo que después de crear se guarda aparte; viaja con la solicitud para que al autorizar quede igual.
struct AsistenteExtras: Encodable, Equatable {
    struct Miembro: Encodable, Equatable {
        let userId: Int
        let rol: String
        let horasPlan: Double
        let indicaciones: String?
    }
    struct Campo: Encodable, Equatable {
        let nombre: String
        let momentos: [String]
        let notas: String?
    }
    struct Herramienta: Encodable, Equatable {
        let descripcion: String
        let cantidad: Int
    }
    var equipo: [Miembro] = []
    var campos: [Campo] = []
    var herramientas: [Herramienta] = []
}

/// Una herramienta que pidió la IA, con cantidad: va al checklist de la OT (`PUT activities/:id/herramientas`).
struct AsistenteHerramienta: Equatable, Hashable {
    let descripcion: String
    let cantidad: Int
}

/// Un punto de foto que propuso la IA (nombre × momentos): se guarda con `PUT activities/:id/evidencia-campos`.
struct AsistenteCampoEvidencia: Equatable, Hashable {
    let nombre: String
    /// `ANTES` · `EN_PROGRESO` · `DESPUES`, en el orden del trabajo y sin repetidos.
    let momentos: [String]
    let notas: String?
}

/// Algo que falta para dejar completa una o varias tarjetas. Se contesta escribiendo en el chat o tocando una opción.
struct AsistentePregunta: Identifiable, Equatable, Hashable {
    /// `que` · `quien` · `cliente` · `proyecto` · `lugar` · `dias` · `cuando` · `sistema` · `cantidad` · `falla`.
    let clave: String
    let texto: String
    let opciones: [String]
    /// Sin esto la tarjeta no se crea.
    let obligatoria: Bool
    /// Posiciones en las propuestas de la respuesta que la trajo.
    let indices: [Int]
    var titulo: String? = nil
    /// `opciones` · `numero` · `texto`; nil con una API anterior.
    var entrada: String? = nil
    var ejemplo: String? = nil
    var frase: String? = nil
    var corta: String? = nil

    /// La misma pregunta para dos personas es una sola.
    var id: String { "\(clave)|\(texto)" }
}

/// A dónde se trasladan y cuánto es de ida y vuelta.
struct AsistenteTraslado: Equatable {
    let lugar: String
    let direccion: String?
    let minutos: Int?
}

struct AsistenteProyecto: Identifiable, Equatable, Hashable {
    let id: Int
    let nombre: String
    let clienteId: Int?
    let clienteNombre: String?
}

struct AsistenteSucursal: Identifiable, Equatable, Hashable {
    let id: Int
    let nombre: String
    let clienteId: Int?
    let numero: String?
    let ciudad: String?
    let estado: String?
    let direccion: String?
}

/// Las listas que manda la API para corregir una tarjeta sin otra llamada.
struct AsistenteOpciones: Equatable {
    var clientes: [AsistenteReferencia] = []
    /// Tipos de cada cliente en el padrón, por su id.
    var sectores: [Int: [String]] = [:]
    var proyectos: [AsistenteProyecto] = []
    var sucursales: [AsistenteSucursal] = []
    /// Qué puede recibir cada persona, por su id. nil = API anterior.
    var recibe: [String: [String]]?
    /// nil = API anterior.
    var altas: AsistenteAltas?
}

/// La propuesta editable de una tarjeta: lo que entendió la IA con lo que la persona corrigió.
struct AsistentePropuesta: Identifiable, Equatable {
    var indice: Int
    var tipo: CoreActivityKind = .tarea
    /// El tipo que propuso la IA (el `ticketType` de un proyecto solo se conserva si sigue siendo proyecto).
    var tipoOriginal: CoreActivityKind = .tarea
    var razon = ""
    var titulo = ""
    var responsableId: Int?
    var responsableNombre: String?
    /// Lo que la persona dijo del responsable cuando la IA no lo encontró («Chava»).
    var textoResponsable: String?
    var clienteId: Int?
    var clienteNombre: String?
    var textoCliente: String?
    var clienteNuevo: String?
    var proyectoId: Int?
    var proyectoNombre: String?
    /// AAAA-MM-DD en hora de México, o nil si nadie dijo cuándo.
    var dia: String?
    /// HH:MM. nil = la entrada de quien ejecuta.
    var hora: String?
    var horaDicha = false
    var horaPorEntrada = false
    /// «Entregar a más tardar» (HH:MM, el mismo día).
    var compromiso: String?
    var duracionMin: Int?
    /// La duración salió de la tabla de tiempos (no la dijeron): cambiarla pide motivo.
    var duracionEstimada = false
    var duracionOriginalMin: Int?
    var duracionDetalle: String?
    var prioridad = "Media"
    var complejidad: CoreComplejidad?
    var encargo: CoreAssignmentCharge?
    var indicaciones = ""
    /// Subtipo de Tarea (etiqueta del catálogo) o tipo de servicio (`PREVENTIVO`…).
    var subtipo: String?
    var motivoCambioTiempo = ""
    var avisos: [String] = []
    var faltantes: [String] = []
    var herramientas: [String] = []
    var ayudantes: [AsistenteReferencia] = []
    /// Las herramientas con cantidad, para el checklist de la OT (`herramientas` es solo el texto de la tarjeta).
    var herramientasRef: [AsistenteHerramienta] = []
    /// Los puntos de foto que propuso la IA: se guardan en la OT al crearla (no al autoasignarse).
    var camposEvidencia: [AsistenteCampoEvidencia] = []
    var cupo: Int?
    var payload: [String: AsistenteJson] = [:]
    var creacion: AsistenteCreacion = .pendiente
    /// Lo que pasó DESPUÉS de crear (el equipo no se pudo guardar).
    var avisoPosterior: String?
    /// Pregunta de la API cuando la actividad es ambigua («curso» → «¿De qué es el curso…?», Adam 18-12-2026).
    /// Mientras siga abierta no se crea: se vuelve a dictar con lo que falta o se reescribe el título.
    var duda: String?
    /// Título con que llegó: si la persona lo reescribe con lo que falta, la duda queda respondida.
    var tituloOriginal = ""
    /// La respuesta a la duda se está reinterpretando (no se puede crear mientras).
    var aclarando = false
    /// Por qué no se pudo usar la respuesta (sin señal, la IA tardó…).
    var falloAclaracion: String?
    /// Cliente comercial (área Comercial): la actividad se liga a él después de crearla.
    var clienteComercial: AsistenteReferencia?
    /// Tipo del catálogo que puso la API («proyectos.instalacion» y «Proyectos · Instalación»); nil si se cambió a mano.
    var tipoClave: String?
    var tipoNombre: String?
    var sistema: String?
    /// Sucursal registrada, o nil si el lugar es texto libre.
    var sucursalId: Int?
    var lugar: String?
    var lugarDireccion: String?
    var traslado: AsistenteTraslado?
    /// El tipo con su área fija; nil con una API anterior (el tipo se elige como antes).
    var unico: AsistenteTipoUnico?
    /// Otro tipo de la misma área, elegido del catálogo.
    var tipoElegido: TipoActividad?
    /// Proyecto que se abre al confirmar, con el cliente puesto o con `clienteDelProyecto`.
    var proyectoNuevo: String?
    /// Cliente comercial al que se le abre el proyecto: todavía no tiene cliente de operación.
    var clienteDelProyecto: AsistenteReferencia?
    /// El cliente y el proyecto nuevos como los propuso la IA.
    var clienteNuevoOriginal: String?
    var proyectoNuevoOriginal: String?
    /// Lo que la API preguntó de esta tarjeta.
    var preguntas: [AsistentePregunta] = []

    var id: Int { indice }

    var yaCreada: Bool {
        switch creacion {
        case .creada, .enCola, .solicitada: return true
        default: return false
        }
    }

    var creandose: Bool {
        if case .creando = creacion { return true }
        return false
    }
}

// MARK: - Reglas

enum AsistenteIaRules {

    // MARK: Constantes

    /// Tope de 12 h por actividad, como la rueda de la web.
    static let topeMin = CoreTiempoEstandar.topeMin

    /// Las duraciones de la lista de la tarjeta (el formulario va de 5 en 5 hasta 12 h).
    static let duracionesMin: [Int] = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720]

    /// La grabación se corta sola a los 2 minutos (la API admite 10 MB; un encargo no pasa de ahí).
    static let maxGrabacionMs = 120_000

    /// Menos de esto no es un encargo, es un toque sin querer.
    static let minGrabacionMs = 700

    /// Cuántas barras de onda se pintan.
    static let barrasOnda = 28

    /// La API acepta hasta 2000 caracteres.
    static let maxTexto = 2000

    /// Límites de `PUT activities/:id/evidencia-campos` (`evidence-fields.helpers.ts`).
    static let maxCamposEvidencia = 40
    static let maxNombreCampo = 120
    static let maxNotasCampo = 500

    /// Cuánto hay que arrastrar el dedo desde el micrófono para bloquear (arriba) o cancelar (izquierda).
    static let umbralGesto = 72.0

    static let prioridades = ["Alta", "Media", "Baja"]

    /// Tipos de servicio (mismos valores que `ticketType` de la API).
    static let tiposServicio: [AsistenteTipoServicio] = [
        AsistenteTipoServicio(id: "PREVENTIVO", etiqueta: "Preventivo"),
        AsistenteTipoServicio(id: "CORRECTIVO", etiqueta: "Correctivo"),
        AsistenteTipoServicio(id: "EMERGENCIA", etiqueta: "Emergencia"),
        AsistenteTipoServicio(id: "INSTALACION", etiqueta: "Instalación"),
    ]

    /// Ejemplos que se enseñan vacío: dicen cómo hablarle sin explicar nada.
    static let ejemplos = [
        "Asigna a Diego revisar las cámaras de Santa Elena mañana a las 9",
        "Mariana hace el levantamiento de Plaza Norte el viernes, dos horas",
        "Que Joel instale el lector de huella en el Hotel Casa Azul el lunes",
    ]

    /// Ejemplos de la maqueta aprobada (21-12): casos de Nexara con lo que la IA sacará de cada uno (mismos que la web).
    struct Ejemplo: Identifiable, Equatable {
        let icono: String
        let texto: String
        let etiquetas: [String]
        var id: String { texto }
    }

    static func ejemplosDeMaqueta(paraMi: Bool) -> [Ejemplo] {
        if paraMi {
            return [
                Ejemplo(icono: "barras", texto: "Mañana de 9 a 2 instalo las 6 cámaras del lobby de Plaza Norte, con foto antes y después.", etiquetas: ["Proyecto", "6 piezas", "5 h"]),
                Ejemplo(icono: "cotizaciones", texto: "El viernes antes de la 1 envío la cotización de Bodegas VDM con el PDF adjunto.", etiquetas: ["Administrativa", "PDF"]),
            ]
        }
        return [
            Ejemplo(icono: "barras", texto: "Josué instala 6 cámaras en el lobby de Plaza Norte mañana de 9 a 2, con foto antes y después de cada una.", etiquetas: ["Proyecto", "6 piezas", "5 h"]),
            Ejemplo(icono: "servicios", texto: "Iván da mantenimiento preventivo al NVR de Hotel Casa Azul el jueves a las 10.", etiquetas: ["Servicio", "Preventivo", "2 h"]),
            Ejemplo(icono: "cotizaciones", texto: "Daniela envía la cotización de Bodegas VDM el viernes antes de la 1, con el PDF adjunto.", etiquetas: ["Administrativa", "PDF"]),
        ]
    }

    static let mensajeSinIaPorOmision = "La IA no está disponible ahora. Puedes asignar con el formulario normal."
    static let mensajeSinAcceso = "«Asignar con IA» no está disponible para tu cuenta. Puedes asignar con el formulario normal."

    // MARK: Utilidades de texto

    /// La pregunta que sigue abierta (espejo de `dudaPendiente` de la web): se cierra con un título nuevo de 3+ palabras.
    static func dudaPendiente(_ propuesta: AsistentePropuesta) -> String? {
        guard let duda = propuesta.duda, !tituloReescrito(propuesta) else { return nil }
        return duda
    }

    /// La persona cambió el título por uno que ya dice de qué es (3 palabras o más).
    private static func tituloReescrito(_ propuesta: AsistentePropuesta) -> Bool {
        let nuevo = limpio(propuesta.titulo)
        let palabras = nuevo.split(whereSeparator: { $0.isWhitespace }).filter { $0.count > 2 }.count
        return !nuevo.isEmpty && nuevo != limpio(propuesta.tituloOriginal) && palabras >= 3
    }

    /// En cuál de las cuatro áreas de Nexara queda (Adam, 18-12-2026: Operativo, Proyectos, Servicios y Comercial), con lo
    /// elegido ahora en la tarjeta: mismo texto que la web y Android.
    static func quedaEn(_ p: AsistentePropuesta, porAutorizar: Bool = false) -> String {
        if p.proyectoId == nil, let nuevo = p.proyectoNuevo { return "Proyectos · «\(nuevo)» (\(porAutorizar ? "por autorizar" : "proyecto nuevo"))" }
        if p.proyectoId != nil, let nombre = p.proyectoNombre { return "Proyectos · «\(nombre)»" }
        if p.clienteId != nil, let nombre = p.clienteNombre {
            // Un trabajo de proyecto sin proyecto elegido todavía sigue siendo de Proyectos.
            let clave = limpio(p.tipoClave)
            let area = p.unico != nil ? (p.unico?.areaNombre ?? "") : clave.hasPrefix("proyectos.") ? "Proyectos" : clave.hasPrefix("comercial.") ? "Comercial" : "Servicios"
            return "\(area) · «\(nombre)»"
        }
        if let nuevo = p.clienteNuevo { return "\(p.unico?.areaNombre ?? "Servicios") · «\(nuevo)» (\(porAutorizar ? "por autorizar" : "se da de alta al confirmar"))" }
        if let comercial = p.clienteComercial { return "Comercial · «\(comercial.nombre)»" }
        return "Operativo"
    }

    /// Se liga al cliente comercial al crear solo si sigue sin proyecto ni cliente de servicio.
    static func ligaComercial(_ p: AsistentePropuesta) -> Int? {
        guard p.proyectoId == nil, p.proyectoNuevo == nil, p.clienteId == nil, p.clienteNuevo == nil else { return nil }
        return p.clienteComercial?.id
    }

    /// Avisos para la tarjeta: la duda ya sale con su caja de respuesta, no se repite.
    static func avisosVisibles(_ p: AsistentePropuesta) -> [String] {
        var vistos = Set<String>()
        return p.avisos.filter { !$0.hasPrefix("Falta claridad:") && !(p.unico != nil && $0.hasPrefix("El proyecto") && $0.contains("se crea al confirmar")) && vistos.insert($0).inserted }
    }

    /// El encargo que se vuelve a interpretar con la respuesta (mismo formato que la web y Android).
    static func textoAclarado(_ propuesta: AsistentePropuesta, respuesta: String, paraMi: Bool = false) -> String {
        let quien = paraMi ? "" : limpio(propuesta.responsableNombre ?? propuesta.textoResponsable)
        let cliente = limpio(propuesta.clienteNombre ?? propuesta.textoCliente)
        var partes: [String] = []
        if !quien.isEmpty { partes.append("Que \(quien):") }
        partes.append(limpio(propuesta.titulo))
        if !cliente.isEmpty && !propuesta.titulo.contains(cliente) { partes.append("de \(cliente)") }
        partes.append("—")
        partes.append(limpio(respuesta))
        return String(partes.filter { !$0.isEmpty }.joined(separator: " ").prefix(2000))
    }

    static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Minúsculas y sin acentos, para buscar en las listas («Ramírez» = «ramirez»).
    static func normalizar(_ texto: String) -> String {
        texto
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func horaValida(_ texto: String?) -> String? {
        let hora = limpio(texto)
        return hora.range(of: #"^\d{2}:\d{2}$"#, options: .regularExpression) != nil ? hora : nil
    }

    private static func positivo(_ valor: Int?) -> Int? {
        guard let valor, valor > 0 else { return nil }
        return valor
    }

    /// Minutos enteros de un número que puede traer decimales; nil si no es una duración.
    private static func minutosValidos(_ valor: Double?) -> Int? {
        guard let valor, valor.isFinite, valor > 0, valor < 1e6 else { return nil }
        return Int(valor.rounded())
    }

    private static func nombreDe(_ referencia: AsistenteReferenciaDto?) -> String? {
        let nombre = limpio(referencia?.nombre)
        return nombre.isEmpty ? nil : nombre
    }

    // MARK: De la API a la tarjeta

    static func aPropuesta(_ dto: AsistentePropuestaDto, indice: Int) -> AsistentePropuesta {
        let payload = dto.payload ?? [:]
        let tipo = CoreActivityKind(rawValue: limpio(dto.tipo).lowercased()) ?? .tarea
        let agenda = dto.agenda
        let duracion = minutosValidos(dto.duracionMin) ?? minutosValidos(payload["tiempoEstimadoMin"]?.doubleValue)
        let dia = limpio(agenda?.dia)
        let sugerida = limpio(dto.complejidad).isEmpty ? payload["complejidad"]?.stringValue : dto.complejidad
        var propuesta = AsistentePropuesta(indice: indice)
        propuesta.tipo = tipo
        propuesta.tipoOriginal = tipo
        propuesta.razon = limpio(dto.razonTipo)
        propuesta.titulo = limpio(dto.titulo ?? payload["titulo"]?.stringValue)
        propuesta.tituloOriginal = propuesta.titulo
        propuesta.duda = limpio(dto.duda).isEmpty ? nil : limpio(dto.duda)
        if let comercial = dto.clienteComercial, let id = comercial.id, id > 0, !limpio(comercial.nombre).isEmpty {
            propuesta.clienteComercial = AsistenteReferencia(id: id, nombre: limpio(comercial.nombre))
        }
        propuesta.responsableId = payload["responsableId"]?.intValue ?? positivo(dto.responsable?.id)
        propuesta.responsableNombre = nombreDe(dto.responsable)
        propuesta.textoResponsable = limpio(dto.textoResponsable).isEmpty ? nil : limpio(dto.textoResponsable)
        propuesta.clienteId = payload["clientId"]?.intValue ?? positivo(dto.cliente?.id)
        propuesta.clienteNombre = nombreDe(dto.cliente)
        propuesta.textoCliente = limpio(dto.textoCliente).isEmpty ? nil : limpio(dto.textoCliente)
        propuesta.clienteNuevo = limpio(dto.clienteNuevo).isEmpty ? nil : limpio(dto.clienteNuevo)
        propuesta.proyectoId = payload["projectId"]?.intValue ?? positivo(dto.proyecto?.id)
        propuesta.proyectoNombre = nombreDe(dto.proyecto)
        propuesta.dia = fechaDeDia(dia) == nil ? nil : dia
        propuesta.hora = horaValida(agenda?.hora)
        propuesta.horaDicha = agenda?.horaDicha == true
        propuesta.horaPorEntrada = agenda?.horaPorEntrada == true
        // Como la web (`agendaFinal`) y Android: con varios días no hay hora compromiso (vence al fin del último).
        propuesta.compromiso = variosDias(agenda) ? nil : horaValida(agenda?.compromiso)
        propuesta.duracionMin = duracion
        propuesta.duracionEstimada = dto.duracionOrigen == "estimada"
        propuesta.duracionOriginalMin = duracion
        propuesta.duracionDetalle = limpio(dto.duracionDetalle).isEmpty ? nil : limpio(dto.duracionDetalle)
        propuesta.prioridad = prioridades.contains(limpio(dto.prioridad)) ? limpio(dto.prioridad) : "Media"
        propuesta.complejidad = CoreComplejidad.de(sugerida?.uppercased())
        propuesta.encargo = CoreAssignmentCharge(rawValue: limpio(dto.encargo))
            ?? CoreAssignmentCharge(rawValue: limpio(payload["assignmentCharge"]?.stringValue))
        propuesta.indicaciones = limpio(dto.indicaciones)
        propuesta.subtipo = subtipoInicial(tipo, payload: payload)
        propuesta.motivoCambioTiempo = limpio(payload["estandarCambiadoMotivo"]?.stringValue)
        propuesta.avisos = (dto.avisos ?? []).map { limpio($0) }.filter { !$0.isEmpty }
        propuesta.faltantes = (dto.faltantes ?? []).map { limpio($0) }.filter { !$0.isEmpty }
        propuesta.herramientas = (dto.herramientas ?? []).compactMap { textoHerramienta($0) }
        propuesta.herramientasRef = herramientasPedidas(dto.herramientas)
        propuesta.camposEvidencia = camposDeEvidencia(dto.camposEvidencia)
        var acompanantes: [AsistenteReferencia] = []
        for referencia in dto.ayudantes ?? [] {
            if let id = positivo(referencia.id), let nombre = nombreDe(referencia) {
                acompanantes.append(AsistenteReferencia(id: id, nombre: nombre))
            }
        }
        propuesta.ayudantes = acompanantes
        propuesta.cupo = minutosValidos(dto.cupo)
        propuesta.tipoClave = textoONada(dto.tipoClave ?? payload["tipoClave"]?.stringValue)
        propuesta.tipoNombre = textoONada(dto.tipoNombre)
        propuesta.sistema = textoONada(SistemasActividadRules.visible(dto.sistema ?? payload["sistema"]?.stringValue))
        propuesta.traslado = trasladoDe(dto.traslado)
        propuesta.sucursalId = positivo(dto.sucursal?.id)
        propuesta.lugar = nombreDe(dto.sucursal) ?? textoONada(payload["branchName"]?.stringValue) ?? propuesta.traslado?.lugar
        propuesta.lugarDireccion = textoONada(payload["branchAddress"]?.stringValue) ?? propuesta.traslado?.direccion
        propuesta.payload = payload
        if let unico = dto.tipoUnico, let clave = textoONada(unico.clave), let area = textoONada(unico.area) {
            propuesta.unico = AsistenteTipoUnico(clave: clave, nombre: limpio(unico.nombre), area: area, areaNombre: limpio(unico.areaNombre))
            if propuesta.proyectoId == nil { propuesta.proyectoNuevo = textoONada(dto.proyectoNuevo) }
            if let id = positivo(dto.proyectoNuevoCliente?.id), let nombre = nombreDe(dto.proyectoNuevoCliente) {
                propuesta.clienteDelProyecto = AsistenteReferencia(id: id, nombre: nombre)
            }
        }
        propuesta.clienteNuevoOriginal = propuesta.clienteNuevo
        propuesta.proyectoNuevoOriginal = propuesta.proyectoNuevo
        return propuesta
    }

    // MARK: Un solo tipo, y lo que no se puede crear se solicita (Adam, 27-12-2026)

    static func altas(_ dto: AsistenteAltasDto?) -> AsistenteAltas? {
        guard let dto else { return nil }
        var salida = AsistenteAltas(cliente: dto.cliente ?? true, proyecto: dto.proyecto ?? true)
        for (area, quien) in dto.a ?? [:] {
            if let id = positivo(quien.id), let nombre = nombreDe(quien) { salida.a[area] = AsistenteReferencia(id: id, nombre: nombre) }
        }
        return salida
    }

    /// «Proyectos · Instalación».
    static func nombreDelTipo(_ p: AsistentePropuesta) -> String? {
        if let unico = p.unico { return "\(unico.areaNombre) · \(unico.nombre)" }
        return p.tipoNombre
    }

    /// Todo lo del área de Proyectos va en un proyecto, aunque sea un traslado o una junta.
    static func llevaProyecto(_ p: AsistentePropuesta) -> Bool {
        if let unico = p.unico { return unico.area == "proyectos" }
        return conProyecto(p.tipo)
    }

    /// Operativo es interno: no lleva cliente ni proyecto.
    static func esInterna(_ p: AsistentePropuesta) -> Bool {
        p.unico?.area == "operativo" && p.clienteId == nil && p.clienteNuevo == nil
    }

    /// Otro tipo de la misma área. Uno de otra área no se acepta: el área la dicen el cliente o lo que se pidió.
    static func conTipoDelArea(_ propuesta: AsistentePropuesta, _ tipo: TipoActividad) -> AsistentePropuesta {
        guard var unico = propuesta.unico, unico.area == tipo.area, unico.clave != tipo.clave else { return propuesta }
        var nueva = propuesta
        unico.clave = tipo.clave
        unico.nombre = tipo.nombre
        nueva.unico = unico
        nueva.tipoElegido = tipo
        nueva.tipo = tipo.kind ?? propuesta.tipo
        nueva.subtipo = nueva.tipo == .servicio ? tipo.ticketType : tipo.ticketTypeCustom
        return nueva
    }

    private static func enUnRenglon(_ texto: String, tope: Int) -> String {
        String(texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ").prefix(tope))
    }

    /// Un cliente que no está en la lista: se crea al confirmar, o se le solicita a quien puede.
    static func conClienteNuevo(_ propuesta: AsistentePropuesta, _ nombre: String) -> AsistentePropuesta {
        let limpio = enUnRenglon(nombre, tope: 200)
        guard limpio.count >= 2 else { return propuesta }
        var nueva = conCliente(propuesta, nil)
        nueva.clienteNuevo = limpio
        return nueva
    }

    static func conProyectoNuevo(_ propuesta: AsistentePropuesta, _ nombre: String) -> AsistentePropuesta {
        let limpio = enUnRenglon(nombre, tope: 160)
        guard limpio.count >= 3 else { return propuesta }
        var nueva = propuesta
        nueva.proyectoId = nil
        nueva.proyectoNombre = nil
        nueva.proyectoNuevo = limpio
        return nueva
    }

    private static let seccionDelArea = ["proyectos": "PROYECTO", "servicios": "CORPORATIVO", "comercial": "COMERCIAL"]

    /// Los clientes que se pueden elegir: los de la sección del área. Un proyecto nuevo se le abre a cualquiera.
    static func clientesDisponibles(_ p: AsistentePropuesta, _ opciones: AsistenteOpciones) -> [AsistenteReferencia] {
        guard let area = p.unico?.area, let seccion = seccionDelArea[area], p.proyectoNuevo == nil else { return opciones.clientes }
        return opciones.clientes.filter { cliente in
            let sectores = opciones.sectores[cliente.id] ?? []
            return cliente.id == p.clienteId || sectores.isEmpty || sectores.contains(seccion)
        }
    }

    static func solicitud(_ p: AsistentePropuesta, _ altas: AsistenteAltas?) -> AsistenteSolicitud? {
        guard let area = p.unico?.area, area != "operativo", let altas else { return nil }
        if let nuevo = p.clienteNuevo, !altas.cliente { return AsistenteSolicitud(esCliente: true, nombre: nuevo, a: altas.a[area]) }
        if let nuevo = p.proyectoNuevo, !altas.proyecto { return AsistenteSolicitud(esCliente: false, nombre: nuevo, a: altas.a[area]) }
        return nil
    }

    /// «Solicitar a David Mora».
    static func textoSolicitar(_ solicitud: AsistenteSolicitud) -> String {
        "Solicitar a \(solicitud.a?.nombre ?? "tu superior")"
    }

    static func extras(_ p: AsistentePropuesta, payload: [String: AsistenteJson], destinoEmail: String?) -> AsistenteExtras {
        AsistenteExtras(
            equipo: pasosEquipo(p, payload: payload, destinoEmail: destinoEmail).map {
                AsistenteExtras.Miembro(userId: $0.userId, rol: $0.rol, horasPlan: $0.horasPlan, indicaciones: $0.indicaciones)
            },
            campos: p.camposEvidencia.map { AsistenteExtras.Campo(nombre: $0.nombre, momentos: $0.momentos, notas: $0.notas) },
            herramientas: p.herramientasRef.map { AsistenteExtras.Herramienta(descripcion: $0.descripcion, cantidad: $0.cantidad) }
        )
    }

    private static func textoONada(_ texto: String?) -> String? {
        let t = limpio(texto)
        return t.isEmpty ? nil : t
    }

    private static func trasladoDe(_ dto: AsistenteTrasladoDto?) -> AsistenteTraslado? {
        guard let dto, let lugar = textoONada(dto.lugar) else { return nil }
        return AsistenteTraslado(lugar: lugar, direccion: textoONada(dto.direccion), minutos: minutosValidos(dto.minutos))
    }

    /// Todas las tarjetas de una respuesta, cada una con lo que le falta. `desde` = el primer índice libre: cada tarjeta
    /// lleva uno que no se repite aunque el pedido se vuelva a interpretar.
    static func tarjetas(_ respuesta: AsistenteRespuestaDto, desde: Int = 0) -> [AsistentePropuesta] {
        let juntas = preguntasDe(respuesta.preguntas)
        var lista: [AsistentePropuesta] = []
        for (posicion, dto) in (respuesta.propuestas ?? []).enumerated() {
            var tarjeta = aPropuesta(dto, indice: desde + posicion)
            tarjeta.preguntas = respuesta.preguntas == nil
                ? preguntasDe(dto.preguntas)
                : juntas.filter { $0.indices.contains(posicion) }
            // La misma pregunta llega como `duda`: se contesta en el chat, no dos veces.
            if tarjeta.preguntas.contains(where: { $0.clave == "que" }) { tarjeta.duda = nil }
            lista.append(tarjeta)
        }
        return lista
    }

    static func preguntasDe(_ dtos: [AsistentePreguntaDto]?) -> [AsistentePregunta] {
        (dtos ?? []).compactMap { dto -> AsistentePregunta? in
            guard let texto = textoONada(dto.texto) else { return nil }
            return AsistentePregunta(
                clave: limpio(dto.clave),
                texto: texto,
                opciones: (dto.opciones ?? []).map { limpio($0) }.filter { !$0.isEmpty },
                obligatoria: dto.obligatoria == true,
                indices: dto.indices ?? [],
                titulo: textoONada(dto.titulo),
                entrada: dto.entrada,
                ejemplo: textoONada(dto.ejemplo),
                frase: textoONada(dto.frase),
                corta: textoONada(dto.corta)
            )
        }
    }

    static func opciones(_ dto: AsistenteOpcionesDto?) -> AsistenteOpciones {
        var salida = AsistenteOpciones()
        salida.recibe = dto?.recibe
        for cliente in dto?.clientes ?? [] {
            guard let id = positivo(cliente.id), let nombre = textoONada(cliente.nombre) else { continue }
            salida.clientes.append(AsistenteReferencia(id: id, nombre: nombre))
            if let sectores = cliente.sectores, !sectores.isEmpty { salida.sectores[id] = sectores }
        }
        for proyecto in dto?.proyectos ?? [] {
            guard let id = positivo(proyecto.id), let nombre = textoONada(proyecto.nombre) else { continue }
            let clienteId = positivo(proyecto.clientId)
            let registrado = salida.clientes.first(where: { $0.id == clienteId })?.nombre
            let clienteNombre = textoONada(proyecto.clienteNombre) ?? registrado
            salida.proyectos.append(AsistenteProyecto(id: id, nombre: nombre, clienteId: clienteId, clienteNombre: clienteNombre))
        }
        for sucursal in dto?.sucursales ?? [] {
            guard let id = positivo(sucursal.id), let nombre = textoONada(sucursal.nombre) else { continue }
            salida.sucursales.append(AsistenteSucursal(
                id: id,
                nombre: nombre,
                clienteId: positivo(sucursal.clientId),
                numero: textoONada(sucursal.branchNumber),
                ciudad: textoONada(sucursal.city),
                estado: textoONada(sucursal.state),
                direccion: textoONada(sucursal.address)
            ))
        }
        return salida
    }

    /// «De proyecto · De servicio»: el tipo del cliente, para elegirlo sabiendo qué es. nil = no se sabe.
    static func detalleDeCliente(_ sectores: [String]?) -> String? {
        let nombres = (sectores ?? []).compactMap { clave -> String? in
            switch clave.uppercased() {
            case "PROYECTO": return "De proyecto"
            case "CORPORATIVO": return "De servicio"
            case "COMERCIAL": return "Comercial"
            default: return nil
            }
        }
        return nombres.isEmpty ? nil : nombres.joined(separator: " · ")
    }

    /// Los proyectos que se pueden elegir: los del cliente de la tarjeta; sin cliente, todos (elegir uno pone su cliente).
    static func proyectosDisponibles(_ propuesta: AsistentePropuesta, _ proyectos: [AsistenteProyecto]) -> [AsistenteProyecto] {
        if let cliente = propuesta.clienteId { return proyectos.filter { $0.clienteId == cliente } }
        return propuesta.clienteNuevo == nil ? proyectos : []
    }

    static func sucursalesDisponibles(_ propuesta: AsistentePropuesta, _ sucursales: [AsistenteSucursal]) -> [AsistenteSucursal] {
        guard let cliente = propuesta.clienteId else { return [] }
        return sucursales.filter { $0.clienteId == cliente }
    }

    /// «Lago Azul · 611»: con el número se busca y no se confunden dos parecidas.
    static func nombreConNumero(_ sucursal: AsistenteSucursal) -> String {
        guard let numero = sucursal.numero else { return sucursal.nombre }
        return "\(sucursal.nombre) · \(numero)"
    }

    /// «Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta».
    static func textoTraslado(_ traslado: AsistenteTraslado) -> String {
        let donde = conDireccion(traslado.lugar, traslado.direccion)
        guard let minutos = traslado.minutos, minutos > 0 else { return donde }
        return "\(donde) · \(textoDuracion(minutos)) ida y vuelta"
    }

    /// El lugar con su dirección, sin repetirlo si la dirección ya empieza con él.
    static func conDireccion(_ lugar: String, _ direccion: String?) -> String {
        guard let calle = textoONada(direccion) else { return lugar }
        return normalizar(calle).hasPrefix(normalizar(lugar)) ? calle : "\(lugar), \(calle)"
    }

    /// ¿La agenda abarca más de un día (`hasta` después de `dia`)? Los dos son AAAA-MM-DD: el texto ordena como las fechas.
    private static func variosDias(_ agenda: AsistenteAgendaDto?) -> Bool {
        let dia = limpio(agenda?.dia)
        let hasta = limpio(agenda?.hasta)
        return !dia.isEmpty && !hasta.isEmpty && hasta > dia
    }

    /// Las herramientas que la IA pidió, sin renglones vacíos ni cantidades en cero (la cantidad que falta cuenta 1).
    static func herramientasPedidas(_ dtos: [AsistenteHerramientaDto]?) -> [AsistenteHerramienta] {
        (dtos ?? []).compactMap { dto -> AsistenteHerramienta? in
            let descripcion = limpio(dto.descripcion)
            let cantidad = dto.cantidad ?? 1
            guard !descripcion.isEmpty, cantidad > 0 else { return nil }
            return AsistenteHerramienta(descripcion: descripcion, cantidad: cantidad)
        }
    }

    /// Los puntos de foto de la IA con los límites de la API (40 campos, nombre de 120 y notas de 500 caracteres): sin
    /// nombre o sin momentos válidos se descartan, los momentos van en el orden del trabajo y un nombre repetido
    /// (sin acentos ni mayúsculas) se queda una sola vez, como lo hace el servidor.
    static func camposDeEvidencia(_ dtos: [AsistenteCampoEvidenciaDto]?) -> [AsistenteCampoEvidencia] {
        var vistos = Set<String>()
        var campos: [AsistenteCampoEvidencia] = []
        for dto in dtos ?? [] {
            let nombre = String(limpio(dto.nombre).prefix(maxNombreCampo)).trimmingCharacters(in: .whitespacesAndNewlines)
            let pedidos = Set((dto.momentos ?? []).compactMap { CoreEvidence.normMomento($0) })
            let momentos = CoreEvidence.momentos.filter { pedidos.contains($0) }
            guard !nombre.isEmpty, !momentos.isEmpty else { continue }
            let clave = normalizar(nombre).split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
            guard vistos.insert(clave).inserted else { continue }
            let notas = String(limpio(dto.notas).prefix(maxNotasCampo))
            campos.append(AsistenteCampoEvidencia(nombre: nombre, momentos: momentos, notas: notas.isEmpty ? nil : notas))
            if campos.count >= maxCamposEvidencia { break }
        }
        return campos
    }

    private static func textoHerramienta(_ herramienta: AsistenteHerramientaDto) -> String? {
        let descripcion = limpio(herramienta.descripcion)
        guard !descripcion.isEmpty else { return nil }
        let cantidad = herramienta.cantidad ?? 1
        return cantidad > 1 ? "\(cantidad) × \(descripcion)" : descripcion
    }

    private static func subtipoInicial(_ tipo: CoreActivityKind, payload: [String: AsistenteJson]) -> String? {
        switch tipo {
        case .tarea:
            let etiqueta = limpio(payload["ticketTypeCustom"]?.stringValue)
            return CoreTareaTipo.all.contains { $0.label == etiqueta } ? etiqueta : nil
        case .servicio:
            let servicio = limpio(payload["ticketType"]?.stringValue)
            return tiposServicio.contains { $0.id == servicio } ? servicio : "PREVENTIVO"
        default:
            return nil
        }
    }

    // MARK: Reglas de tipo

    static func conProyecto(_ tipo: CoreActivityKind) -> Bool {
        tipo == .obra || tipo == .proyecto
    }

    /// Cambiar el tipo reinicia el subtipo (el de tarea no vale para un servicio).
    static func conTipo(_ propuesta: AsistentePropuesta, _ tipo: CoreActivityKind) -> AsistentePropuesta {
        guard tipo != propuesta.tipo else { return propuesta }
        var nueva = propuesta
        nueva.tipo = tipo
        nueva.subtipo = tipo == .servicio ? "PREVENTIVO" : nil
        quitarTipoDeCatalogo(&nueva)
        return nueva
    }

    /// «Qué tarea» o el tipo de servicio elegidos a mano: el tipo del catálogo que puso la API deja de valer.
    static func conSubtipo(_ propuesta: AsistentePropuesta, _ subtipo: String?) -> AsistentePropuesta {
        guard subtipo != propuesta.subtipo else { return propuesta }
        var nueva = propuesta
        // Llenar uno que venía vacío no lo contradice; cambiar el que traía, sí.
        if propuesta.subtipo != nil { quitarTipoDeCatalogo(&nueva) }
        nueva.subtipo = subtipo
        return nueva
    }

    private static func quitarTipoDeCatalogo(_ propuesta: inout AsistentePropuesta) {
        propuesta.tipoClave = nil
        propuesta.tipoNombre = nil
        propuesta.payload.removeValue(forKey: "tipoClave")
    }

    // MARK: Corregir a mano cliente, proyecto y lugar

    private static let clavesDeLugar = ["branchName", "branchNumber", "branchCity", "branchState", "branchAddress"]

    /// Otro cliente (nil = «Sin cliente»): lo que la IA dedujo del anterior (proyecto, tipo, sucursal y traslado) ya no vale.
    static func conCliente(_ propuesta: AsistentePropuesta, _ cliente: AsistenteReferencia?) -> AsistentePropuesta {
        if let cliente, cliente.id == propuesta.clienteId { return propuesta }
        var nueva = propuesta
        nueva.clienteId = cliente?.id
        nueva.clienteNombre = cliente?.nombre
        nueva.clienteNuevo = nil
        nueva.clienteDelProyecto = nil
        nueva.textoCliente = nil
        // Ya estaba sin cliente y se queda sin cliente: no hay nada más que quitar.
        if cliente == nil && propuesta.clienteId == nil { return nueva }
        nueva.proyectoId = nil
        nueva.proyectoNombre = nil
        for clave in ["projectId", "proyectoPropuestoId", "projectMilestoneId"] { nueva.payload.removeValue(forKey: clave) }
        quitarTipoDeCatalogo(&nueva)
        if propuesta.clienteId != nil || propuesta.sucursalId != nil {
            quitarLugar(&nueva)
        } else {
            // El lugar lo escribió la persona antes de haber cliente: sigue valiendo.
            quitarTraslado(&nueva)
        }
        // Preguntaban por el cliente anterior.
        nueva.preguntas.removeAll { $0.clave == "proyecto" || $0.clave == "lugar" }
        return nueva
    }

    /// El proyecto elegido a mano (nil = sin proyecto). Sin cliente en la tarjeta, toma el del proyecto.
    static func conProyectoElegido(_ propuesta: AsistentePropuesta, _ proyecto: AsistenteProyecto?) -> AsistentePropuesta {
        var nueva = propuesta
        if let proyecto, nueva.clienteId == nil, let cliente = proyecto.clienteId {
            nueva = conCliente(nueva, AsistenteReferencia(id: cliente, nombre: proyecto.clienteNombre ?? "Cliente del proyecto"))
        }
        nueva.proyectoId = proyecto?.id
        nueva.proyectoNombre = proyecto?.nombre
        nueva.proyectoNuevo = nil
        if proyecto != nil { nueva.clienteDelProyecto = nil }
        return nueva
    }

    /// El lugar con el número de la sucursal, para comprobar que es la que dijeron.
    static func lugarConNumero(_ propuesta: AsistentePropuesta) -> String? {
        guard let lugar = propuesta.lugar else { return nil }
        guard let numero = textoONada(propuesta.payload["branchNumber"]?.stringValue) else { return lugar }
        return "\(lugar) · \(numero)"
    }

    /// Una sucursal registrada (nil = sin lugar).
    static func conSucursal(_ propuesta: AsistentePropuesta, _ sucursal: AsistenteSucursal?) -> AsistentePropuesta {
        if let sucursal, sucursal.id == propuesta.sucursalId { return propuesta }
        var nueva = propuesta
        quitarLugar(&nueva)
        guard let sucursal else { return nueva }
        nueva.sucursalId = sucursal.id
        nueva.lugar = sucursal.nombre
        nueva.lugarDireccion = sucursal.direccion
        // Los mismos límites del alta (`CreateActivityDto`).
        let campos: [(clave: String, valor: String?, tope: Int)] = [
            ("branchName", sucursal.nombre, 160),
            ("branchNumber", sucursal.numero, 60),
            ("branchCity", sucursal.ciudad, 120),
            ("branchState", sucursal.estado, 120),
            ("branchAddress", sucursal.direccion, 220),
        ]
        for campo in campos {
            if let valor = campo.valor { nueva.payload[campo.clave] = .string(String(valor.prefix(campo.tope))) }
        }
        return nueva
    }

    /// Un lugar escrito a mano que no es una sucursal registrada.
    static func conLugar(_ propuesta: AsistentePropuesta, _ texto: String) -> AsistentePropuesta {
        let lugar = String(limpio(texto).prefix(160))
        if propuesta.sucursalId == nil, lugar == limpio(propuesta.lugar) { return propuesta }
        var nueva = propuesta
        quitarLugar(&nueva)
        guard !lugar.isEmpty else { return nueva }
        nueva.lugar = lugar
        nueva.payload["branchName"] = .string(lugar)
        return nueva
    }

    private static func quitarLugar(_ propuesta: inout AsistentePropuesta) {
        propuesta.sucursalId = nil
        propuesta.lugar = nil
        propuesta.lugarDireccion = nil
        for clave in clavesDeLugar { propuesta.payload.removeValue(forKey: clave) }
        quitarTraslado(&propuesta)
    }

    private static func quitarTraslado(_ propuesta: inout AsistentePropuesta) {
        propuesta.traslado = nil
        for clave in ["destino", "trasladoMin", "trasladoModo"] { propuesta.payload.removeValue(forKey: clave) }
    }

    // MARK: Qué puede recibir cada persona

    /// La lista de la API manda; sin ella (API anterior) valen las reglas locales. Al autoasignarse también vale lo que
    /// uno mismo puede crear (Adam, 21-12-2026).
    static func tiposQueRecibe(_ claves: [String]?, locales: [CoreActivityKind], esUnoMismo: Bool) -> [CoreActivityKind] {
        guard let claves else { return locales }
        let recibe = Set(claves.map { $0.lowercased() })
        return CoreActivityKind.allCases.filter { recibe.contains($0.rawValue) || (esUnoMismo && locales.contains($0)) }
    }

    // MARK: El chat: lo que falta y lo que se contesta

    /// ¿Ya se resolvió en la tarjeta, sin contestarla en el chat?
    static func resuelta(_ pregunta: AsistentePregunta, en propuesta: AsistentePropuesta) -> Bool {
        switch pregunta.clave {
        case "que": return tituloReescrito(propuesta)
        // «Propongo a X, ¿va u otra?»: sigue abierta hasta que se contesta o se cambia a la persona.
        case "quien":
            guard let elegido = propuesta.responsableId else { return false }
            return pregunta.obligatoria || elegido != propuesta.payload["responsableId"]?.intValue
        // Uno nuevo cuenta si lo escribió la persona; el que propuso la IA es justo lo que se está preguntando.
        case "cliente":
            return propuesta.clienteId != nil || (propuesta.clienteNuevo != nil && propuesta.clienteNuevo != propuesta.clienteNuevoOriginal)
        case "proyecto":
            return propuesta.proyectoId != nil || (propuesta.proyectoNuevo != nil && propuesta.proyectoNuevo != propuesta.proyectoNuevoOriginal)
        case "lugar": return !limpio(propuesta.lugar).isEmpty
        // Estas se contestan solas si se tocó ese dato en la tarjeta.
        case "cuando":
            let dia = limpio(propuesta.dia)
            return !dia.isEmpty && !limpio(propuesta.payload["fechaInicio"]?.stringValue).hasPrefix(dia)
        case "falla":
            let dicho = limpio(propuesta.indicaciones)
            return !dicho.isEmpty && dicho != limpio(propuesta.payload["indicaciones"]?.stringValue)
        case "dias": return propuesta.duracionMin != propuesta.duracionOriginalMin
        default: return false
        }
    }

    /// Un renglón vacío no manda a elegir lo que ya se está preguntando arriba.
    static func porElegir(_ propuesta: AsistentePropuesta, _ clave: String) -> String {
        let abierta = propuesta.preguntas.contains { $0.clave == clave && $0.obligatoria && !resuelta($0, en: propuesta) }
        return abierta ? "Contéstalo arriba" : "Elegir…"
    }

    /// El cliente propuesto que todavía se pregunta arriba no se enseña como un hecho.
    static func clientePorConfirmar(_ propuesta: AsistentePropuesta, _ texto: String) -> String {
        let abierta = propuesta.preguntas.contains { $0.clave == "cliente" && $0.obligatoria && !resuelta($0, en: propuesta) }
        if !abierta { return texto }
        if texto == "Sin cliente" { return "Contéstalo arriba" }
        return "\(propuesta.clienteNuevo ?? texto) · por confirmar arriba"
    }

    /// Las que siguen abiertas en alguna tarjeta por crear, en el orden de la API.
    static func preguntasAbiertas(_ preguntas: [AsistentePregunta], en propuestas: [AsistentePropuesta]) -> [AsistentePregunta] {
        preguntas.filter { pregunta in
            pregunta.indices.isEmpty || propuestas.contains { tarjeta in
                !tarjeta.yaCreada
                    && tarjeta.preguntas.contains { $0.id == pregunta.id }
                    && !resuelta(pregunta, en: tarjeta)
            }
        }
    }

    private static func renglones(_ texto: String) -> [String] {
        texto.split(whereSeparator: { $0.isNewline })
            .map { $0.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ") }
            .filter { !$0.isEmpty }
    }

    /// Lo que se manda como respuesta: cada renglón es una frase. Vale una palabra («sí»); nil = no hay nada escrito.
    static func respuestaParaMandar(_ texto: String) -> String? {
        var salida = ""
        for renglon in renglones(texto) {
            if !salida.isEmpty { salida += salida.hasSuffix(".") ? " " : ". " }
            salida += renglon
        }
        return salida.isEmpty ? nil : String(salida.prefix(maxTexto))
    }

    /// Lo que se preguntó y ya se eligió a mano en las tarjetas («Proyecto: CCTV Norte»). Va junto con la respuesta: si no,
    /// al repartir en días la API volvería a preguntar algo ya resuelto. Solo si todas las tarjetas dicen lo mismo.
    static func resueltoAMano(_ preguntas: [AsistentePregunta], en propuestas: [AsistentePropuesta]) -> [String] {
        preguntas.compactMap { pregunta -> String? in
            let suyas = propuestas.filter { tarjeta in
                !tarjeta.yaCreada && tarjeta.preguntas.contains(where: { $0.id == pregunta.id })
            }
            var valores = Set<String>()
            for tarjeta in suyas {
                guard resuelta(pregunta, en: tarjeta) else { return nil }
                switch pregunta.clave {
                case "quien": valores.insert("Lo hace \(limpio(tarjeta.responsableNombre))")
                case "cliente": valores.insert("Cliente: \(limpio(tarjeta.clienteNombre ?? tarjeta.clienteNuevo.map { "\($0) (nuevo)" }))")
                case "proyecto": valores.insert("Proyecto: \(limpio(tarjeta.proyectoNombre ?? tarjeta.proyectoNuevo.map { "\($0) (nuevo)" }))")
                case "lugar": valores.insert("Lugar: \(limpio(tarjeta.lugar))")
                default: return nil
                }
            }
            return valores.count == 1 ? valores.first : nil
        }
    }

    /// La API acepta 24 mensajes: se conservan el pedido original y lo más reciente.
    static let maxMensajes = 24

    static func conversacionParaMandar(_ conversacion: [AsistenteMensaje]) -> [AsistenteMensaje] {
        guard conversacion.count > maxMensajes, let primero = conversacion.first else { return conversacion }
        return [primero] + conversacion.suffix(maxMensajes - 1)
    }

    /// La conversación después de una respuesta de la API: lo que dijo la persona y, si falta algo, lo que se le preguntó.
    static func conTurno(_ conversacion: [AsistenteMensaje], dicho: String, respuesta: AsistenteRespuestaDto) -> [AsistenteMensaje] {
        var nueva = conversacion
        nueva.append(AsistenteMensaje(de: .persona, texto: String(limpio(dicho).prefix(maxTexto))))
        let preguntas = preguntasDe(respuesta.preguntas).map { $0.texto }.joined(separator: "\n")
        let mensaje = textoONada(respuesta.mensaje) ?? textoONada(preguntas)
        if let mensaje { nueva.append(AsistenteMensaje(de: .ia, texto: String(mensaje.prefix(maxTexto)))) }
        return nueva
    }

    /// Todo lo que ha dicho la persona en este pedido, para el formulario normal.
    static func pedidoCompleto(_ conversacion: [AsistenteMensaje]) -> String {
        let dicho = conversacion.filter { $0.de == .persona }.map { $0.texto }.joined(separator: "\n")
        return respuestaParaMandar(dicho) ?? ""
    }

    /// Una API anterior no conoce `conversacion` ni `version` y contesta 400 («El campo «version» no se admite aquí»).
    static func esApiSinChat(_ error: Error) -> Bool {
        guard let api = error as? ApiError, case .http(400, let cuerpo) = api else { return false }
        let texto = cuerpo ?? ""
        return texto.contains("no se admite") || texto.contains("should not exist")
    }

    // MARK: Reemplazar las tarjetas con la nueva lectura

    /// Misma persona, mismo título y mismo día.
    private static func mismaActividad(_ a: AsistentePropuesta, _ b: AsistentePropuesta) -> Bool {
        a.responsableId == b.responsableId && a.dia == b.dia
            && normalizar(OtroLibreRules.limpio(a.titulo)) == normalizar(OtroLibreRules.limpio(b.titulo))
    }

    /// Las tarjetas después de contestar en el chat. La API manda otra vez TODO el pedido: lo ya creado se queda como
    /// creado y no se vuelve a proponer, y lo que la persona ajustó a mano se conserva en la tarjeta que sigue siendo la
    /// misma. `originales` = cada tarjeta como llegó de la IA, por su índice.
    static func reemplazar(
        actuales: [AsistentePropuesta],
        originales: [Int: AsistentePropuesta],
        nuevas: [AsistentePropuesta]
    ) -> [AsistentePropuesta] {
        var libres = actuales
        var lista: [AsistentePropuesta] = []
        for nueva in nuevas {
            // Primero como llegó (pudo cambiar a mano la persona, el título o el día) y luego como quedó.
            let hallada = libres.firstIndex(where: { mismaActividad(nueva, originales[$0.indice] ?? $0) })
                ?? libres.firstIndex(where: { mismaActividad(nueva, $0) })
            guard let posicion = hallada else {
                lista.append(nueva)
                continue
            }
            let anterior = libres.remove(at: posicion)
            if anterior.yaCreada || anterior.creandose {
                lista.append(anterior)
            } else {
                lista.append(conservarAjustes(nueva, anterior: anterior, original: originales[anterior.indice] ?? anterior))
            }
        }
        return libres.filter { $0.yaCreada || $0.creandose } + lista
    }

    /// Lo que se ajustó a mano pasa a la tarjeta nueva, salvo que la respuesta del chat haya cambiado ese mismo dato: vale
    /// lo último que se dijo. Notas, complejidad y encargo se conservan siempre (la IA los redacta distinto cada vez).
    static func conservarAjustes(
        _ nueva: AsistentePropuesta,
        anterior: AsistentePropuesta,
        original: AsistentePropuesta
    ) -> AsistentePropuesta {
        func editado<T: Equatable>(_ campo: KeyPath<AsistentePropuesta, T>) -> Bool {
            anterior[keyPath: campo] != original[keyPath: campo]
        }
        func sigue<T: Equatable>(_ campo: KeyPath<AsistentePropuesta, T>) -> Bool {
            editado(campo) && nueva[keyPath: campo] == original[keyPath: campo]
        }
        var salida = nueva
        if sigue(\.responsableId) {
            salida.responsableId = anterior.responsableId
            salida.responsableNombre = anterior.responsableNombre
            salida.textoResponsable = anterior.textoResponsable
        }
        if sigue(\.titulo) { salida.titulo = anterior.titulo }
        if salida.unico != nil {
            // Con el área fija, el tipo elegido a mano sigue solo si la respuesta quedó en la misma área.
            if sigue(\.unico), let elegido = anterior.tipoElegido { salida = conTipoDelArea(salida, elegido) }
        } else if sigue(\.tipo) {
            salida = conTipo(salida, anterior.tipo)
            salida.subtipo = anterior.subtipo
        } else if sigue(\.subtipo) {
            salida = conSubtipo(salida, anterior.subtipo)
        }
        let otroCliente = sigue(\.clienteId)
        if otroCliente {
            let cliente = anterior.clienteId.map { AsistenteReferencia(id: $0, nombre: anterior.clienteNombre ?? "") }
            salida = conCliente(salida, cliente)
        }
        if sigue(\.clienteNuevo), salida.clienteId == nil, let nuevo = anterior.clienteNuevo { salida = conClienteNuevo(salida, nuevo) }
        if sigue(\.proyectoNuevo), salida.proyectoId == nil, let nuevo = anterior.proyectoNuevo { salida = conProyectoNuevo(salida, nuevo) }
        // Proyecto y lugar son del cliente: si en el chat cambió el cliente, los de antes no pasan.
        if salida.clienteId == anterior.clienteId {
            if otroCliente || sigue(\.proyectoId) {
                salida.proyectoId = anterior.proyectoId
                salida.proyectoNombre = anterior.proyectoNombre
                if anterior.proyectoId != nil { salida.proyectoNuevo = nil }
            }
            if otroCliente || sigue(\.sucursalId) || sigue(\.lugar) {
                quitarLugar(&salida)
                salida.sucursalId = anterior.sucursalId
                salida.lugar = anterior.lugar
                salida.lugarDireccion = anterior.lugarDireccion
                for clave in clavesDeLugar { salida.payload[clave] = anterior.payload[clave] }
            }
        }
        if sigue(\.dia) { salida.dia = anterior.dia }
        if sigue(\.hora) {
            salida.hora = anterior.hora
            salida.horaDicha = anterior.horaDicha
            salida.horaPorEntrada = anterior.horaPorEntrada
        }
        if sigue(\.duracionMin) {
            salida.duracionMin = anterior.duracionMin
            salida.motivoCambioTiempo = anterior.motivoCambioTiempo
        }
        if sigue(\.prioridad) { salida.prioridad = anterior.prioridad }
        if editado(\.complejidad) { salida.complejidad = anterior.complejidad }
        if editado(\.encargo) { salida.encargo = anterior.encargo }
        if editado(\.indicaciones) { salida.indicaciones = anterior.indicaciones }
        return salida
    }

    // MARK: Asignar todas

    /// «Asignar 2» si todas están listas, «Asignar 1 de 2» si a alguna le falta algo y «Solicitar 2 a David Mora» si
    /// ninguna se crea y todas se mandan a autorizar (`pedidos`: las solicitudes de las que están listas).
    static func textoAsignar(listas: Int, total: Int, fallo: Bool, pedidos: [AsistenteSolicitud] = []) -> String {
        if total <= 1 { return fallo ? "Reintentar" : "Asignar" }
        let soloPiden = listas > 0 && pedidos.count == listas
        let verbo = soloPiden ? "Solicitar" : "Asignar"
        guard listas >= total else { return "\(verbo) \(listas) de \(total)" }
        let nombres = Set(pedidos.map { $0.a?.nombre ?? "" })
        if soloPiden, nombres.count == 1, let nombre = nombres.first, !nombre.isEmpty { return "\(verbo) \(total) a \(nombre)" }
        return "\(verbo) \(total)"
    }

    /// Qué le falta a cada una: «Héctor Zamudio y Bruno Alcázar: ¿De qué proyecto es?». Lo mismo para varios va junto.
    static func faltaPorPersona(_ tarjetas: [(propuesta: AsistentePropuesta, motivos: [String])]) -> [String] {
        var orden: [String] = []
        var personas: [String: [String]] = [:]
        for tarjeta in tarjetas where !tarjeta.motivos.isEmpty {
            let motivo = tarjeta.motivos.joined(separator: " ")
            let quien = textoONada(tarjeta.propuesta.responsableNombre) ?? textoONada(tarjeta.propuesta.textoResponsable) ?? "Sin persona"
            if personas[motivo] == nil { orden.append(motivo) }
            if personas[motivo]?.contains(quien) != true { personas[motivo, default: []].append(quien) }
        }
        return orden.map { "\(enLista(personas[$0] ?? [])): \($0)" }
    }

    /// Si solo faltan las preguntas que ya se ven arriba, no se repiten: «Falta 1 dato: contéstalo arriba.», como en la web.
    static func soloFaltaArriba(motivos: [String], arriba: [String]) -> String? {
        var preguntas: [String] = []
        for texto in arriba where !texto.isEmpty && !preguntas.contains(texto) && motivos.contains(where: { $0.contains(texto) }) {
            preguntas.append(texto)
        }
        guard !preguntas.isEmpty else { return nil }
        for motivo in motivos {
            let resto = preguntas.reduce(motivo) { $0.replacingOccurrences(of: $1, with: "") }
            if !resto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return nil }
        }
        return preguntas.count == 1 ? "Falta 1 dato: contéstalo arriba." : "Faltan \(preguntas.count) datos: contéstalos arriba."
    }

    /// «Ana», «Ana y Luis», «Ana, Luis y Eva».
    private static func enLista(_ nombres: [String]) -> String {
        guard nombres.count > 1, let ultimo = nombres.last else { return nombres.first ?? "" }
        return "\(nombres.dropLast().joined(separator: ", ")) y \(ultimo)"
    }

    /// La lista de personas con quien escribe al final: `users/assignable` nunca lo trae.
    static func conQuienEscribe(_ personas: [AsistentePersona], yo: AsistentePersona?) -> [AsistentePersona] {
        guard let yo else { return personas }
        return personas.filter { $0.id != yo.id } + [yo]
    }

    /// Encargo según quien recibe (`reglaEncargo` de la web): Luis o Antonio + servicio = despacho; Luis + tarea,
    /// proyecto o comercial = ejecución; David, Luis, Antonio y Josué eligen; a los demás no se les pone.
    /// Sin correo (todavía no se sabe quién es) se respeta lo que traía la propuesta.
    static func reglaEncargo(tipo: CoreActivityKind, destinoEmail: String?, elegido: CoreAssignmentCharge?) -> AsistenteEncargoRegla {
        let correo = limpio(destinoEmail)
        if correo.isEmpty {
            return AsistenteEncargoRegla(valor: elegido, fijo: false, ofrecer: false)
        }
        if CoreActivityRules.forcesDespachoOnly(correo, kind: tipo) {
            return AsistenteEncargoRegla(valor: .despacho, fijo: true, ofrecer: false)
        }
        if CoreActivityRules.forcesEjecucionOnly(correo, kind: tipo) {
            return AsistenteEncargoRegla(valor: .ejecucion, fijo: true, ofrecer: false)
        }
        if CoreActivityRules.canOfferAssignmentCharge(correo) {
            return AsistenteEncargoRegla(valor: elegido, fijo: false, ofrecer: true)
        }
        return AsistenteEncargoRegla(valor: nil, fijo: false, ofrecer: false)
    }

    // MARK: Cuándo

    private static let nombresDia = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
    private static let nombresMes = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// Calendario en UTC solo para contar días de un texto AAAA-MM-DD (sin zona que lo corra).
    private static let calendarioDeDias: Calendar = {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "UTC") ?? .current
        return calendario
    }()

    /// «2026-12-05» → esa fecha a mediodía UTC; nil si no es un día que exista.
    static func fechaDeDia(_ dia: String?) -> Date? {
        let texto = limpio(dia)
        guard texto.count == 10 else { return nil }
        let partes = texto.split(separator: "-")
        guard partes.count == 3,
              let anio = Int(partes[0]), let mes = Int(partes[1]), let numero = Int(partes[2]) else { return nil }
        var componentes = DateComponents()
        componentes.year = anio
        componentes.month = mes
        componentes.day = numero
        componentes.hour = 12
        guard let fecha = calendarioDeDias.date(from: componentes) else { return nil }
        // El calendario «ajusta» un 31 de febrero: se descarta lo que no vuelve igual.
        let vuelta = calendarioDeDias.dateComponents([.year, .month, .day], from: fecha)
        return vuelta.year == anio && vuelta.month == mes && vuelta.day == numero ? fecha : nil
    }

    /// El día siguiente de un AAAA-MM-DD.
    static func diaSiguiente(_ dia: String) -> String? {
        guard let fecha = fechaDeDia(dia),
              let siguiente = calendarioDeDias.date(byAdding: .day, value: 1, to: fecha) else { return nil }
        let c = calendarioDeDias.dateComponents([.year, .month, .day], from: siguiente)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// «Hoy, 09:00» · «Mañana, 10:00» · «vie 6 nov, 16:30» · «Sin día». Hora de 24 h, como toda la app.
    static func textoCuando(dia: String?, hora: String?, hoy: String) -> String {
        guard let dia, let fecha = fechaDeDia(dia) else { return "Sin día" }
        let nombre: String
        if dia == hoy {
            nombre = "Hoy"
        } else if dia == diaSiguiente(hoy) {
            nombre = "Mañana"
        } else {
            let c = calendarioDeDias.dateComponents([.weekday, .day, .month], from: fecha)
            let semana = nombresDia[max(0, min(6, (c.weekday ?? 1) - 1))]
            let mes = nombresMes[max(0, min(11, (c.month ?? 1) - 1))]
            nombre = "\(semana) \(c.day ?? 1) \(mes)"
        }
        let horaTexto = limpio(hora)
        return horaTexto.isEmpty ? nombre : "\(nombre), \(horaTexto)"
    }

    /// «30 min» · «1 h» · «1 h 30 min» · «Sin tiempo».
    static func textoDuracion(_ minutos: Int?) -> String {
        guard let minutos, minutos > 0 else { return "Sin tiempo" }
        return NxFormat.duracion(minutos: minutos)
    }

    /// La hora con que se va a crear: la elegida o, si nadie la dijo, la entrada de quien ejecuta (10:00 si no se sabe).
    static func horaEfectiva(_ propuesta: AsistentePropuesta, entrada: String?) -> String? {
        guard propuesta.dia != nil else { return nil }
        return horaValida(propuesta.hora) ?? CoreActivityRules.horaDeEntrada(entrada)
    }

    /// Día y hora de México → instante ISO en UTC (`2026-12-04T15:30:00.000Z`).
    static func aIso(dia: String, hora: String?) -> String? {
        guard fechaDeDia(dia) != nil else { return nil }
        let partesDia = dia.split(separator: "-").compactMap { Int($0) }
        let partesHora = (horaValida(hora) ?? CoreActivityRules.horaPorOmision).split(separator: ":").compactMap { Int($0) }
        guard partesDia.count == 3, partesHora.count == 2,
              (0...23).contains(partesHora[0]), (0...59).contains(partesHora[1]) else { return nil }
        var componentes = DateComponents()
        componentes.year = partesDia[0]
        componentes.month = partesDia[1]
        componentes.day = partesDia[2]
        componentes.hour = partesHora[0]
        componentes.minute = partesHora[1]
        guard let fecha = NxFormat.calendar.date(from: componentes) else { return nil }
        return NxFormat.isoString(fecha)
    }

    // MARK: El cuerpo de POST /activities

    private static let camposFecha = ["fechaInicio", "fechaEntregaEsperada", "fechaMaxima", "periodoInicio", "periodoFin"]

    /// El cuerpo final: el de la IA con lo que la persona corrigió. Mismo mapeo que la API y que «Asignar
    /// actividad» para `coreKind`, `activityType`, `ticketType` y `ticketTypeCustom`.
    static func payloadFinal(
        _ propuesta: AsistentePropuesta,
        entradaDelResponsable: String? = nil,
        destinoEmail: String? = nil
    ) -> [String: AsistenteJson] {
        var salida = propuesta.payload
        let tipo = propuesta.tipo
        if let responsable = propuesta.responsableId { salida["responsableId"] = .int(responsable) }
        if let unico = propuesta.unico {
            // Con el área fija, lo que nadie cambió viaja como lo mandó la API.
            salida["tipoClave"] = .string(unico.clave)
            if let elegido = propuesta.tipoElegido {
                salida["coreKind"] = .string(tipo.rawValue)
                salida["activityType"] = .string(conProyecto(tipo) ? "CLIENT" : "INTERNAL")
                salida["ticketType"] = .string(elegido.ticketType)
                if let otro = elegido.ticketTypeCustom { salida["ticketTypeCustom"] = .string(otro) } else { salida.removeValue(forKey: "ticketTypeCustom") }
            }
            // El cliente y el proyecto nuevos los abre la API al crear, con las mismas reglas que la web.
            for clave in ["clienteNuevo", "proyectoNuevo", "proyectoNuevoClienteFinalId"] { salida.removeValue(forKey: clave) }
            if propuesta.clienteId == nil, let nuevo = propuesta.clienteNuevo { salida["clienteNuevo"] = .string(nuevo) }
            if propuesta.proyectoId == nil, let nuevo = propuesta.proyectoNuevo {
                salida["proyectoNuevo"] = .string(nuevo)
                if propuesta.clienteId == nil, propuesta.clienteNuevo == nil, let dueno = propuesta.clienteDelProyecto {
                    salida["proyectoNuevoClienteFinalId"] = .int(dueno.id)
                }
            }
        } else {
        salida["coreKind"] = .string(tipo.rawValue)
        salida["activityType"] = .string(conProyecto(tipo) ? "CLIENT" : "INTERNAL")
        salida["ticketType"] = .string(ticketTypeDe(propuesta))
        switch tipo {
        case .comercial:
            salida["ticketTypeCustom"] = .string("COMERCIAL")
        case .administrativa:
            salida["ticketTypeCustom"] = .string("ADMINISTRATIVA")
        case .tarea:
            if let subtipo = propuesta.subtipo { salida["ticketTypeCustom"] = .string(subtipo) } else { salida.removeValue(forKey: "ticketTypeCustom") }
        default:
            salida.removeValue(forKey: "ticketTypeCustom")
        }
        }
        if let cliente = propuesta.clienteId { salida["clientId"] = .int(cliente) } else { salida.removeValue(forKey: "clientId") }
        // El proyecto se conserva con cualquier tipo: una tarea o un levantamiento también son de un proyecto. Al cambiar
        // de cliente ya se quitó (`conCliente`), así que aquí siempre es del cliente final.
        if let proyecto = propuesta.proyectoId {
            let otro = salida["projectId"]?.intValue != proyecto
            if otro || !(conProyecto(tipo) || tipo == .servicio) { salida.removeValue(forKey: "projectMilestoneId") }
            if salida["proyectoPropuestoId"]?.intValue != proyecto { salida.removeValue(forKey: "proyectoPropuestoId") }
            salida["projectId"] = .int(proyecto)
        } else {
            for clave in ["projectId", "proyectoPropuestoId", "projectMilestoneId"] { salida.removeValue(forKey: clave) }
        }
        salida["titulo"] = .string(String(limpio(propuesta.titulo).prefix(200)))
        let notas = limpio(propuesta.indicaciones)
        if notas.isEmpty { salida.removeValue(forKey: "indicaciones") } else { salida["indicaciones"] = .string(String(notas.prefix(4000))) }
        salida["prioridad"] = .string(propuesta.prioridad)
        if let minutos = propuesta.duracionMin, minutos > 0 {
            salida["tiempoEstimadoMin"] = .int(min(minutos, topeMin))
        } else {
            salida.removeValue(forKey: "tiempoEstimadoMin")
        }
        if let complejidad = propuesta.complejidad {
            salida["complejidad"] = .string(complejidad.rawValue)
            salida["complejidadSugerida"] = propuesta.payload["complejidadSugerida"] ?? .string(complejidad.rawValue)
        }
        if pideMotivoDeTiempo(propuesta), CoreTiempoEstandar.motivoValido(propuesta.motivoCambioTiempo) {
            salida["estandarCambiadoMotivo"] = .string(String(limpio(propuesta.motivoCambioTiempo).prefix(300)))
        } else {
            salida.removeValue(forKey: "estandarCambiadoMotivo")
        }
        // Fechas como el formulario: inicio = entrega = máxima (la hora «a más tardar» si la hay). Sin día no se manda ninguna.
        if let dia = propuesta.dia {
            let horaInicio = horaValida(propuesta.hora) ?? CoreActivityRules.horaDeEntrada(entradaDelResponsable)
            if let inicio = aIso(dia: dia, hora: horaInicio) {
                let limite = compromisoVigente(propuesta, horaInicio: horaInicio).flatMap { aIso(dia: dia, hora: $0) } ?? inicio
                for clave in camposFecha { salida.removeValue(forKey: clave) }
                salida["fechaInicio"] = .string(inicio)
                salida["fechaEntregaEsperada"] = .string(limite)
                salida["fechaMaxima"] = .string(limite)
            }
        }
        let regla = reglaEncargo(tipo: tipo, destinoEmail: destinoEmail, elegido: propuesta.encargo)
        if let encargo = regla.valor {
            salida["assignmentCharge"] = .string(encargo.rawValue)
        } else {
            salida.removeValue(forKey: "assignmentCharge")
        }
        return salida
    }

    private static func ticketTypeDe(_ propuesta: AsistentePropuesta) -> String {
        switch propuesta.tipo {
        case .obra:
            return "INSTALACION"
        case .servicio:
            return propuesta.subtipo ?? "PREVENTIVO"
        case .proyecto:
            let original = limpio(propuesta.payload["ticketType"]?.stringValue)
            return propuesta.tipoOriginal == .proyecto && !original.isEmpty ? original : "PREVENTIVO"
        case .tarea, .comercial, .administrativa:
            return "OTRO"
        }
    }

    /// «A más tardar» solo vale si es después de la hora de inicio (como en el formulario).
    private static func compromisoVigente(_ propuesta: AsistentePropuesta, horaInicio: String) -> String? {
        guard let compromiso = propuesta.compromiso,
              CoreActivityRules.compromisoValido(hora: horaInicio, compromiso: compromiso) else { return nil }
        return compromiso
    }

    /// Pide el motivo solo cuando la persona cambió un tiempo que había estimado la tabla.
    static func pideMotivoDeTiempo(_ propuesta: AsistentePropuesta) -> Bool {
        guard propuesta.duracionEstimada, let minutos = propuesta.duracionMin else { return false }
        return minutos != propuesta.duracionOriginalMin
    }

    // MARK: Qué impide crearla

    /// Lo que falta para poder crearla, con las reglas de «Asignar actividad». Vacío = lista para crear.
    /// `permitidos` = los tipos que quien asigna puede dar a esa persona (nil = no se sabe). `proyectos` = cuántos
    /// proyectos se le pueden elegir (nil = no se sabe).
    static func bloqueos(
        _ propuesta: AsistentePropuesta,
        permitidos: [CoreActivityKind]? = nil,
        destinoEmail: String? = nil,
        paraMi: Bool = false,
        proyectos: Int? = nil,
        altas: AsistenteAltas? = nil
    ) -> [String] {
        let tipo = propuesta.tipo
        // Lo que preguntó la API va con sus palabras; lo que ya dice una pregunta no se repite abajo.
        let abiertas = propuesta.preguntas.filter { $0.obligatoria && !resuelta($0, en: propuesta) }
        let preguntadas = Set(abiertas.map { $0.clave })
        var motivos = abiertas.map { $0.texto }
        if let duda = dudaPendiente(propuesta) {
            motivos.append("Antes de crearla: \(duda) Respóndela aquí abajo o escribe un título que diga de qué es.")
        }
        if propuesta.aclarando { motivos.append("Entendiendo tu respuesta…") }
        if propuesta.responsableId == nil && !preguntadas.contains("quien") { motivos.append("Elige a quién se le asigna.") }
        if tipo == .servicio && propuesta.clienteId == nil && !preguntadas.contains("cliente")
            && !(propuesta.unico != nil && propuesta.clienteNuevo != nil) {
            if let nuevo = propuesta.clienteNuevo {
                motivos.append("«\(nuevo)» no está registrado: dalo de alta en Clientes o elige otro.")
            } else {
                motivos.append("Un servicio necesita un cliente registrado.")
            }
        }
        if let pedido = solicitud(propuesta, altas), pedido.a == nil {
            motivos.append("No puedes crear \(pedido.esCliente ? "clientes" : "proyectos"): elige uno que ya exista o pídeselo a tu superior.")
        }
        if propuesta.unico != nil {
            if llevaProyecto(propuesta) && propuesta.proyectoId == nil && !preguntadas.contains("proyecto") {
                if propuesta.proyectoNuevo == nil {
                    motivos.append("Elige el proyecto.")
                } else if propuesta.clienteId == nil && propuesta.clienteNuevo == nil && propuesta.clienteDelProyecto == nil && !preguntadas.contains("cliente") {
                    motivos.append("El proyecto nuevo necesita un cliente.")
                }
            }
        } else if conProyecto(tipo) && propuesta.proyectoId == nil && !preguntadas.contains("proyecto") {
            motivos.append(proyectos == 0
                ? "Este cliente no tiene un proyecto activo: cambia el cliente o el tipo, o usa el formulario normal."
                : "Elige el proyecto.")
        }
        if (tipo == .servicio || tipo == .obra) && propuesta.dia == nil {
            motivos.append(tipo == .servicio ? "Indica el día del servicio." : "Indica el día de la obra.")
        }
        // Al autoasignarse el tiempo lo fija el sistema (como el formulario de autoasignación): no se pide.
        if !paraMi && (propuesta.duracionMin ?? 0) <= 0 { motivos.append("Indica cuánto tiempo toma.") }
        if !paraMi && pideMotivoDeTiempo(propuesta) && !CoreTiempoEstandar.motivoValido(propuesta.motivoCambioTiempo) {
            motivos.append("Indica por qué cambias el tiempo estimado.")
        }
        if limpio(propuesta.titulo).isEmpty { motivos.append("Escribe el título.") }
        if propuesta.unico == nil && tipo == .tarea && limpio(propuesta.subtipo).isEmpty { motivos.append("Elige qué tarea es.") }
        if !paraMi, propuesta.responsableId != nil, limpio(destinoEmail) != "" {
            let regla = reglaEncargo(tipo: tipo, destinoEmail: destinoEmail, elegido: propuesta.encargo)
            if regla.ofrecer && propuesta.encargo == nil {
                motivos.append("Elige si la hace en persona o la reparte a su equipo.")
            }
        }
        if let permitidos, propuesta.responsableId != nil, !permitidos.contains(tipo) {
            motivos.append("A esta persona no se le puede asignar \(tipo.title.lowercased()).")
        }
        return motivos
    }

    /// Como «Asignar actividad»: el responsable queda como LEAD con su tiempo estimado (`horasPlan`, con el que
    /// se avisa si se excede) y en el despacho de un servicio a Luis o Antonio, con el cupo; quienes lo acompañan
    /// entran como TECNICO con el mismo tiempo.
    static func pasosEquipo(
        _ propuesta: AsistentePropuesta,
        payload: [String: AsistenteJson],
        destinoEmail: String?
    ) -> [AsistentePasoEquipo] {
        guard let responsable = payload["responsableId"]?.intValue, responsable > 0,
              let minutos = payload["tiempoEstimadoMin"]?.doubleValue, minutos > 0 else { return [] }
        let horas = (minutos / 60 * 100).rounded() / 100
        let nota: String? = CoreActivityRules.forcesDespachoOnly(destinoEmail, kind: propuesta.tipo)
            ? CoreActivityRules.dispatchHeadcountNote(propuesta.cupo ?? 1, extra: nil)
            : nil
        var pasos = [AsistentePasoEquipo(userId: responsable, rol: "LEAD", horasPlan: horas, indicaciones: nota)]
        for ayudante in propuesta.ayudantes where ayudante.id != responsable && !pasos.contains(where: { $0.userId == ayudante.id }) {
            pasos.append(AsistentePasoEquipo(userId: ayudante.id, rol: "TECNICO", horasPlan: horas, indicaciones: nil))
        }
        return pasos
    }

    /// A quiénes les valen los kits de herramientas de esta OT: el responsable y quienes lo acompañan (como la web y Android).
    static func usuariosDelKit(_ propuesta: AsistentePropuesta, payload: [String: AsistenteJson]) -> [Int] {
        var candidatos: [Int] = []
        if let responsable = payload["responsableId"]?.intValue ?? propuesta.responsableId { candidatos.append(responsable) }
        candidatos.append(contentsOf: propuesta.ayudantes.map { $0.id })
        var ids: [Int] = []
        for id in candidatos where id > 0 && !ids.contains(id) {
            ids.append(id)
        }
        return ids
    }

    /// Lo que se le dice a quien asigna cuando la actividad ya existe pero algo de lo que la IA propuso no se guardó
    /// (puntos de foto, herramientas o equipo). nil = todo quedó. `equipo` es el motivo del fallo del equipo.
    static func avisoPosterior(sinPuntos: Bool, sinHerramientas: Bool, equipo: String?) -> String? {
        var frases: [String] = []
        var faltan: [String] = []
        if sinPuntos { faltan.append("los puntos de foto") }
        if sinHerramientas { faltan.append("las herramientas") }
        if !faltan.isEmpty {
            let agregar = faltan == ["las herramientas"] ? "Agrégalas" : "Agrégalos"
            frases.append("La actividad se creó, pero no se guardaron \(faltan.joined(separator: " ni ")). \(agregar) desde la actividad.")
        }
        if let equipo {
            // Los motivos de la API suelen traer su propio punto final: se quita para no escribir «..».
            var motivo = limpio(equipo)
            while motivo.hasSuffix(".") { motivo.removeLast() }
            let detalle = motivo.isEmpty ? "" : ": \(motivo)"
            let inicio = frases.isEmpty ? "La actividad se creó, pero no se guardó el equipo" : "Tampoco se guardó el equipo"
            frases.append("\(inicio)\(detalle). Ponlo desde la actividad.")
        }
        return frases.isEmpty ? nil : frases.joined(separator: " ")
    }

    // MARK: Voz

    /// Qué hizo el dedo sobre el micrófono: se quedó, deslizó arriba (bloquear) o a la izquierda (cancelar).
    enum GestoMicrofono: Equatable {
        case mantener, bloquear, cancelar
    }

    /// `dx` y `dy` = cuánto se movió el dedo desde que se pulsó el micrófono, en puntos (derecha y abajo, positivos).
    static func gesto(dx: Double, dy: Double) -> GestoMicrofono {
        let izquierda = -dx
        let arriba = -dy
        if izquierda > umbralGesto && izquierda > arriba { return .cancelar }
        if arriba > umbralGesto { return .bloquear }
        return .mantener
    }

    /// Decibeles del micrófono (−160 es silencio, 0 el máximo) → altura de una barra de 0.06 a 1. Lo que está
    /// por debajo de −50 dB se dibuja como silencio.
    static func nivelDeOnda(decibeles: Double) -> Double {
        let normal = min(max((decibeles + 50) / 50, 0), 1)
        return 0.06 + 0.94 * normal
    }

    /// Una onda fija para las capturas del demo (`NEXARA_DEMO_ASISTENTE=escuchando`): sube y baja sin azar.
    static func ondaDeMuestra(barras: Int) -> [Double] {
        (0..<max(barras, 0)).map { indice in
            let fase = Double(indice) * 0.55
            return 0.2 + 0.7 * abs(sin(fase) * cos(fase * 0.37))
        }
    }

    /// «0:07» · «1:32».
    static func temporizador(ms: Int) -> String {
        let total = max(0, ms) / 1000
        let segundos = total % 60
        return "\(total / 60):\(segundos < 10 ? "0" : "")\(segundos)"
    }

    /// ¿Vale la pena subirla? Un toque sin querer no se transcribe.
    static func grabacionUtil(ms: Int) -> Bool {
        ms >= minGrabacionMs
    }

    /// Lo que se interpreta: el texto escrito o dictado con los espacios y saltos de línea juntos; nil = no se manda.
    static func textoParaInterpretar(_ texto: String) -> String? {
        let compacto = texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        return compacto.count >= 3 ? compacto : nil
    }

    /// Al contestar, lo dictado va en su propio renglón, después de lo que ya estaba escrito.
    static func unirRespuesta(actual: String, dictado: String) -> String {
        [actual, dictado]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: "\n")
    }

    /// El dictado se SUMA a lo ya escrito, no lo borra.
    static func unirDictado(actual: String, dictado: String) -> String {
        let a = limpio(actual)
        let d = limpio(dictado)
        if d.isEmpty { return a }
        if a.isEmpty { return d }
        return "\(a) \(d)"
    }

    // MARK: De la API

    static func decodificarRespuesta(_ data: Data) throws -> AsistenteRespuestaDto {
        do {
            return try JSONDecoder().decode(AsistenteRespuestaDto.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    static func acceso(_ estado: AsistenteEstadoDto?) -> AsistenteAcceso {
        guard let estado else { return .desconocido }
        if estado.disponible == true { return .disponible }
        if estado.paraMi == true { return .paraMi }
        let mensaje = limpio(estado.mensaje)
        if estado.motivo == "ia_no_disponible" || !mensaje.isEmpty {
            return .sinIa(mensaje: mensaje.isEmpty ? nil : mensaje)
        }
        return .sinAcceso
    }

    // MARK: Mensajes por estado

    enum Falla: Equatable {
        case sinIa, sinConexion, tardo, sinMicrofono, grabacion, otra
    }

    /// Frases en español; la de la API (403 / «IA no disponible») va tal cual cuando existe y no habla de
    /// variables de entorno del servidor (eso no es para quien asigna).
    static func mensaje(_ falla: Falla, delServidor: String? = nil) -> String {
        switch falla {
        case .sinIa:
            return mensajeSinIa(delServidor: delServidor)
        case .sinConexion:
            return "Sin conexión. Tu texto se conserva: reintenta cuando tengas señal."
        case .tardo:
            return "La IA tardó demasiado en contestar. Inténtalo de nuevo."
        case .sinMicrofono:
            return "Sin permiso del micrófono. Puedes escribir el encargo o dar el permiso en Ajustes."
        case .grabacion:
            return "No se pudo grabar. Escribe el encargo o inténtalo otra vez."
        case .otra:
            let texto = limpio(delServidor)
            return texto.isEmpty ? "No se pudo interpretar. Inténtalo de nuevo." : texto
        }
    }

    static func mensajeSinIa(delServidor: String?) -> String {
        let texto = limpio(delServidor)
        if texto.isEmpty || hablaDeConfiguracion(texto) { return mensajeSinIaPorOmision }
        return texto
    }

    /// Los mensajes de despliegue («falta ANTHROPIC_API_KEY en el entorno del servidor») no son para la persona.
    private static func hablaDeConfiguracion(_ texto: String) -> Bool {
        let t = texto.uppercased()
        return ["ANTHROPIC", "CLAUDE_BASE_URL", "TRANSCRIPTOR_URL", "ENTORNO DEL SERVIDOR"].contains { t.contains($0) }
    }

    /// Título de la pantalla «IA no disponible»: no repite la frase de la API como título y como cuerpo.
    static func tituloSinIa(mensaje: String) -> String {
        limpio(mensaje).lowercased().hasPrefix("la ia no está disponible") ? "Sin IA por ahora" : "La IA no está disponible"
    }

    /// El servidor no pudo ahora, no es que el audio esté mal: mandarlo otra vez puede servir (gemela en Android).
    static func sirveOtroIntento(_ codigo: Int) -> Bool { codigo >= 500 || codigo == 408 || codigo == 429 }

    /// Qué falla es y qué se le dice a la persona. `transcribiendo`: un 503 del dictado no es «la IA no está»,
    /// es que el transcriptor no respondió: se queda en la hoja y se puede escribir.
    static func clasificar(_ error: Error, transcribiendo: Bool = false) -> (falla: Falla, mensaje: String) {
        if let propio = error as? AsistenteIaError {
            switch propio {
            case .sinConexion: return (.sinConexion, mensaje(.sinConexion))
            case .respuestaInvalida: return (.otra, mensaje(.otra))
            }
        }
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, let cuerpo):
                let servidor = ApiError.parseServerErrorBody(cuerpo)
                if codigo == 403 || codigo == 503 {
                    if transcribiendo {
                        let texto = limpio(servidor)
                        let sinConfig = texto.isEmpty || hablaDeConfiguracion(texto)
                        return (.otra, sinConfig ? "El dictado no está disponible ahora: escribe el encargo." : texto)
                    }
                    return (.sinIa, mensaje(.sinIa, delServidor: servidor))
                }
                return (.otra, api.toUserMessage(fallback: mensaje(.otra)))
            case .transport(let interno):
                return porRed(interno)
            case .decoding:
                return (.otra, "La respuesta del servidor no se entendió. Inténtalo de nuevo.")
            case .invalidURL:
                return (.otra, mensaje(.otra))
            }
        }
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain {
            return porRed(error)
        }
        return (.otra, error.toUserMessage(fallback: mensaje(.otra)))
    }

    /// Un fallo de red: si fue por esperar demasiado, «tardó»; si no, «sin conexión».
    private static func porRed(_ error: Error) -> (falla: Falla, mensaje: String) {
        if esTiempoAgotado(error) {
            return (.tardo, mensaje(.tardo))
        }
        return (.sinConexion, mensaje(.sinConexion))
    }

    private static func esTiempoAgotado(_ error: Error) -> Bool {
        let ns = error as NSError
        return ns.domain == NSURLErrorDomain && ns.code == NSURLErrorTimedOut
    }
}
