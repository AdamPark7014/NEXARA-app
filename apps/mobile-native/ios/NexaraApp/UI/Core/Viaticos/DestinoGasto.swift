import SwiftUI

/// A qué se carga un viático (reestructura 14-12, Adam: «en viáticos vendría igual separado proyecto, servicio, o por
/// ejemplo operativo»). Espejo de `DestinoGastoRules.kt` y de `destino-gasto.ts` solo en lo que se pinta; la API
/// valida igual y contesta con su mensaje.
enum DestinoGasto: String, CaseIterable, Identifiable {
    case proyecto = "PROYECTO"
    case servicio = "SERVICIO"
    case operativo = "OPERATIVO"

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .proyecto: return "Proyecto"
        case .servicio: return "Servicio"
        case .operativo: return "Operativo"
        }
    }

    /// Cómo se llama su lista en «No se pudieron cargar …».
    var lista: String {
        switch self {
        case .proyecto: return ListaDeApoyoRules.proyectos
        case .servicio: return ListaDeApoyoRules.clientesDeServicio
        case .operativo: return ListaDeApoyoRules.clientesFinales
        }
    }
}

/// Lo que el formulario manda: destino, su liga (si la lleva) y si el viaje es foráneo.
struct DestinoElegido: Equatable {
    let destino: DestinoGasto
    var proyectoId: Int? = nil
    var servicioClienteId: Int? = nil
    var foraneo: Bool = false

    /// Campos para el multipart o el JSON; vacío no (`@IsInt()` lo tiraría).
    var campos: [String: String] {
        var c = ["destino": destino.rawValue, "foraneo": foraneo ? "true" : "false"]
        if let proyectoId { c["proyectoId"] = String(proyectoId) }
        if let servicioClienteId { c["servicioClienteId"] = String(servicioClienteId) }
        return c
    }
}

struct OpcionDestino: Identifiable, Equatable {
    let id: Int
    let nombre: String
}

struct OpcionesDestino: Equatable {
    var proyectos: [OpcionDestino] = []
    var clientes: [OpcionDestino] = []
    /// Solo cotizaciones (8.2): «Operativo» pide el cliente final.
    var clientesFinales: [OpcionDestino] = []
    /// De quién son los proyectos: a ese cliente ya se le conoce aunque no esté entre los finales.
    var clientesDeProyecto: [String] = []
    /// A quién se le puede asignar algo (prestar un vehículo).
    var personas: [OpcionDestino] = []
    /// Lo que no se pudo leer: su lista vacía es una falla, no que no haya.
    var noCargaron: [String] = []

    func fallo(_ destino: DestinoGasto) -> Bool { noCargaron.contains(destino.lista) }
}

enum DestinoGastoRules {
    /// Los rubros por omisión, en el orden de la API; hospedaje y casetas solo fuera de la ciudad.
    private static let todos: [(clave: String, etiqueta: String, soloForaneo: Bool)] = [
        ("ALIMENTACION", "Comidas", false),
        ("COMBUSTIBLE", "Gasolina", false),
        ("HERRAMIENTA", "Herramienta y material", false),
        ("TRANSPORTE", "Transporte", false),
        ("HOSPEDAJE", "Hospedaje", true),
        ("CASETA", "Casetas", true),
        ("OTROS", "Otros", false),
    ]

    static func rubros(foraneo: Bool) -> [(clave: String, etiqueta: String)] {
        todos.filter { foraneo || !$0.soloForaneo }.map { ($0.clave, $0.etiqueta) }
    }

    /// Si al quitar «Foráneo» el rubro elegido ya no aplica, vuelve al primero.
    static func rubroVigente(_ actual: String, en disponibles: [(clave: String, etiqueta: String)]) -> String {
        disponibles.contains { $0.clave == actual } ? actual : (disponibles.first?.clave ?? actual)
    }

    /// Lo que falta, con el mismo texto de la API; nil si está completo.
    static func falta(_ destino: DestinoGasto?, proyectoId: Int?, clienteId: Int?) -> String? {
        guard let destino else { return "Di si el gasto es de un proyecto, de un servicio u operativo." }
        if destino == .proyecto && proyectoId == nil { return "Elige el proyecto" }
        if destino == .servicio && clienteId == nil { return "Elige el cliente de servicio" }
        return nil
    }

    static func elegido(_ destino: DestinoGasto?, proyectoId: Int?, clienteId: Int?, foraneo: Bool) -> DestinoElegido? {
        guard let destino, falta(destino, proyectoId: proyectoId, clienteId: clienteId) == nil else { return nil }
        return DestinoElegido(
            destino: destino,
            proyectoId: destino == .proyecto ? proyectoId : nil,
            servicioClienteId: destino == .servicio ? clienteId : nil,
            foraneo: foraneo
        )
    }

