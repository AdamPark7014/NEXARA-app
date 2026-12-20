import Foundation

/// Una opción fija de una lista (tipo de reunión, destino, prioridad…).
struct ReunionClave: Hashable, Identifiable {
    let clave: String
    let nombre: String
    var detalle: String = ""

    var id: String { clave }
}

/// Reglas de convocar, grabar y la minuta de Reuniones, sin SwiftUI (se prueban en `ReunionesAccionesRulesTests`).
/// Espejo de lo que hace la web (`app/(panels)/erp/reuniones`, `lib/meetings-api.ts`, `lib/grabacion-api.ts`).
/// La API es quien manda: aquí solo se decide qué se enseña y qué se manda.
enum ReunionesAccionesRules {
    // MARK: Quién conduce

    /// `MEETING_LEAD_ROLES` de la web: quienes convocan, graban, cierran y dejan los acuerdos por escrito. Los demás ven
    /// sus reuniones y mueven sus propios acuerdos (`MEETINGS_STAFF_URL_RULES` de la API).
    static let rolesQueConducen: Set<String> = [
        "super_admin", "ceo", "arquitecto", "dir_operaciones", "dir_admin", "coord_admin", "coord_operaciones",
        "coord_ventas", "lider_diseno", "rh", "enc_soporte",
    ]

    /// `enc_soporte` no está en la matriz de roles de la app (solo en la API): se lee de la clave tal cual y del nombre.
    static func puedeConducir(roleKey: String?, orgRoleKey: String?, roleDisplayName: String?, isSuperAdmin: Bool) -> Bool {
        if isSuperAdmin { return true }
        for candidato in [roleKey, orgRoleKey, roleDisplayName] {
            let clave = RolePanelMatrix.normalize(candidato)
            if rolesQueConducen.contains(clave) || clave == "encargado_de_soporte" { return true }
        }
        let canonico = RolePanelMatrix.canonicalRoleKey(roleKey: roleKey, orgRoleKey: orgRoleKey, roleDisplayName: roleDisplayName) ?? ""
        return rolesQueConducen.contains(canonico)
    }

    static func puedeConducir(_ user: SessionUser?) -> Bool {
        guard let user, !user.isClient, !user.isBranchUser else { return false }
        return puedeConducir(roleKey: user.roleKey, orgRoleKey: user.orgRoleKey, roleDisplayName: user.role, isSuperAdmin: user.isSuperAdmin)
    }

    // MARK: Tipo, fecha y hora

    /// Tipos de reunión con el ritmo que les toca (`MEETING_TYPE_LABEL` y `MEETING_TYPE_CADENCE` de la web).
    static let tipos: [ReunionClave] = [
        ReunionClave(clave: "DIARIA", nombre: "Reunión diaria", detalle: "Todos los días · 10:00"),
        ReunionClave(clave: "PLANEACION_SEMANAL", nombre: "Planeación semanal", detalle: "Lunes"),
        ReunionClave(clave: "REVISION_AVANCES", nombre: "Revisión de avances", detalle: "Miércoles"),
        ReunionClave(clave: "CIERRE_SEMANAL", nombre: "Junta de cierre", detalle: "Viernes"),
        ReunionClave(clave: "EXTRAORDINARIA", nombre: "Extraordinaria", detalle: "Cuando haga falta"),
    ]

