import Foundation

/// Reuniones: convocar, grabar y la minuta con IA en el iPhone (Adam, 20-12-2026: «no puedes crear reuniones ni
/// videollamadas ni grabar reuniones… como en la web»). Mismo contrato que la web (`lib/meetings-api.ts`,
/// `lib/grabacion-api.ts`) y que `meetings.controller.ts` / `grabacion.controller.ts` de la API:
///
/// | Acción                   | Endpoint                                                        |
/// |--------------------------|-----------------------------------------------------------------|
/// | De qué es (opciones)     | `GET reuniones/de-que-es/opciones`                              |
/// | Gente a convocar         | `GET chat/colleagues?todos=1`                                   |
/// | Nueva reunión            | `POST reuniones` · `PUT reuniones/:id/invitados`                |
/// | Editar / cancelar        | `PATCH reuniones/:id`                                           |
/// | Cerrar                   | `POST reuniones/:id/cerrar`                                     |
/// | Pasar lista              | `PUT reuniones/:id/asistencia`                                  |
/// | Acuerdos a mano          | `POST reuniones/:id/acuerdos` · `PATCH reuniones/:id/acuerdos/:agId` |
/// | Videollamada             | `POST llamadas/reuniones/:id/videollamada`                      |
/// | Grabar                   | `POST grabaciones-reuniones/:id/partes` (una cada ~20 s)        |
/// | Estado de la grabación   | `GET grabaciones-reuniones/:id`                                 |
/// | Minuta                   | `POST …/concluir` · `POST …/regenerar` · `PUT …/minuta` · `POST …/texto` |
/// | Acuerdos de la minuta    | `POST grabaciones-reuniones/:id/acuerdos`                       |
/// | Enviar · borrar          | `POST …/enviar` · `DELETE grabaciones-reuniones/:id`            |
///
/// Todo lo que cambia algo es SOLO EN LÍNEA (`ApiClient.isOnlineOnly`): encolado, una reunión o un acuerdo caería
/// horas después sobre algo que ya cambió. Las partes de audio tienen su propia cola con archivos en disco
/// (`MotorGrabacionReunion`).
///
/// La lectura es tolerante: un campo que la API deje de mandar o mande raro no tumba la pantalla.

// MARK: - Lectura tolerante de JSON

enum ReunionLectura {
    static func mapa(_ data: Data) -> [String: Any] {
        ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any]) ?? [:]
    }

    static func texto(_ valor: Any?) -> String {
        guard let s = valor as? String else { return "" }
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func textoOpcional(_ valor: Any?) -> String? {
        let t = texto(valor)
        return t.isEmpty ? nil : t
    }

    static func entero(_ valor: Any?) -> Int? {
        if let n = valor as? NSNumber { return n.intValue }
        if let s = valor as? String, let n = Int(s.trimmingCharacters(in: .whitespaces)) { return n }
        return nil
    }

    static func booleano(_ valor: Any?) -> Bool? {
        if let b = valor as? Bool { return b }
        if let n = valor as? NSNumber { return n.boolValue }
        return nil
    }

    static func objeto(_ valor: Any?) -> [String: Any]? { valor as? [String: Any] }

    static func objetos(_ valor: Any?) -> [[String: Any]] {
        (valor as? [Any])?.compactMap { $0 as? [String: Any] } ?? []
    }

    static func textos(_ valor: Any?) -> [String] {
        (valor as? [Any])?.compactMap { ($0 as? String)?.nilSiVacio } ?? []
    }

    /// `{ id, nombre }` → persona; `nil` si no trae id.
    static func persona(_ valor: Any?) -> PersonaAsignable? {
        guard let m = valor as? [String: Any], let id = entero(m["id"]) else { return nil }
        return PersonaAsignable(id: id, nombre: texto(m["nombre"]))
    }
}

// MARK: - De qué es

/// Una opción para «De qué es»: un proyecto o un cliente.
struct ReunionOpcion: Identifiable, Hashable {
    let id: Int
    let nombre: String
    /// El cliente del proyecto, si se sabe.
    var detalle: String? = nil
}