    /// Con qué empieza elegido el destino de una cotización: su sección (lo que ya se ve en la lista) y, si no tiene, lo
    /// que dice su segmento.
    static func sugerido(segmento: String?, seccion: String? = nil) -> DestinoGasto? {
        switch CotizacionesRules.Area.de(seccion) {
        case .proyecto: return .proyecto
        case .servicio: return .servicio
        case .operativo: return .operativo
        case .sinDestino: break
        }
        switch segmento?.trimmingCharacters(in: .whitespaces).uppercased() {
        case "OBRA", "LICITACION": return .proyecto
        case "SERVICIO": return .servicio
        default: return nil
        }
    }

    /// Cotizaciones (8.2): los tres destinos llevan liga (el operativo es un cliente final). Mismo texto que la API.
    static func faltaCotizacion(_ destino: DestinoGasto?, ligaId: Int?) -> String? {
        guard let destino else { return "Di para qué es: un proyecto, un cliente de servicio o un cliente final." }
        guard ligaId == nil else { return nil }
        switch destino {
        case .proyecto: return "Elige el proyecto."
        case .servicio: return "Elige el cliente de servicio."
        case .operativo: return "Elige el cliente final."
        }
    }

    /// «Su propio cliente»: todavía no está entre los clientes finales y se da de alta al mandarla.
    static let suCliente = 0

    /// El cliente de la cotización ya está puesto: si en la lista del destino hay uno, y solo uno, con su nombre, va
    /// elegido y no se vuelve a preguntar. Si no está entre los clientes finales, se da de alta al mandarla. Los proyectos sí se eligen: un cliente puede tener varios.
    static func propio(_ destino: DestinoGasto?, opciones: OpcionesDestino?, cliente: [String]) -> OpcionDestino? {
        guard let destino, destino != .proyecto, let opciones else { return nil }
        let nombres = cliente.map(llano).filter { !$0.isEmpty }
        let iguales = (destino == .servicio ? opciones.clientes : opciones.clientesFinales).filter { nombres.contains(llano($0.nombre)) }
        if !iguales.isEmpty || destino != .operativo || opciones.fallo(destino) { return iguales.count == 1 ? iguales.first : nil }
        // Ya se le lleva un proyecto o servicio: puede que vaya ahí, así que lo decide la persona (`conSuCliente`).
        return conocido(opciones, nombres) ? nil : suyo(opciones, cliente)
    }

    /// Los clientes finales para elegir, con el propio cliente de la cotización hasta arriba si no está entre ellos.
    static func conSuCliente(_ opciones: OpcionesDestino?, cliente: [String]) -> [OpcionDestino]? {
        guard let opciones else { return nil }
        let nombres = cliente.map(llano).filter { !$0.isEmpty }
        if opciones.fallo(.operativo) || opciones.clientesFinales.contains(where: { nombres.contains(llano($0.nombre)) }) { return opciones.clientesFinales }
        guard let propio = suyo(opciones, cliente) else { return opciones.clientesFinales }
        return [propio] + opciones.clientesFinales
    }

    private static func suyo(_ opciones: OpcionesDestino, _ cliente: [String]) -> OpcionDestino? {
        let limpios = cliente.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard let nombre = limpios.first(where: { !$0.isEmpty }) else { return nil }
        let yaEs = conocido(opciones, cliente.map(llano).filter { !$0.isEmpty })
        return OpcionDestino(id: suCliente, nombre: yaEs ? nombre : "\(nombre) (nuevo)")
    }

    private static func conocido(_ opciones: OpcionesDestino, _ nombres: [String]) -> Bool {
        (opciones.clientesDeProyecto + opciones.clientes.map { $0.nombre }).contains { nombres.contains(llano($0)) }
    }

    private static func llano(_ texto: String) -> String {
        texto.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            .split(whereSeparator: { $0.isWhitespace })
            .joined(separator: " ")
    }

    static func filtrar(_ opciones: [OpcionDestino], consulta: String) -> [OpcionDestino] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? opciones : opciones.filter { $0.nombre.lowercased().contains(q) }
    }
}

/// «¿De qué es?»: proyecto, servicio u operativo, la liga cuando la lleva y «Fuera de la ciudad», que abre
/// hospedaje y casetas. Mismo bloque para pedir y para asignar (Android `SeccionDestinoGasto`).
struct SeccionDestinoGasto: View {
    @Binding var destino: DestinoGasto?
    @Binding var eleccion: OpcionDestino?
    @Binding var foraneo: Bool
    /// nil mientras carga.
    let opciones: OpcionesDestino?
    let habilitado: Bool
    /// Vehículos no lleva «Fuera de la ciudad»: solo lo usan los rubros de viáticos.
    var conForaneo: Bool = true
    /// Encabezado del bloque: viáticos «¿De qué es?», herramienta y cotización «¿Para qué es?».
    var titulo: String = "¿De qué es?"
    /// Cotizaciones (8.2): «Operativo» es un cliente final y hay que elegirlo; la opción se llama «Cliente final».
    var operativoConClienteFinal: Bool = false
    /// Cotizaciones: cómo se llama su cliente; si está en la lista, va elegido.
    var clientePropio: [String] = []
    /// Vuelve a leer las opciones que no llegaron.
    let onReintentar: () -> Void