    private static var calendarioMx: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = NxHoraMexico.zona
        return c
    }

    /// `suggestedTypeForToday` de la web, con el día contado en México: lunes planeación, miércoles revisión, viernes
    /// cierre y los demás días la diaria.
    static func tipoSugerido(_ ahora: Date = NxClock.now) -> String {
        switch calendarioMx.component(.weekday, from: ahora) {
        case 2: return "PLANEACION_SEMANAL"
        case 4: return "REVISION_AVANCES"
        case 6: return "CIERRE_SEMANAL"
        default: return "DIARIA"
        }
    }

    private static let formatoHora: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = NxHoraMexico.zona
        f.dateFormat = "HH:mm"
        return f
    }()

    /// «HH:mm» de un instante, en hora de México.
    static func hora(de fecha: Date) -> String { formatoHora.string(from: fecha) }

    /// «HH:mm» válido (00:00 a 23:59).
    static func horaValida(_ texto: String) -> Bool {
        let partes = texto.split(separator: ":", omittingEmptySubsequences: false)
        guard partes.count == 2, partes[0].count == 2, partes[1].count == 2,
              let h = Int(partes[0]), let m = Int(partes[1]) else { return false }
        return (0...23).contains(h) && (0...59).contains(m)
    }

    /// Un instante de HOY (en México) a esa hora, para el selector. Si no se entiende, las 10:00.
    static func fecha(hora texto: String, base: Date = NxClock.now) -> Date {
        let valida = horaValida(texto) ? texto : "10:00"
        let partes = valida.split(separator: ":").compactMap { Int($0) }
        var cal = calendarioMx
        cal.timeZone = NxHoraMexico.zona
        var c = cal.dateComponents([.year, .month, .day], from: base)
        c.hour = partes.first ?? 10
        c.minute = partes.count > 1 ? partes[1] : 0
        return cal.date(from: c) ?? base
    }

    // MARK: De qué es

    static let destinos: [ReunionClave] = [
        ReunionClave(clave: "INTERNA", nombre: "Interna"),
        ReunionClave(clave: "PROYECTO", nombre: "De un proyecto"),
        ReunionClave(clave: "SERVICIO", nombre: "De un cliente de servicio"),
        ReunionClave(clave: "COMERCIAL", nombre: "De un cliente final"),
    ]

    /// Interna, o con el proyecto o el cliente elegido (`deQueEsCompleto` de la web).
    static func deQueEsCompleto(destino: String, id: Int?) -> Bool {
        destino == "INTERNA" || (id ?? 0) > 0
    }

    static func etiquetaDeLista(_ destino: String) -> String {
        switch destino {
        case "PROYECTO": return "Proyecto"
        case "SERVICIO": return "Cliente de servicio"
        default: return "Cliente final"
        }
    }

    static func cuerpoDeQueEs(destino: String, id: Int?) -> ReunionDeQueEsCuerpo {
        destino == "INTERNA"
            ? ReunionDeQueEsCuerpo(destino: "INTERNA", id: nil)
            : ReunionDeQueEsCuerpo(destino: destino, id: id)
    }

    /// Las opciones que corresponden a un destino (proyectos, clientes de servicio o clientes finales).
    static func opciones(_ todas: ReunionOpciones, destino: String) -> [ReunionOpcion] {
        switch destino {
        case "PROYECTO": return todas.proyectos
        case "SERVICIO": return todas.clientesServicio
        case "COMERCIAL": return todas.clientesFinales
        default: return []
        }
    }

    /// El destino y el id de lo que ya tiene una reunión, para editarlo.
    static func destinoActual(_ d: DeQueEsReunion?) -> (destino: String, id: Int?) {
        let destino = (d?.destino ?? "INTERNA").uppercased()
        return destinos.contains(where: { $0.clave == destino }) ? (destino, d?.id) : ("INTERNA", nil)
    }

    // MARK: El borrador de una reunión nueva

    struct Borrador: Equatable {
        var tipo: String
        var titulo = ""
        /// «yyyy-MM-dd».
        var fecha: String
        /// «HH:mm»; vacío = la hora que le toca al tipo.
        var hora = ""
        var agenda = ""
        var destino = "INTERNA"
        var destinoId: Int?
        var convocados: Set<Int> = []
        var invitados: [ReunionInvitadoCuerpo] = []
    }

    static func borradorNuevo(ahora: Date = NxClock.now) -> Borrador {
        Borrador(tipo: tipoSugerido(ahora), fecha: NxHoraMexico.hoy(ahora))
    }

    static let maxTitulo = 200
    static let maxAgenda = 4000

    /// Por qué todavía no se puede guardar; `nil` si ya se puede.
    static func motivoSinGuardar(_ b: Borrador, esNueva: Bool) -> String? {
        if b.fecha.trimmingCharacters(in: .whitespaces).isEmpty { return "Elige la fecha" }
        if !b.hora.isEmpty, !horaValida(b.hora) { return "La hora no es válida" }
        if !deQueEsCompleto(destino: b.destino, id: b.destinoId) {
            return b.destino == "PROYECTO" ? "Elige el proyecto de esta reunión" : "Elige el cliente de esta reunión"
        }
        if esNueva, !tipos.contains(where: { $0.clave == b.tipo }) { return "Elige el tipo de reunión" }
        return nil
    }

    /// Lo que se manda a `POST reuniones`: el título y la hora en blanco se toman del tipo (como en la web).
    static func cuerpoNueva(_ b: Borrador) -> ReunionNuevaCuerpo {
        let titulo = b.titulo.trimmingCharacters(in: .whitespacesAndNewlines)
        let agenda = b.agenda.trimmingCharacters(in: .whitespacesAndNewlines)
        return ReunionNuevaCuerpo(
            tipo: b.tipo,
            titulo: titulo.isEmpty ? nil : String(titulo.prefix(maxTitulo)),
            fecha: b.fecha,
            horaInicio: horaValida(b.hora) ? b.hora : nil,
            agenda: agenda.isEmpty ? nil : String(agenda.prefix(maxAgenda)),
            asistentes: b.convocados.isEmpty ? nil : b.convocados.sorted(),
            deQueEs: cuerpoDeQueEs(destino: b.destino, id: b.destinoId)
        )
    }

    /// Lo que se manda a `PATCH reuniones/:id` al editar.
    static func cuerpoEdicion(_ b: Borrador) -> ReunionCambioCuerpo {
        let titulo = b.titulo.trimmingCharacters(in: .whitespacesAndNewlines)
        let agenda = b.agenda.trimmingCharacters(in: .whitespacesAndNewlines)
        return ReunionCambioCuerpo(
            titulo: titulo.isEmpty ? nil : String(titulo.prefix(maxTitulo)),
            fecha: b.fecha,
            horaInicio: horaValida(b.hora) ? b.hora : nil,
            agenda: String(agenda.prefix(maxAgenda)),
            estado: nil,
            deQueEs: cuerpoDeQueEs(destino: b.destino, id: b.destinoId)
        )
    }

    /// El borrador que sale de una reunión que ya existe.
    static func borrador(de r: ReunionDetalle) -> Borrador {
        let actual = destinoActual(r.deQueEs)
        // La fecha de la reunión es de solo día (la API la manda a medianoche UTC): `claveDeDia` la lee bien.
        var b = Borrador(tipo: r.tipo ?? "EXTRAORDINARIA", fecha: ReunionesRules.claveDeDia(r.fecha) ?? NxHoraMexico.hoy())
        b.titulo = (r.titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        b.hora = horaValida(r.horaInicio ?? "") ? (r.horaInicio ?? "") : ""
        b.agenda = r.agenda ?? ""
        b.destino = actual.destino
        b.destinoId = actual.id
        b.convocados = Set((r.asistentes ?? []).compactMap { $0.userId })
        b.invitados = (r.invitadosExternos ?? []).compactMap { i -> ReunionInvitadoCuerpo? in
            guard let nombre = i.nombre?.nilSiVacio else { return nil }
            return ReunionInvitadoCuerpo(nombre: nombre, empresa: i.empresa?.nilSiVacio, puesto: i.puesto?.nilSiVacio, correo: i.correo?.nilSiVacio)
        }
        return b
    }

    // MARK: Personas

    /// Minúsculas y sin acentos, para que «sofia» encuentre a «Sofía».
    static func normalizar(_ texto: String) -> String {
        texto
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Las personas que coinciden con lo escrito (nombre o puesto).
    static func filtrar(_ personas: [ReunionPersona], consulta: String) -> [ReunionPersona] {
        let buscado = normalizar(consulta)
        guard !buscado.isEmpty else { return personas }
        return personas.filter { p in
            normalizar(p.nombre).contains(buscado) || normalizar(p.puesto ?? "").contains(buscado)
        }
    }

    static func alternar(_ elegidos: Set<Int>, _ id: Int) -> Set<Int> {
        var nuevo = elegidos
        if nuevo.contains(id) { nuevo.remove(id) } else { nuevo.insert(id) }
        return nuevo
    }

    /// «1 persona» / «3 personas».
    static func personas(_ n: Int) -> String { n == 1 ? "1 persona" : "\(n) personas" }

    /// Quién se llama «tú» en una lista: la propia persona sale primero con «(tú)».
    static func nombreEnLista(_ p: ReunionPersona, miId: Int?) -> String {
        p.id == miId ? "\(p.nombre) (tú)" : p.nombre
    }

    // MARK: Invitados de fuera

    static let maxInvitados = 30

    static func correoValido(_ texto: String) -> Bool {
        texto.range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", options: .regularExpression) != nil
    }

    /// Espacios repetidos fuera y un largo que la API acepta.
    static func limpiar(_ texto: String, maximo: Int) -> String {
        let junto = texto.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).joined(separator: " ")
        return String(junto.prefix(maximo))
    }

    /// Por qué no se puede agregar este invitado; `nil` si se puede.
    static func motivoInvitado(nombre: String, correo: String, existentes: [ReunionInvitadoCuerpo]) -> String? {
        if limpiar(nombre, maximo: 120).isEmpty { return "Escribe el nombre" }
        let c = correo.trimmingCharacters(in: .whitespacesAndNewlines)
        if !c.isEmpty, !correoValido(c) { return "El correo no es válido" }
        if existentes.count >= maxInvitados { return "Máximo \(maxInvitados) invitados de fuera" }
        return nil
    }

    /// El invitado listo para guardar (límites de la API: nombre y empresa 120, puesto 80, correo 160).
    static func invitado(nombre: String, empresa: String, puesto: String, correo: String) -> ReunionInvitadoCuerpo {
        func opcional(_ t: String, _ maximo: Int) -> String? {
            let limpio = limpiar(t, maximo: maximo)
            return limpio.isEmpty ? nil : limpio
        }
        return ReunionInvitadoCuerpo(
            nombre: limpiar(nombre, maximo: 120),
            empresa: opcional(empresa, 120),
            puesto: opcional(puesto, 80),
            correo: opcional(correo, 160)?.lowercased()
        )
    }

    /// Agrega sin repetir (mismo nombre y empresa, como lo hace la API).
    static func agregar(_ nuevo: ReunionInvitadoCuerpo, a lista: [ReunionInvitadoCuerpo]) -> [ReunionInvitadoCuerpo] {
        lista.contains(where: { $0.id == nuevo.id }) ? lista : lista + [nuevo]
    }

    /// «Arturo · Arta Producciones».
    static func lineaDeInvitado(_ i: ReunionInvitadoCuerpo) -> String {
        [i.nombre, i.empresa, i.puesto].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
    }

    // MARK: Pasar lista

    /// Una persona en la hoja de «Pasar lista».
    struct RenglonDeLista: Equatable, Identifiable {
        var id: Int
        var nombre: String
        var asistio: Bool
    }

    static func renglones(de r: ReunionDetalle) -> [RenglonDeLista] {
        (r.asistentes ?? []).compactMap { a -> RenglonDeLista? in
            guard let id = a.userId else { return nil }
            return RenglonDeLista(id: id, nombre: a.user?.nombre ?? "Persona \(id)", asistio: a.asistio ?? false)
        }
    }

    static func cuerpoDeLista(_ renglones: [RenglonDeLista]) -> [ReunionAsistenciaCuerpo] {
        renglones.map { ReunionAsistenciaCuerpo(userId: $0.id, asistio: $0.asistio) }
    }

    /// «4 de 6 asistieron».
    static func resumenDeLista(_ renglones: [RenglonDeLista]) -> String {
        let n = renglones.filter(\.asistio).count
        return "\(n) de \(renglones.count) \(n == 1 && renglones.count == 1 ? "asistió" : "asistieron")"
    }

    // MARK: Qué se ofrece en una reunión

    /// Lo que quien conduce puede hacer en una reunión, según su estado. La API vuelve a revisar todo.
    struct Acciones: Equatable {
        var grabar: Bool
        var editar: Bool
        var pasarLista: Bool
        var registrarAcuerdo: Bool
        var cerrar: Bool
        var cancelar: Bool
        var videollamada: Bool
    }

    static func acciones(estado: String?, puedeConducir: Bool) -> Acciones {
        guard puedeConducir else {
            return Acciones(grabar: false, editar: false, pasarLista: false, registrarAcuerdo: false, cerrar: false, cancelar: false, videollamada: false)
        }
        let programada = estado == "PROGRAMADA"
        let cancelada = estado == "CANCELADA"
        return Acciones(
            grabar: !cancelada,
            editar: programada,
            pasarLista: !cancelada,
            registrarAcuerdo: !cancelada,
            cerrar: programada,
            cancelar: programada,
            videollamada: !cancelada
        )
    }

    /// El enlace de la sala para compartir (`https://nexara.com.mx/sala/<código>`).
    static func enlaceDeSala(_ codigo: String?) -> String? {
        guard let c = codigo?.nilSiVacio else { return nil }
        let permitidos = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        guard let seguro = c.addingPercentEncoding(withAllowedCharacters: permitidos) else { return nil }
        return "https://nexara.com.mx/sala/\(seguro)"
    }

    // MARK: Acuerdo a mano

    static let tiposDeAcuerdo: [ReunionClave] = [
        ReunionClave(clave: "ACUERDO", nombre: "Acuerdo"),
        ReunionClave(clave: "LECCION", nombre: "Lección"),
        ReunionClave(clave: "RIESGO", nombre: "Riesgo"),
    ]

    /// Un ACUERDO necesita responsable (regla de la API: un acuerdo sin dueño es un deseo).
    static func motivoAcuerdo(tipo: String, descripcion: String, responsableId: Int?) -> String? {
        if descripcion.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Escribe qué se acordó" }
        if tipo == "ACUERDO", responsableId == nil { return "Elige quién se encarga" }
        return nil
    }

    static func cuerpoAcuerdo(tipo: String, descripcion: String, responsableId: Int?, fecha: String, comoActividad: Bool) -> ReunionAcuerdoCuerpo {
        let esAcuerdo = tipo == "ACUERDO"
        let dueno = esAcuerdo ? responsableId : nil
        return ReunionAcuerdoCuerpo(
            tipo: tipo,
            descripcion: String(descripcion.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1000)),
            responsableId: dueno,
            fechaCompromiso: esAcuerdo && !fecha.isEmpty ? fecha : nil,
            crearActividad: esAcuerdo && dueno != nil && comoActividad ? true : nil
        )
    }

    /// Quien conduce puede mover cualquier acuerdo abierto: pendiente → en proceso → cumplido, o cancelarlo.
    static func estadosParaCambiar(_ a: AcuerdoReunion) -> [(estado: String, boton: String)] {
        switch a.estado {
        case "PENDIENTE": return [("EN_PROCESO", "Empezar"), ("CUMPLIDO", "Cumplido"), ("CANCELADO", "Cancelar")]
        case "EN_PROCESO": return [("CUMPLIDO", "Marcar cumplido"), ("CANCELADO", "Cancelar")]
        default: return []
        }
    }
}