/// Lo que ofrece `GET reuniones/de-que-es/opciones`: proyectos, clientes de servicio y clientes finales.
struct ReunionOpciones: Hashable {
    var proyectos: [ReunionOpcion] = []
    var clientesServicio: [ReunionOpcion] = []
    var clientesFinales: [ReunionOpcion] = []

    init() {}

    init(mapa: [String: Any]) {
        func leer(_ clave: String) -> [ReunionOpcion] {
            ReunionLectura.objetos(mapa[clave]).compactMap { fila -> ReunionOpcion? in
                guard let id = ReunionLectura.entero(fila["id"]) else { return nil }
                let nombre = ReunionLectura.texto(fila["nombre"])
                guard !nombre.isEmpty else { return nil }
                var cliente = ReunionLectura.textoOpcional(fila["cliente"])
                if cliente == nil, let m = ReunionLectura.objeto(fila["cliente"]) {
                    cliente = ReunionLectura.textoOpcional(m["nombre"])
                }
                return ReunionOpcion(id: id, nombre: nombre, detalle: cliente)
            }
        }
        proyectos = leer("proyectos")
        clientesServicio = leer("clientesServicio")
        clientesFinales = leer("clientesFinales")
    }
}

/// Una persona a la que se puede convocar (`GET chat/colleagues?todos=1`).
struct ReunionPersona: Identifiable, Hashable {
    let id: Int
    let nombre: String
    var puesto: String? = nil
    var avatarUrl: String? = nil
}

// MARK: - Cuerpos que se mandan

struct ReunionDeQueEsCuerpo: Encodable, Hashable {
    var destino: String
    var id: Int?
}

struct ReunionNuevaCuerpo: Encodable {
    var tipo: String
    var titulo: String?
    var fecha: String
    var horaInicio: String?
    var agenda: String?
    var asistentes: [Int]?
    var deQueEs: ReunionDeQueEsCuerpo?
    /// Avisar a los convocados en su teléfono.
    var avisar: Bool? = nil
}

struct ReunionCambioCuerpo: Encodable {
    var titulo: String?
    var fecha: String?
    var horaInicio: String?
    var agenda: String?
    var estado: String?
    var deQueEs: ReunionDeQueEsCuerpo?
    /// Avisar del cambio de día u hora, o de que se canceló.
    var avisar: Bool? = nil
}

struct ReunionInvitadoCuerpo: Encodable, Hashable, Identifiable {
    var nombre: String
    var empresa: String?
    var puesto: String?
    var correo: String?

    var id: String { "\(nombre)|\(empresa ?? "")".lowercased() }
}

struct ReunionAsistenciaCuerpo: Encodable, Hashable {
    var userId: Int
    var asistio: Bool
}

/// Corregir un acuerdo guardado (`PATCH reuniones/:id/acuerdos/:agId`): lo que no va, no cambia.
struct ReunionAcuerdoCambio: Encodable, Equatable {
    var estado: String? = nil
    var descripcion: String? = nil
    var responsableId: Int? = nil
    var fechaCompromiso: String? = nil
}

struct ReunionAcuerdoCuerpo: Encodable, Equatable {
    var tipo: String
    var descripcion: String
    var responsableId: Int?
    var fechaCompromiso: String?
    var crearActividad: Bool?
}

/// Un renglón de lo que se confirma de la minuta (`POST grabaciones-reuniones/:id/acuerdos`).
struct MinutaAcuerdoCuerpo: Encodable, Hashable {
    var tipo: String
    var descripcion: String
    var responsableId: Int?
    var fechaCompromiso: String?
    var prioridad: String
    var crearActividad: Bool
}

/// Lo que se puede corregir a mano de la minuta (`PUT grabaciones-reuniones/:id/minuta`). Los temas van por
/// posición: no se agregan ni se quitan.
struct MinutaEdicionCuerpo: Encodable, Hashable {
    struct Tema: Encodable, Hashable {
        var titulo: String
        var resumen: String
        var puntos: [String]
        var conclusion: String
    }

