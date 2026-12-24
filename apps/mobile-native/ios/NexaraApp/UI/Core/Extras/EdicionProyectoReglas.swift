import Foundation

/// Editar el plan de un proyecto desde el teléfono (Adam, 24-12-2026: en la app lo mismo que en la web): etapas, requerimientos,
/// alcance, equipo, documentos y la ficha. Mismas reglas que `erp/proyectos/_componentes/Seccion*.tsx`; la API decide.
/// Espejo de `EdicionProyectoRules.kt`. Se prueba en `EdicionProyectoTests`.
enum EdicionProyectoReglas {
    typealias Opcion = (valor: String, texto: String)

    enum Seccion: CaseIterable, Hashable {
        case etapas, requerimientos, alcance, equipo

        var titulo: String {
            switch self {
            case .etapas: return "Etapas"
            case .requerimientos: return "Requerimientos"
            case .alcance: return "Alcance"
            case .equipo: return "Equipo"
            }
        }

        var agregar: String {
            switch self {
            case .etapas: return "Agregar etapa"
            case .requerimientos: return "Agregar requerimiento"
            case .alcance: return "Agregar al alcance"
            case .equipo: return "Sumar a una persona"
            }
        }

        var nueva: String {
            switch self {
            case .etapas: return "Nueva etapa"
            case .requerimientos: return "Nuevo requerimiento"
            case .alcance: return "Nuevo renglón del alcance"
            case .equipo: return "Sumar al equipo"
            }
        }

        var editar: String {
            switch self {
            case .etapas: return "Etapa"
            case .requerimientos: return "Requerimiento"
            case .alcance: return "Alcance"
            case .equipo: return "En el equipo"
            }
        }

        var quitar: String {
            switch self {
            case .etapas: return "Quitar etapa"
            case .requerimientos: return "Quitar requerimiento"
            case .alcance: return "Quitar del alcance"
            case .equipo: return "Sacar del equipo"
            }
        }

        fileprivate var ruta: String {
            switch self {
            case .etapas: return "hitos"
            case .requerimientos: return "requerimientos"
            case .alcance: return "alcance"
            case .equipo: return "equipo"
            }
        }
    }

    static let estadosEtapa: [Opcion] = [("PENDIENTE", "Pendiente"), ("EN_CURSO", "En curso"), ("CUMPLIDO", "Cumplida"), ("CANCELADO", "Cancelada")]
    static let estadosRequerimiento: [Opcion] = [("PENDIENTE", "Pendiente"), ("EN_PROCESO", "En proceso"), ("CUMPLIDO", "Listo"), ("NO_APLICA", "No aplica")]
    static let tiposAlcance: [Opcion] = [("ENTREGABLE", "Qué entregamos"), ("EXCLUSION", "Qué no incluye"), ("SUPUESTO", "De qué partimos")]
    /// «Responsable» no se elige aquí: se cambia en los datos del proyecto.
    static let papeles: [Opcion] = [
        ("COORDINADOR", "Coordinador"), ("INGENIERO", "Ingeniero"), ("INSTALADOR", "Instalador"),
        ("ADMINISTRATIVO", "Administrativo"), ("APOYO", "Apoyo"),
    ]
    static let responsable = "RESPONSABLE"
    static let tiposDocumento: [Opcion] = [
        ("PLANO", "Plano"), ("ACTA", "Acta"), ("CONTRATO", "Contrato"), ("COTIZACION", "Cotización"),
        ("MINUTA", "Minuta"), ("REPORTE", "Reporte"), ("OTRO", "Otro"),
    ]
    static let maxArchivos = 10
    static let maxBytes = 25 * 1024 * 1024

    static func opciones(_ s: Seccion) -> [Opcion] {
        switch s {
        case .etapas: return estadosEtapa
        case .requerimientos: return estadosRequerimiento
        case .alcance: return tiposAlcance
        case .equipo: return papeles
        }
    }

    static func ayudaDeAlcance(_ tipo: String) -> String {
        switch tipo {
        case "EXCLUSION": return "Lo que queda fuera para que no haya malentendidos, como obra civil, licencias o energía."
        case "SUPUESTO": return "Lo que damos por hecho para poder cumplir, como acceso al sitio, horario y canalización."
        default: return "Lo que el cliente recibe al final, como equipos instalados, planos y memoria técnica."
        }
    }

    /// Un renglón del plan mientras se escribe. `id` nil = nuevo; en el equipo es el id de la persona. `opcion` es el estado, el
    /// tipo de alcance o el papel. Días en AAAA-MM-DD o vacío.
    struct Forma: Hashable {
        let seccion: Seccion
        var id: Int?
        var titulo = ""
        var detalle = ""
        var dia = ""
        var diaReal = ""
        var persona: Int?
        var opcion = ""
    }

