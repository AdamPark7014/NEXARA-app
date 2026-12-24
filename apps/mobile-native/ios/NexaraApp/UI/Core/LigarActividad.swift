import SwiftUI

// «¿De qué es?» de una actividad o un traslado (Adam, 17-12-2026: «falta asignarla a un proyecto o servicio y
// operativa o administrativa… que salgan proyectos o clientes o ninguno»; «en traslados es muy importante que pongas
// de qué servicio o proyecto, o si es solo de temas de oficina»). Contrato de la API (0f4d2ef):
// `GET activities/:id/ligar` (dónde vive hoy y qué se puede elegir) y `POST activities/:id/ligar`
// `{ destino, projectId?, clientId?, clienteFinalId?, clase? }`. La regla la decide la API; aquí se guía para no
// mandar algo que va a rechazar.

// MARK: - Modelo

struct LigarOpciones: Decodable, Equatable {
    struct Actual: Decodable, Equatable {
        var destino: String = "INTERNO"
        var projectId: Int?
        var clientId: Int?
        var clienteFinalId: Int?
        var clase: String?

        init(destino: String = "INTERNO", projectId: Int? = nil, clientId: Int? = nil, clienteFinalId: Int? = nil, clase: String? = nil) {
            self.destino = destino
            self.projectId = projectId
            self.clientId = clientId
            self.clienteFinalId = clienteFinalId
            self.clase = clase
        }

        private enum CodingKeys: String, CodingKey { case destino, projectId, clientId, clienteFinalId, clase }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            destino = (try? c.decodeIfPresent(String.self, forKey: .destino)) ?? "INTERNO"
            projectId = try? c.decodeIfPresent(Int.self, forKey: .projectId)
            clientId = try? c.decodeIfPresent(Int.self, forKey: .clientId)
            clienteFinalId = try? c.decodeIfPresent(Int.self, forKey: .clienteFinalId)
            clase = try? c.decodeIfPresent(String.self, forKey: .clase)
        }
    }

    struct Proyecto: Decodable, Equatable, Identifiable {
        let id: Int
        var nombre: String
        var cliente: String?
        var estado: String?

        init(id: Int, nombre: String, cliente: String? = nil, estado: String? = nil) {
            self.id = id
            self.nombre = nombre
            self.cliente = cliente
            self.estado = estado
        }

        private enum CodingKeys: String, CodingKey { case id, nombre, cliente, estado }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(Int.self, forKey: .id)
            nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? "Proyecto \(id)"
            cliente = try? c.decodeIfPresent(String.self, forKey: .cliente)
            estado = try? c.decodeIfPresent(String.self, forKey: .estado)
        }
    }

    struct Cliente: Decodable, Equatable, Identifiable {
        let id: Int
        var nombre: String

        init(id: Int, nombre: String) {
            self.id = id
            self.nombre = nombre
        }

        private enum CodingKeys: String, CodingKey { case id, nombre }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(Int.self, forKey: .id)
            nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? "Cliente \(id)"
        }
    }

    /// Comercial del padrón que aún no tiene cliente final (API 4207f56): al ligarlo, la API se lo crea.
    struct ClientePadron: Decodable, Equatable {
        let salesClientId: Int
        var nombre: String

        init(salesClientId: Int, nombre: String) {
            self.salesClientId = salesClientId
            self.nombre = nombre
        }

        private enum CodingKeys: String, CodingKey { case salesClientId, nombre }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            salesClientId = try c.decode(Int.self, forKey: .salesClientId)
            nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? "Cliente \(salesClientId)"
        }
    }

    var actual = Actual()
    var soloAdministrativa = false
    /// Quien solo puede ligar a sus propios proyectos (el PM): solo Proyecto o Interna.
    var soloProyectosPropios = false
    var clientesDelPadron: [ClientePadron] = []
    var proyectos: [Proyecto] = []
    var clientesServicio: [Cliente] = []
    var clientesComerciales: [Cliente] = []

    init(actual: Actual = Actual(), soloAdministrativa: Bool = false, proyectos: [Proyecto] = [],
         clientesServicio: [Cliente] = [], clientesComerciales: [Cliente] = [],
         soloProyectosPropios: Bool = false, clientesDelPadron: [ClientePadron] = []) {
        self.actual = actual
        self.soloAdministrativa = soloAdministrativa
        self.proyectos = proyectos
        self.clientesServicio = clientesServicio
        self.clientesComerciales = clientesComerciales
        self.soloProyectosPropios = soloProyectosPropios
        self.clientesDelPadron = clientesDelPadron
    }

    private enum CodingKeys: String, CodingKey { case actual, soloAdministrativa, proyectos, clientesServicio, clientesComerciales, soloProyectosPropios, clientesDelPadron }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        actual = (try? c.decodeIfPresent(Actual.self, forKey: .actual)) ?? Actual()
        soloAdministrativa = (try? c.decodeIfPresent(Bool.self, forKey: .soloAdministrativa)) ?? false
        proyectos = (try? c.decodeIfPresent([Proyecto].self, forKey: .proyectos)) ?? []
        clientesServicio = (try? c.decodeIfPresent([Cliente].self, forKey: .clientesServicio)) ?? []
        clientesComerciales = (try? c.decodeIfPresent([Cliente].self, forKey: .clientesComerciales)) ?? []
        soloProyectosPropios = (try? c.decodeIfPresent(Bool.self, forKey: .soloProyectosPropios)) ?? false
        clientesDelPadron = (try? c.decodeIfPresent([ClientePadron].self, forKey: .clientesDelPadron)) ?? []
    }
}

