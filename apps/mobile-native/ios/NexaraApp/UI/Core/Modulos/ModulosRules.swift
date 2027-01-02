import SwiftUI

// MARK: - «Módulos» (dirección v2, 04-12-2026): reglas puras
//
// La lanzadera que reemplaza al hub «Más». Aquí vive TODO lo que se decide sin pintar: qué módulos ve el rol, su
// familia y su tono, los favoritos (máximo 4, con los de omisión), cuáles quedan abajo, la búsqueda sin acentos, el
// agrupado de resultados (máximo 5 por grupo), la cifra viva de los favoritos y cuándo la cuadrícula pasa a lista.
// Es el espejo de `ModulosRules.kt` de Android; los textos de una línea por módulo salen del hub «Más» anterior.
// Se prueba sin pantalla: `ModulosRulesTests`.

enum ModulosRules {

    /// Clave de «Clientes»: no es un `CoreExtraModule` (vive en `CoreModule`), pero aquí es un módulo más.
    static let claveClientes = "clientes"

    /// Máximo de favoritos: más de cuatro dejan de ser «lo que más uso».
    static let maxFavoritos = 4

    /// Desde esta escala de letra (teléfono × propia) los mosaicos de 4 columnas no caben: lista (Android).
    static let escalaLista: Double = 1.15

    /// Máximo de resultados por grupo de la búsqueda.
    static let maxPorGrupo = 5

    /// Columnas de la cuadrícula de módulos.
    static let columnasMosaico = 4

    /// Largo máximo de la línea que dice qué hace cada módulo.
    static let maxCaracteresResumen = 38

    static let resumenClientes = "Fichas y sucursales"

    // MARK: Catálogo

    struct Modulo: Identifiable, Equatable {
        let clave: String
        let etiqueta: String
        /// Etiqueta de una línea para el mosaico («Control», no «Centro de control»).
        let etiquetaCorta: String
        let familia: NxFamiliaModulo
        /// Grados de tono respecto a la familia, para que no sean todos idénticos.
        let variacion: Double
        let extra: CoreExtraModule?
        /// SF Symbol de línea, uno distinto por módulo.
        let icono: String

        var id: String { clave }
    }

    private static func deExtra(
        _ modulo: CoreExtraModule,
        familia: NxFamiliaModulo,
        variacion: Double,
        icono: String,
        corta: String? = nil
    ) -> Modulo {
        Modulo(
            clave: modulo.rawValue,
            etiqueta: modulo.title,
            etiquetaCorta: corta ?? modulo.title,
            familia: familia,
            variacion: variacion,
            extra: modulo,
            icono: icono
        )
    }

    /// Los dieciséis módulos (más Clientes), en el orden en que se pintan dentro de su familia. Mismas variaciones de tono que Android
    /// (`ModulosRules.CATALOGO`, la fuente): antes Viáticos, Gastos y Nómina salían de otro tono en iPhone (13-12).
    static let catalogo: [Modulo] = [
        Modulo(
            clave: claveClientes, etiqueta: "Clientes", etiquetaCorta: "Clientes",
            familia: .clientesObra, variacion: -28, extra: nil, icono: "person.2"
        ),
        deExtra(.cotizaciones, familia: .clientesObra, variacion: 0, icono: "doc.text"),
        deExtra(.proyectos, familia: .clientesObra, variacion: 20, icono: "folder"),
        deExtra(.servicios, familia: .clientesObra, variacion: -48, icono: "headset"),
        deExtra(.operativo, familia: .clientesObra, variacion: 100, icono: "checklist"),
        deExtra(.ventas, familia: .clientesObra, variacion: -12, icono: "target"),
        deExtra(.documentos, familia: .clientesObra, variacion: 60, icono: "doc.richtext"),
        deExtra(.aprobaciones, familia: .equipo, variacion: -26, icono: "checkmark.seal"),
        deExtra(.supervision, familia: .equipo, variacion: -36, icono: "calendar.badge.checkmark"),
        deExtra(.kpisEquipo, familia: .equipo, variacion: 14, icono: "chart.line.uptrend.xyaxis"),
        deExtra(.almacen, familia: .recursos, variacion: 0, icono: "archivebox"),
        deExtra(.herramientas, familia: .recursos, variacion: -18, icono: "wrench.and.screwdriver"),
        deExtra(.vehiculos, familia: .recursos, variacion: 14, icono: "car"),
        deExtra(.reuniones, familia: .recursos, variacion: 36, icono: "person.3"),
        deExtra(.gastos, familia: .dinero, variacion: 14, icono: "creditcard"),
        deExtra(.pagosEmpleados, familia: .dinero, variacion: -8, icono: "dollarsign.circle"),
        deExtra(.viaticos, familia: .dinero, variacion: -30, icono: "banknote"),
        deExtra(.facturas, familia: .dinero, variacion: -19, icono: "doc.plaintext"),
        deExtra(.usuarios, familia: .plataforma, variacion: -30, icono: "person.crop.circle.badge.checkmark"),
        deExtra(.control, familia: .plataforma, variacion: 0, icono: "slider.horizontal.3", corta: "Control"),
    ]