    static func nueva(_ s: Seccion) -> Forma {
        Forma(seccion: s, opcion: s == .equipo ? "INGENIERO" : opciones(s)[0].valor)
    }

    static func de(_ e: ProyectoEtapa) -> Forma {
        Forma(
            seccion: .etapas, id: e.id, titulo: e.name ?? "", dia: dia(e.plannedDate), diaReal: dia(e.actualDate),
            persona: e.responsable?.id, opcion: e.status ?? "PENDIENTE"
        )
    }

    static func de(_ r: ProyectoRequerimiento) -> Forma {
        Forma(
            seccion: .requerimientos, id: r.id, titulo: r.titulo ?? "", detalle: r.detalle ?? "", dia: dia(r.dueDate),
            persona: r.responsable?.id, opcion: r.status ?? "PENDIENTE"
        )
    }

    static func de(_ a: ProyectoAlcance) -> Forma {
        Forma(seccion: .alcance, id: a.id, titulo: a.titulo ?? "", detalle: a.detalle ?? "", opcion: a.kind ?? "ENTREGABLE")
    }

    static func de(_ m: ProyectoMiembro) -> Forma {
        let persona = m.userId ?? m.user?.id
        return Forma(
            seccion: .equipo, id: persona, titulo: m.user?.nombre ?? "", detalle: m.notas ?? "", persona: persona, opcion: m.role ?? "APOYO"
        )
    }

    private static func dia(_ iso: String?) -> String { String((iso ?? "").prefix(10)) }