struct LigarPedido: Encodable, Equatable {
    let destino: String
    var projectId: Int?
    var clientId: Int?
    var clienteFinalId: Int?
    /// Comercial del padrón sin cliente final (destino COMERCIAL).
    var salesClientId: Int?
    var clase: String?
}

enum LigarRepository {
    static func opciones(_ actividadId: Int) async throws -> LigarOpciones {
        let data = try await ApiClient.shared.get("activities/\(actividadId)/ligar")
        return try JSONDecoder().decode(LigarOpciones.self, from: data)
    }

    static func ligar(_ actividadId: Int, _ pedido: LigarPedido) async throws {
        _ = try await ApiClient.shared.postJSON("activities/\(actividadId)/ligar", body: pedido)
    }
}

// MARK: - Reglas

enum LigarRules {
    /// «IPADE · Renovación CCTV»: de quién es, o nil si todavía no se liga (Android `deQuienTexto`).
    static func deQuien(cliente: String?, proyecto: String?) -> String? {
        let c = (cliente ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let p = (proyecto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let partes = [c, p == c ? "" : p].filter { !$0.isEmpty }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    enum Destino: String, CaseIterable, Identifiable {
        case proyecto = "PROYECTO", servicio = "SERVICIO", comercial = "COMERCIAL", interno = "INTERNO"
        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .proyecto: return "Proyecto"
            case .servicio: return "Cliente de servicio"
            case .comercial: return "Cliente comercial"
            case .interno: return "Interna"
            }
        }

        var ayuda: String {
            switch self {
            case .proyecto: return "Obra, levantamiento o cotización de un proyecto."
            case .servicio: return "Póliza, ticket o mantenimiento de un cliente."
            case .comercial: return "Venta, entrega de equipo o levantamiento para un cliente comercial."
            case .interno: return "Oficina y pendientes internos: no es de ningún cliente."
            }
        }

        /// `NINGUNO` es el nombre viejo de `INTERNO`.
        static func de(_ texto: String?) -> Destino {
            Destino(rawValue: (texto ?? "").uppercased()) ?? .interno
        }
    }

    enum Clase: String, CaseIterable, Identifiable {
        case campo, administrativa
        var id: String { rawValue }
        var etiqueta: String { self == .campo ? "De campo" : "Administrativa" }
    }

    /// Los destinos que se ofrecen: quien solo liga a sus proyectos ve Proyecto e Interna.
    static func destinos(_ o: LigarOpciones) -> [Destino] {
        o.soloProyectosPropios ? [.proyecto, .interno] : Destino.allCases
    }

    /// En la lista de comerciales un renglón del padrón lleva el id en negativo (`-salesClientId`): así una sola
    /// selección cubre los dos y no choca con los ids de cliente final.
    static func idDePadron(_ salesClientId: Int) -> Int { -salesClientId }

    /// De campo solo con proyecto o servicio, y nunca una cotización o un plano.
    static func campoPermitido(_ destino: Destino, soloAdministrativa: Bool) -> Bool {
        !soloAdministrativa && (destino == .proyecto || destino == .servicio)
    }

    /// Por qué «De campo» está apagado; nil si se puede.
    static func notaDeCampo(_ destino: Destino, soloAdministrativa: Bool) -> String? {
        if campoPermitido(destino, soloAdministrativa: soloAdministrativa) { return nil }
        if soloAdministrativa { return "Es una cotización o un plano: es administrativa." }
        if destino == .interno { return "El trabajo de campo es para un cliente." }
        return "Lo de un cliente comercial cuenta como administrativo por ahora."
    }

    /// La clase que se manda: la elegida si se puede; si no, administrativa.
    static func claseFinal(_ elegida: Clase, destino: Destino, soloAdministrativa: Bool) -> Clase {
        campoPermitido(destino, soloAdministrativa: soloAdministrativa) ? elegida : .administrativa
    }

    /// Lo que falta para poder guardar, o nil si ya se puede.
    static func falta(_ destino: Destino, proyecto: Int?, servicio: Int?, comercial: Int?) -> String? {
        switch destino {
        case .proyecto: return proyecto == nil ? "Elige el proyecto." : nil
        case .servicio: return servicio == nil ? "Elige el cliente de servicio." : nil
        case .comercial: return comercial == nil ? "Elige el cliente comercial." : nil
        case .interno: return nil
        }
    }

    static func pedido(_ destino: Destino, proyecto: Int?, servicio: Int?, comercial: Int?, clase: Clase, soloAdministrativa: Bool) -> LigarPedido {
        LigarPedido(
            destino: destino.rawValue,
            projectId: destino == .proyecto ? proyecto : nil,
            clientId: destino == .servicio ? servicio : nil,
            clienteFinalId: destino == .comercial ? comercial.flatMap { $0 > 0 ? $0 : nil } : nil,
            salesClientId: destino == .comercial ? comercial.flatMap { $0 < 0 ? -$0 : nil } : nil,
            clase: claseFinal(clase, destino: destino, soloAdministrativa: soloAdministrativa).rawValue
        )
    }

    /// «Proyecto IPADE Renovación CCTV · de campo», «Servicio de TaskUs · administrativa», «Interna · administrativa».
    static func resumen(_ o: LigarOpciones) -> String {
        let a = o.actual
        let destino = Destino.de(a.destino)
        let donde: String
        switch destino {
        case .proyecto:
            donde = o.proyectos.first { $0.id == a.projectId }.map { "Proyecto \($0.nombre)" } ?? "Proyecto"
        case .servicio:
            donde = o.clientesServicio.first { $0.id == a.clientId }.map { "Servicio de \($0.nombre)" } ?? "Servicio"
        case .comercial:
            donde = o.clientesComerciales.first { $0.id == a.clienteFinalId }.map { "Cliente comercial \($0.nombre)" } ?? "Cliente comercial"
        case .interno:
            donde = "Interna (oficina)"
        }
        let clase = (a.clase ?? "").lowercased() == "campo" ? "de campo" : "administrativa"
        return "\(donde) · \(clase)"
    }

    /// Clientes finales y, después, los comerciales del padrón que aún no lo son.
    static func filasComerciales(_ o: LigarOpciones) -> [FilaLigar] {
        o.clientesComerciales.map { FilaLigar(id: $0.id, titulo: $0.nombre, sub: nil) }
            + o.clientesDelPadron.map { FilaLigar(id: idDePadron($0.salesClientId), titulo: $0.nombre, sub: "Del padrón de ventas") }
    }

    /// Búsqueda sin acentos ni mayúsculas, por nombre (y cliente, en proyectos).
    static func coincide(_ texto: String, _ consulta: String) -> Bool {
        let q = consulta.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return true }
        return texto.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) != nil
    }
}