    static func porClave(_ clave: String) -> Modulo? {
        catalogo.first { $0.clave == clave }
    }

    /// La tinta de un módulo (relleno del mosaico y su versión suave): la misma en toda la app.
    static func tinta(de modulo: Modulo) -> NxTinta {
        NxTintas.deModulo(modulo.familia, variacion: modulo.variacion)
    }

    static func tintaDe(_ clave: String) -> NxTinta {
        let modulo = porClave(clave)
        return NxTintas.deModulo(modulo?.familia ?? .plataforma, variacion: modulo?.variacion ?? 0)
    }

    /// Lo que el rol puede abrir: sus extras (los de `CoreNavigation.extraModules`) y, si lo ve, Clientes.
    static func visibles(extras: [CoreExtraModule], tieneClientes: Bool, soloMiPlan: Bool = false) -> [Modulo] {
        let abiertos = catalogo.filter { modulo in
            if let extra = modulo.extra { return extras.contains(extra) }
            return tieneClientes
        }
        guard soloMiPlan else { return abiertos }
        return abiertos.map { modulo in
            guard modulo.extra == CoreExtraModule.supervision else { return modulo }
            return Modulo(
                clave: modulo.clave, etiqueta: miPlan, etiquetaCorta: miPlan, familia: modulo.familia,
                variacion: modulo.variacion, extra: modulo.extra, icono: modulo.icono
            )
        }
    }

    /// Supervisión, para quien no supervisa a nadie: ahí solo ve su propio plan. Mismo nombre en web y Android.
    static let miPlan = "Mi plan"

    struct Grupo: Identifiable, Equatable {
        let familia: NxFamiliaModulo
        let modulos: [Modulo]

        var id: String { familia.rawValue }
    }

    /// Agrupados por familia en el orden de `NxFamiliaModulo`; las familias sin módulos no salen.
    static func porFamilia(_ modulos: [Modulo]) -> [Grupo] {
        NxFamiliaModulo.allCases.compactMap { (familia: NxFamiliaModulo) -> Grupo? in
            let propios = modulos.filter { $0.familia == familia }
            return propios.isEmpty ? nil : Grupo(familia: familia, modulos: propios)
        }
    }

    /// Parte una lista en filas de `tamano` elementos (la última puede quedar corta).
    /// Cómo se acomodan las familias en la rejilla (revisión estricta 07-12): una familia de 1 o 2 módulos dejaba
    /// media fila vacía. Dos familias chicas seguidas van lado a lado (un bloque de dos); las demás, solas.
    static func bloques(_ grupos: [Grupo]) -> [[Grupo]] {
        var resultado: [[Grupo]] = []
        var i = 0
        while i < grupos.count {
            let actual = grupos[i]
            if actual.modulos.count <= 2, i + 1 < grupos.count, grupos[i + 1].modulos.count <= 2 {
                resultado.append([actual, grupos[i + 1]])
                i += 2
            } else {
                resultado.append([actual])
                i += 1
            }
        }
        return resultado
    }

    static func partir<Elemento>(_ items: [Elemento], de tamano: Int) -> [[Elemento]] {
        let n = max(tamano, 1)
        return stride(from: 0, to: items.count, by: n).map { inicio in
            Array(items[inicio..<min(inicio + n, items.count)])
        }
    }

    // MARK: Favoritos