// MARK: - Grabación

/// Reglas de la grabación de una junta, sin audio ni red (se prueban en `ReunionesAccionesRulesTests`).
enum GrabacionReglas {
    /// Cada parte dura ~20 s y sube sola: así lo que ya subió no se pierde si algo falla (`PARTE_MS` de la web).
    static let parteMs = 20_000
    /// Una junta puede durar hasta 3 horas (`MAX_MS` de la web); 10 minutos antes se avisa.
    static let maxMs = 3 * 60 * 60 * 1000
    static let avisoAntesMs = 10 * 60 * 1000
    /// Cada cuánto se pregunta cómo va la grabación (6 s grabando, 4 s mientras se arma la minuta).
    static let consultaGrabandoSegundos = 6
    static let consultaConcluyendoSegundos = 4
    /// Una parte más corta que esto es solo ruido del corte: no se sube.
    static let minParteMs = 400
    /// Una parte no pasa de 15 minutos (tope de la API); las nuestras son de 20 s.
    static let maxDuracionParteMs = 15 * 60 * 1000
    /// Esperas entre reintentos de una parte que no pudo subir: 3 s, 6 s, 12 s… hasta 30 s.
    static let esperaInicialSegundos = 3
    static let esperaMaximaSegundos = 30
    /// Cuánto se espera la minuta antes de decir «tarda más de lo normal» (~10 min).
    static let esperaMaximaMinutaSegundos = 10 * 60

