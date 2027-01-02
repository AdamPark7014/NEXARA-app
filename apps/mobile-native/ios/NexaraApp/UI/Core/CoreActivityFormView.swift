import SwiftUI

/// Agenda de Core: el día y la hora se eligen en hora de México, como la web.
enum CoreSchedule {
    static let mexico = TimeZone(identifier: "America/Mexico_City") ?? .current

    /// Hoy a la hora de inicio por omisión (México) o, si ya pasó, mañana a esa hora. La hora es la
    /// entrada de quien ejecuta cuando se conoce (`CoreActivityRules.horaDeEntrada`); si no, 10:00.
    static func defaultStart(now: Date = NxClock.now, hhmm: String = CoreActivityRules.horaPorOmision) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = mexico
        let today = at(day: now, hhmm: hhmm) ?? now
        if today > now { return today }
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: now) ?? now
        return at(day: tomorrow, hhmm: hhmm) ?? tomorrow
    }

    private static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = mexico
        return calendar
    }

    /// «HH:mm» de un instante, en hora de México.
    static func hhmm(_ date: Date) -> String {
        let parts = calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }

    /// El mismo día (en México) a la hora «HH:mm»; nil si la hora no se entiende.
    static func at(day: Date, hhmm: String) -> Date? {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2, (0...23).contains(parts[0]), (0...59).contains(parts[1]) else { return nil }
        return calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: day)
    }

    /// Hora límite que se propone al prender «Entregar a más tardar»: la salida de la empresa
    /// (`jornada.salida`, por omisión las 18:00) de ese día o, si ya empieza después, una hora tras el inicio.
    static func compromisoPorOmision(inicio: Date) -> Date {
        if let cierre = at(day: inicio, hhmm: ParametrosEmpresa.actual.jornadaSalida), cierre > inicio { return cierre }
        return inicio.addingTimeInterval(3600)
    }
}

private let coreTicketTypes: [(value: String, label: String)] = [
    ("PREVENTIVO", "Preventivo"),
    ("CORRECTIVO", "Correctivo"),
    ("EMERGENCIA", "Emergencia"),
    ("INSTALACION", "Instalación"),
    ("INVENTARIO", "Inventario"),
    ("OTRO", "Otro"),
]

private func coreClean(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
}

/// Datos de la actividad — espejo de `OpsActivityForm` en tono Core: proyecto o
/// cliente por sector según el tipo, subtipo de tarea (catálogo por familia), complejidad
/// con la sugerencia de la IA, agenda con «Entregar a más tardar», prioridad, tiempos y
/// fotos de evidencia (2–8). Se pinta como secciones dentro de un `Form`. Solo da de alta:
/// en iOS no se edita una actividad desde aquí.
struct CoreActivityFormView: View {
    let kind: CoreActivityKind
    let charge: CoreAssignmentCharge?
    let responsableId: Int
    /// `true` = `POST me/activities` (auto-asignación); `false` = `POST activities`.
    let selfAssign: Bool
    let submitLabel: String
    /// Recibe el id creado; lo que siga (equipo, cerrar) lo decide quien lo usa.
    let onCreated: (Int) async -> Void
    /// Texto con el que arranca el formulario (el mensaje de «Crear actividad desde este mensaje» del chat): va
    /// al título y, si es largo, a las indicaciones. Vacío = el formulario de siempre.
    var textoInicial: String = ""
    /// Alta desde la ficha de un proyecto: el proyecto ya va elegido. `nil` = el formulario de siempre.
    var proyectoInicial: Int? = nil
    /// Tipo del modelo único elegido antes (18-12-2026): fija ticketType, pide proyecto u horario y propone el título.
    var tipoModelo: TipoActividad? = nil
    /// Catálogo de `GET activities/tipos` ya leído por quien abre el formulario: de ahí salen los ocho sistemas y el
    /// «Otro…» del campo Sistema. nil = la lista de respaldo.
    var catalogoTipos: CatalogoTipos? = nil
    /// Desde cuándo está abierto el formulario: el cronómetro de asignar.
    @State private var inicioFormulario = Date()
    @State private var textoInicialAplicado = false

    @ObservedObject private var session = SessionStore.shared
    @State private var titulo = ""
    @State private var indicaciones = ""
    @State private var prioridad = "Media"
    @State private var sinProyectoExplicito = false
    @State private var projectId: Int?
    @State private var clientId: Int?
    @State private var ticketType = "PREVENTIVO"
    @State private var ticketTypeCustom = ""
    @State private var tareaTipoId: String?
    /** Nombre libre cuando el subtipo es «Otro…» (se guarda como `Otro: <nombre>`). */
    @State private var tareaOtroNombre = ""
    /// Sistema elegido (`SistemaCampoSection`): uno de los ocho o `Otro: <texto>`; vacío = sin sistema.
    @State private var sistema = ""
    @State private var withSchedule = true
    @State private var fecha = CoreSchedule.defaultStart()
    /// La hora que se puso sola (la de la oficina o la entrada de quien ejecuta): si la de `fecha`
    /// ya es otra, quien asigna la movió a mano.
    @State private var horaAutomatica = CoreActivityRules.horaPorOmision
    /// «Entregar a más tardar»: apagado = el límite es el fin del día, como siempre.
    @State private var conCompromiso = false
    @State private var compromiso = CoreSchedule.compromisoPorOmision(inicio: CoreSchedule.defaultStart())
    @State private var complejidad: CoreComplejidad?
    @State private var complejidadSugerida: CoreComplejidad?
    /// Quien asigna ya eligió a mano: la sugerencia ya no cambia su elección.
    @State private var complejidadAMano = false
    @State private var tiempos: CoreTiemposTipicos?
    /// Tipo de trabajo (`tiemposKey`) del que ya se pidió lo típico.
    @State private var tiemposDe = ""
    @State private var tiemposTarea: Task<Void, Never>?
    @State private var sugerencia: CoreSugerenciaComplejidad?
    @State private var pensandoSugerencia = false
    @State private var sugerenciaTarea: Task<Void, Never>?
    /// Evidencia a la medida (IA, 21-12-2026): nombre de cada foto y lo que le falta a la descripción.
    @State private var evidenciaIA: CoreEvidenciaSugerida?
    @State private var revisandoEvidencia = false
    @State private var evidenciaTarea: Task<Void, Never>?
    /// Tipo + título + descripción de la última pregunta a la IA (una vez por combinación).
    @State private var evidenciaPara = ""
    /// El texto que la IA ya leyó (se pone al llegar su respuesta): al guardar se compara con lo escrito.
    @State private var evidenciaLeida = ""
    /// Combinación tipo + título + indicaciones para la que se programó la última espera.
    @State private var sugerenciaPara = ""
    /// Última combinación que ya se le preguntó a la IA (una sola vez por combinación).
    @State private var ultimaPregunta = ""
    /// Ya intentó guardar: desde ahí lo que falta se dice junto al campo.
    @State private var intentado = false
    @State private var estimadoHoras = 1
    @State private var estimadoMinutos = 0
    @State private var maximoHoras = 0
    @State private var maximoMinutos = 0
    @State private var fotos = 4
    @State private var nextAn = ""
    @State private var projects: [CoreProjectOption] = []
    /// Traslados (16-12-2026): el proyecto que propone el título y el que la persona elige (`TrasladoDestinoRules`).
    @State private var trasladoRespuesta: PropuestaDeTrasladoApi?
    @State private var trasladoProyectoId: Int?
    @State private var trasladoTocado = false
    @State private var trasladoVerTodos = false
    @State private var trasladoTarea: Task<Void, Never>?
    /// Clientes de servicio (`ventas/clientes?sector=CORPORATIVO`) para el selector del traslado.
    @State private var trasladoServicios: [CoreSectorClientOption] = []
    @State private var sectorClients: [ClienteActividadReglas.Opcion] = []
    @State private var clientesError: String?
    /// La opción elegida; `clientId` es su número en operación, si ya lo tiene.
    @State private var clienteClave: String?
    /// Sucursal y cotización ligada (ff58df40a, igual que la web).
    @State private var branchName = ""
    @State private var branchNumber = ""
    @State private var branchCity = ""
    @State private var branchState = ""
    @State private var branchAddress = ""
    @State private var cotizacionId: Int?
    @State private var cotizacionesLigables: [CotizacionResumen]?
    @State private var loaded = false
    @State private var proyectosNoCargaron = false
    @State private var saving = false
    @State private var error: String?
    /// Tiempo estándar al asignar a otro: la tabla (`GET ai/estandar/tabla`), lo que se cuenta y,
    /// si quien asigna pone otro tiempo, el motivo.
    @State private var tablaEstandar: CoreTiempoEstandar.Tabla?
    @State private var unidadEstandar = ""
    @State private var cantidadEstandar = ""
    /// La cantidad la puso la IA (se dice) hasta que alguien la toca.
    @State private var cantidadDeIA = false
    @State private var cantidadAMano = false
    @State private var cambiandoEstandar = false
    @State private var motivoEstandar = ""

    /// Autoasignación (regla de Adam, 29-10): a sí mismo, desde «Auto-asignarme» o desde su propia
    /// ficha. El tiempo, el tope, la complejidad y la entrega los calcula la API del título y el
    /// tipo (los ignoraría de todos modos): no se capturan y se enseñan en solo lectura.
    private var autoasignacion: Bool {
        selfAssign || (responsableId > 0 && responsableId == session.currentUser.flatMap { Int($0.id) })
    }