    private static func deSuPuesto(_ puesto: InicioTecnicoV2Rules.Puesto) -> [CoreExtraModule] {
        switch puesto {
        case .contadora: return [.facturas, .gastos, .viaticos, .pagosEmpleados]
        case .gestora: return [.viaticos, .vehiculos]
        case .obra: return [.proyectos, .almacen, .herramientas]
        case .soporte: return [.servicios, .herramientas]
        case .diseno: return [.proyectos, .cotizaciones, .herramientas]
        case .almacen: return [.almacen, .herramientas]
        case .rh: return [.usuarios, .pagosEmpleados]
        case .porModulos: return []
        }
    }

    /// Favoritos por omisión, según su puesto: lo que una persona con firma abre cada día (Aprobaciones y Cotizaciones); si no tiene
    /// esos, Herramientas y Viáticos, que tiene todo el personal.
    static func favoritosPorOmision(_ visibles: [Modulo], puesto: InicioTecnicoV2Rules.Puesto = .porModulos) -> [String] {
        let claves = Set(visibles.map { $0.clave })
        // La contadora abría con «Nada por aprobar» y Cotizaciones, que no son su trabajo.
        let suyos = deSuPuesto(puesto).map { $0.rawValue }.filter { claves.contains($0) }
        if !suyos.isEmpty { return suyos }
        let firma = [CoreExtraModule.aprobaciones.rawValue, CoreExtraModule.cotizaciones.rawValue]
            .filter { claves.contains($0) }
        if !firma.isEmpty { return firma }
        return [CoreExtraModule.herramientas.rawValue, CoreExtraModule.viaticos.rawValue]
            .filter { claves.contains($0) }
    }

    /// Los favoritos que se pintan: lo guardado (o lo de omisión) que el rol todavía puede abrir, sin repetir y con
    /// tope. `guardados == nil` = la persona nunca los tocó; una lista vacía es «no quiero ninguno».
    static func favoritos(guardados: [String]?, visibles: [Modulo], puesto: InicioTecnicoV2Rules.Puesto = .porModulos) -> [Modulo] {
        let base = guardados ?? favoritosPorOmision(visibles, puesto: puesto)
        var vistos = Set<String>()
        var salida: [Modulo] = []
        for clave in base {
            guard !vistos.contains(clave), let modulo = visibles.first(where: { $0.clave == clave }) else { continue }
            vistos.insert(clave)
            salida.append(modulo)
            if salida.count >= maxFavoritos { break }
        }
        return salida
    }

    /// Los que quedan para las familias: fuera de edición no se repiten los favoritos.
    static func restantes(visibles: [Modulo], favoritos: [Modulo], editando: Bool) -> [Modulo] {
        if editando { return visibles }
        return visibles.filter { modulo in !favoritos.contains { $0.clave == modulo.clave } }
    }

    /// Marca o desmarca; no pasa de `maxFavoritos`. Devuelve la lista nueva y si cupo.
    static func alternarFavorito(actuales: [String], clave: String) -> (lista: [String], cupo: Bool) {
        if actuales.contains(clave) { return (actuales.filter { $0 != clave }, true) }
        if actuales.count >= maxFavoritos { return (actuales, false) }
        return (actuales + [clave], true)
    }

    /// Lo que dice el modo «Editar» arriba de los favoritos.
    static func textoDeEdicion(cantidad: Int) -> String {
        if cantidad >= maxFavoritos {
            return "Ya tienes \(maxFavoritos) favoritos: quita uno para elegir otro."
        }
        return "Toca un módulo para marcarlo o quitarlo. Máximo \(maxFavoritos) favoritos."
    }

    // MARK: Letra grande

    /// Escala de letra (teléfono × propia) desde la que los mosaicos pasan a lista.
    static func usaLista(escalaTotal: Double) -> Bool {
        escalaTotal >= escalaLista
    }

    /// En iOS el corte es la letra de accesibilidad: desde AX1 la cuadrícula es una lista de filas.
    static func usaLista(tamano: DynamicTypeSize) -> Bool {
        tamano.isAccessibilitySize
    }

    // MARK: Búsqueda

    /// Sin acentos, sin mayúsculas y sin espacios en las orillas.
    static func normalizar(_ texto: String) -> String {
        texto
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
    }