    var resumenEjecutivo: String
    var loMasImportante: [String]
    var decisiones: [String]
    var pendientes: [String]
    var preguntasAbiertas: [String]
    var proximosPasos: [String]
    var temas: [Tema]
}

// MARK: - Minuta con IA

struct MinutaTema: Hashable {
    var titulo: String
    var resumen: String
    var puntos: [String]
    var conclusion: String
    /// decidido · en_seguimiento · abierto · informativo (las minutas viejas no lo traen).
    var estado: String?
    var asunto: String?
}

struct MinutaAcuerdo: Hashable {
    var descripcion: String
    /// Cómo se dijo en la junta («Luis», «el de soporte»).
    var textoResponsable: String?
    var responsable: PersonaAsignable?
    var candidatos: [PersonaAsignable]
    var fechaCompromiso: String?
    /// alta · media · baja
    var prioridad: String
    /// Empresa o proyecto del que salió (minutas desde el 16-12-2026).
    var asunto: String? = nil
}

struct MinutaRiesgo: Hashable {
    var riesgo: String
    var mitigacion: String?
}

struct MinutaCifra: Hashable {
    var dato: String
    var contexto: String
}

struct MinutaSeguimiento: Hashable {
    var acuerdo: String
    var responsable: String?
    /// cumplido · en_proceso · sin_avance · bloqueado · cancelado · sin_mencion
    var estado: String
    var detalle: String?
}

struct MinutaParticipante: Hashable {
    var nombre: String
    var organizacion: String?
    var rol: String?
}

struct MinutaAsunto: Hashable {
    var nombre: String
    var resumen: String
    /// Cuántos minutos de la junta se le fueron.
    var minutos: Int? = nil
}

struct MinutaIA: Hashable {
    var tituloSugerido: String?
    var descripcion: String?
    var organizaciones: [String]
    var participantes: [MinutaParticipante]
    var resumenEjecutivo: String
    var loMasImportante: [String]
    var temas: [MinutaTema]
    var asuntos: [MinutaAsunto]
    var decisiones: [String]
    var acuerdos: [MinutaAcuerdo]
    var pendientes: [String]
    var preguntasAbiertas: [String]
    var riesgos: [MinutaRiesgo]
    var cifras: [MinutaCifra]
    var proximosPasos: [String]
    var lecciones: [String]
    var seguimiento: [MinutaSeguimiento]
    /// Cuándo se corrigió a mano el borrador de la IA; `nil` si nadie lo tocó.
    var editadaAt: String?
    /// transcripcion · notas
    var fuente: String?