// MARK: - Tarjeta en el detalle

/// «¿De qué es?» en el detalle: dónde vive y si es de campo o administrativa, con «Cambiar». Solo sale si la API deja
/// ligar a quien la ve (quien la tiene, su equipo, quien la asignó o su jefe); a los demás les contesta 403.
struct LigarActividadCard: View {
    let actividadId: Int
    var onCambio: (String) -> Void = { _ in }

    @State private var opciones: LigarOpciones?
    @State private var abierta = false

    var body: some View {
        Group {
            if let opciones {
                NxAgrupada(titulo: "¿De qué es?") {
                    Button {
                        NxHaptics.tick()
                        abierta = true
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: icono(LigarRules.Destino.de(opciones.actual.destino)))
                                .font(.system(size: 17, weight: .medium))
                                .foregroundStyle(NxColors.fg)
                                .frame(width: 36, height: 36)
                                .background(NxColors.seleccion, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                                .accessibilityHidden(true)
                            Text(LigarRules.resumen(opciones))
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                            Spacer(minLength: 0)
                            Text("Cambiar")
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(NxColors.brandText)
                        }
                        .padding(16)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("De qué es: \(LigarRules.resumen(opciones)). Cambiar")
                    .accessibilityIdentifier("actividad-ligar")
                }
            }
        }
        .task(id: actividadId) { await cargar() }
        .sheet(isPresented: $abierta) {
            if let opciones {
                LigarActividadSheet(actividadId: actividadId, opciones: opciones) { texto in
                    abierta = false
                    onCambio(texto)
                    Task { await cargar() }
                }
            }
        }
    }