    /// Nombre, familia o lo que hace el módulo; sin distinguir acentos ni mayúsculas. Consulta vacía = coincide.
    static func coincide(_ modulo: Modulo, consulta: String, resumen: String) -> Bool {
        let q = normalizar(consulta)
        if q.isEmpty { return true }
        if normalizar(modulo.etiqueta).contains(q) { return true }
        // En la descripción, solo una palabra que empiece así: «de» o «los» sacaban casi todos los módulos.
        guard q.count >= 4 else { return false }
        let campos = [modulo.familia.titulo, resumen]
        return campos.contains { (" " + normalizar($0)).contains(" " + q) }
    }

    /// Primero el que empieza así, luego el que lo lleva en el nombre y al final el que solo lo menciona.
    static func cercania(_ modulo: Modulo, consulta: String) -> Int {
        let q = normalizar(consulta)
        let nombre = normalizar(modulo.etiqueta)
        return nombre.hasPrefix(q) ? 0 : nombre.contains(q) ? 1 : 2
    }

    /// Menos de dos letras no consulta a la red: solo filtra módulos.
    static func consultaRemota(_ consulta: String) -> Bool {
        consulta.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2
    }

    enum TipoResultado: Int, CaseIterable {
        case modulo, persona, cliente, cotizacion

        /// Encabezado del grupo.
        var titulo: String {
            switch self {
            case .modulo: return "Módulos"
            case .persona: return "Personas"
            case .cliente: return "Clientes"
            case .cotizacion: return "Cotizaciones"
            }
        }

        /// Para VoiceOver: qué es cada fila.
        var singular: String {
            switch self {
            case .modulo: return "Módulo"
            case .persona: return "Persona"
            case .cliente: return "Cliente"
            case .cotizacion: return "Cotización"
            }
        }
    }

    struct Resultado: Identifiable, Equatable {
        let tipo: TipoResultado
        /// Id de la persona, el cliente o la cotización (0 en un módulo).
        let idNumero: Int
        /// Clave del módulo o clave única de la fila («persona-12», «cliente-3», «cotizacion-7»).
        let clave: String
        let titulo: String
        let detalle: String?
        /// El retrato, solo en personas.
        var foto: String? = nil

        var id: String { clave }
    }

    struct GrupoResultados: Identifiable, Equatable {
        let tipo: TipoResultado
        let resultados: [Resultado]

        var id: String { "grupo-\(tipo.rawValue)" }
    }

    /// Agrupa los resultados en el orden de `TipoResultado` y con un máximo por grupo; los grupos vacíos no salen.
    static func agruparResultados(_ resultados: [Resultado], maxPorGrupo: Int = ModulosRules.maxPorGrupo) -> [GrupoResultados] {
        TipoResultado.allCases.compactMap { (tipo: TipoResultado) -> GrupoResultados? in
            let propios = Array(resultados.filter { $0.tipo == tipo }.prefix(max(maxPorGrupo, 0)))
            return propios.isEmpty ? nil : GrupoResultados(tipo: tipo, resultados: propios)
        }
    }

    /// Los módulos que el rol abre y que coinciden con la consulta.
    static func resultadosDeModulos(_ visibles: [Modulo], consulta: String, rol: RolDelMenu) -> [Resultado] {
        let suyos = visibles.filter { coincide($0, consulta: consulta, resumen: resumen($0, rol: rol)) }
        return (0...2).flatMap { (nivel: Int) -> [Modulo] in suyos.filter { cercania($0, consulta: consulta) == nivel } }
            .map { Resultado(tipo: .modulo, idNumero: 0, clave: $0.clave, titulo: $0.etiqueta, detalle: resumen($0, rol: rol)) }
    }

    static func resultadosDePersonas(_ personas: [ReunionPersona], consulta: String) -> [Resultado] {
        let q = normalizar(consulta)
        guard !q.isEmpty else { return [] }
        var salida: [Resultado] = []
        for persona in personas {
            let nombre = persona.nombre.trimmingCharacters(in: .whitespacesAndNewlines)
            let puesto = persona.puesto?.nilSiVacio
            guard !nombre.isEmpty, normalizar(nombre).contains(q) || normalizar(puesto ?? "").contains(q) else { continue }
            salida.append(
                Resultado(tipo: .persona, idNumero: persona.id, clave: "persona-\(persona.id)", titulo: nombre, detalle: puesto, foto: persona.avatarUrl)
            )
        }
        return salida
    }