    static func esperaSiguiente(_ actual: Int) -> Int { min(actual * 2, esperaMaximaSegundos) }

    /// Un rechazo del servidor que no se arregla reintentando (la grabación ya concluyó, el archivo no sirve, no hay
    /// permiso). 408 y 429 sí se reintentan; el 401 lo resuelve la renovación de sesión, no se tira el audio.
    static func esRechazoDefinitivo(codigo: Int) -> Bool {
        (400..<500).contains(codigo) && codigo != 408 && codigo != 429 && codigo != 401
    }

    /// Decibeles del micrófono (−160 silencio, 0 máximo) → altura de una barra de 0.06 a 1.
    static func nivel(decibeles: Double) -> Double {
        let normal = min(max((decibeles + 50) / 50, 0), 1)
        return 0.06 + 0.94 * normal
    }

    /// «1:05:09» / «12:03».
    static func reloj(ms: Int) -> String {
        let total = max(0, ms) / 1000
        let h = total / 3600
        let m = (total % 3600) / 60
        let s = total % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }

    /// Falta poco para el tope de 3 horas.
    static func porLlegarAlTope(ms: Int) -> Bool { ms >= maxMs - avisoAntesMs }

    static func minutosQueFaltan(ms: Int) -> Int { max(0, (maxMs - ms + 59_999) / 60_000) }