    /// Área Operativo = interno, sin cliente (Adam, 18-12-2026), igual que la web.
    private var needsClientPicker: Bool {
        !(tipoModelo?.clave.hasPrefix("operativo.") ?? false) && (kind == .servicio || kind == .comercial)
    }
    private var filtersProjectsBySector: Bool { kind == .proyecto || kind == .obra }
    private var tipoTicketType: String? { tipoModelo?.ticketType ?? kind.ticketType }
    /// De escritorio o traslado no se piden 2–8 fotos (auditoría 19-12, igual que la web): se dice qué basta.
    private var evidenciaFija: String? {
        if tipoModelo?.lugar == "escritorio" { return "Evidencia: basta el archivo de lo que hizo (PDF, Excel, Word) o una foto." }
        if tipoModelo?.clave.hasSuffix(".traslado") == true { return "Evidencia: foto de salida y de llegada." }
        return nil
    }
    private var tipoTicketCustom: String? { tipoModelo != nil ? tipoModelo?.ticketTypeCustom : kind.ticketTypeCustom }
    private var conProyecto: Bool { kind.withProject || tipoModelo?.pideProyecto == true }
    /// Trabajo de campo sin proyecto, salvo traslados: dice a qué sucursal va (`pideSucursal` de la web).
    private var pideSucursal: Bool {
        CotizacionLigaRules.pideSucursal(lugar: tipoModelo?.lugar, conProyecto: conProyecto, tipoClave: tipoModelo?.clave)
    }
    private var opcionesCotizacion: [CotizacionResumen] {
        let cliente = selectedProject?.clientName ?? clienteElegido?.nombre
        return CotizacionLigaRules.opciones(cotizacionesLigables ?? [], cliente: cliente, elegida: cotizacionId)
    }
    private var clienteElegido: ClienteActividadReglas.Opcion? {
        ClienteActividadReglas.elegida(sectorClients, clave: clienteClave, servicioId: clientId)
    }
    private var pideHorario: Bool { kind.requiresSchedule || tipoModelo?.pideHorario == true }
    private var esTareaSinTipo: Bool { kind == .tarea && tipoModelo == nil }
    private var scheduled: Bool { pideHorario || withSchedule }

    private var activeProjects: [CoreProjectOption] {
        let active = projects.filter { !["COMPLETED", "CANCELLED"].contains($0.status.uppercased()) }
        guard filtersProjectsBySector, !sectorClients.isEmpty else { return active }
        let allowed = Set(sectorClients.compactMap(\.servicioId))
        return active.filter { project in
            guard let clientId = project.clientId else { return false }
            return allowed.contains(clientId)
        }
    }

    private var proyectosCliente: [CoreProjectOption] {
        activeProjects.filter { clientId != nil && $0.clientId == clientId }
    }
    private var selectedProject: CoreProjectOption? {
        guard let projectId else { return nil }
        return activeProjects.first(where: { $0.id == projectId })
    }