    init(mapa m: [String: Any]) {
        tituloSugerido = ReunionLectura.textoOpcional(m["tituloSugerido"])
        descripcion = ReunionLectura.textoOpcional(m["descripcion"])
        organizaciones = ReunionLectura.textos(m["organizaciones"])
        participantes = ReunionLectura.objetos(m["participantes"]).compactMap { f -> MinutaParticipante? in
            let nombre = ReunionLectura.texto(f["nombre"])
            guard !nombre.isEmpty else { return nil }
            return MinutaParticipante(
                nombre: nombre,
                organizacion: ReunionLectura.textoOpcional(f["organizacion"]),
                rol: ReunionLectura.textoOpcional(f["rol"])
            )
        }
        resumenEjecutivo = ReunionLectura.texto(m["resumenEjecutivo"])
        loMasImportante = ReunionLectura.textos(m["loMasImportante"])
        temas = ReunionLectura.objetos(m["temas"]).map { f in
            MinutaTema(
                titulo: ReunionLectura.texto(f["titulo"]),
                resumen: ReunionLectura.texto(f["resumen"]),
                puntos: ReunionLectura.textos(f["puntos"]),
                conclusion: ReunionLectura.texto(f["conclusion"]),
                estado: ReunionLectura.textoOpcional(f["estado"]),
                asunto: ReunionLectura.textoOpcional(f["asunto"])
            )
        }
        asuntos = ReunionLectura.objetos(m["asuntos"]).compactMap { f -> MinutaAsunto? in
            let nombre = ReunionLectura.texto(f["nombre"])
            guard !nombre.isEmpty else { return nil }
            return MinutaAsunto(nombre: nombre, resumen: ReunionLectura.texto(f["resumen"]), minutos: ReunionLectura.entero(f["minutos"]).flatMap { $0 > 0 ? $0 : nil })
        }
        decisiones = ReunionLectura.textos(m["decisiones"])
        acuerdos = ReunionLectura.objetos(m["acuerdos"]).compactMap { f -> MinutaAcuerdo? in
            let descripcion = ReunionLectura.texto(f["descripcion"])
            guard !descripcion.isEmpty else { return nil }
            let prioridad = ReunionLectura.texto(f["prioridad"]).lowercased()
            return MinutaAcuerdo(
                descripcion: descripcion,
                textoResponsable: ReunionLectura.textoOpcional(f["textoResponsable"]),
                responsable: ReunionLectura.persona(f["responsable"]),
                candidatos: ((f["responsableCandidatos"] as? [Any]) ?? []).compactMap { ReunionLectura.persona($0) },
                fechaCompromiso: ReunionLectura.textoOpcional(f["fechaCompromiso"]).map { String($0.prefix(10)) },
                prioridad: ["alta", "media", "baja"].contains(prioridad) ? prioridad : "media",
                asunto: ReunionLectura.textoOpcional(f["asunto"])
            )
        }
        pendientes = ReunionLectura.textos(m["pendientes"])
        preguntasAbiertas = ReunionLectura.textos(m["preguntasAbiertas"])
        riesgos = ReunionLectura.objetos(m["riesgos"]).compactMap { f -> MinutaRiesgo? in
            let riesgo = ReunionLectura.texto(f["riesgo"])
            guard !riesgo.isEmpty else { return nil }
            return MinutaRiesgo(riesgo: riesgo, mitigacion: ReunionLectura.textoOpcional(f["mitigacion"]))
        }
        cifras = ReunionLectura.objetos(m["cifras"]).compactMap { f -> MinutaCifra? in
            let dato = ReunionLectura.texto(f["dato"])
            guard !dato.isEmpty else { return nil }
            return MinutaCifra(dato: dato, contexto: ReunionLectura.texto(f["contexto"]))
        }
        proximosPasos = ReunionLectura.textos(m["proximosPasos"])
        lecciones = ReunionLectura.textos(m["lecciones"])
        seguimiento = ReunionLectura.objetos(m["seguimiento"]).compactMap { f -> MinutaSeguimiento? in
            let acuerdo = ReunionLectura.texto(f["acuerdo"])
            guard !acuerdo.isEmpty else { return nil }
            return MinutaSeguimiento(
                acuerdo: acuerdo,
                responsable: ReunionLectura.textoOpcional(f["responsable"]),
                estado: ReunionLectura.texto(f["estado"]),
                detalle: ReunionLectura.textoOpcional(f["detalle"])
            )
        }
        editadaAt = ReunionLectura.textoOpcional(m["editadaAt"])
        fuente = ReunionLectura.textoOpcional(m["fuente"])
    }
}

// MARK: - Estado de la grabación

/// Lo que la IA lleva anotado de un tramo de la junta (notas en vivo).
struct GrabacionNota: Hashable {
    struct Tema: Hashable {
        var titulo: String
        var puntos: [String]
    }

    struct Acuerdo: Hashable {
        var que: String
        var responsable: String?
        var fecha: String?
        var prioridad: String?
    }

    /// De qué parte a qué parte, y de qué minuto a qué minuto.
    var desde: Int?
    var hasta: Int?
    var inicioMs: Int?
    var finMs: Int?
    var palabras: Int
    var detalleTemas: [Tema]
    var detalleAcuerdos: [Acuerdo]
    var temas: [String]
    var decisiones: [String]
    var acuerdos: [String]
    var pendientes: [String]
    var preguntas: [String]
    var riesgos: [String]