    // MARK: Partes en disco

    /// `parte-<n>-<inicioMs>-<duracionMs>.m4a`: el nombre lleva todo lo que hace falta para subirla otra vez si la app
    /// se cierra con partes sin subir.
    static func nombreDeParte(numero: Int, inicioMs: Int, duracionMs: Int) -> String {
        "parte-\(numero)-\(max(0, inicioMs))-\(max(0, duracionMs)).m4a"
    }

    struct DatosDeParte: Equatable {
        var numero: Int
        var inicioMs: Int
        var duracionMs: Int
    }

    static func leerNombreDeParte(_ nombre: String) -> DatosDeParte? {
        guard nombre.hasPrefix("parte-"), nombre.hasSuffix(".m4a") else { return nil }
        let miolo = nombre.dropFirst("parte-".count).dropLast(".m4a".count)
        let trozos = miolo.split(separator: "-", omittingEmptySubsequences: false)
        guard trozos.count == 3, let n = Int(trozos[0]), let i = Int(trozos[1]), let d = Int(trozos[2]), n >= 1, n <= 9999, i >= 0, d >= 0 else {
            return nil
        }
        return DatosDeParte(numero: n, inicioMs: i, duracionMs: d)
    }

    /// Desde dónde sigue una grabación que se retoma: lo que el servidor ya tiene y lo que quedó en el teléfono sin subir.
    static func continuar(servidorUltima: Int, servidorDuracionMs: Int, enDisco: [DatosDeParte]) -> (baseParte: Int, baseMs: Int) {
        let ultimaLocal = enDisco.map(\.numero).max() ?? 0
        let finLocal = enDisco.map { $0.inicioMs + $0.duracionMs }.max() ?? 0
        return (max(servidorUltima, ultimaLocal), max(servidorDuracionMs, finLocal))
    }