    @State private var eligiendo = false

    /// La lista del destino elegido no se pudo leer.
    private var fallo: Bool {
        guard let destino, llevaLiga else { return false }
        return opciones?.fallo(destino) == true
    }

    /// Si lo elegido se liga a un proyecto o a un cliente concreto.
    private var llevaLiga: Bool {
        guard let destino else { return false }
        return destino != .operativo || operativoConClienteFinal
    }

    private func proponerCliente() {
        guard eleccion == nil, !clientePropio.isEmpty else { return }
        eleccion = DestinoGastoRules.propio(destino, opciones: opciones, cliente: clientePropio)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxFormChips(
                header: titulo,
                opciones: DestinoGasto.allCases.map { d in
                    NxOpcion(id: d, titulo: d == .operativo && operativoConClienteFinal ? "Cliente final" : d.etiqueta)
                },
                seleccion: destino,
                habilitado: habilitado
            ) { nuevo in
                if nuevo != destino { eleccion = nil }
                destino = nuevo
            }
            .accessibilityIdentifier("viatico-destino")

            if fallo, let destino { NxAvisoDeApoyo([destino.lista], onReintentar: onReintentar) }

            if llevaLiga || conForaneo {
                NxFormGroup {
                    if llevaLiga {
                        NxFormRow(
                            destino == .proyecto ? "Proyecto" : destino == .servicio ? "Cliente de servicio" : "Cliente final",
                            detalle: eleccion?.nombre ?? "Elegir",
                            onClick: { eligiendo = true }
                        ) {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.muted)
                                .accessibilityHidden(true)
                        }
                        .disabled(!habilitado)
                    }
                    if llevaLiga && conForaneo { NxInsetDivider() }
                    if conForaneo {
                        FilaForaneo(foraneo: $foraneo, habilitado: habilitado)
                    }
                }
            }
        }
        .onAppear { proponerCliente() }
        .onChange(of: opciones) { _, _ in proponerCliente() }
        .onChange(of: destino) { _, _ in proponerCliente() }
        .sheet(isPresented: $eligiendo) {
            HojaElegirDestino(
                titulo: destino == .proyecto ? "¿De qué proyecto?" : destino == .servicio ? "¿De qué cliente de servicio?" : "¿Qué cliente final?",
                opciones: destino == .proyecto ? opciones?.proyectos : destino == .servicio ? opciones?.clientes : DestinoGastoRules.conSuCliente(opciones, cliente: clientePropio),
                textoVacio: fallo ? "\(ListaDeApoyoRules.titulo([destino?.lista ?? ""]))." : destino == .proyecto ? "No hay proyectos activos." : destino == .servicio ? "No hay clientes de servicio." : "No hay clientes finales."
            ) { op in
                eleccion = op
                eligiendo = false
            }
        }
    }
}

/// También se pregunta con actividad: de ella sale a qué se carga, no si se viaja.
struct FilaForaneo: View {
    @Binding var foraneo: Bool
    let habilitado: Bool

    var body: some View {
        Toggle(isOn: $foraneo) {
            VStack(alignment: .leading, spacing: 1) {
                Text("Fuera de la ciudad").font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                Text("Agrega hospedaje y casetas.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
        .tint(NxColors.brand)
        .disabled(!habilitado)
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
    }
}

struct HojaElegirDestino: View {
    let titulo: String
    let opciones: [OpcionDestino]?
    let textoVacio: String
    let onElegir: (OpcionDestino) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""

    var body: some View {
        NxSheet(title: titulo, cancelLabel: "Cerrar", onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if (opciones?.count ?? 0) > 8 {
                    NxSearchField(text: $consulta, placeholder: "Buscar")
                }
                let visibles = DestinoGastoRules.filtrar(opciones ?? [], consulta: consulta)
                NxFormGroup {
                    if opciones == nil {
                        NxSkeletonList(itemCount: 3, itemHeight: 40).padding(NxSpacing.s)
                    } else if visibles.isEmpty {
                        Text((opciones ?? []).isEmpty ? textoVacio : "Nada coincide con «\(consulta)».")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                            .padding(NxSpacing.screenH)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    } else {
                        NxChoiceList(
                            opciones: visibles.map { NxOpcion(id: $0.id, titulo: $0.nombre) },
                            seleccion: nil as Int?
                        ) { id in
                            if let op = visibles.first(where: { $0.id == id }) { onElegir(op) }
                        }
                    }
                }
            }
        }
    }
}