    init(mapa f: [String: Any]) {
        desde = ReunionLectura.entero(f["desde"])
        hasta = ReunionLectura.entero(f["hasta"])
        inicioMs = ReunionLectura.entero(f["inicioMs"])
        finMs = ReunionLectura.entero(f["finMs"])
        palabras = ReunionLectura.entero(f["palabras"]) ?? 0
        let n = ReunionLectura.objeto(f["notas"]) ?? [:]
        detalleTemas = ReunionLectura.objetos(n["temas"]).compactMap { t -> Tema? in
            guard let titulo = ReunionLectura.textoOpcional(t["titulo"]) else { return nil }
            return Tema(titulo: titulo, puntos: ReunionLectura.textos(t["puntos"]))
        }
        detalleAcuerdos = ReunionLectura.objetos(n["acuerdos"]).compactMap { a -> Acuerdo? in
            guard let que = ReunionLectura.textoOpcional(a["que"]) else { return nil }
            return Acuerdo(
                que: que,
                responsable: ReunionLectura.textoOpcional(a["responsable"]),
                fecha: ReunionLectura.textoOpcional(a["fecha"]),
                prioridad: ReunionLectura.textoOpcional(a["prioridad"])
            )
        }
        temas = detalleTemas.map(\.titulo)
        decisiones = ReunionLectura.textos(n["decisiones"])
        acuerdos = detalleAcuerdos.map(\.que)
        pendientes = ReunionLectura.textos(n["pendientes"])
        preguntas = ReunionLectura.textos(n["preguntas"])
        riesgos = ReunionLectura.textos(n["riesgos"])
    }
}

/// Cómo salió «Aprobar y repartir». `incompleto`: el servidor se reinició a la mitad.
struct RepartoMinuta: Hashable {
    struct Resultado: Hashable {
        var guardados: Int
        var actividades: Int
        var enviados: Int
        var errores: [String]
    }

    var correo: Bool
    var resultado: Resultado?
    var incompleto: Bool

    init(correo: Bool, resultado: Resultado?, incompleto: Bool = false) {
        self.correo = correo
        self.resultado = resultado
        self.incompleto = incompleto
    }

    init(mapa m: [String: Any]) {
        correo = ReunionLectura.booleano(m["correo"]) ?? false
        incompleto = ReunionLectura.booleano(m["incompleto"]) ?? false
        resultado = ReunionLectura.objeto(m["resultado"]).map { r in
            Resultado(
                guardados: ReunionLectura.entero(r["guardados"]) ?? 0,
                actividades: ReunionLectura.entero(r["actividades"]) ?? 0,
                enviados: ReunionLectura.entero(r["enviados"]) ?? 0,
                errores: ReunionLectura.textos(r["errores"])
            )
        }
    }
}

/// `GET reuniones/:id/minuta`: la minuta para quien ve la reunión y no la conduce.
struct MinutaParaLeer: Hashable {
    var existe: Bool
    /// GRABANDO · CONCLUYENDO · LISTA · ERROR
    var estado: String
    var minuta: MinutaIA?
    var acuerdosConfirmadosAt: String?
    var aprobadaPor: String?

    init(mapa m: [String: Any]) {
        existe = ReunionLectura.booleano(m["existe"]) ?? false
        estado = ReunionLectura.texto(m["estado"]).uppercased()
        minuta = ReunionLectura.objeto(m["minuta"]).map { MinutaIA(mapa: $0) }
        acuerdosConfirmadosAt = ReunionLectura.textoOpcional(m["acuerdosConfirmadosAt"])
        aprobadaPor = ReunionLectura.persona(m["aprobadaPor"])?.nombre.nilSiVacio
    }
}

/// `GET grabaciones-reuniones/:id` (y lo que contestan concluir, regenerar, minuta y texto).
struct GrabacionEstado: Hashable {
    /// El servidor tiene prendida la grabación con IA.
    var disponible: Bool
    /// Ya hay una grabación de esta reunión.
    var existe: Bool
    /// GRABANDO · CONCLUYENDO · LISTA · ERROR
    var estado: String
    var total: Int
    var listas: Int
    var pendientes: Int
    var conError: Int
    /// Número de la última parte que el servidor recibió.
    var ultima: Int
    var duracionMs: Int
    var palabras: Int
    var totalNotas: Int
    var notasDesde: Int
    var notas: [GrabacionNota]
    var minuta: MinutaIA?
    var minutaAt: String?
    var error: String?
    /// Cuándo se confirmaron los acuerdos de la minuta; `nil` si aún no.
    var acuerdosConfirmadosAt: String?
    /// Aprobada y por repartirse a esta hora. Hasta entonces se puede deshacer.
    var repartirAt: String?
    var aprobadaPor: String?
    var reparto: RepartoMinuta?