    // MARK: Estado de la grabación

    /// Qué paso va mientras se arma la minuta.
    enum Avance: Equatable {
        case subiendo
        case transcribiendo
        case armando
        case lista
        case fallo(String)
    }

    static func avance(_ e: GrabacionEstado) -> Avance {
        switch e.estado {
        case "LISTA": return .lista
        case "ERROR":
            return .fallo(e.error?.nilSiVacio ?? "No se pudo armar la minuta.")
        default:
            if e.total > 0, e.listas < e.total { return .transcribiendo }
            if e.pendientes > 0 { return .subiendo }
            return .armando
        }
    }

    static func textoDeAvance(_ a: Avance) -> String {
        switch a {
        case .subiendo: return "Subiendo el audio…"
        case .transcribiendo: return "Pasando el audio a texto…"
        case .armando: return "Armando la minuta…"
        case .lista: return "La minuta está lista"
        case .fallo(let motivo): return motivo
        }
    }

    /// Junta las notas nuevas a las que ya se tienen (la API manda solo las nuevas desde `desde`).
    static func juntarNotas(previas: [GrabacionNota], nuevas: [GrabacionNota], desde: Int) -> [GrabacionNota] {
        Array(previas.prefix(max(0, desde))) + nuevas
    }

    /// Lo que se lleva en vivo: cuántos temas, decisiones y acuerdos van.
    struct Resumen: Equatable {
        var temas: Int
        var decisiones: Int
        var acuerdos: Int
        var pendientes: Int
    }

    static func resumen(_ notas: [GrabacionNota]) -> Resumen {
        Resumen(
            temas: Set(notas.flatMap(\.temas).map { $0.lowercased() }).count,
            decisiones: notas.reduce(0) { $0 + $1.decisiones.count },
            acuerdos: notas.reduce(0) { $0 + $1.acuerdos.count },
            pendientes: notas.reduce(0) { $0 + $1.pendientes.count }
        )
    }

    /// Los últimos acuerdos anotados (para enseñar «lo que se lleva»).
    static func ultimosAcuerdos(_ notas: [GrabacionNota], maximo: Int = 3) -> [String] {
        Array(notas.flatMap(\.acuerdos).suffix(maximo))
    }

    /// Pegar una transcripción o notas: la web pide al menos 15 palabras.
    static let minPalabrasParaTexto = 15

    static func palabras(_ texto: String) -> Int {
        texto.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).count
    }

    static func textoSuficiente(_ texto: String) -> Bool { palabras(texto) >= minPalabrasParaTexto }
}

// MARK: - Minuta

/// Reglas de la minuta con IA: leerla, corregirla y dejar sus acuerdos (sin SwiftUI).
enum MinutaReglas {
    static let prioridades: [ReunionClave] = [
        ReunionClave(clave: "alta", nombre: "Alta"),
        ReunionClave(clave: "media", nombre: "Media"),
        ReunionClave(clave: "baja", nombre: "Baja"),
    ]