    private var fueraDeFechasProyecto: Bool {
        guard let project = selectedProject else { return false }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "America/Mexico_City")
        formatter.dateFormat = "yyyy-MM-dd"
        let dia = formatter.string(from: fecha)
        if let inicio = project.startDate, dia < String(inicio.prefix(10)) { return true }
        if let fin = project.endDate, dia > String(fin.prefix(10)) { return true }
        return false
    }
    private var tareaTipo: CoreTareaTipo? {
        guard let tareaTipoId, tareaTipoId != "otro" else { return nil }
        return CoreTareaTipo.all.first(where: { $0.id == tareaTipoId })
    }

    private var esTareaOtro: Bool { tareaTipoId == "otro" }
    /// El tipo elegido pide «Sistema» (API 96ec38a97). Sin tipo del modelo único no hay campo.
    private var pideSistema: Bool { tipoModelo?.pideSistema == true }
    /// Lo que falta del sistema (solo «Otro…» sin texto o fuera de 3–60); nil = bien o no aplica.
    private var avisoSistema: String? {
        guard pideSistema else { return nil }
        return SistemasActividadRules.validar(
            sistema,
            minimo: SistemasActividadRules.minimo(catalogoTipos),
            maximo: SistemasActividadRules.maximo(catalogoTipos)
        )
    }

    private func normalizarTextoTarea(_ valor: String) -> String {
        valor.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
    }

    private func subtipoExistente(nombre: String) -> CoreTareaTipo? {
        let n = normalizarTextoTarea(nombre)
        guard !n.isEmpty else { return nil }
        return CoreTareaTipo.all.first { normalizarTextoTarea($0.label) == n }
    }

    // Entregar a más tardar: solo con día; las horas se comparan como «HH:mm» de México.
    private var horaInicio: String { CoreSchedule.hhmm(fecha) }
    private var horaCompromiso: String { scheduled && conCompromiso ? CoreSchedule.hhmm(compromiso) : "" }
    private var compromisoOk: Bool { CoreActivityRules.compromisoValido(hora: horaInicio, compromiso: horaCompromiso) }

    // Complejidad: en tarea, después de elegir su tipo; en las demás, siempre. En la autoasignación
    // nunca: la fija el sistema, y así tampoco se piden lo típico ni la sugerencia de la IA.
    private var tipoComplejidad: String? {
        CoreActivityRules.tipoParaComplejidad(kind: kind, tareaTipo: tareaTipo, ticketType: ticketType)
    }
    private var complejidadVisible: Bool {
        !autoasignacion && CoreActivityRules.complejidadVisible(kind: kind, tipo: tipoComplejidad)
    }

    /// La pregunta de la vista previa del tiempo (solo en la autoasignación): el mismo tipo que se
    /// mandará al guardar. nil mientras falte el título (6 letras o más) o, en tarea, su tipo.
    private var pedidoTiempo: CoreTiempoCalculadoBody? {
        guard autoasignacion else { return nil }
        let title = coreClean(titulo)
        guard title.count >= 6 else { return nil }
        var type = tipoTicketType ?? ticketType
        var custom = tipoTicketCustom
        if esTareaSinTipo {
            if esTareaOtro {
                let nombre = coreClean(tareaOtroNombre)
                guard nombre.count >= 3 else { return nil }
                custom = "Otro: \(nombre)"
                type = "OTRO"
            } else {
                guard let tipo = tareaTipo else { return nil }
                custom = tipo.label
                type = "OTRO"
            }
        } else if tipoTicketType == nil && ticketType == "OTRO" {
            let text = coreClean(ticketTypeCustom)
            custom = text.isEmpty ? nil : text
        }
        let notes = coreClean(indicaciones)
        return CoreTiempoCalculadoBody(
            titulo: title,
            indicaciones: notes.isEmpty ? nil : notes,
            coreKind: kind.rawValue,
            ticketType: type == "INVENTARIO" ? "PREVENTIVO" : type,
            ticketTypeCustom: type == "OTRO" ? custom : nil,
            fechaInicio: scheduled ? CoreFormat.isoString(fecha) : nil
        )
    }
    private var tiemposKey: String { complejidadVisible ? "\(kind.rawValue)|\(tipoComplejidad ?? "")" : "" }
    private var preguntaSugerencia: String {
        guard complejidadVisible else { return "" }
        return "\(kind.rawValue)|\(tipoComplejidad ?? "")|\(coreClean(titulo))|\(coreClean(indicaciones))"
    }
    private var estimadoTotal: Int { estimadoHoras * 60 + estimadoMinutos }

    // Tiempo estándar: solo al asignar a otro y con la complejidad a la vista (en tarea, con su tipo).
    private var reglaEstandar: CoreTiempoEstandar.Regla? {
        guard complejidadVisible else { return nil }
        let clave = CoreTiempoEstandar.clave(
            coreKind: kind.rawValue,
            ticketType: tipoTicketType ?? ticketType,
            tipoTarea: tareaTipo?.label
        )
        return CoreTiempoEstandar.reglaPara(tablaEstandar, clave: clave)
    }
    private var unidadEstandarActual: CoreTiempoEstandar.Unidad? {
        CoreTiempoEstandar.unidad(reglaEstandar, clave: unidadEstandar)
    }
    private var cantidadEstandarN: Int { Int(cantidadEstandar) ?? 0 }
    /// Varios trabajos en el texto (Adam, 18-12-2026): la suma de la API manda hasta que alguien escriba la cantidad.
    private var porTrabajosEstandar: CorePorTrabajos? {
        guard !cantidadAMano, let regla = reglaEstandar, !regla.agenda else { return nil }
        return sugerencia?.porTrabajos
    }
    private var resultadoEstandar: CoreTiempoEstandar.Resultado? {
        guard let regla = reglaEstandar else { return nil }
        if let p = porTrabajosEstandar {
            return CoreTiempoEstandar.conTrabajos(p, regla: regla, tope: tablaEstandar?.topeMin ?? CoreTiempoEstandar.topeMin)
        }
        // Sin mapa en el teléfono no hay traslado: si el tipo va a otro lugar, la API completa el estándar.
        return CoreTiempoEstandar.calcular(
            regla,
            cantidad: cantidadEstandarN,
            unidad: unidadEstandarActual?.clave,
            complejidad: complejidad,
            traslado: nil,
            tope: tablaEstandar?.topeMin ?? CoreTiempoEstandar.topeMin
        )
    }
    private var envioEstandar: CoreTiempoEstandar.Envio? {
        CoreTiempoEstandar.envio(
            regla: reglaEstandar,
            resultado: resultadoEstandar,
            cantidad: porTrabajosEstandar == nil ? cantidadEstandarN : 0,
            unidad: unidadEstandarActual,
            cambiando: cambiandoEstandar,
            motivo: motivoEstandar
        )
    }
    /// Lo fija el estándar mientras nadie lo cambie con motivo; nil = la rueda es libre.
    private var estandarFijo: Int? { CoreTiempoEstandar.minutosFijos(envioEstandar) }

    /// Pone `textoInicial` en el título (hasta 120 letras) o, si es más largo, en las indicaciones, una sola vez.
    private func aplicarTextoInicial() {
        guard !textoInicialAplicado else { return }
        textoInicialAplicado = true
        let texto = coreClean(textoInicial)
        guard !texto.isEmpty, titulo.isEmpty, indicaciones.isEmpty else { return }
        if texto.count <= 120 {
            titulo = texto
        } else {
            titulo = coreClean(String(texto.prefix(117))) + "…"
            indicaciones = texto
        }
    }

    var body: some View {
        Group {
            if pideSistema {
                // Justo después del tipo (web: paso «Sistema»): uno de los ocho o «Otro…» con texto.
                SistemaCampoSection(sistema: $sistema, catalogo: catalogoTipos, intentado: intentado)
            }
            Section {
                LabeledContent("Folio sugerido", value: nextAn.isEmpty ? (loaded ? "Se asigna al guardar" : "Calculando…") : nextAn)
                // La complejidad se dispara desde vistas sueltas, no desde el `Group`: un
                // modificador en el `Group` se repite en cada sección.
                // Varias líneas: un título dictado largo no se corta con «…» (capataz, 19-12).
                TextField("Título de la actividad", text: $titulo, axis: .vertical)
                    .lineLimit(1...4)
                    .onAppear {
                        aplicarTextoInicial()
                        refrescarComplejidad()
                    }
                    .onChange(of: titulo) { _, _ in
                        refrescarComplejidad()
                        refrescarTraslado()
                    }
            } header: {
                Text("Datos de la actividad")
            } footer: {
                Text(conProyecto
                     ? "Elige proyecto, prioridad y agenda. El cliente sale del proyecto."
                     : (needsClientPicker ? "Elige el cliente de este padrón." : "Trabajo del día sin proyecto."))
            }

            if muestraTraslado, let respuesta = trasladoRespuesta {
                trasladoSection(respuesta)
            }

            if fueraDeFechasProyecto {
                Section { Label("La actividad queda fuera de las fechas planeadas del proyecto. Puedes continuar.", systemImage: "exclamationmark.triangle").foregroundStyle(NxColors.warningText) }
            }
            if kind == .servicio && !proyectosCliente.isEmpty {
                Section("¿De qué proyecto es?") {
                    Picker("Proyecto", selection: $projectId) {
                        Text("Seleccionar proyecto…").tag(Int?.none)
                        ForEach(proyectosCliente) { project in Text(project.title).tag(Int?.some(project.id)) }
                    }
                    if ["CORRECTIVO", "PREVENTIVO", "GARANTIA", "SERVICIO"].contains(ticketType) {
                        Button("No es de un proyecto") { sinProyectoExplicito = true; projectId = nil }
                    }
                }
                .onChange(of: clientId) { _, _ in sinProyectoExplicito = false; projectId = proyectosCliente.count == 1 ? proyectosCliente.first?.id : nil }
                .onAppear { if !sinProyectoExplicito && projectId == nil && proyectosCliente.count == 1 { projectId = proyectosCliente.first?.id } }
            }
            if conProyecto {
                Section("¿De qué proyecto es?") {
                    Picker("Proyecto", selection: $projectId) {
                        Text("Seleccionar proyecto…").tag(Int?.none)
                        ForEach(activeProjects) { project in
                            Text(ProyectoEtiquetaRules.etiqueta(titulo: project.title, cliente: project.clientName)).tag(Int?.some(project.id))
                        }
                    }
                    LabeledContent("Cliente", value: selectedProject.map { $0.clientName.isEmpty ? "—" : $0.clientName } ?? "Automático")
                    if proyectosNoCargaron && projects.isEmpty {
                        NxAvisoDeApoyo([ListaDeApoyoRules.proyectos]) { Task { await cargarProyectos() } }
                    } else if loaded && activeProjects.isEmpty {
                        Text("No hay proyectos activos de tus clientes.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                    ProyectoRapido(onCreado: usarProyectoNuevo)
                }
            }

            if esTareaSinTipo {
                // Catálogo por familia + «Otro…» con nombre libre (18-11).
                Section {
                    ForEach(CoreFamiliaTarea.allCases) { familia in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(familia.label)
                                .font(NxType.labelMedium.weight(.semibold))
                                .foregroundStyle(NxColors.muted)
                            CoreFlowLayout(spacing: 8) {
                                ForEach(CoreTareaTipo.deFamilia(familia)) { tipo in
                                    tareaChip(tipo)
                                }
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    CoreFlowLayout(spacing: 8) {
                        let on = esTareaOtro
                        Button {
                            tareaTipoId = "otro"
                        } label: {
                            Text("Otro…")
                                .font(NxType.bodyMedium.weight(on ? .semibold : .regular))
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(on ? NxColors.brandSoft : NxColors.sunken, in: Capsule())
                                .clipShape(Capsule())
                                .overlay(Capsule().stroke(on ? NxColors.brand : NxColors.borderStrong, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Otro…")
                    }
                    if esTareaOtro {
                        TextField("¿Qué tarea es?", text: $tareaOtroNombre)
                            .textInputAutocapitalization(.sentences)
                            .accessibilityLabel("¿Qué tarea es?")
                        if let existe = subtipoExistente(nombre: tareaOtroNombre) {
                            Text("Ya existe \"\(existe.label)\": elígela de la lista")
                                .font(NxType.bodySmall)
                                .foregroundStyle(CorePalette.red)
                            Button("Usar \(existe.label)") {
                                tareaTipoId = existe.id
                                tareaOtroNombre = ""
                            }
                        } else if intentado && coreClean(tareaOtroNombre).count < 3 {
                            Text("Escribe al menos 3 caracteres")
                                .font(NxType.bodySmall)
                                .foregroundStyle(CorePalette.red)
                        }
                    }
                    if intentado && tareaTipo == nil && !esTareaOtro {
                        Text("Elige el tipo de tarea")
                            .font(NxType.bodySmall)
                            .foregroundStyle(CorePalette.red)
                    }
                } header: {
                    Text("Tipo de tarea *")
                }
            }

            if needsClientPicker {
                Section("Cliente *") {
                    Picker("Cliente", selection: Binding(get: { clienteElegido?.clave }, set: elegirCliente)) {
                        Text("Seleccionar cliente…").tag(String?.none)
                        ForEach(sectorClients) { client in
                            Text(client.nombre).tag(String?.some(client.clave))
                        }
                    }
                    if loaded && sectorClients.isEmpty {
                        Text(ClienteActividadReglas.sinOpciones(clientesError))
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                        if clientesError != nil {
                            Button("Reintentar") { Task { await cargarClientes() } }
                        }
                    }
                }
            }

            if (conProyecto || needsClientPicker || pideSucursal) && !opcionesCotizacion.isEmpty {
                Section {
                    Picker("Cotización", selection: $cotizacionId) {
                        Text("Sin cotización").tag(Int?.none)
                        ForEach(Array(opcionesCotizacion.enumerated()), id: \.offset) { _, c in
                            Text(CotizacionLigaRules.etiquetaLarga(c)).tag(c.id)
                        }
                    }
                    if let elegida = opcionesCotizacion.first(where: { $0.id == cotizacionId }) {
                        ForEach(Array(CotizacionLigaRules.detalle(elegida).enumerated()), id: \.offset) { _, fila in
                            LabeledContent(fila.0, value: fila.1)
                        }
                    }
                } header: {
                    Text("Cotización (opcional)")
                } footer: {
                    Text("Liga el trabajo a lo que se le vendió al cliente.")
                }
            }
            if pideSucursal {
                Section("¿A qué sucursal va?") {
                    TextField("Sucursal", text: $branchName)
                    TextField("Número de sucursal", text: $branchNumber)
                    TextField("Ciudad", text: $branchCity)
                    TextField("Estado", text: $branchState)
                    TextField("Dirección", text: $branchAddress, axis: .vertical).lineLimit(1...3)
                }
            }

            // El tipo de trabajo y la complejidad (que pregunta por ese tipo) van juntos.
            Group {
                if tipoTicketType == nil {
                    Section("Tipo de trabajo") {
                        Picker("Tipo", selection: $ticketType) {
                            ForEach(coreTicketTypes, id: \.value) { option in
                                Text(option.label).tag(option.value)
                            }
                        }
                        .onChange(of: ticketType) { _, _ in refrescarComplejidad() }
                        if ticketType == "OTRO" {
                            TextField("Tipo personalizado (ej. Auditoría de red)", text: $ticketTypeCustom)
                        }
                    }
                }
                if complejidadVisible {
                    complejidadSection
                }
                if complejidadVisible {
                    estandarSection
                }
            }

            Section("Prioridad") {
                Picker("Prioridad", selection: $prioridad) {
                    Label { Text("Alta · Urgente") } icon: {
                        Image(systemName: "exclamationmark.circle.fill").foregroundStyle(CorePalette.red)
                    }
                    .tag("Alta")
                    Label { Text("Media · Esta semana") } icon: {
                        Image(systemName: "circle.fill").foregroundStyle(CorePalette.amber)
                    }
                    .tag("Media")
                    Label { Text("Baja · Puede esperar") } icon: {
                        Image(systemName: "circle.fill").foregroundStyle(CorePalette.green)
                    }
                    .tag("Baja")
                }
                .pickerStyle(.inline)
                .labelsHidden()
            }

            // La agenda y, en la autoasignación, lo que el sistema fija con ella (en un `Group`: el
            // bloque de arriba ya junta diez piezas, el tope de `ViewBuilder` antes de iOS 17).
            Group {
                Section {
                    if !pideHorario {
                        Toggle("Poner día y hora", isOn: $withSchedule)
                    }
                    if scheduled {
                        HStack(spacing: NxSpacing.s) {
                            NxFechaCampo(label: "Día", value: $fecha.comoDia, permitirLimpiar: false)
                            NxHoraCampo(label: "Hora", value: $fecha.comoHora)
                        }
                        .padding(.vertical, 6)
                        Text("Las actividades son de un solo día. Si el trabajo toma varios días, crea una actividad por día.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                    // Autoasignación: la entrega y los tiempos los fija el sistema (tarjeta de abajo).
                    if scheduled && !autoasignacion {
                        VStack(alignment: .leading, spacing: 4) {
                            Toggle("Entregar a más tardar (opcional)", isOn: $conCompromiso)
                                .onChange(of: conCompromiso) { _, prendido in
                                    if prendido { compromiso = CoreSchedule.compromisoPorOmision(inicio: fecha) }
                                }
                            Text("Sin hora, el límite es el fin del día. Con hora, la entrega cuenta a tiempo solo si llega antes.")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                        }
                        if conCompromiso {
                            NxHoraCampo(label: "Hora límite", value: $compromiso.comoHora).padding(.vertical, 6)
                            if !compromisoOk {
                                Text("Tiene que ser después de la hora de inicio.")
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(CorePalette.red)
                            }
                        }
                    }
                    if !autoasignacion {
                        if let fijo = estandarFijo {
                            // Lo da el tiempo estándar: para otro tiempo, «Cambiar el tiempo» pide el motivo.
                            VStack(alignment: .leading, spacing: 4) {
                                Text("¿Cuánto tiempo toma?")
                                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                                Text(CoreComplejidad.formatoMinutos(fijo))
                                    .font(NxFont.texto(20, weight: .bold, relativeTo: .title3))
                                Text("Lo da el tiempo estándar. Para poner otro, usa «Cambiar el tiempo» arriba (pide motivo).")
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(NxColors.muted)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .accessibilityElement(children: .combine)
                        } else {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("¿Cuánto tiempo toma?")
                                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                                Text(Self.durationLabel(horas: estimadoHoras, minutos: estimadoMinutos))
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(NxColors.muted)
                                HStack {
                                    Picker("Horas", selection: $estimadoHoras) {
                                        ForEach(0...24, id: \.self) { Text("\($0) h").tag($0) }
                                    }
                                    .pickerStyle(.wheel)
                                    .frame(maxWidth: .infinity)
                                    .clipped()
                                    Picker("Minutos", selection: $estimadoMinutos) {
                                        ForEach(Array(stride(from: 0, through: 55, by: 5)), id: \.self) {
                                            Text("\($0) min").tag($0)
                                        }
                                    }
                                    .pickerStyle(.wheel)
                                    .frame(maxWidth: .infinity)
                                    .clipped()
                                }
                                .frame(height: 120)
                            }
                        }
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Tope máximo (opcional)")
                                .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                            Text(Self.durationLabel(horas: maximoHoras, minutos: maximoMinutos))
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                            HStack {
                                Picker("Horas máx.", selection: $maximoHoras) {
                                    ForEach(0...24, id: \.self) { Text("\($0) h").tag($0) }
                                }
                                .pickerStyle(.wheel)
                                .frame(maxWidth: .infinity)
                                .clipped()
                                Picker("Minutos máx.", selection: $maximoMinutos) {
                                    ForEach(Array(stride(from: 0, through: 55, by: 5)), id: \.self) {
                                        Text("\($0) min").tag($0)
                                    }
                                }
                                .pickerStyle(.wheel)
                                .frame(maxWidth: .infinity)
                                .clipped()
                            }
                            .frame(height: 120)
                        }
                    }
                } header: {
                    Text(pideHorario ? "Agenda * (hora de México)" : "Agenda (hora de México)")
                }
                .environment(\.timeZone, CoreSchedule.mexico)

                if autoasignacion {
                    CoreTiempoCalculadoSection(pedido: pedidoTiempo, inicio: scheduled ? fecha : nil)
                }
            }

            Section {
                TextField(
                    "Qué vas a hacer, dónde y cuánto. Ej.: «Curso de cámaras IP de 5 horas en Plaza Norte, 12 personas»",
                    text: $indicaciones, axis: .vertical
                )
                    .lineLimit(2...6)
                    .onChange(of: indicaciones) { _, _ in
                        refrescarComplejidad()
                        refrescarTraslado()
                    }
                if intentado, EvidenciaIARules.descripcionCorta(indicaciones) {
                    Text("Describe la actividad con al menos 4 palabras.")
                        .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                        .foregroundStyle(NxColors.dangerText)
                }
                evidenciaIAPanel
                if evidenciaFija == nil {
                    Stepper(autoasignacion ? "Fotos de evidencia: \(fotos)" : "Fotos de evidencia por persona: \(fotos)", value: $fotos, in: 2...8)
                }
            } header: {
                Text("Descripción *")
            } footer: {
                Text(evidenciaFija ?? (autoasignacion ? "Subes entre 2 y 8 fotos al terminar." : "Cada persona que la ejecute sube entre 2 y 8 fotos."))
            }

            if let error {
                Section {
                    Text(error).foregroundStyle(NxColors.dangerText)
                }
            }

            Section {
                Button {
                    Task { await submit() }
                } label: {
                    HStack {
                        Spacer()
                        if saving { ProgressView().padding(.trailing, 6) }
                        Text(saving ? "Guardando…" : submitLabel).bold()
                        Spacer()
                    }
                }
                .disabled(saving)
            }
        }
        .task(id: kind) { await loadMeta() }
        // Sin permiso de cotizaciones la lista queda vacía y el campo no se enseña.
        .task { if cotizacionesLigables == nil { cotizacionesLigables = (try? await CotizacionesRepository.shared.lista()) ?? [] } }
        .task(id: responsableId) { await aplicarHoraEntrada() }
        .onAppear {
            if let proyectoInicial, projectId == nil { projectId = proyectoInicial }
            if let arranque = tipoModelo?.titulo, titulo.isEmpty { titulo = arranque }
        }
    }

    /// La hora de inicio por omisión es la entrada de quien ejecuta (oficina 10:00, cuadrilla
    /// 08:00), como la web; si quien asigna ya movió la hora, no se toca.
    @MainActor
    private func aplicarHoraEntrada() async {
        let entrada = CoreActivityRules.horaDeEntrada(await CoreRepository.shared.horaEntrada(userId: responsableId))
        guard CoreSchedule.hhmm(fecha) == horaAutomatica, entrada != horaAutomatica,
              let nueva = CoreSchedule.at(day: fecha, hhmm: entrada) else { return }
        fecha = nueva
        horaAutomatica = entrada
        if !conCompromiso { compromiso = CoreSchedule.compromisoPorOmision(inicio: nueva) }
    }

    // MARK: Tipo de tarea

    private func tareaChip(_ tipo: CoreTareaTipo) -> some View {
        let on = tareaTipoId == tipo.id
        return Button {
            tareaTipoId = tipo.id
            tareaOtroNombre = ""
            refrescarComplejidad()
        } label: {
            Label(tipo.label, systemImage: tipo.symbol)
                .symbolRenderingMode(.hierarchical)
                .font(NxType.bodyMedium.weight(on ? .semibold : .regular))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .foregroundStyle(on ? NxColors.brandText : NxColors.fg)
                .background(on ? NxColors.brandSoft : NxColors.sunken, in: Capsule())
        }
        .buttonStyle(.borderless)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: Complejidad

    /// «Complejidad» (canvas de Asignar, 28-10): cuatro niveles con el tiempo típico de cada uno,
    /// la sugerencia de la IA y lo típico de ese tipo de trabajo para usarlo como tiempo estimado.
    /// La IA solo sugiere: si nadie elige, se toma su nivel; si quien asigna cambia, se guardan las dos.
    @ViewBuilder
    private var complejidadSection: some View {
        let tipico = CoreComplejidad.tipicoPara(tiempos, complejidad)
        let texto = CoreComplejidad.textoTipico(
            tipoLabel: CoreActivityRules.etiquetaTipoTrabajo(kind: kind, tipo: tipoComplejidad),
            nivel: complejidad,
            tipico: tipico
        )
        Section {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                ForEach(CoreComplejidad.allCases) { nivel in
                    complejidadBoton(nivel)
                }
            }
            .padding(.vertical, 4)

            if sugerencia != nil || pensandoSugerencia {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "sparkles")
                        .foregroundStyle(NxColors.brand)
                        .accessibilityHidden(true)
                    if let sugerencia {
                        (Text("Sugerencia: \(sugerencia.complejidad.label).").bold()
                            + Text(" " + CoreComplejidad.textoSugerencia(sugerencia, elegida: complejidad)))
                            .font(NxType.bodySmall)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text("Revisando el título para sugerir la complejidad…")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .accessibilityElement(children: .combine)
            }

            if let texto, let tipico {
                VStack(alignment: .leading, spacing: 6) {
                    Text(texto + (!tipico.delNivel && complejidad != nil ? " Aún no hay suficientes de este nivel." : ""))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    let minutos = CoreComplejidad.minutosParaEstimado(tipico.minutos)
                    if estandarFijo != nil {
                        // El tiempo estándar ya fija el tiempo: lo típico queda solo como referencia.
                        Text("Referencia: el tiempo lo da el estándar.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    } else if minutos != estimadoTotal {
                        Button("Usar \(CoreComplejidad.formatoMinutos(minutos)) como tiempo estimado") {
                            estimadoHoras = minutos / 60
                            estimadoMinutos = minutos % 60
                        }
                        .buttonStyle(.borderless)
                        .font(NxType.bodySmall.weight(.semibold))
                    } else {
                        Text("Es el tiempo estimado.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(CorePalette.green)
                    }
                }
            }
        } header: {
            Text("Complejidad · opcional")
        } footer: {
            if let complejidad {
                Text("\(complejidad.label): \(complejidad.definicion).")
            }
        }
    }

    // MARK: Tiempo estándar

    /// «Tiempo estándar» al asignar a otro (`TiempoEstandarCampo` de la web y de Android): lo que se
    /// cuenta en ese tipo de trabajo, con la cantidad que propone la IA, y el total con su desglose.
    /// El total fija «¿Cuánto tiempo toma?»; cambiarlo pide motivo y queda registrado. Sin mapa en
    /// el teléfono: si el tipo va a otro lugar, la API completa el estándar con la ida y la vuelta.
    /// Sin tabla o sin regla para el tipo no se pinta y el tiempo se captura como antes.
    @ViewBuilder
    private var estandarSection: some View {
        if let regla = reglaEstandar {
            Section {
                if regla.agenda {
                    Text("\(regla.nombre): dura lo que dure la agenda, así que no hay tiempo estándar. Pon su duración en «¿Cuánto tiempo toma?».")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    estandarEntradas(regla)
                    estandarTarjeta(regla)
                }
            } header: {
                Text("Tiempo estándar · \(regla.nombre)")
            }
            .onChange(of: estandarFijo) { _, nuevo in fijarEstimado(nuevo) }
        }
    }

    @ViewBuilder
    private func estandarEntradas(_ regla: CoreTiempoEstandar.Regla) -> some View {
        let unidad = unidadEstandarActual
        let n = cantidadEstandarN
        if let p = porTrabajosEstandar {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "sparkles")
                    .foregroundStyle(NxColors.brand)
                    .accessibilityHidden(true)
                (Text("La IA leyó \(p.trabajos) trabajos").bold()
                    + Text(" y el tiempo suma cada uno con la tabla."
                        + (p.supuestos.isEmpty ? "" : " Supuso: \(p.supuestos.joined(separator: "; ")).")
                        + " Si prefieres contar una sola cosa, escribe la cantidad abajo."))
                    .font(NxType.bodySmall)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        } else if cantidadDeIA, n > 0, let unidad {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "sparkles")
                    .foregroundStyle(NxColors.brand)
                    .accessibilityHidden(true)
                (Text("La IA leyó el título:").bold()
                    + Text(" \(n) \(n == 1 ? unidad.singular : unidad.plural). Confírmalo o corrige la cantidad; el tiempo lo calcula la tabla, no la IA."))
                    .font(NxType.bodySmall)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
        if regla.unidades.count > 1 {
            Picker("Qué se cuenta", selection: unidadEstandarSeleccion) {
                ForEach(regla.unidades, id: \.clave) { u in
                    Text(String(u.plural.prefix(1)).uppercased() + String(u.plural.dropFirst())).tag(u.clave)
                }
            }
            .pickerStyle(.menu)
        }
        if let unidad {
            VStack(alignment: .leading, spacing: 6) {
                Text(unidad.pregunta)
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                HStack(spacing: 12) {
                    TextField("0", text: cantidadEstandarTexto)
                        .keyboardType(.numberPad)
                        .textFieldStyle(.roundedBorder)
                        .frame(width: 96)
                    Stepper("Cantidad", value: cantidadEstandarPaso, in: 0...9999)
                        .labelsHidden()
                }
                Text("\(unidad.porUnidadMin) min por \(unidad.singular)\(regla.baseMin > 0 ? " + \(regla.baseMin) min de base" : "").")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
            }
            .padding(.vertical, 2)
        }
        if let texto = CoreTiempoEstandar.textoPorComplejidad(regla) {
            Text(texto)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        if regla.destino {
            let destinoIA = (sugerencia?.destino ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let leido: String = destinoIA.isEmpty ? "" : "La IA leyó el destino: «\(destinoIA)». "
            let nota: String = leido + "En el teléfono no se marca en el mapa: al guardar, el sistema completa el estándar con la ida y la vuelta."
            Text(nota)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private func estandarTarjeta(_ regla: CoreTiempoEstandar.Regla) -> some View {
        let resultado = resultadoEstandar
        let total = resultado?.totalMin
        VStack(alignment: .leading, spacing: 6) {
            Text("Tiempo estándar")
                .font(NxType.labelMedium.weight(.semibold))
                .foregroundStyle(NxColors.brand)
            Text(total.map { CoreComplejidad.formatoMinutos($0) } ?? "—")
                .font(NxFont.texto(22, weight: .bold, relativeTo: .title2))
            ForEach(Array((resultado?.desglose ?? []).enumerated()), id: \.offset) { _, renglon in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(renglon.concepto)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Text(CoreComplejidad.formatoMinutos(renglon.minutos)).monospacedDigit()
                }
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            }
            if let faltan = CoreTiempoEstandar.textoFaltan(resultado?.faltan ?? [], regla: regla) {
                Text(faltan)
                    .font(NxType.bodySmall)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if resultado?.topado == true {
                Text("Pasa de 12 h: queda en el tope de 12 h.")
                    .font(NxType.bodySmall)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        if let total {
            if cambiandoEstandar {
                let valido = CoreTiempoEstandar.motivoValido(motivoEstandar)
                VStack(alignment: .leading, spacing: 6) {
                    TextField("¿Por qué otro tiempo? Ej.: hay que abrir muro", text: $motivoEstandar, axis: .vertical)
                        .lineLimit(2...4)
                    Text(valido
                         ? "Ahora el tiempo lo pones tú en «¿Cuánto tiempo toma?»; el estándar queda guardado con este motivo."
                         : "Escribe el motivo (mínimo \(CoreTiempoEstandar.motivoMinimo) letras) y luego ajusta «¿Cuánto tiempo toma?».")
                        .font(NxType.labelMedium)
                        .foregroundStyle(!motivoEstandar.isEmpty && !valido ? CorePalette.red : NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button("Usar el estándar") {
                    cambiandoEstandar = false
                    motivoEstandar = ""
                    fijarEstimado(total)
                }
                .buttonStyle(.borderless)
                .font(NxType.bodySmall.weight(.semibold))
            } else {
                Button("Cambiar el tiempo (pide motivo)") {
                    // Las ruedas arrancan en el estándar para ajustarlo desde ahí.
                    fijarEstimado(total)
                    cambiandoEstandar = true
                }
                .buttonStyle(.borderless)
                .font(NxType.bodySmall.weight(.semibold))
            }
        }
    }

    /// La unidad que se ve elegida (la primera si nadie eligió).
    private var unidadEstandarSeleccion: Binding<String> {
        Binding(
            get: { unidadEstandarActual?.clave ?? "" },
            set: { unidadEstandar = $0 }
        )
    }

    /// Escribir la cantidad: solo dígitos (hasta 4) y desde ahí ya no la cambia la IA.
    private var cantidadEstandarTexto: Binding<String> {
        Binding(
            get: { cantidadEstandar },
            set: { nuevo in
                cantidadAMano = true
                cantidadDeIA = false
                cantidadEstandar = String(nuevo.filter { $0.isASCII && $0.isNumber }.prefix(4))
            }
        )
    }

    private var cantidadEstandarPaso: Binding<Int> {
        Binding(
            get: { cantidadEstandarN },
            set: { nuevo in
                cantidadAMano = true
                cantidadDeIA = false
                cantidadEstandar = nuevo > 0 ? String(min(9999, nuevo)) : ""
            }
        )
    }

    /// Las ruedas de «¿Cuánto tiempo toma?» en los minutos del estándar (múltiplos de 5).
    private func fijarEstimado(_ minutos: Int?) {
        guard let minutos, minutos > 0 else { return }
        let tope = min(CoreComplejidad.topeEstimadoMin, minutos)
        estimadoHoras = tope / 60
        estimadoMinutos = (tope % 60) / 5 * 5
    }

    /// La IA leyó una cantidad del título: se pone mientras nadie la haya escrito a mano.
    private func aplicarCantidadIA() {
        // Con varios trabajos leídos, la cantidad sola no dice nada («2» eran nodos, no metros): manda la suma.
        guard sugerencia?.porTrabajos == nil, let n = sugerencia?.cantidad, n > 0, !cantidadAMano,
              let regla = reglaEstandar, !regla.unidades.isEmpty else { return }
        cantidadEstandar = String(n)
        cantidadDeIA = true
    }

    private func complejidadBoton(_ nivel: CoreComplejidad) -> some View {
        let on = complejidad == nivel
        let mediana = tiempos?.porComplejidad[nivel]?.medianaMin
        return Button {
            complejidadAMano = true
            complejidad = nivel
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(nivel.label)
                    .font(NxFont.texto(15, weight: .bold, relativeTo: .subheadline))
                Text(mediana.map { CoreComplejidad.formatoMinutos($0) } ?? nivel.ayuda)
                    .font(NxType.labelMedium)
                    .foregroundStyle(on ? NxColors.brand : NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .foregroundStyle(on ? NxColors.brandText : NxColors.fg)
            .background(
                on ? NxColors.brandSoft : NxColors.sunken,
                in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
            )
        }
        .buttonStyle(.borderless)
        .accessibilityHint(nivel.definicion)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// Se llama cada vez que cambia el título, las indicaciones o el tipo de trabajo.
    ///
    /// - Lo típico se vuelve a pedir solo si cambió el tipo de trabajo.
    /// - La sugerencia se pide con un título de 6 letras o más, ~900 ms después del último
    ///   cambio y una sola vez por combinación (una llamada por título, no por letra).
    ///
    /// Si la API falla, ni pista ni sugerencia, y ningún error visible.
    private func refrescarComplejidad() {
        refrescarEvidencia()
        let claveTiempos = tiemposKey
        if claveTiempos != tiemposDe {
            tiemposDe = claveTiempos
            tiempos = nil
            tiemposTarea?.cancel()
            tiemposTarea = nil
            if complejidadVisible {
                let coreKind = kind.rawValue
                let tipo = tipoComplejidad
                tiemposTarea = Task { @MainActor in
                    let resultado = try? await CoreRepository.shared.tiemposTipicos(coreKind: coreKind, tipo: tipo)
                    guard !Task.isCancelled, tiemposDe == claveTiempos else { return }
                    tiempos = resultado
                }
            }
        }

        // Misma combinación que la ya programada (p. ej. la fila del título volvió a aparecer al
        // desplazarse): no se toca la que va en camino.
        let pregunta = preguntaSugerencia
        guard pregunta != sugerenciaPara else { return }
        sugerenciaTarea?.cancel()
        sugerenciaTarea = nil
        pensandoSugerencia = false
        sugerenciaPara = pregunta
        let tituloLimpio = coreClean(titulo)
        guard complejidadVisible, tituloLimpio.count >= 6, pregunta != ultimaPregunta else { return }
        let coreKind = kind.rawValue
        let tipo = tipoComplejidad
        let notas = coreClean(indicaciones)
        sugerenciaTarea = Task { @MainActor in
            try? await Task.sleep(nanoseconds: EvidenciaIARules.esperaSugerenciaNanos)
            guard !Task.isCancelled else { return }
            ultimaPregunta = pregunta
            pensandoSugerencia = true
            let resultado = try? await CoreRepository.shared.sugerirComplejidad(
                coreKind: coreKind,
                tipo: tipo,
                titulo: tituloLimpio,
                indicaciones: notas.isEmpty ? nil : notas
            )
            guard !Task.isCancelled else { return }
            pensandoSugerencia = false
            // `try?` aplana el opcional: nil = falló o no hubo sugerencia (las dos se callan).
            sugerencia = resultado
            // La cantidad que leyó la IA va al tiempo estándar (si nadie la escribió a mano).
            aplicarCantidadIA()
            guard let nivel = resultado?.complejidad else { return }
            complejidadSugerida = nivel
            if !complejidadAMano { complejidad = nivel }
        }
    }

    // MARK: Traslado

    /// Como la web: solo en el alta sin proyecto en el formulario, y si el título dice «traslado».
    private var muestraTraslado: Bool {
        !conProyecto && TrasladoDestinoRules.pareceTraslado(titulo) && trasladoRespuesta?.esTraslado == true
    }

    private var trasladoElegido: CoreProjectOption? {
        guard let trasladoProyectoId else { return nil }
        return activeProjects.first { $0.id == trasladoProyectoId }
    }

    @ViewBuilder
    private func trasladoSection(_ respuesta: PropuestaDeTrasladoApi) -> some View {
        let lista = TrasladoDestinoRules.lista(activeProjects, respuesta: respuesta, verTodos: trasladoVerTodos)
        Section {
            Picker("Proyecto", selection: Binding(
                get: { trasladoProyectoId },
                set: { nuevo in
                    trasladoTocado = true
                    trasladoProyectoId = nuevo
                }
            )) {
                // Adam 17-12: «o si es solo de temas de oficina». «De oficina» se guarda aunque se exija destino.
                Text(respuesta.exigir ? "Elige de qué es" : "Sin proyecto").tag(Int?.none)
                Text(TrasladoDestinoRules.oficinaEtiqueta).tag(Int?.some(TrasladoDestinoRules.oficina))
                ForEach(lista) { proyecto in
                    Text(proyecto.clientName.isEmpty ? proyecto.title : "\(proyecto.title) · \(proyecto.clientName)")
                        .tag(Int?.some(proyecto.id))
                }
                if TrasladoDestinoRules.ofreceServicios(respuesta, verTodos: trasladoVerTodos) {
                    ForEach(trasladoServicios, id: \.serviceClientId) { cliente in
                        Text(TrasladoDestinoRules.etiquetaServicio(cliente.name))
                            .tag(Int?.some(TrasladoDestinoRules.tagServicio(cliente.serviceClientId)))
                    }
                }
            }
            .accessibilityIdentifier("traslado-proyecto")
            if TrasladoDestinoRules.soloCliente(respuesta, verTodos: trasladoVerTodos) {
                Button("Otro cliente…") { trasladoVerTodos = true }
            }
        } header: {
            Text(respuesta.exigir ? "\(TrasladoDestinoRules.titulo) *" : TrasladoDestinoRules.titulo)
        } footer: {
            Text(TrasladoDestinoRules.nota(respuesta, elegido: trasladoElegido, tocado: trasladoTocado,
                                            deOficina: trasladoProyectoId == TrasladoDestinoRules.oficina,
                                            servicio: trasladoServicioElegido?.name))
        }
        .task { await cargarServiciosDeTraslado() }
    }

    private var trasladoServicioElegido: CoreSectorClientOption? {
        guard let id = TrasladoDestinoRules.servicioDe(trasladoProyectoId) else { return nil }
        return trasladoServicios.first { $0.serviceClientId == id }
    }

    /// Una sola vez por formulario: los clientes de servicio que esta persona ve.
    @MainActor
    private func cargarServiciosDeTraslado() async {
        guard trasladoServicios.isEmpty else { return }
        trasladoServicios = await CoreRepository.shared.sectorClients([.corporativo])
    }

    /// Pregunta a la API ~500 ms después de la última tecla. Solo lo escrito dispara otra consulta.
    private func refrescarTraslado() {
        trasladoTarea?.cancel()
        let texto = coreClean(titulo)
        let notas = coreClean(indicaciones)
        guard !conProyecto, TrasladoDestinoRules.pareceTraslado(texto) else {
            trasladoRespuesta = nil
            return
        }
        trasladoTarea = Task { @MainActor in
            try? await Task.sleep(nanoseconds: TrasladoDestinoRules.esperaNs)
            guard !Task.isCancelled else { return }
            let r = try? await CoreRepository.shared.propuestaDeTraslado(titulo: texto, indicaciones: notas)
            guard !Task.isCancelled else { return }
            trasladoRespuesta = r
            if let r, !trasladoTocado, let id = TrasladoDestinoRules.preelegido(r, proyectos: activeProjects) {
                trasladoProyectoId = id
            }
        }
    }

    @MainActor
    private func usarProyectoNuevo(_ p: CoreProjectOption) {
        projects = projects.filter { $0.id != p.id } + [p]
        // Lista vacía = sin filtro de sector: meter uno aquí escondería los demás proyectos.
        if let cliente = p.clientId, !sectorClients.isEmpty, !sectorClients.contains(where: { $0.servicioId == cliente }) {
            sectorClients.append(.init(nombre: p.clientName, servicioId: cliente))
        }
        clienteClave = nil
        projectId = p.id
    }

    private func elegirCliente(_ clave: String?) {
        clienteClave = clave
        clientId = sectorClients.first { $0.clave == clave }?.servicioId
    }

    @MainActor
    private func cargarClientes() async {
        let sectors = ClientSector.forActivityKind(kind, email: session.currentUser?.email)
        let leidos = await CoreRepository.shared.clientesDeActividad(sectors)
        sectorClients = leidos.opciones
        clientesError = leidos.error
    }

    @MainActor
    private func cargarProyectos() async {
        let leidos = await leerDeApoyo { try await CoreRepository.shared.operationalProjects() }
        proyectosNoCargaron = leidos == nil
        // El que se acaba de crear aquí mismo se queda aunque la lista llegue después.
        if let leidos { projects = leidos + projects.filter { p in !leidos.contains { $0.id == p.id } } }
    }

    @MainActor
    private func loadMeta() async {
        let an = Task { await CoreRepository.shared.nextActivityNumber() }
        let clientes = Task { await cargarClientes() }
        // Un encargado sin permiso de OT recibe 403 aquí: no tumba el formulario.
        await cargarProyectos()
        await clientes.value
        nextAn = await an.value
        loaded = true
        // Tabla del tiempo estándar (solo al asignar a otro). Si falla, el tiempo se captura a mano.
        if !autoasignacion && tablaEstandar == nil {
            tablaEstandar = try? await CoreRepository.shared.tablaEstandar()
            aplicarCantidadIA()
        }
    }

    @MainActor
    private static func durationLabel(horas: Int, minutos: Int) -> String {
        if horas <= 0 && minutos <= 0 { return "Sin tiempo" }
        if horas <= 0 { return "\(minutos) min" }
        if minutos <= 0 { return horas == 1 ? "1 h" : "\(horas) h" }
        return "\(horas) h \(minutos) min"
    }

    /// Pide a la IA la evidencia a la medida ~1,2 s después del último cambio, una vez por combinación. Sin
    /// descripción suficiente no pregunta (el aviso lo da la regla local). Si falla, no se muestra nada.
    private func refrescarEvidencia() {
        let tituloLimpio = coreClean(titulo)
        let descripcion = coreClean(indicaciones)
        let pregunta = EvidenciaIARules.clave(tipoModelo?.clave, tituloLimpio, descripcion)
        guard pregunta != evidenciaPara else { return }
        evidenciaTarea?.cancel()
        evidenciaTarea = nil
        revisandoEvidencia = false
        evidenciaPara = pregunta
        guard tituloLimpio.count >= 3, !EvidenciaIARules.descripcionCorta(descripcion) else {
            evidenciaIA = nil
            return
        }
        let clave = tipoModelo?.clave
        evidenciaTarea = Task { @MainActor in
            try? await Task.sleep(nanoseconds: EvidenciaIARules.esperaNanos)
            guard !Task.isCancelled else { return }
            revisandoEvidencia = true
            let resultado = try? await CoreRepository.shared.sugerirEvidencia(
                tipoClave: clave, titulo: tituloLimpio, descripcion: descripcion
            )
            guard !Task.isCancelled, evidenciaPara == pregunta else { return }
            revisandoEvidencia = false
            evidenciaIA = resultado
            evidenciaLeida = pregunta
        }
    }

    /// Lo que falta en la descripción y las fotos con nombre que pedirá la actividad.
    @ViewBuilder
    private var evidenciaIAPanel: some View {
        if revisandoEvidencia && evidenciaIA == nil {
            HStack(spacing: 8) {
                ProgressView()
                Text("Revisando la descripción…").font(NxFont.texto(13, weight: .regular, relativeTo: .footnote)).foregroundStyle(NxColors.muted)
            }
        } else if let ev = evidenciaIA {
            VStack(alignment: .leading, spacing: 8) {
                if !ev.suficiente && !ev.faltan.isEmpty {
                    Label("Le falta detalle a la descripción", systemImage: "exclamationmark.bubble")
                        .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                        .foregroundStyle(NxColors.dangerText)
                    ForEach(ev.faltan, id: \.self) { f in
                        Text("• " + f).font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                    }
                }
                if !ev.campos.isEmpty {
                    Label("Fotos que se pedirán", systemImage: "camera.viewfinder")
                        .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                        .foregroundStyle(NxColors.brand)
                    ForEach(ev.campos, id: \.self) { c in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(c.nombre).font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
                            Text(c.momentos.map(EvidenciaIARules.etiquetaMomento).joined(separator: " · "))
                                .font(NxFont.texto(12, weight: .regular, relativeTo: .caption))
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                }
                if let archivo = ev.archivo {
                    Label("Adjuntar: \(archivo)", systemImage: "paperclip")
                        .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                        .foregroundStyle(NxColors.muted)
                }
            }
            .padding(.vertical, 4)
        }
    }

    private func submit() async {
        guard !saving else { return }
        error = nil
        intentado = true

        let title = coreClean(titulo)
        guard !title.isEmpty else {
            error = "El título es obligatorio"
            return
        }
        guard responsableId > 0, let me = session.currentUser.flatMap({ Int($0.id) }) else {
            error = "Sesión inválida. Vuelve a entrar."
            return
        }

        var type = tipoTicketType ?? ticketType
        var custom = tipoTicketCustom
        if esTareaSinTipo {
            if esTareaOtro {
                let nombre = coreClean(tareaOtroNombre)
                if nombre.count < 3 {
                    error = "Escribe al menos 3 caracteres"
                    return
                }
                if nombre.count > 60 {
                    error = "Máximo 60 caracteres"
                    return
                }
                if let existe = subtipoExistente(nombre: nombre) {
                    error = "Ya existe \"\(existe.label)\": elígela de la lista"
                    return
                }
                custom = "Otro: \(nombre)"
                type = "OTRO"
            } else {
                guard let tipo = tareaTipo else {
                    error = "Elige el tipo de tarea"
                    return
                }
                custom = tipo.label
                type = "OTRO"
            }
        } else if tipoTicketType == nil && ticketType == "OTRO" {
            let text = coreClean(ticketTypeCustom)
            guard !text.isEmpty else {
                error = "Especifica el tipo de trabajo"
                return
            }
            custom = text
        }

        if let aviso = avisoSistema {
            error = aviso
            return
        }

        // Guardar espera a la IA (02-01-2027, igual que web y Android): si el texto cambió y su lectura aún no llega,
        // se pide ahora. Guardando antes, la actividad se quedaba sin sus fotos con nombre y sin el aviso de detalle.
        let claveEvidencia = EvidenciaIARules.clave(tipoModelo?.clave, coreClean(titulo), coreClean(indicaciones))
        if EvidenciaIARules.faltaLeer(tipoModelo?.clave, coreClean(titulo), coreClean(indicaciones), leida: evidenciaLeida) {
            evidenciaTarea?.cancel()
            evidenciaTarea = nil
            evidenciaPara = claveEvidencia
            revisandoEvidencia = true
            evidenciaIA = try? await CoreRepository.shared.sugerirEvidencia(
                tipoClave: tipoModelo?.clave, titulo: coreClean(titulo), descripcion: coreClean(indicaciones)
            )
            // Aunque falle se marca como leído: sin respuesta no se frena a nadie.
            evidenciaLeida = claveEvidencia
            revisandoEvidencia = false
        }

        // Descripción obligatoria y con el detalle que pidió la IA (21-12-2026, igual que web y Android).
        if let motivo = EvidenciaIARules.motivoDeBloqueo(coreClean(indicaciones), evidenciaIA) {
            error = motivo
            return
        }

        if !autoasignacion && !compromisoOk {
            error = "La hora de entrega tiene que ser después de la hora de inicio"
            return
        }

        if !proyectosCliente.isEmpty && projectId == nil && (!sinProyectoExplicito || ticketType == "INSTALACION") {
            error = "Elige de qué proyecto es. Una instalación no puede quedar sin proyecto."
            return
        }
        let project = selectedProject
        // Traslado sin proyecto en el formulario: va el que propuso el título o el que la persona eligió (web igual).
        let trasladoProyecto = !conProyecto && TrasladoDestinoRules.pareceTraslado(title) ? trasladoElegido : nil
        let trasladoDeOficina = muestraTraslado && trasladoProyectoId == TrasladoDestinoRules.oficina
        let trasladoServicio = muestraTraslado ? trasladoServicioElegido : nil
        if conProyecto && project == nil {
            error = "Selecciona un proyecto"
            return
        }
        if let falta = ClienteActividadReglas.falta(
            pideCliente: needsClientPicker, conProyecto: conProyecto || project != nil, esTraslado: TrasladoDestinoRules.pareceTraslado(title),
            elegida: clienteElegido, hayOpciones: !sectorClients.isEmpty
        ) {
            error = falta
            return
        }

        let when = scheduled ? CoreFormat.isoString(fecha) : nil
        // Autoasignación: sin tiempo, tope, complejidad ni entrega (sí el inicio); la API los calcula
        // del título y el tipo. Sin compromiso, la fecha máxima es la de inicio y la API la lee como
        // «fin del día».
        let propia = autoasignacion
        let limite: String? = scheduled && !propia
            ? CoreFormat.isoString(
                CoreSchedule.at(
                    day: fecha,
                    hhmm: CoreActivityRules.horaLimite(hora: horaInicio, compromiso: horaCompromiso)
                ) ?? fecha
            )
            : nil
        let notes = coreClean(indicaciones)
        // Tiempo estándar al asignar a otro: cada campo solo si se calculó. Sin motivo, el estimado
        // es el estándar (la API responde 400 si difieren sin decir por qué).
        let estandar = complejidadVisible ? envioEstandar : nil
        var body = CoreActivityCreateBody(
            titulo: title,
            indicaciones: notes.isEmpty ? nil : notes,
            prioridad: prioridad,
            activityType: conProyecto ? "CLIENT" : "INTERNAL",
            ticketType: type == "INVENTARIO" ? "PREVENTIVO" : type,
            ticketTypeCustom: type == "OTRO" ? custom : nil,
            workType: type == "INVENTARIO" ? "PREVENTIVE_INVENTORY" : "ISSUE",
            projectId: project?.id ?? trasladoProyecto?.id,
            clientId: conProyecto ? (project?.clientId ?? clientId) : (project == nil ? trasladoProyecto?.clientId : nil) ?? clientId,
            responsableId: responsableId,
            tiempoEstimadoMin: {
                let total = estimadoHoras * 60 + estimadoMinutos
                guard !propia else { return nil }
                return CoreTiempoEstandar.estimadoAMandar(capturado: total > 0 ? total : nil, envio: estandar)
            }(),
            tiempoMaximoMin: {
                let total = maximoHoras * 60 + maximoMinutos
                return !propia && total > 0 ? total : nil
            }(),
            fechaInicio: when,
            fechaEntregaEsperada: limite,
            fechaMaxima: limite,
            evidencePhotoRequired: min(8, max(2, fotos)),
            coreKind: kind.rawValue,
            assignmentCharge: charge?.rawValue,
            // Solo si se ve el campo: una tarea sin tipo no lleva complejidad, y la autoasignación
            // tampoco (`complejidadVisible` ya es falso en ella).
            complejidad: complejidadVisible ? complejidad?.rawValue : nil,
            complejidadSugerida: complejidadVisible ? complejidadSugerida?.rawValue : nil,
            estatus: "Pendiente",
            creadoPorId: me,
            unidades: estandar?.unidades,
            tiempoEstandarMin: estandar?.tiempoEstandarMin,
            estandarDesglose: estandar?.desglose,
            estandarCambiadoMotivo: estandar?.motivo
        )
        body.tipoClave = tipoModelo?.clave
        // Solo si el tipo lo pide y se eligió uno: la API rechaza «Otro» sin texto y el resto lo ignora.
        body.sistema = pideSistema ? SistemasActividadRules.paraGuardar(sistema) : nil
        if pideSucursal {
            func limpio(_ s: String) -> String? { let t = coreClean(s); return t.isEmpty ? nil : t }
            body.branchName = limpio(branchName).map { String($0.prefix(160)) }
            body.branchNumber = limpio(branchNumber).map { String($0.prefix(60)) }
            body.branchCity = limpio(branchCity).map { String($0.prefix(120)) }
            body.branchState = limpio(branchState).map { String($0.prefix(120)) }
            body.branchAddress = limpio(branchAddress).map { String($0.prefix(220)) }
        }
        body.cotizacionId = cotizacionId
        // Las fotos con nombre que propuso la IA (o su regla de respaldo), igual que Android.
        if let ev = evidenciaIA, !ev.campos.isEmpty {
            body.camposEvidencia = ev.campos
        }
        // Traslado de oficina: sin proyecto ni cliente (la API rechaza si vienen juntos).
        if trasladoDeOficina, !conProyecto {
            body.projectId = nil
            body.clientId = nil
            body.trasladoDe = "INTERNO"
        }
        // Traslado de un cliente de servicio: su cliente de operación, sin proyecto.
        if let trasladoServicio, !conProyecto {
            body.projectId = nil
            body.clientId = trasladoServicio.serviceClientId
        }

        saving = true
        defer { saving = false }
        do {
            if needsClientPicker, body.projectId == nil, body.clientId == nil, body.trasladoDe == nil, let cliente = clienteElegido {
                if let final = cliente.finalId {
                    body.clienteFinalId = final
                } else if let padronId = cliente.padronId {
                    guard let servicioId = try await ClientesRepository.shared.provisionServiceClient(id: padronId) else {
                        throw CoreError.message("No se pudo activar a \(cliente.nombre). Pídele a tu encargado que lo revise en Clientes.")
                    }
                    body.clientId = servicioId
                }
            }
            let id = try await CoreRepository.shared.createCoreActivity(body, selfAssign: selfAssign)
            await CoreRepository.shared.registrarTiempo(ProcesoTiempoBody(
                proceso: selfAssign ? "autoasignar" : "asignar",
                duracionMs: Int(Date().timeIntervalSince(inicioFormulario) * 1000),
                clics: nil,
                entidadId: id,
                detalle: "app"
            ))
            // «Deshacer» de 5 s: a quien la recibe le avisamos hasta que pasa el plazo.
            DeshacerCentro.shared.ofrecer(
                selfAssign ? "Actividad creada" : "Actividad asignada",
                tipo: DeshacerCentro.tipoActividad,
                ids: [id],
                detalle: selfAssign ? nil : "Le avisamos en unos segundos"
            )
            await onCreated(id)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar la actividad")
        }
    }
}

/// «Tiempo y entrega · los fija el sistema» del alta propia (`TiempoCalculadoCard` de Android):
/// tiempo estándar con su complejidad, la entrega a más tardar, el desglose y los supuestos, en
/// solo lectura. Pide la vista previa ~0.9 s después del último cambio (`.task(id:)` cancela la
/// anterior); sin respuesta, dice que se calculan al guardar. Todo va en una sola fila para que
/// la tarea no se repita por cada renglón de la sección.
struct CoreTiempoCalculadoSection: View {
    /// nil mientras falte el título o, en tarea, el tipo.
    let pedido: CoreTiempoCalculadoBody?
    /// Inicio elegido (para decir si la entrega cae otro día); nil sin agenda.
    let inicio: Date?

    @State private var dato: CoreTiempoCalculado?
    @State private var calculadoPara: CoreTiempoCalculadoBody?
    @State private var pensando = false

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                if pedido == nil {
                    Text("Escribe el título y elige el tipo: con eso se calculan el tiempo, la complejidad y la entrega.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else if let dato {
                    if let resumen = dato.resumen {
                        Text(resumen)
                            .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    }
                    if let entrega = dato.entrega(inicio: inicio) {
                        Text(entrega)
                            .font(NxType.bodySmall)
                    }
                    ForEach(Array(dato.lineas.enumerated()), id: \.offset) { _, linea in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text(linea.texto)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                            if let minutos = linea.minutos {
                                Text(minutos).monospacedDigit()
                            }
                        }
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                    }
                    ForEach(Array(dato.supuestosTexto.enumerated()), id: \.offset) { _, supuesto in
                        Text(supuesto)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Text("Solo tu jefe puede ajustarlo al asignarte una actividad.")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                        .padding(.top, 2)
                } else {
                    Text(pensando ? "Calculando con el título…" : "Se calculan al guardar con el título y el tipo.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
            .task(id: pedido) { await calcular() }
        } header: {
            Text("Tiempo y entrega · los fija el sistema")
        }
    }

    /// Si la API falla o no hay red (esta ruta nunca se encola), ningún error visible: la
    /// tarjeta dice que se calculan al guardar.
    @MainActor
    private func calcular() async {
        guard let pedido else {
            dato = nil
            calculadoPara = nil
            pensando = false
            return
        }
        // La fila volvió a aparecer al desplazarse: ya está calculado para esta pregunta.
        if pedido == calculadoPara, dato != nil { return }
        try? await Task.sleep(nanoseconds: EvidenciaIARules.esperaSugerenciaNanos)
        guard !Task.isCancelled else { return }
        pensando = true
        // `try?` aplana el opcional: nil = falló o la respuesta no sirvió.
        let resultado = try? await CoreRepository.shared.tiempoCalculado(pedido)
        pensando = false
        guard !Task.isCancelled else { return }
        dato = resultado
        calculadoPara = resultado == nil ? nil : pedido
    }
}

/// Tomar una actividad (`/erp/mis-actividades/nueva`): el encargado elige el tipo que
/// puede crear y recibir, y la actividad queda a su nombre como ejecución directa. Hoja única
/// (`NxSheet`, alta): «Cancelar» arriba a la izquierda; la acción de guardar vive al pie del formulario.
struct CoreSelfAssignSheet: View {
    let onCreated: (Int) -> Void
    /// El mensaje de chat con el que arranca el alta («Crear actividad desde este mensaje»); vacío = la de siempre.
    var textoInicial: String = ""
    /// «Nueva actividad» desde la ficha de un proyecto: el proyecto ya va elegido.
    var proyectoInicial: Int? = nil

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var session = SessionStore.shared
    @State private var kind: CoreActivityKind?
    /// Modelo único (18-12-2026): Área → Tipo, igual que Asignar. Sin catálogo queda la lista de antes.
    @State private var catalogo: CatalogoTipos?
    @State private var area: String?
    @State private var tipo: TipoActividad?
    /// Instalación, levantamiento o entrega: quien se autoasigna elige sus equipos (6d3c11ee0, igual que la web).
    @State private var equipos: [EquipoElegido] = []
    private var pideEquipos: Bool { tipo?.pide.contains("equipos") == true }

    private var me: SessionUser? { session.currentUser }
    private var allowedKinds: [CoreActivityKind] {
        CoreActivityRules.kindsForAssignment(creator: me, targetEmail: me?.email)
    }
    private var permitidos: (areas: [AreaActividad], tipos: [TipoActividad]) {
        TiposActividadRules.permitidos(catalogo, kinds: allowedKinds)
    }
    private var conTipos: Bool { !permitidos.tipos.isEmpty }

    private func elegirTipo(_ nuevo: TipoActividad?) {
        tipo = nuevo
        kind = nuevo?.kind
    }

    private func syncTipos() {
        guard conTipos else { return }
        let p = permitidos
        if area == nil && p.areas.count == 1 { area = p.areas[0].clave }
        if tipo == nil && p.tipos.count == 1 {
            area = p.tipos[0].area
            elegirTipo(p.tipos[0])
        }
    }

    var body: some View {
        NxSheet(title: "Asignarme una actividad", size: .completa, scrolls: false, onCancel: { dismiss() }) {
            // El `NavigationStack` se queda (los selectores del formulario empujan pantallas) con su
            // barra oculta: el título y «Cancelar» son los de la hoja.
            NavigationStack {
                Form {
                    Section {
                        Text("Queda solo a tu nombre, como ejecución directa. Ponle día, hora y cuánto te va a tomar; después la acomodas en tu cola.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                    if conTipos {
                        Section("1 · ¿De qué área es?") {
                            ForEach(permitidos.areas) { a in
                                CoreOpcionRow(
                                    symbol: TiposActividadRules.simboloDeArea(a.clave), title: a.nombre, help: a.ayuda,
                                    selected: area == a.clave
                                ) {
                                    area = a.clave
                                    if tipo?.area != a.clave { elegirTipo(nil) }
                                }
                            }
                        }
                        if let area {
                            Section {
                                ForEach(permitidos.tipos.filter { $0.area == area }) { t in
                                    CoreOpcionRow(
                                        symbol: t.kind?.symbol ?? "square.grid.2x2", title: t.nombre, help: t.ayuda,
                                        selected: tipo?.clave == t.clave
                                    ) { elegirTipo(t) }
                                }
                            } header: {
                                Text("¿Qué tipo?")
                            } footer: {
                                if let tipo { Text(tipo.resumenTexto).foregroundStyle(NxColors.successText) }
                            }
                        }
                    } else {
                        Section("1 · ¿Qué tipo de actividad es?") {
                            ForEach(allowedKinds) { option in
                                CoreKindRow(kind: option, selected: kind == option) { kind = option }
                            }
                        }
                    }
                    if kind != nil, pideEquipos {
                        SeccionEquipos(equipos: $equipos)
                    }
                    if let kind, let myId = me.flatMap({ Int($0.id) }) {
                        CoreActivityFormView(
                            kind: kind,
                            charge: .ejecucion,
                            responsableId: myId,
                            selfAssign: true,
                            submitLabel: "Crear mi actividad",
                            onCreated: { id in
                                if pideEquipos && !equipos.isEmpty {
                                    // Solo sus equipos: los puntos con fotos los define quien asigna.
                                    try? await EquiposRepository.ponerEquiposYPuntos(
                                        activityId: id, equipos: equipos, tipoClave: tipo?.clave, conPuntos: false
                                    )
                                }
                                onCreated(id)
                                dismiss()
                            },
                            textoInicial: textoInicial,
                            proyectoInicial: proyectoInicial,
                            tipoModelo: tipo,
                            catalogoTipos: catalogo
                        )
                        .id(tipo?.clave ?? kind.rawValue)
                    } else {
                        Section {
                            Text(conTipos ? "Elige el área y el tipo para continuar." : "Elige un tipo para continuar.")
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                }
                .scrollContentBackground(.hidden)
                .background(NxColors.surface)
                .toolbar(.hidden, for: .navigationBar)
                .onAppear {
                    if allowedKinds.count == 1 && !conTipos { kind = allowedKinds[0] }
                }
                .task {
                    if catalogo == nil {
                        catalogo = await TiposActividadRules.cargar()
                        if conTipos {
                            if tipo == nil { kind = nil }
                            syncTipos()
                        }
                    }
                }
            }
        }
    }
}

/// Renglón de tipo de actividad con palomita.
struct CoreKindRow: View {
    let kind: CoreActivityKind
    let selected: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            HStack(alignment: .top, spacing: 12) {
                NxIconBadge(systemName: kind.symbol, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(kind.title).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    Text(kind.help)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(selected ? NxColors.brand : NxColors.muted)
            }
        }
    }
}