    private func icono(_ d: LigarRules.Destino) -> String {
        switch d {
        case .proyecto: return "folder"
        case .servicio: return "wrench.and.screwdriver"
        case .comercial: return "briefcase"
        case .interno: return "building.2"
        }
    }

    private func cargar() async {
        opciones = try? await LigarRepository.opciones(actividadId)
    }
}

// MARK: - Hoja

/// Un renglón elegible de la hoja: proyecto (con su cliente) o cliente.
struct FilaLigar: Identifiable, Equatable {
    let id: Int
    let titulo: String
    let sub: String?
}

struct LigarActividadSheet: View {
    let actividadId: Int
    let opciones: LigarOpciones
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var destino: LigarRules.Destino
    @State private var proyecto: Int?
    @State private var servicio: Int?
    @State private var comercial: Int?
    @State private var clase: LigarRules.Clase
    @State private var consulta = ""
    @State private var guardando = false
    @State private var error: String?

    init(actividadId: Int, opciones: LigarOpciones, onListo: @escaping (String) -> Void) {
        self.actividadId = actividadId
        self.opciones = opciones
        self.onListo = onListo
        let a = opciones.actual
        _destino = State(initialValue: LigarRules.Destino.de(a.destino))
        _proyecto = State(initialValue: a.projectId)
        _servicio = State(initialValue: a.projectId == nil ? a.clientId : nil)
        _comercial = State(initialValue: a.clienteFinalId)
        _clase = State(initialValue: (a.clase ?? "").lowercased() == "campo" ? .campo : .administrativa)
    }

    private var campoPosible: Bool {
        LigarRules.campoPermitido(destino, soloAdministrativa: opciones.soloAdministrativa)
    }

    private var claseFinal: LigarRules.Clase {
        LigarRules.claseFinal(clase, destino: destino, soloAdministrativa: opciones.soloAdministrativa)
    }

    private var falta: String? {
        LigarRules.falta(destino, proyecto: proyecto, servicio: servicio, comercial: comercial)
    }