    static let estadoDeTema: [String: String] = [
        "decidido": "Decidido", "en_seguimiento": "En seguimiento", "abierto": "Abierto", "informativo": "Informativo",
    ]

    static let estadoPrevio: [String: String] = [
        "cumplido": "Cumplido", "en_proceso": "En proceso", "sin_avance": "Sin avance", "bloqueado": "Bloqueado",
        "cancelado": "Cancelado", "sin_mencion": "No se mencionó",
    ]

    static func etiquetaDePrioridad(_ clave: String) -> String {
        prioridades.first(where: { $0.clave == clave })?.nombre ?? "Media"
    }

    // MARK: Renglones ↔ texto

    /// Un renglón por línea: así se editan las listas en una sola caja de texto (`aRenglones` de la web).
    static func aRenglones(_ texto: String) -> [String] {
        texto.components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    static func aTexto(_ renglones: [String]) -> String { renglones.joined(separator: "\n") }

    // MARK: Edición

    /// Lo que se edita a mano (cada lista en una caja, un renglón por línea).
    struct Borrador: Equatable {
        struct Tema: Equatable {
            var titulo: String
            var resumen: String
            var puntos: String
            var conclusion: String
        }

        var resumen: String
        var loMasImportante: String
        var decisiones: String
        var pendientes: String
        var preguntas: String
        var proximosPasos: String
        var temas: [Tema]
    }

    static func borrador(de m: MinutaIA) -> Borrador {
        Borrador(
            resumen: m.resumenEjecutivo,
            loMasImportante: aTexto(m.loMasImportante),
            decisiones: aTexto(m.decisiones),
            pendientes: aTexto(m.pendientes),
            preguntas: aTexto(m.preguntasAbiertas),
            proximosPasos: aTexto(m.proximosPasos),
            temas: m.temas.map { Borrador.Tema(titulo: $0.titulo, resumen: $0.resumen, puntos: aTexto($0.puntos), conclusion: $0.conclusion) }
        )
    }

    /// El resumen no puede quedar vacío (regla de la API); cada tema necesita su título.
    static func motivoSinGuardar(_ b: Borrador) -> String? {
        if b.resumen.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "El resumen no puede quedar vacío" }
        if b.temas.contains(where: { $0.titulo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) {
            return "Cada tema necesita su título"
        }
        return nil
    }

    static func cuerpo(_ b: Borrador) -> MinutaEdicionCuerpo {
        MinutaEdicionCuerpo(
            resumenEjecutivo: b.resumen.trimmingCharacters(in: .whitespacesAndNewlines),
            loMasImportante: aRenglones(b.loMasImportante),
            decisiones: aRenglones(b.decisiones),
            pendientes: aRenglones(b.pendientes),
            preguntasAbiertas: aRenglones(b.preguntas),
            proximosPasos: aRenglones(b.proximosPasos),
            temas: b.temas.map {
                MinutaEdicionCuerpo.Tema(
                    titulo: $0.titulo.trimmingCharacters(in: .whitespacesAndNewlines),
                    resumen: $0.resumen.trimmingCharacters(in: .whitespacesAndNewlines),
                    puntos: aRenglones($0.puntos),
                    conclusion: $0.conclusion.trimmingCharacters(in: .whitespacesAndNewlines)
                )
            }
        )
    }

    /// Regenerar tira las correcciones a mano: si las hay, se pregunta antes.
    static func pedirConfirmarRegenerar(_ m: MinutaIA?) -> Bool { m?.editadaAt != nil }

    // MARK: Asuntos (una junta que tocó varias empresas o proyectos)

    /// Los asuntos distintos de la minuta, sin repetidos; con dos o más hay un PDF por asunto.
    static func asuntos(_ m: MinutaIA) -> [MinutaAsunto] {
        var vistos = Set<String>()
        var lista: [MinutaAsunto] = []
        let candidatos = m.asuntos + m.temas.compactMap { t -> MinutaAsunto? in
            guard let a = t.asunto?.nilSiVacio else { return nil }
            return MinutaAsunto(nombre: a, resumen: "")
        }
        for a in candidatos where !vistos.contains(a.nombre.lowercased()) {
            vistos.insert(a.nombre.lowercased())
            lista.append(a)
        }
        return lista
    }

    // MARK: Propuestas de acuerdos

    /// Una tarjeta de propuesta: un acuerdo, una lección o un riesgo que sacó la IA.
    struct Propuesta: Equatable, Identifiable {
        var id: Int
        var incluir: Bool
        var tipo: String
        var descripcion: String
        var responsableId: Int?
        /// «yyyy-MM-dd» o vacío.
        var fecha: String
        var prioridad: String
        var comoActividad: Bool
        var textoResponsable: String?
        var candidatos: [PersonaAsignable]
    }

    /// Los acuerdos vienen marcados (y con actividad); las lecciones y los riesgos se ofrecen sin marcar
    /// (`propuestasDe` de la web).
    static func propuestas(de m: MinutaIA) -> [Propuesta] {
        var lista: [Propuesta] = []
        for a in m.acuerdos {
            lista.append(Propuesta(
                id: lista.count, incluir: true, tipo: "ACUERDO", descripcion: a.descripcion,
                responsableId: a.responsable?.id, fecha: a.fechaCompromiso ?? "", prioridad: a.prioridad,
                comoActividad: true, textoResponsable: a.textoResponsable, candidatos: a.candidatos
            ))
        }
        for l in m.lecciones {
            lista.append(Propuesta(
                id: lista.count, incluir: false, tipo: "LECCION", descripcion: l, responsableId: nil, fecha: "",
                prioridad: "media", comoActividad: false, textoResponsable: nil, candidatos: []
            ))
        }
        for r in m.riesgos {
            let texto = r.mitigacion.map { "\(r.riesgo) (mitigación: \($0))" } ?? r.riesgo
            lista.append(Propuesta(
                id: lista.count, incluir: false, tipo: "RIESGO", descripcion: texto, responsableId: nil, fecha: "",
                prioridad: "media", comoActividad: false, textoResponsable: nil, candidatos: []
            ))
        }
        return lista
    }

    /// Un acuerdo marcado necesita responsable; una lección o un riesgo, no.
    static func faltaResponsable(_ p: Propuesta) -> Bool {
        p.incluir && p.tipo == "ACUERDO" && p.responsableId == nil
    }

    /// Lo que se manda: solo lo marcado, con texto y con responsable si es acuerdo (`cuerposParaGuardar` de la web).
    static func cuerposParaGuardar(_ lista: [Propuesta]) -> [MinutaAcuerdoCuerpo] {
        lista
            .filter { $0.incluir && !$0.descripcion.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !faltaResponsable($0) }
            .map { p in
                let esAcuerdo = p.tipo == "ACUERDO"
                return MinutaAcuerdoCuerpo(
                    tipo: p.tipo,
                    descripcion: String(p.descripcion.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1000)),
                    responsableId: esAcuerdo ? p.responsableId : nil,
                    fechaCompromiso: esAcuerdo && !p.fecha.isEmpty ? p.fecha : nil,
                    prioridad: p.prioridad,
                    crearActividad: esAcuerdo && p.responsableId != nil && p.comoActividad
                )
            }
    }

