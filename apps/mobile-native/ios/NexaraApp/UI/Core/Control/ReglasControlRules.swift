import Foundation

/// Las reglas y los parámetros de la empresa en palabras: las mismas que la web (`control-api.ts`, `settings/reglas`) y que
/// Android (`ReglasControlRules.kt`). Qué se puede y qué vale lo decide el servidor; aquí se ordena, se nombra y se avisa
/// antes de mandar lo que seguro va a rechazar.
enum ReglasControlRules {

    /// El interruptor que pausa todas las reglas nuevas: `activo` = en pausa.
    static let botonRojo = "reglas.todas.apagadas"

    // MARK: Reglas que se prenden y se apagan

    enum Posicion: String, CaseIterable {
        case apagado, observar, activo

        var palabra: String {
            switch self {
            case .apagado: return "Apagada"
            case .observar: return "Aprendiendo"
            case .activo: return "Activa"
            }
        }

        var verbo: String {
            switch self {
            case .apagado: return "Apagar"
            case .observar: return "Poner a aprender"
            case .activo: return "Activar"
            }
        }

        static func de(_ clave: String?) -> Posicion { Posicion(rawValue: clave ?? "") ?? .apagado }
    }

    struct Regla: Identifiable, Equatable {
        let clave: String
        let titulo: String
        let descripcion: String
        let posicion: Posicion
        /// A dónde se puede mover. Vacío: está fija, o en pausa con las demás nuevas.
        let posiciones: [Posicion]
        /// «desde 20 nov», «3 de 7 días».
        var cuando = ""
        /// Lo que ha hecho o habría hecho, para decidir.
        var comoVa: String?
        /// Ya cumplió sus días aprendiendo: se puede decidir.
        var lista = false
        var alSubir: String?
        var alBajar: String?
        var aviso: String?
        var ilegible = false
        /// De las que aprenden: el botón de pausa las detiene.
        var nueva = false
        var id: String { clave }
    }

    struct Grupo: Identifiable, Equatable {
        let titulo: String
        let filas: [Regla]
        var id: String { titulo }
    }

    private static func desdeCuando(_ iso: String?, ahora: Date, zona: TimeZone) -> String {
        guard let iso, let dia = ControlRules.instante(iso) ?? ControlRules.dia(iso, zona: zona) else { return "" }
        return "desde \(ControlRules.diaCorto(dia, ahora: ahora, zona: zona))"
    }

    private static func contar(_ n: Int, _ uno: String, _ varios: String) -> String { "\(ControlRules.miles(n)) \(n == 1 ? uno : varios)" }

    private static func aprende(_ g: ReglaNueva, corta: ControlRules.Regla, pausa: Bool) -> Regla {
        let posicion: Posicion = g.modo == "activa" ? .activo : (g.modo == "aprendizaje" ? .observar : .apagado)
        let evaluadas = g.total?.evaluadas ?? 0
        let choques = g.total?.choques ?? 0
        let casos = contar(evaluadas, "caso revisado", "casos revisados")
        let comoVa: String?
        if posicion == .apagado {
            comoVa = nil
        } else if posicion == .activo {
            comoVa = "Actuó \(contar(g.total?.aplicadas ?? 0, "vez", "veces"))."
        } else if evaluadas == 0 {
            comoVa = "Todavía no hay nada contado."
        } else if choques == 0 {
            comoVa = "No habría hecho falta: \(casos)."
        } else {
            comoVa = "Habría actuado \(contar(choques, "vez", "veces")): \(casos)."
        }
        let descripcion = g.descripcion ?? ""
        return Regla(
            clave: g.clave ?? "", titulo: corta.titulo, descripcion: descripcion, posicion: posicion,
            posiciones: pausa ? [] : Posicion.allCases, cuando: posicion == .observar ? corta.avance : "", comoVa: comoVa,
            lista: g.listoParaDecidir == true, alSubir: descripcion.isEmpty ? "Empieza a actuar." : "Empieza a actuar. \(descripcion)", nueva: true
        )
    }