    static let sinGrabacion = GrabacionEstado(mapa: ["disponible": true, "existe": false])

    init(mapa m: [String: Any]) {
        disponible = ReunionLectura.booleano(m["disponible"]) ?? true
        existe = ReunionLectura.booleano(m["existe"]) ?? false
        estado = ReunionLectura.texto(m["estado"]).uppercased()
        total = ReunionLectura.entero(m["total"]) ?? 0
        listas = ReunionLectura.entero(m["listas"]) ?? 0
        pendientes = ReunionLectura.entero(m["pendientes"]) ?? 0
        conError = ReunionLectura.entero(m["conError"]) ?? 0
        ultima = ReunionLectura.entero(m["ultima"]) ?? 0
        duracionMs = ReunionLectura.entero(m["duracionMs"]) ?? 0
        palabras = ReunionLectura.entero(m["palabras"]) ?? 0
        totalNotas = ReunionLectura.entero(m["totalNotas"]) ?? 0
        notasDesde = ReunionLectura.entero(m["notasDesde"]) ?? 0
        notas = ReunionLectura.objetos(m["notas"]).map { GrabacionNota(mapa: $0) }
        minuta = ReunionLectura.objeto(m["minuta"]).map { MinutaIA(mapa: $0) }
        minutaAt = ReunionLectura.textoOpcional(m["minutaAt"])
        error = ReunionLectura.textoOpcional(m["error"])
        acuerdosConfirmadosAt = ReunionLectura.textoOpcional(m["acuerdosConfirmadosAt"])
        repartirAt = ReunionLectura.textoOpcional(m["repartirAt"])
        aprobadaPor = ReunionLectura.persona(m["aprobadaPor"])?.nombre.nilSiVacio
        reparto = ReunionLectura.objeto(m["reparto"]).map { RepartoMinuta(mapa: $0) }
    }
}

/// Lo que contesta `POST grabaciones-reuniones/:id/acuerdos`.
struct MinutaAcuerdosResultado: Hashable {
    var guardados: Int
    var actividades: Int
    var errores: [String]

    init(mapa m: [String: Any]) {
        guardados = ReunionLectura.entero(m["guardados"]) ?? 0
        actividades = ReunionLectura.entero(m["actividades"]) ?? 0
        errores = ReunionLectura.textos(m["errores"])
    }
}

/// Lo que contesta `POST llamadas/reuniones/:id/videollamada`.
struct ReunionVideollamada: Hashable {
    var activa: Bool
    var salaCodigo: String?
    var link: String?
}

// MARK: - Repositorio

extension ReunionesRepository {
    // MARK: Convocar

    /// `GET reuniones/de-que-es/opciones`.
    func opciones() async throws -> ReunionOpciones {
        let data = try await ApiClient.shared.get("reuniones/de-que-es/opciones")
        return ReunionOpciones(mapa: ReunionLectura.mapa(data))
    }

    /// A quién se puede convocar: todo el personal (`chat/colleagues?todos=1`, la misma lista de la web), con la
    /// propia persona incluida (la API no se incluye a sí misma). Sin repetidos y por nombre.
    func personas() async throws -> [ReunionPersona] {
        let data = try await ApiClient.shared.get("chat/colleagues", query: ["todos": "1"])
        var vistas = Set<Int>()
        var lista: [ReunionPersona] = []
        for fila in ApiClient.decodeMapList(data) {
            guard let id = ReunionLectura.entero(fila["id"]), id > 0, !vistas.contains(id) else { continue }
            let nombre = ReunionLectura.texto(fila["nombre"])
            guard !nombre.isEmpty else { continue }
            vistas.insert(id)
            lista.append(ReunionPersona(
                id: id, nombre: nombre, puesto: ReunionLectura.textoOpcional(fila["puesto"]),
                avatarUrl: ReunionLectura.textoOpcional(fila["avatarUrl"])
            ))
        }
        if let yo = SessionStore.shared.currentUser, let miId = Int(yo.id), !vistas.contains(miId) {
            lista.append(ReunionPersona(id: miId, nombre: yo.nombre, puesto: nil, avatarUrl: yo.avatarUrl))
        }
        return lista.sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
    }