    /// Por qué todavía no se puede guardar; `nil` si ya.
    static func motivoSinGuardarAcuerdos(_ lista: [Propuesta]) -> String? {
        let marcadas = lista.filter(\.incluir)
        if marcadas.isEmpty { return "Marca al menos un renglón" }
        let sin = marcadas.filter(faltaResponsable).count
        if sin > 0 { return sin == 1 ? "Falta elegir quién se encarga de 1 acuerdo" : "Falta elegir quién se encarga de \(sin) acuerdos" }
        return nil
    }

    /// «Se guardaron 3 acuerdos y se crearon 2 actividades.»
    static func resultadoDeAcuerdos(_ r: MinutaAcuerdosResultado) -> String {
        var texto = r.guardados == 1 ? "Se guardó 1 renglón" : "Se guardaron \(r.guardados) renglones"
        if r.actividades > 0 { texto += r.actividades == 1 ? " y se creó 1 actividad" : " y se crearon \(r.actividades) actividades" }
        texto += "."
        if !r.errores.isEmpty { texto += " " + r.errores.joined(separator: " ") }
        return texto
    }

    /// El responsable con el que la IA se quedó, o el que mejor coincide con lo que dijo (solo si hay uno).
    static func responsableSugerido(_ p: Propuesta) -> PersonaAsignable? {
        guard p.responsableId == nil, p.candidatos.count == 1 else { return nil }
        return p.candidatos.first
    }

    // MARK: Enviar

    static func textoDeEnvio(enviados: Int) -> String {
        switch enviados {
        case 0: return "No se envió a nadie: ninguno de los convocados tiene correo."
        case 1: return "La minuta se envió a 1 persona."
        default: return "La minuta se envió a \(enviados) personas."
        }
    }
}