    /// Todas en una sola lista: las de la empresa y las fijas, las que aprenden y las funciones de Nexara.
    static func filas(_ r: ResumenControl, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> [Regla] {
        let pausa = ControlRules.botonRojo(r)
        let deEmpresa: [Regla] = (r.interruptores?.datos ?? []).map { i in
            Regla(
                clave: i.clave ?? "", titulo: i.titulo ?? "", descripcion: i.descripcion ?? "", posicion: .de(i.posicion),
                posiciones: i.tipo == "fija" ? [] : [.apagado, .activo], cuando: desdeCuando(i.desde, ahora: ahora, zona: zona),
                alSubir: i.alSubir, alBajar: i.alBajar, aviso: i.aviso
            )
        }
        let cortas = r.reglas?.datos.map { ControlRules.reglas($0, ahora: ahora, zona: zona).filas } ?? []
        let aprenden: [Regla] = zip(r.reglas?.datos?.reglas ?? [], cortas).map { aprende($0, corta: $1, pausa: pausa) }
        let funciones: [Regla] = (r.funciones?.datos?.funciones ?? []).map { f in
            Regla(
                clave: f.clave ?? "", titulo: f.titulo ?? "", descripcion: f.descripcion ?? "", posicion: .de(f.posicion),
                posiciones: Posicion.allCases, cuando: desdeCuando(f.desde, ahora: ahora, zona: zona),
                alSubir: f.alSubir, alBajar: f.alBajar, aviso: f.aviso, ilegible: f.ilegible == true
            )
        }
        return (deEmpresa + aprenden + funciones).filter { !$0.clave.isEmpty && !$0.titulo.isEmpty }
    }

    /// ¿Alguno de los tres bloques no se pudo leer? La lista está incompleta y se dice.
    static func faltan(_ r: ResumenControl) -> Bool {
        r.interruptores?.ok != true || r.reglas?.ok != true || r.funciones?.ok != true
    }

    /// Primero lo que ya se puede decidir; luego por cómo está cada una.
    static func grupos(_ filas: [Regla]) -> [Grupo] {
        let resto = filas.filter { !$0.lista }
        return [
            Grupo(titulo: "Listas para decidir", filas: filas.filter(\.lista)),
            Grupo(titulo: "Activas", filas: resto.filter { $0.posicion == .activo }),
            Grupo(titulo: "Aprendiendo", filas: resto.filter { $0.posicion == .observar }),
            Grupo(titulo: "Apagadas", filas: resto.filter { $0.posicion == .apagado }),
        ].filter { !$0.filas.isEmpty }
    }

    /// La línea de abajo de una regla: cómo va; su estado ya lo dice el grupo.
    static func detalle(_ r: Regla) -> String {
        if r.lista { return [r.cuando, r.comoVa ?? ""].filter { !$0.isEmpty }.joined(separator: " · ") }
        if r.cuando.isEmpty { return r.descripcion }
        return r.cuando.prefix(1).uppercased() + String(r.cuando.dropFirst())
    }

    /// Qué cambia para la gente: la frase que se lee antes de confirmar.
    static func queCambia(_ r: Regla, a: Posicion) -> String {
        if a == r.posicion { return "" }
        if a == .activo {
            let frase = r.alSubir ?? "Empieza a actuar."
            if let aviso = r.aviso, !aviso.isEmpty { return "\(frase) \(aviso)" }
            return frase
        }
        if r.posicion == .apagado { return "Empieza a contar lo que haría, sin cambiar nada para la gente." }
        return r.alBajar ?? (a == .apagado ? "Deja de hacerlo por completo." : "Sigue contando, pero deja de actuar.")
    }

    /// Por qué no se puede mover, o `nil`.
    static func porQueFija(_ r: Regla, pausa: Bool) -> String? {
        if !r.posiciones.isEmpty { return nil }
        return r.nueva && pausa
            ? "Las reglas nuevas están en pausa. Reanúdalas, abajo de la lista, para mover esta."
            : "Siempre está activa: es parte de cómo trabaja la empresa."
    }

    static func hecho(_ titulo: String, a: Posicion) -> String { "«\(titulo)»: \(a.palabra.lowercased())" }

    // MARK: Parámetros de la empresa

    struct Parametro: Identifiable, Equatable {
        let clave: String
        let etiqueta: String
        var ayuda: String
        let grupo: String
        let tipo: String
        var opciones: [NxOpcion<String>] = []
        let fabrica: String
        var min: Double?
        var max: Double?
        var unidad = ""
        let valor: String
        let ajustado: Bool
        /// El sistema ya lo lee. Si no, se enseña y no se deja cambiar.
        let activo: Bool
        var id: String { clave }

        /// Los de 0 o 1 son un sí o no.
        var siNo: Bool { tipo == "entero" && min == 0 && max == 1 }

        static func == (a: Parametro, b: Parametro) -> Bool { a.clave == b.clave && a.valor == b.valor && a.ajustado == b.ajustado }
    }

    struct GrupoDeParametros: Identifiable {
        let titulo: String
        var filas: [Parametro]
        var id: String { titulo }
    }

    static func numero(_ n: Double) -> String {
        n == n.rounded() && abs(n) < 1e15 ? String(Int(n)) : "\(n)"
    }

    static func parametro(_ p: ParametroEmpresa) -> Parametro? {
        guard let clave = p.clave, !clave.isEmpty else { return nil }
        var base = Parametro(
            clave: clave, etiqueta: p.etiqueta ?? clave, ayuda: p.ayuda ?? "", grupo: p.grupo ?? "Otros", tipo: p.tipo ?? "texto",
            opciones: (p.opciones ?? []).compactMap { o in o.valor.map { NxOpcion(id: $0, titulo: o.etiqueta ?? $0) } },
            fabrica: p.porOmision?.texto ?? "", min: p.min, max: p.max, unidad: p.unidad ?? "",
            valor: (p.valor ?? p.porOmision)?.texto ?? "", ajustado: p.esPorOmision == false, activo: p.activo == true
        )
        // Para la base son 0 y 1; en la pantalla, un interruptor: la ayuda habla de prendido y apagado.
        if base.siNo {
            base.ayuda = base.ayuda.replacingOccurrences(of: "Con 1, ", with: "Prendido: ").replacingOccurrences(of: "Con 0 ", with: "Apagado: ")
        }
        return base
    }

    /// Los que ya se mueven como regla no se repiten como parámetro.
    static func parametros(_ lista: [ParametroEmpresa], reglas: Set<String>) -> [Parametro] {
        lista.compactMap(parametro).filter { !reglas.contains($0.clave) }
    }

    /// Por su grupo, en el orden en que los manda el servidor.
    static func porGrupo(_ lista: [Parametro]) -> [GrupoDeParametros] {
        var salida: [GrupoDeParametros] = []
        for p in lista {
            if let i = salida.firstIndex(where: { $0.titulo == p.grupo }) {
                salida[i].filas.append(p)
            } else {
                salida.append(GrupoDeParametros(titulo: p.grupo, filas: [p]))
            }
        }
        return salida
    }

    static func elegidas(_ valor: String) -> [String] {
        valor.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    /// El valor como se lee: «15 min», «$8.50», «Prendido», «Ingeniero de Campo, Ingeniero de Soporte».
    static func visible(_ p: Parametro, _ otro: String? = nil) -> String {
        let valor = otro ?? p.valor
        if valor.trimmingCharacters(in: .whitespaces).isEmpty { return "Sin valor" }
        if p.siNo { return valor == "0" ? "Apagado" : "Prendido" }
        if p.tipo == "lista" { return elegidas(valor).map { v in p.opciones.first { $0.id == v }?.titulo ?? v }.joined(separator: ", ") }
        switch p.unidad {
        case "": return valor
        case "$": 
            guard let n = Double(valor), n.truncatingRemainder(dividingBy: 1) != 0 else { return "$\(valor)" }
            return "$" + String(format: "%.2f", n)
        case "%": return "\(valor)%"
        default: return "\(valor) \(p.unidad)"
        }
    }

    static func rango(_ p: Parametro) -> String? {
        guard let min = p.min, let max = p.max else { return nil }
        return "De \(visible(p, numero(min))) a \(visible(p, numero(max)))"
    }

    private static func leerNumero(_ escrito: String) -> Double? {
        Double(escrito.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
    }

    /// Lo que se manda: con punto decimal, y las opciones en el orden del catálogo.
    static func limpio(_ p: Parametro, _ escrito: String) -> String {
        switch p.tipo {
        case "entero", "decimal":
            return leerNumero(escrito).map(numero) ?? escrito.trimmingCharacters(in: .whitespaces)
        case "lista":
            let si = Set(elegidas(escrito))
            return p.opciones.map(\.id).filter { si.contains($0) }.joined(separator: ", ")
        default:
            return escrito.trimmingCharacters(in: .whitespaces)
        }
    }

    /// Qué falta para guardar, o `nil` si ya se puede.
    static func falta(_ p: Parametro, _ escrito: String) -> String? {
        let v = limpio(p, escrito)
        if p.tipo == "lista", v.isEmpty { return "Elige al menos una opción" }
        if p.tipo == "entero" || p.tipo == "decimal" {
            guard let n = leerNumero(v), n.isFinite else { return "Escribe un número" }
            if p.tipo == "entero", n != n.rounded() { return "Va sin decimales" }
            if let min = p.min, n < min { return "El mínimo es \(visible(p, numero(min)))" }
            if let max = p.max, n > max { return "El máximo es \(visible(p, numero(max)))" }
        }
        if v.isEmpty { return "Escribe un valor" }
        return v == p.valor ? "Sigue igual que antes" : nil
    }

    // MARK: Llamadas: los mismos renglones que un parámetro

    private static let prefijo = "llamadas:"

    static func esDeLlamadas(_ clave: String) -> Bool { clave.hasPrefix(prefijo) }

    static func llamadas(_ c: ConfigLlamadas) -> [Parametro] {
        func siNo(_ clave: String, _ etiqueta: String, _ ayuda: String, _ valor: Bool?, fabrica: Bool) -> Parametro {
            let v = valor ?? fabrica
            return Parametro(
                clave: prefijo + clave, etiqueta: etiqueta, ayuda: ayuda, grupo: "Llamadas", tipo: "entero", fabrica: fabrica ? "1" : "0",
                min: 0, max: 1, valor: v ? "1" : "0", ajustado: v != fabrica, activo: true
            )
        }
        let segundos = c.timbreSeg ?? 20
        return [
            siNo("activo", "Llamar desde Nexara", "Apagado: nadie ve los botones de llamar ni le suena nada.", c.activo, fabrica: false),
            siNo("iaRecepcion", "La IA contesta a los clientes", "Escucha qué necesita y lo pasa al área. Apagado: el cliente elige el área con botones.", c.iaRecepcion, fabrica: true),
            siNo("minuta", "Minuta de cada llamada", "Se graba y al colgar se escribe la minuta. La ven quienes estuvieron, sus jefes y dirección.", c.minuta, fabrica: true),
            siNo("invitadosPorLink", "Invitados con enlace", "Las reuniones con videollamada dan un enlace para gente de fuera, válido ese día.", c.invitadosPorLink, fabrica: true),
            Parametro(
                clave: prefijo + "timbreSeg", etiqueta: "Segundos que suena cada tanda", ayuda: "Si nadie contesta, pasa a la siguiente tanda del área.",
                grupo: "Llamadas", tipo: "entero", fabrica: "20", min: 10, max: 60, unidad: "s", valor: String(segundos), ajustado: segundos != 20, activo: true
            ),
        ]
    }

    static func conCambio(_ c: ConfigLlamadas, clave: String, valor: String) -> ConfigLlamadas {
        var n = c
        switch String(clave.dropFirst(prefijo.count)) {
        case "activo": n.activo = valor == "1"
        case "iaRecepcion": n.iaRecepcion = valor == "1"
        case "minuta": n.minuta = valor == "1"
        case "invitadosPorLink": n.invitadosPorLink = valor == "1"
        case "timbreSeg": n.timbreSeg = Int(valor) ?? c.timbreSeg
        default: break
        }
        return n
    }

    // MARK: A quién le suena cada área

    struct Area: Identifiable, Equatable {
        let clave: String
        let titulo: String
        let ayuda: String
        var id: String { clave }
    }

    /// Los mismos nombres y ayudas de la web.
    static let areas = [
        Area(clave: "SOPORTE", titulo: "Soporte", ayuda: "Fallas, tickets y equipos que no funcionan."),
        Area(clave: "COMERCIAL", titulo: "Clientes y cotizaciones", ayuda: "Cotizaciones, compras, proyectos nuevos y pagos."),
        Area(clave: "DIRECCION", titulo: "Dirección", ayuda: "Solo clientes marcados como cuenta clave que piden a la gerencia."),
    ]
    static let maxTandas = 4
    static let maxPorTanda = 6
    static let areaSinNadie = "Sin nadie, las llamadas de esta área se pierden."

    /// Las tandas de un área, o `nil` si no se pudieron leer: no es lo mismo que no tener a nadie.
    static func tandas(_ c: ConfigLlamadas?, area: String) -> [[Int]]? {
        guard let carriles = c?.carriles else { return nil }
        return (carriles[area] ?? []).map { $0.userIds ?? [] }
    }

    /// Una tanda vacía no se guarda.
    static func tandasLimpias(_ tandas: [[Int]]) -> [[Int]] { tandas.filter { !$0.isEmpty } }

    static func conTandas(_ c: ConfigLlamadas, area: String, tandas: [[Int]]) -> ConfigLlamadas {
        var n = c
        var carriles = c.carriles ?? [:]
        carriles[area] = tandasLimpias(tandas).map { TandaLlamadas(userIds: $0) }
        n.carriles = carriles
        return n
    }

    static func nombreEnLlamadas(_ v: VistaConfigLlamadas?, _ id: Int) -> String {
        let todos = (v?.personas ?? []) + (v?.equipo ?? [])
        if let nombre = todos.first(where: { $0.id == id })?.nombre, !nombre.isEmpty { return nombre }
        return "Persona \(id)"
    }

    static func dadoDeBaja(_ v: VistaConfigLlamadas?, _ id: Int) -> Bool {
        (v?.personas ?? []).contains { $0.id == id && $0.isActive == false }
    }

    static func rotuloTanda(_ i: Int) -> String { i == 0 ? "Suenan primero" : "Si nadie contesta (tanda \(i + 1))" }

    /// «Ana y Beto, luego Caro».
    static func resumenTandas(_ v: VistaConfigLlamadas?, _ tandas: [[Int]]) -> String {
        let limpias = tandasLimpias(tandas)
        if limpias.isEmpty { return areaSinNadie }
        let partes = limpias.map { t -> String in
            let n = t.map { nombreEnLlamadas(v, $0) }
            return n.count == 1 ? n[0] : n.dropLast().joined(separator: ", ") + " y " + n[n.count - 1]
        }
        return partes.joined(separator: ", luego ")
    }

    /// A quién se puede agregar: quien ya está en el área no se repite.
    static func porAgregar(_ v: VistaConfigLlamadas?, _ tandas: [[Int]]) -> [NxOpcion<String>] {
        let ya = Set(tandas.flatMap { $0 })
        return (v?.equipo ?? []).compactMap { p in
            guard let id = p.id, !ya.contains(id) else { return nil }
            return NxOpcion(id: String(id), titulo: p.nombre ?? "")
        }
    }

    static func faltaTandas(_ v: VistaConfigLlamadas?, antes: [[Int]], ahora: [[Int]]) -> String? {
        if let baja = ahora.flatMap({ $0 }).first(where: { dadoDeBaja(v, $0) }) {
            return "Quita a \(nombreEnLlamadas(v, baja)): ya no está activo"
        }
        return tandasLimpias(ahora) == tandasLimpias(antes) ? "Sigue igual que antes" : nil
    }

    // MARK: Quién firma

    static let maxPasos = 6

    /// Un paso mientras se edita; el monto, como se escribe. `id` solo distingue los renglones.
    struct Paso: Identifiable, Equatable {
        let id: Int
        var rol: String
        var nombre: String
        var monto: String
    }

    /// Quién puede firmar, con los nombres de la web (`ROLE_LABELS`): ni cliente ni super administrador.
    private static let roles: [NxOpcion<String>] = [
        NxOpcion(id: "ceo", titulo: "CEO"),
        NxOpcion(id: "arquitecto", titulo: "Encargado de Obra"),
        NxOpcion(id: "dir_operaciones", titulo: "Director de Operaciones"),
        NxOpcion(id: "dir_admin", titulo: "Director Administrativo"),
        NxOpcion(id: "coord_admin", titulo: "Coordinador Administrativo"),
        NxOpcion(id: "administrativo", titulo: "Administrativo"),
        NxOpcion(id: "coord_operaciones", titulo: "Coordinador de Operaciones"),
        NxOpcion(id: "ing_campo", titulo: "Ingeniero de Campo"),
        NxOpcion(id: "ing_soporte", titulo: "Ingeniero de Soporte"),
        NxOpcion(id: "enc_soporte", titulo: "Encargado de Soporte"),
        NxOpcion(id: "coord_ventas", titulo: "Coordinador de Ventas"),
        NxOpcion(id: "vendedor", titulo: "Vendedor"),
        NxOpcion(id: "lider_diseno", titulo: "Líder de Diseño"),
        NxOpcion(id: "disenador", titulo: "Diseñador"),
        NxOpcion(id: "rh", titulo: "Recursos Humanos"),
        NxOpcion(id: "contabilidad", titulo: "Contabilidad"),
    ]

    /// Administración asigna y paga los viáticos, pero no los aprueba: el servidor lo rechaza, así que ni se ofrece.
    static func rolesPara(_ flujo: String?) -> [NxOpcion<String>] {
        flujo == "viaticos" ? roles.filter { $0.id != "coord_admin" } : roles
    }

    static func nombreRol(_ rol: String?) -> String { roles.first { $0.id == rol }?.titulo ?? (rol ?? "") }

    static func pasos(_ f: FlujoFirma) -> [Paso] {
        (f.pasos ?? []).enumerated().map { i, p in
            Paso(id: i, rol: p.rolKey ?? "", nombre: p.etiqueta ?? "", monto: p.montoDesde.map(numero) ?? "")
        }
    }

    /// «Encargado de Obra, luego CEO».
    static func resumenFirma(_ pasos: [PasoFirma]?) -> String {
        let nombres = (pasos ?? []).map { nombreRol($0.rolKey) }.filter { !$0.isEmpty }
        return nombres.isEmpty ? "Nadie todavía" : nombres.joined(separator: ", luego ")
    }

    static func mover(_ pasos: [Paso], _ i: Int, _ d: Int) -> [Paso] {
        guard pasos.indices.contains(i), pasos.indices.contains(i + d) else { return pasos }
        var n = pasos
        n.swapAt(i, i + d)
        return n
    }

    private static func monto(_ escrito: String) -> Double? {
        Double(escrito.filter { !"$, ".contains($0) })
    }

    static func faltaFirma(_ pasos: [Paso]) -> String? {
        for (i, p) in pasos.enumerated() {
            if p.nombre.trimmingCharacters(in: .whitespaces).isEmpty { return "El paso \(i + 1) necesita un nombre" }
            if p.rol.isEmpty { return "Elige quién firma el paso \(i + 1)" }
        }
        return pasos.contains { monto($0.monto) == nil } ? nil : "Al menos un paso tiene que ir sin monto, para que siempre firme alguien"
    }

    static func cuerpo(_ pasos: [Paso]) -> [PasoFirmaBody] {
        pasos.map { PasoFirmaBody(rolKey: $0.rol, etiqueta: $0.nombre.trimmingCharacters(in: .whitespaces), montoDesde: monto($0.monto)) }
    }
}