    /// `POST reuniones`. Devuelve el id de la reunión creada. Solo en línea.
    func crear(_ cuerpo: ReunionNuevaCuerpo) async throws -> Int {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("reuniones", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        guard let id = ReunionLectura.entero(ReunionLectura.mapa(data)["id"]) else {
            throw CoreError.message("La reunión se creó, pero no se pudo abrir. Búscala en la lista.")
        }
        return id
    }

    /// `PUT reuniones/:id/invitados`: reemplaza la lista de invitados de fuera. Solo en línea.
    func guardarInvitados(reunionId: Int, _ invitados: [ReunionInvitadoCuerpo]) async throws {
        struct Cuerpo: Encodable { let invitados: [ReunionInvitadoCuerpo] }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.putJSON("reuniones/\(reunionId)/invitados", body: Cuerpo(invitados: invitados))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `PATCH reuniones/:id`: título, fecha, hora, agenda, estado (cancelar) o de qué es. Solo en línea.
    func cambiar(reunionId: Int, _ cuerpo: ReunionCambioCuerpo) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.patchJSON("reuniones/\(reunionId)", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST reuniones/:id/cerrar`: la deja «Realizada». Solo en línea.
    func cerrar(reunionId: Int, notas: String?) async throws {
        struct Cuerpo: Encodable { let notas: String? }
        try await CoreRepository.requireOnline()
        let limpia = notas?.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "reuniones/\(reunionId)/cerrar",
            body: Cuerpo(notas: (limpia?.isEmpty ?? true) ? nil : limpia)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `PUT reuniones/:id/asistencia`: reemplaza la lista completa (convocados y quién asistió). Solo en línea.
    /// Con `avisar`, a quien se suma le llega que lo convocaron.
    func pasarLista(reunionId: Int, _ asistentes: [ReunionAsistenciaCuerpo], avisar: Bool? = nil) async throws {
        struct Cuerpo: Encodable { let asistentes: [ReunionAsistenciaCuerpo]; let avisar: Bool? }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.putJSON("reuniones/\(reunionId)/asistencia", body: Cuerpo(asistentes: asistentes, avisar: avisar))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST reuniones/:id/acuerdos`: un acuerdo, lección o riesgo a mano. Solo en línea.
    func registrarAcuerdo(reunionId: Int, _ cuerpo: ReunionAcuerdoCuerpo) async throws -> AcuerdoReunion {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("reuniones/\(reunionId)/acuerdos", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return try ApiClient.decodeOne(data)
    }

    /// `POST llamadas/reuniones/:id/videollamada`: prende o apaga la sala de la reunión. Solo en línea.
    func videollamada(reunionId: Int, activa: Bool) async throws -> ReunionVideollamada {
        struct Cuerpo: Encodable { let activa: Bool }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("llamadas/reuniones/\(reunionId)/videollamada", body: Cuerpo(activa: activa))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        let m = ReunionLectura.mapa(data)
        return ReunionVideollamada(
            activa: ReunionLectura.booleano(m["videollamada"]) ?? activa,
            salaCodigo: ReunionLectura.textoOpcional(m["salaCodigo"]),
            link: ReunionLectura.textoOpcional(m["link"])
        )
    }

    // MARK: Grabación

    private func leerGrabacion(_ data: Data) throws -> GrabacionEstado {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return GrabacionEstado(mapa: ReunionLectura.mapa(data))
    }

    /// `GET grabaciones-reuniones/:id`. Con `notasDesde` la API manda solo las notas nuevas.
    func grabacion(reunionId: Int, notasDesde: Int = 0) async throws -> GrabacionEstado {
        var consulta: [String: String] = [:]
        if notasDesde > 0 { consulta["notasDesde"] = String(notasDesde) }
        return try leerGrabacion(try await ApiClient.shared.get("grabaciones-reuniones/\(reunionId)", query: consulta))
    }

    /// `POST grabaciones-reuniones/:id/partes`: una parte del audio (AAC en m4a). Contesta 409 si la grabación ya
    /// quedó lista; repetir el mismo número de parte es seguro (el servidor la reemplaza).
    func subirParte(reunionId: Int, parte: Int, inicioMs: Int, duracionMs: Int, audio: Data) async throws {
        _ = try await ApiClient.shared.uploadMultipart(
            "grabaciones-reuniones/\(reunionId)/partes",
            method: "POST",
            fields: [
                "parte": String(parte),
                "inicioMs": String(max(0, inicioMs)),
                "duracionMs": String(max(0, duracionMs)),
            ],
            fileField: "audio",
            fileData: audio,
            fileName: "parte-\(parte).m4a",
            mimeType: "audio/mp4"
        )
    }

    /// `POST …/concluir`: cierra la grabación y la IA arma la minuta.
    func concluirGrabacion(reunionId: Int) async throws -> GrabacionEstado {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        return try leerGrabacion(try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/concluir", body: Vacio()))
    }

    /// `POST …/regenerar`: vuelve a pedirle la minuta a la IA (se pierden las correcciones a mano).
    func regenerarMinuta(reunionId: Int) async throws -> GrabacionEstado {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        return try leerGrabacion(try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/regenerar", body: Vacio()))
    }

    /// `PUT …/minuta`: guarda las correcciones a mano (no vuelve a llamar a la IA).
    func editarMinuta(reunionId: Int, _ cuerpo: MinutaEdicionCuerpo) async throws -> GrabacionEstado {
        try await CoreRepository.requireOnline()
        return try leerGrabacion(try await ApiClient.shared.putJSON("grabaciones-reuniones/\(reunionId)/minuta", body: cuerpo))
    }

    /// `POST …/texto`: la minuta sale de una transcripción o unas notas pegadas, sin grabar.
    func minutaDesdeTexto(reunionId: Int, texto: String) async throws -> GrabacionEstado {
        struct Cuerpo: Encodable { let texto: String }
        try await CoreRepository.requireOnline()
        return try leerGrabacion(try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/texto", body: Cuerpo(texto: texto)))
    }

    /// `GET …/transcripcion`: el texto completo de lo que se dijo.
    func transcripcion(reunionId: Int) async throws -> String {
        let data = try await ApiClient.shared.get("grabaciones-reuniones/\(reunionId)/transcripcion")
        return ReunionLectura.texto(ReunionLectura.mapa(data)["texto"])
    }

    /// `DELETE grabaciones-reuniones/:id`: borra la grabación y su minuta.
    func borrarGrabacion(reunionId: Int) async throws {
        try await CoreRepository.requireOnline()
        try await ApiClient.shared.delete("grabaciones-reuniones/\(reunionId)")
    }

    /// `POST …/enviar`: manda la minuta por correo a los convocados que tienen correo. Devuelve cuántos.
    func enviarMinuta(reunionId: Int) async throws -> Int {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/enviar", body: Vacio())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return ReunionLectura.entero(ReunionLectura.mapa(data)["enviados"]) ?? 0
    }

    /// `POST …/acuerdos`: guarda como acuerdos (y, si se pide, como actividades) lo que la persona confirmó.
    func confirmarAcuerdos(reunionId: Int, _ acuerdos: [MinutaAcuerdoCuerpo]) async throws -> MinutaAcuerdosResultado {
        struct Cuerpo: Encodable { let acuerdos: [MinutaAcuerdoCuerpo] }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/acuerdos", body: Cuerpo(acuerdos: acuerdos))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return MinutaAcuerdosResultado(mapa: ReunionLectura.mapa(data))
    }
}