    /// Por nombre o razón social. La razón social se enseña debajo solo si es distinta del nombre.
    static func resultadosDeClientes(_ clientes: [CoreSalesClient], consulta: String) -> [Resultado] {
        let q = normalizar(consulta)
        guard !q.isEmpty else { return [] }
        var salida: [Resultado] = []
        for cliente in clientes {
            let nombre = cliente.name.trimmingCharacters(in: .whitespacesAndNewlines)
            let razon = (cliente.legalName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let porNombre = normalizar(nombre).contains(q)
            let porRazon = !razon.isEmpty && normalizar(razon).contains(q)
            guard porNombre || porRazon else { continue }
            let titulo = nombre.isEmpty ? "Cliente \(cliente.id)" : nombre
            let distinta = !razon.isEmpty && normalizar(razon) != normalizar(nombre)
            salida.append(
                Resultado(
                    tipo: .cliente,
                    idNumero: cliente.id,
                    clave: "cliente-\(cliente.id)",
                    titulo: titulo,
                    detalle: distinta ? razon : nil
                )
            )
        }
        return salida
    }

    /// La búsqueda de Cotizaciones (`CotizacionesRules.coincide`: folio, cliente, proyecto, quién la hizo), la más
    /// reciente primero. El título es el folio y debajo, el cliente.
    static func resultadosDeCotizaciones(_ lista: [CotizacionResumen], consulta: String) -> [Resultado] {
        var salida: [Resultado] = []
        for fila in CotizacionesRules.ordenar(lista) where CotizacionesRules.coincide(fila, consulta) {
            guard let id = fila.id else { continue }
            let folio = (fila.folio ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            salida.append(
                Resultado(
                    tipo: .cotizacion,
                    idNumero: id,
                    clave: "cotizacion-\(id)",
                    titulo: folio.isEmpty ? "Cotización \(id)" : folio,
                    detalle: CotizacionesRules.clientePrincipal(fila)
                )
            )
        }
        return salida
    }

    /// Lo que lee VoiceOver de una fila de resultado: «Cotización NEX-0010, Corporativo Atlixco».
    static func descripcion(_ resultado: Resultado) -> String {
        var texto = "\(resultado.tipo.singular) \(resultado.titulo)"
        if let detalle = resultado.detalle, !detalle.isEmpty { texto += ", \(detalle)" }
        return texto
    }

    // MARK: Dato vivo de los favoritos

    struct Cifra: Equatable {
        let valor: String
        let pie: String
    }

    /// «6 por aprobar».
    static func cifraAprobaciones(pendientes: Int) -> Cifra {
        Cifra(valor: String(max(pendientes, 0)), pie: "por aprobar")
    }

    /// «$297,133.00 por cerrar · MXN»: el dinero lleva SIEMPRE sus dos decimales (SISTEMA-APPS, ronda 5 de Android).
    static func cifraCotizaciones(porCerrar: String, moneda: String = "MXN") -> Cifra {
        Cifra(valor: porCerrar, pie: "por cerrar · \(moneda)")
    }

    /// Lo «por cerrar» de la lista de Cotizaciones (la misma cifra que la tira de esa pantalla): en pesos;
    /// si nada está en pesos, lo de la otra moneda con su nombre.
    static func cifraCotizaciones(lista: [CotizacionResumen]) -> Cifra {
        let cifras = CotizacionesRules.cifras(lista)
        if cifras.porCerrarCentavos == 0, let otra = cifras.otras.first(where: { $0.porCerrarCentavos > 0 }) {
            return cifraCotizaciones(porCerrar: Dinero.pesos(otra.porCerrarCentavos), moneda: otra.moneda)
        }
        return cifraCotizaciones(porCerrar: Dinero.pesos(cifras.porCerrarCentavos))
    }

    /// Solo Aprobaciones y Cotizaciones traen un dato vivo; los demás dicen qué hace el módulo.
    static func tieneCifraViva(_ modulo: Modulo) -> Bool {
        modulo.extra == CoreExtraModule.aprobaciones || modulo.extra == CoreExtraModule.cotizaciones
    }

    // MARK: Textos

    /// Una sola línea corta por módulo (≤ `maxCaracteresResumen`), dicha según lo que esa persona hace en él: a
    /// dirección, Herramientas no le dice «Pide herramienta». Glosario: «aprobar», no «autorizar».
    static func resumen(_ modulo: Modulo, rol: RolDelMenu, gestora: Bool = false) -> String {
        guard let extra = modulo.extra else { return resumenClientes }
        if modulo.etiqueta == miPlan { return "Tu plan del día" }
        // La gestora entrega, da de alta y deposita: su tarjeta le hablaba como a quien solo pide.
        if gestora && extra == .vehiculos { return "Salidas, regresos y altas" }
        if gestora && extra == .viaticos { return "Deposita y revisa tickets" }
        return resumenDe(extra, rol: rol)
    }

    static func resumenDe(_ modulo: CoreExtraModule, rol: RolDelMenu) -> String {
        switch modulo {
        case .cotizaciones:
            return rol == .direccion ? "Propuestas y su aprobación" : "Propuestas y seguimiento"
        case .proyectos:
            return "Fechas, equipo y presupuesto"
        case .aprobaciones:
            return "Lo que espera tu aprobación"
        case .ventas:
            return "Tus prospectos y tu embudo"
        case .supervision:
            return "Plan del día y cierre"
        case .kpisEquipo:
            return "Cumplimiento y horas del equipo"
        case .almacen:
            switch rol {
            case .direccion: return "Existencias y movimientos"
            case .administra: return "Entradas, salidas y altas"
            case .personal: return "Qué hay en existencia"
            }
        case .herramientas:
            switch rol {
            case .direccion: return "Préstamos e inventario"
            case .administra: return "Préstamos, entregas y altas"
            case .personal: return "Tu kit y tus préstamos"
            }
        case .vehiculos:
            switch rol {
            case .direccion: return "Flotilla, costos y pendientes"
            case .administra: return "Salidas, regresos y altas"
            case .personal: return "Saca, regresa y carga gasolina"
            }
        case .gastos:
            return rol == .direccion ? "Por aprobar o pagar" : "Captura y aprobación"
        case .pagosEmpleados:
            return rol == .direccion ? "Pagos al personal" : "Horas y faltas de la semana"
        case .viaticos:
            return rol == .direccion ? "Aprueba y asigna viáticos" : "Pide y comprueba con tu ticket"
        case .facturas:
            return "Timbra, cobra y manda el PDF"
        case .control:
            return "Estado y avisos del sistema"
        case .reuniones:
            return "Agenda, minutas y llamadas"
        case .usuarios:
            return "Cuentas, puestos y último acceso"
        case .servicios:
            return "Tus tickets: entrada, salida y fotos"
        case .operativo:
            return "Tareas de la oficina"
        case .documentos:
            return "Cartas, oficios e informes"
        }
    }

    // MARK: Vertientes (reestructura por vertientes, 12-12-2026)

    /// Las cuatro áreas de Nexara (Adam, 18-12-2026: «son 4 puntos, no 3, es proyectos, servicios, comercial y
    /// operativo»). Cada una abre el módulo que guarda ese trabajo; Comercial y Operativo abren el módulo Operativo en
    /// su área. Mismas frases y orden que la web (`apps/web/lib/inicio-cuadros.ts`) y que Android.
    enum Vertiente: String, CaseIterable, Identifiable {
        case proyectos, servicios, comercial, operativo

        var id: String { rawValue }

        var titulo: String {
            switch self {
            case .proyectos: return "Proyectos"
            case .servicios: return "Servicios"
            case .comercial: return "Comercial"
            case .operativo: return "Operativo"
            }
        }

        var frase: String {
            switch self {
            case .proyectos: return "Obra, instalaciones, CCTV, planeación, cronología y cierre"
            case .servicios: return "Clientes de servicio y sus sucursales"
            case .comercial: return "Clientes que solo piden suministro de equipo"
            case .operativo: return "Tareas internas, traslados y lo administrativo"
            }
        }
    }

    /// Un cuadro grande: la vertiente y el módulo que abre (`nil` = la pestaña Actividades).
    struct CuadroVertiente: Identifiable, Equatable {
        let vertiente: Vertiente
        let modulo: Modulo?

        var id: String { vertiente.rawValue }
        /// SF Symbol del cuadro: el carrito para Comercial, el de su módulo y, para Operativo sin módulo, la palomita.
        var icono: String { vertiente == .comercial ? "cart" : (modulo?.icono ?? "checkmark.square") }
        /// El color de la web (13-12-2026): Proyectos azul (`--m-proyectos`), Servicios violeta (`--m-asistencia`)
        /// y Operativo tierra (`--m-almacen`), como Android `ModulosRules.colorDeVertiente`.
        var tinta: NxTinta { NxTintas.deWeb(rgb) }
        /// El mismo color para letra: en oscuro se aclara para que la cifra se lea sobre la tarjeta (igual que Android).
        var tintaTexto: Color { NxTintas.textoDeWeb(rgb) }

        private var rgb: UInt32 {
            switch vertiente {
            case .proyectos: return 0x0680B8
            case .servicios: return 0x7A68BA
            case .comercial: return 0x4D75C1
            case .operativo: return 0xB05E2A
            }
        }
    }

    /// Los cuadros grandes de la persona. Solo salen cuando lleva Proyectos o Clientes: quien nada más tiene sus
    /// actividades (instaladores, soporte) ve directo sus módulos, sin cuadros que abran lo mismo que su pestaña. Por lo
    /// mismo, sin el módulo Operativo no hay cuadro Operativo, y un cuadro solo no agrupa nada: su módulo va con los demás.
    static func vertientes(visibles: [Modulo]) -> [CuadroVertiente] {
        let proyectos = visibles.first { $0.clave == CoreExtraModule.proyectos.rawValue }
        // Como la web (`destinos: ["erp-servicios", "erp-clients"]`): el módulo Servicios nuevo y, si no lo lleva, Clientes.
        let servicios = visibles.first { $0.clave == CoreExtraModule.servicios.rawValue }
            ?? visibles.first { $0.clave == claveClientes }
        let operativo = visibles.first { $0.clave == CoreExtraModule.operativo.rawValue }
        if proyectos == nil && servicios == nil { return [] }
        var salida: [CuadroVertiente] = []
        if let proyectos { salida.append(CuadroVertiente(vertiente: .proyectos, modulo: proyectos)) }
        if let servicios { salida.append(CuadroVertiente(vertiente: .servicios, modulo: servicios)) }
        // Comercial vive dentro del módulo Operativo (área Comercial): sin ese módulo no hay dónde abrirlo.
        if let operativo { salida.append(CuadroVertiente(vertiente: .comercial, modulo: operativo)) }
        if let operativo { salida.append(CuadroVertiente(vertiente: .operativo, modulo: operativo)) }
        return salida.count > 1 ? salida : []
    }

    /// Los módulos de abajo: los visibles menos los que ya abre un cuadro grande.
    static func sinVertientes(visibles: [Modulo], vertientes: [CuadroVertiente]) -> [Modulo] {
        let arriba = Set(vertientes.compactMap { $0.modulo?.clave })
        return visibles.filter { !arriba.contains($0.clave) }
    }

    /// Lo que atiende cada puesto, al frente de la cuadrícula del Inicio de iPad: contabilidad veía Actividades, Asistencia y
    /// Cotizaciones antes que Facturación. Los demás conservan su orden.
    static func alFrente(_ puesto: InicioTecnicoV2Rules.Puesto) -> [String] {
        let modulos: [CoreExtraModule]
        switch puesto {
        case .contadora: modulos = [.facturas, .viaticos, .gastos, .pagosEmpleados]
        case .gestora: modulos = [.viaticos, .vehiculos]
        case .soporte: modulos = [.servicios]
        case .diseno: modulos = [.proyectos]
        case .almacen: modulos = [.almacen, .herramientas]
        case .rh: modulos = [.usuarios, .pagosEmpleados]
        case .porModulos, .obra: modulos = []
        }
        return modulos.map(\.rawValue)
    }

    /// `claves` en el orden de la cuadrícula: «Resumen», lo de `puesto` y lo demás como venía.
    static func ordenDeTira(_ claves: [String], puesto: InicioTecnicoV2Rules.Puesto) -> [String] {
        let frente = alFrente(puesto).filter { claves.contains($0) }
        return claves.filter { $0 == "resumen" } + frente + claves.filter { $0 != "resumen" && !frente.contains($0) }
    }

    /// Lo que lee VoiceOver de un mosaico: «Aprobaciones, 6 por aprobar, favorito» o «Almacén».
    static func descripcion(_ modulo: Modulo, cifra: Cifra?, favorito: Bool = false) -> String {
        var texto = modulo.etiqueta
        if let cifra { texto += ", \(cifra.valor) \(cifra.pie)" }
        if favorito { texto += ", favorito" }
        return texto
    }
}