    var body: some View {
        NxSheet(
            title: "¿De qué es esta actividad?",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 16) {
                CoreFlowLayout(spacing: 8) {
                    ForEach(LigarRules.destinos(opciones)) { d in
                        NxFilterPill(label: d.etiqueta, selected: destino == d) {
                            destino = d
                            consulta = ""
                        }
                    }
                }
                .accessibilityIdentifier("ligar-destino")

                Text(destino.ayuda)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)

                if destino != .interno {
                    NxSearchField(text: $consulta, placeholder: destino == .proyecto ? "Buscar proyecto o cliente" : "Buscar cliente", enabled: true)
                    lista
                }

                Text("Tipo de trabajo")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                NxSegmented(
                    options: LigarRules.Clase.allCases.map(\.etiqueta),
                    selectedIndex: claseFinal == .campo ? 0 : 1
                ) { i in
                    if i == 0 && !campoPosible { return }
                    clase = i == 0 ? .campo : .administrativa
                }
                .accessibilityIdentifier("ligar-clase")
                if let nota = LigarRules.notaDeCampo(destino, soloAdministrativa: opciones.soloAdministrativa) {
                    Text(nota)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                }

                if let error {
                    NxErrorBlock(message: error)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    @ViewBuilder
    private var lista: some View {
        switch destino {
        case .proyecto:
            let filas = opciones.proyectos.filter { LigarRules.coincide("\($0.nombre) \($0.cliente ?? "")", consulta) }
            filasVista(filas.map { FilaLigar(id: $0.id, titulo: $0.nombre, sub: $0.cliente) }, elegido: $proyecto, vacio: "No hay proyectos vigentes.")
        case .servicio:
            let filas = opciones.clientesServicio.filter { LigarRules.coincide($0.nombre, consulta) }
            filasVista(filas.map { FilaLigar(id: $0.id, titulo: $0.nombre, sub: nil) }, elegido: $servicio, vacio: "Aún no hay clientes de servicio.")
        case .comercial:
            let filas = LigarRules.filasComerciales(opciones).filter { LigarRules.coincide($0.titulo, consulta) }
            filasVista(filas, elegido: $comercial, vacio: "Aún no hay clientes comerciales. Se dan de alta en Operativo › Clientes.")
        case .interno:
            EmptyView()
        }
    }

    private func filasVista(_ filas: [FilaLigar], elegido: Binding<Int?>, vacio: String) -> some View {
        VStack(spacing: 0) {
            if filas.isEmpty {
                Text(consulta.isEmpty ? vacio : "Nada coincide con la búsqueda.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
            }
            ForEach(Array(filas.prefix(60).enumerated()), id: \.element.id) { i, fila in
                if i > 0 { NxAgrupadaDivisor() }
                let marcado = elegido.wrappedValue == fila.id
                Button {
                    NxHaptics.tick()
                    elegido.wrappedValue = fila.id
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(fila.titulo)
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                            if let sub = fila.sub, !sub.isEmpty {
                                Text(sub)
                                    .font(NxV2Type.nota)
                                    .foregroundStyle(NxColors.fg2)
                                    .lineLimit(1)
                            }
                        }
                        Spacer(minLength: 0)
                        Image(systemName: marcado ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 20))
                            .foregroundStyle(marcado ? NxColors.fg : NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(marcado ? .isSelected : [])
            }
        }
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
    }

    private func guardar() {
        guard falta == nil, !guardando else { return }
        guardando = true
        error = nil
        let pedido = LigarRules.pedido(destino, proyecto: proyecto, servicio: servicio, comercial: comercial,
                                       clase: clase, soloAdministrativa: opciones.soloAdministrativa)
        Task {
            do {
                try await LigarRepository.ligar(actividadId, pedido)
                NxHaptics.exito()
                guardando = false
                onListo("Listo: ya dice de qué es")
            } catch {
                guardando = false
                self.error = error.toUserMessage(fallback: "No se pudo guardar de qué es")
            }
        }
    }
}