    private static func limpio(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Qué falta para guardar, o nil si ya se puede.
    static func falta(_ f: Forma) -> String? {
        if f.seccion == .equipo {
            if f.persona == nil { return "Elige a la persona." }
            return limpio(f.detalle).isEmpty ? "Di qué hará en el proyecto: con eso se le reparten sus actividades." : nil
        }
        return limpio(f.titulo).count < 3 ? "Escribe al menos 3 letras." : nil
    }

    // MARK: Lo que se manda

    enum Metodo { case agregar, cambiar, quitar }

    /// Un dato del cuerpo. `nulo` se escribe como `null`: así se borra en el servidor.
    enum Valor: Encodable, Equatable {
        case texto(String), numero(Int), numeros([Int]), nulo

        func encode(to encoder: Encoder) throws {
            var c = encoder.singleValueContainer()
            switch self {
            case .texto(let t): try c.encode(t)
            case .numero(let n): try c.encode(n)
            case .numeros(let l): try c.encode(l)
            case .nulo: try c.encodeNil()
            }
        }
    }

    /// Una llamada a `proyectos/:id/<ruta>`.
    struct Cambio: Equatable {
        let metodo: Metodo
        let ruta: String
        var cuerpo: [String: Valor] = [:]
    }

    private static func texto(_ s: String) -> Valor {
        let t = limpio(s)
        return t.isEmpty ? .nulo : .texto(t)
    }

    private static func numero(_ n: Int?) -> Valor { n.map { .numero($0) } ?? .nulo }

    /// El alta. `moverDe`: los proyectos de los que la persona sale al entrar a este.
    static func agregar(_ f: Forma, moverDe: [Int] = []) -> Cambio {
        let cuerpo: [String: Valor]
        switch f.seccion {
        case .etapas:
            cuerpo = ["name": texto(f.titulo), "plannedDate": texto(f.dia), "responsableId": numero(f.persona)]
        case .requerimientos:
            cuerpo = ["titulo": texto(f.titulo), "detalle": texto(f.detalle), "dueDate": texto(f.dia), "responsableId": numero(f.persona)]
        case .alcance:
            cuerpo = ["kind": .texto(f.opcion), "titulo": texto(f.titulo), "detalle": texto(f.detalle)]
        case .equipo:
            cuerpo = [
                "userId": numero(f.persona), "role": .texto(f.opcion), "notas": texto(f.detalle),
                "moverDe": moverDe.isEmpty ? .nulo : .numeros(moverDe),
            ]
        }
        return Cambio(metodo: .agregar, ruta: f.seccion.ruta, cuerpo: cuerpo.filter { $0.value != .nulo })
    }

    /// Solo lo que cambió; nil si no cambió nada (se cierra sin molestar al servidor).
    static func cambiar(_ antes: Forma, _ f: Forma) -> Cambio? {
        var c: [String: Valor] = [:]
        let s = f.seccion
        if s != .equipo, limpio(f.titulo) != limpio(antes.titulo) { c[s == .etapas ? "name" : "titulo"] = texto(f.titulo) }
        if s != .etapas, limpio(f.detalle) != limpio(antes.detalle) { c[s == .equipo ? "notas" : "detalle"] = texto(f.detalle) }
        if s == .etapas || s == .requerimientos {
            if f.dia != antes.dia { c[s == .etapas ? "plannedDate" : "dueDate"] = texto(f.dia) }
            if f.persona != antes.persona { c["responsableId"] = numero(f.persona) }
        }
        if s == .etapas, f.diaReal != antes.diaReal { c["actualDate"] = texto(f.diaReal) }
        if f.opcion != antes.opcion {
            c[s == .alcance ? "kind" : (s == .equipo ? "role" : "status")] = .texto(f.opcion)
        }
        // Quitar la fecha real sin tocar el estado dejaría la etapa «cumplida» sin fecha.
        if c["actualDate"] == .nulo, c["status"] == nil, antes.opcion == "CUMPLIDO" { c["status"] = .texto("PENDIENTE") }
        guard !c.isEmpty, let id = f.id else { return nil }
        return Cambio(metodo: .cambiar, ruta: "\(s.ruta)/\(id)", cuerpo: c)
    }

    /// Dar por cumplida una etapa sin decir cuándo es hoy: así el cronograma compara plan contra realidad.
    static func conEstado(_ f: Forma, _ estado: String, hoy: String) -> Forma {
        var g = f
        g.opcion = estado
        if f.seccion == .etapas, estado == "CUMPLIDO", f.diaReal.isEmpty { g.diaReal = hoy }
        return g
    }

    static func quitar(_ f: Forma) -> Cambio { Cambio(metodo: .quitar, ruta: "\(f.seccion.ruta)/\(f.id ?? 0)") }

    static func quitarDocumento(_ id: Int) -> Cambio { Cambio(metodo: .quitar, ruta: "documentos/\(id)") }

    static let traerAlcance = Cambio(metodo: .agregar, ruta: "alcance/importar-cotizacion")

    static func ligar(_ actividades: Set<Int>) -> Cambio {
        Cambio(metodo: .agregar, ruta: "ligar-actividades", cuerpo: ["activityIds": .numeros(actividades.sorted())])
    }

    /// Por qué no se puede programar una etapa; `nil` = sí se puede.
    static func noSePuedeProgramar(estado: String?, etapas: Int) -> String? {
        if estado == "COMPLETED" || estado == "CANCELLED" { return "Reabre el proyecto antes de programar." }
        return etapas == 0 ? "Primero agrega las etapas." : nil
    }

    /// Por qué no se puede ligar actividades aquí; `nil` = sí se puede. Lo mismo que pide la API.
    static func noSePuedeLigar(estado: String?, inicio: String?, fin: String?) -> String? {
        if estado == "COMPLETED" || estado == "CANCELLED" { return "Reabre el proyecto antes de ligar actividades." }
        if (inicio ?? "").isEmpty || (fin ?? "").isEmpty { return "Completa las fechas del proyecto para buscar actividades." }
        return nil
    }

    /// Al responsable no se le saca ni se le cambia el papel: antes se nombra a otro.
    static func esResponsable(_ responsable: Int?, _ f: Forma) -> Bool {
        f.seccion == .equipo && f.id != nil && f.id == responsable
    }

    // MARK: Ficha

    struct Ficha: Equatable {
        var titulo = ""
        var objetivo = ""
        var alcance = ""
        var descripcion = ""
        var inicio = ""
        var fin = ""
        var responsable: Int?
    }

    static func ficha(_ p: ProyectoDetalle) -> Ficha {
        Ficha(
            titulo: p.title ?? "", objetivo: p.objective ?? "", alcance: p.scopeSummary ?? "", descripcion: p.description ?? "",
            inicio: dia(p.startDate), fin: dia(p.endDate), responsable: p.responsable?.id
        )
    }

    static func faltaEnFicha(_ f: Ficha) -> String? {
        if limpio(f.titulo).count < 3 { return "El nombre necesita al menos 3 letras." }
        if !f.inicio.isEmpty, !f.fin.isEmpty, f.fin < f.inicio { return "El fin no puede ser antes del inicio." }
        return nil
    }

    /// El cuerpo de `PATCH proyectos/:id`, con la versión que se cargó; nil si no cambió nada.
    static func cambiarFicha(_ antes: Ficha, _ f: Ficha, version: String?) -> [String: Valor]? {
        var c: [String: Valor] = [:]
        if limpio(f.titulo) != limpio(antes.titulo) { c["title"] = texto(f.titulo) }
        if limpio(f.objetivo) != limpio(antes.objetivo) { c["objective"] = texto(f.objetivo) }
        if limpio(f.alcance) != limpio(antes.alcance) { c["scopeSummary"] = texto(f.alcance) }
        if limpio(f.descripcion) != limpio(antes.descripcion) { c["description"] = texto(f.descripcion) }
        if f.inicio != antes.inicio { c["startDate"] = texto(f.inicio) }
        if f.fin != antes.fin { c["endDate"] = texto(f.fin) }
        if f.responsable != antes.responsable, let r = f.responsable { c["responsableId"] = .numero(r) }
        if c.isEmpty { return nil }
        if let version { c["versionEsperada"] = .texto(version) }
        return c
    }

    /// Al nombrar a otro responsable la API no le quita el papel al anterior: queda como coordinador (igual que en la web).
    static func anteriorACoordinador(_ anterior: Int?, responsable: Int?, miembros: [ProyectoMiembro]) -> Cambio? {
        guard let anterior, responsable != anterior,
              miembros.contains(where: { ($0.userId ?? $0.user?.id) == anterior && $0.role == Self.responsable }) else { return nil }
        return Cambio(metodo: .cambiar, ruta: "equipo/\(anterior)", cuerpo: ["role": .texto("COORDINADOR")])
    }

    static let otroLoCambio =
        "Alguien más cambió este proyecto mientras escribías. Lo tuyo sigue aquí: si guardas otra vez, queda lo tuyo."

    // MARK: Equipo: en qué otros proyectos está

    /// «Ana está en «IPADE» del 15 ene al 10 feb: se cruza con las fechas de este. Si sale, ese proyecto se atrasa 5 días.»
    static func fraseDeOtroProyecto(_ nombre: String, _ o: OtroProyecto) -> String {
        let cliente = limpio(o.cliente ?? "")
        let donde = "\(nombre) está en «\(o.titulo ?? "")»" + (cliente.isEmpty ? "" : " (\(cliente))")
        let fechas = rango(o)
        let lleva = o.esResponsable == true
        if o.seCruza == false, !lleva {
            return "\(donde) en otras fechas\(fechas.map { " (\($0))" } ?? ""): no se cruza con este, puede estar en los dos."
        }
        let n = o.actividadesAbiertas ?? 0
        let cruza = o.seCruza == true
        let abiertas = n > 0 ? ", con \(n) \(n == 1 ? "actividad abierta" : "actividades abiertas")\(cruza ? " allá" : "")" : ""
        let dias = o.diasDeAtrasoSiSale ?? 0
        let cierre = lleva
            ? " Lleva ese proyecto: se queda en los dos."
            : (dias > 0 ? " Si sale, ese proyecto se atrasa \(dias) \(dias == 1 ? "día" : "días")." : "")
        return cruza
            ? "\(donde)\(fechas.map { " \($0)" } ?? ""): se cruza con las fechas de este\(abiertas).\(cierre)"
            : "\(donde)\(abiertas).\(cierre)"
    }

    private static func rango(_ o: OtroProyecto) -> String? {
        guard let desde = diaCorto(o.inicioPlaneado) else { return nil }
        return diaCorto(o.finPlaneado).map { "del \(desde) al \($0)" } ?? "desde el \(desde)"
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static func diaCorto(_ iso: String?) -> String? {
        let partes = dia(iso).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3, (1...12).contains(partes[1]) else { return nil }
        return "\(partes[2]) \(meses[partes[1] - 1])"
    }

    /// Los proyectos de los que se le puede sacar. Al que lleva no; y si quien pregunta no puede traerla, ninguno.
    static func movibles(_ o: OcupacionDePersona?) -> [OtroProyecto] {
        guard let o, o.puedesTraerla == true else { return [] }
        return (o.proyectos ?? []).filter { $0.enEquipo == true && $0.esResponsable != true }
    }

    /// De dónde sale por omisión: solo de los que no están en otras fechas (en esos puede estar en los dos).
    static func saleDe(_ movibles: [OtroProyecto]) -> [Int] { movibles.filter { $0.seCruza != false }.map(\.proyectoId) }

    // MARK: Documentos

    /// Aquí sí caben planos y fotos; solo se revisa el peso.
    static func rechazoDeDocumento(_ nombre: String, _ bytes: Int?) -> String? {
        guard let bytes, bytes > maxBytes else { return nil }
        return "«\(nombre)» pesa más de 25 MB, el máximo por archivo."
    }
}
