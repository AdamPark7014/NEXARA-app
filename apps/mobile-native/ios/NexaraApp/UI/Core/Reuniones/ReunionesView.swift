import SwiftUI

/// Las tres pestañas, con los nombres de la web.
enum VistaReuniones: Int, CaseIterable {
    case agenda, minutas, llamadas

    var etiqueta: String {
        switch self {
        case .agenda: return "Agenda"
        case .minutas: return "Minutas"
        case .llamadas: return "Llamadas"
        }
    }
}

/// Reuniones en el iPhone, igual que en Android y en la web: lo que está pasando ahora, la agenda por día, las minutas de las
/// que ya pasaron y las llamadas. Quien convoca graba la que está pasando o convoca una nueva; cada quien ve los acuerdos que
/// siguen abiertos. Lo que se puede hacer lo dice el servidor (`acceso`).
struct ReunionesView: View {
    private enum Hoja: Identifiable {
        case nueva, quienes, acuerdos, lecciones, llamada(LlamadaHistorial)

        var id: String {
            switch self {
            case .nueva: return "nueva"
            case .quienes: return "quienes"
            case .acuerdos: return "acuerdos"
            case .lecciones: return "lecciones"
            case .llamada(let f): return "llamada-\(f.id)"
            }
        }
    }

    private enum Destino: Hashable, Identifiable {
        case ficha(Int, grabar: Bool), actividad(Int)
        var id: Self { self }
    }

    @StateObject private var modelo = ReunionesModelo()
    @StateObject private var historial = HistorialLlamadasModelo()
    @StateObject private var personas = ReunionPersonasFuente()
    @ObservedObject private var grabacion = GrabacionReunionActiva.shared
    @ObservedObject private var centro = LlamadasCentro.shared
    @Environment(\.scenePhase) private var fase

    @State private var vista = VistaReuniones.agenda
    @State private var filtroMinutas = ReunionesTablero.FiltroMinutas.todas
    @State private var filtroLlamadas = ReunionesTablero.FiltroLlamadas.todas
    @State private var buscar = ""
    @State private var hoja: Hoja?
    @State private var destino: Destino?
    /// Lo que se eligió en una hoja: se abre cuando la hoja terminó de cerrarse. A la vez, la pantalla nueva quedaba corrida
    /// unos puntos bajo la barra, con dos líneas.
    @State private var alCerrarHoja: Destino?

    private var yo: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) { contenido }
                // Cada pestaña es otra lista: sus días se llaman igual («Hoy», «Ayer») y, con la misma identidad, la lista
                // perezosa dejaba puestos los renglones de la pestaña anterior.
                .id(vista)
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 8)
                .padding(.bottom, 32)
        }
        .nxEncabezadoFijo {
            NxSegmented(options: VistaReuniones.allCases.map(\.etiqueta), selectedIndex: vista.rawValue) { i in
                NxHaptics.tick()
                vista = VistaReuniones(rawValue: i) ?? .agenda
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 4)
            .padding(.bottom, NxSpacing.xs)
        }
        .nxScreenBackground()
        // «Grabar» y «Nueva reunión» en la barra, igual que en Android: lo primero que se ve es la agenda.
        .toolbar {
            if modelo.convoca {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button { hoja = .quienes } label: { Image(systemName: "mic.fill") }
                        .disabled(grabacion.activa)
                        .accessibilityLabel(grabacion.activa ? "Grabando" : "Grabar")
                        .accessibilityIdentifier("reuniones-grabar")
                    Button { hoja = .nueva } label: { Image(systemName: "plus").font(.system(size: 17, weight: .semibold)) }
                        .accessibilityLabel("Nueva reunión")
                        .accessibilityIdentifier("reuniones-nueva")
                }
            }
        }
        .nxRecargable { await refrescar() }
        // Solo mientras se ve la pantalla: seguido si algo está pasando, de vez en cuando si no.
        .task(id: fase == .active) { if fase == .active { await modelo.vigilar() } }
        .task(id: "\(vista.rawValue) \(modelo.hoy)") { await cargarVista() }
        .sheet(item: $hoja, onDismiss: { (destino, alCerrarHoja) = (alCerrarHoja ?? destino, nil) }) { presentada($0) }
        .nxAbrirPrimero(primera) { destino = .ficha($0, grabar: false) }
        .nxDetalle(
            item: $destino,
            id: { if case .ficha(let id, grabar: _) = $0 { return id } else { return nil } },
            activo: !agendaVacia,
            vacio: "Elige una reunión", "Aquí ves sus acuerdos sin perder la lista."
        ) { pantalla($0) }
        .nxAvisoCorto($modelo.mensaje)
    }

    private func cargarVista() async {
        switch vista {
        case .agenda: break
        case .minutas: await modelo.cargarMinutas()
        case .llamadas: await historial.cargar()
        }
    }

    /// La que está pasando o la siguiente de la agenda: con una sola junta el panel decía «Elige una reunión».
    private var primera: Int? {
        guard vista == .agenda, let t = modelo.tablero else { return nil }
        return t.ahora?.first?.id ?? t.agenda?.first?.id
    }

    /// Sin nada en la agenda no hay qué elegir: en iPad la pantalla usa todo el ancho.
    private var agendaVacia: Bool {
        guard vista == .agenda, let t = modelo.tablero else { return false }
        return (t.agenda ?? []).isEmpty && (t.ahora ?? []).isEmpty
    }

    private func refrescar() async {
        await modelo.refrescar()
        if vista == .llamadas { await historial.cargar() }
    }

    // MARK: Lo que se ve

    @ViewBuilder
    private var contenido: some View {
        if let tablero = modelo.tablero {
            if let aviso = modelo.aviso { MoreAvisoDesactualizado(mensaje: aviso) { modelo.aviso = nil } }
            if modelo.sinSenal { NotaDeReunion(texto: "Sin conexión: ves lo último que se guardó en tu teléfono.") }
            cifras(tablero)
            switch vista {
            case .agenda: agenda(tablero)
            case .minutas: minutas
            case .llamadas:
                LlamadasPestana(modelo: historial, yo: yo, hoy: modelo.hoy, filtro: $filtroLlamadas) { hoja = .llamada($0) }
            }
        } else if let error = modelo.error {
            NxEmptyState(
                title: error, subtitle: "", systemImage: CoreExtraModule.reuniones.systemImage, actionLabel: "Reintentar",
                onAction: { Task { await refrescar() } }
            )
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 72)
        }
    }

    @ViewBuilder
    private func cifras(_ t: TableroReuniones) -> some View {
        let lista = ReunionesTablero.cifras(t)
        if lista.contains(where: { $0.valor != 0 }) {
            NxCifrasCompactas(
                cifras: lista.map { c in
                    NxCifraCompacta(id: c.clave.rawValue, valor: String(c.valor), etiqueta: c.etiqueta) {
                        NxHaptics.tick()
                        ver(c.clave)
                    }
                },
                seleccion: seleccion?.rawValue ?? ""
            )
        }
    }

    private var seleccion: ReunionesTablero.Cifra.Clave? {
        switch vista {
        case .agenda: return .agenda
        case .llamadas: return .llamadas
        case .minutas: return filtroMinutas == .porAprobar ? .porAprobar : nil
        }
    }

    private func ver(_ clave: ReunionesTablero.Cifra.Clave) {
        switch clave {
        case .agenda: vista = .agenda
        case .llamadas: vista = .llamadas
        case .porAprobar: verPorAprobar()
        case .acuerdos: hoja = .acuerdos
        }
    }

    private func verPorAprobar() {
        buscar = ""
        filtroMinutas = .porAprobar
        vista = .minutas
    }

    // MARK: Agenda

    @ViewBuilder
    private func agenda(_ t: TableroReuniones) -> some View {
        let ahora = t.ahora ?? []
        let agenda = t.agenda ?? []
        ForEach(ahora) { a in
            AhoraTarjeta(a: a, instante: NxClock.now, ocupado: modelo.ocupado, enOtraLlamada: centro.activa, acciones: acciones)
        }
        if modelo.convoca, let texto = ReunionesTablero.avisoDeOtrosDias(t.cifras?.minutasPorAprobar, agenda: agenda) {
            AvisoConAccion(texto: texto, accion: "Verlas", onAccion: verPorAprobar)
        }
        if agenda.isEmpty, ahora.isEmpty {
            NxEmptyState(
                title: "Nada en la agenda",
                subtitle: modelo.convoca
                    ? "Convoca una reunión o graba la que está pasando: al concluir, NEXARA escribe la minuta."
                    : "Cuando te convoquen a una reunión, aparece aquí.",
                systemImage: CoreExtraModule.reuniones.systemImage,
                actionLabel: modelo.convoca ? "Convocar reunión" : "Ver las que ya pasaron",
                onAction: { if modelo.convoca { hoja = .nueva } else { vista = .minutas } }
            )
        }
        let porId = Dictionary(ahora.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        ForEach(ReunionesTablero.porDia(agenda, hoy: modelo.hoy) { ReunionesTablero.claveDia($0.fecha) }) { dia in
            DiaDeReuniones(dia: dia, hoy: modelo.hoy, ahora: porId, onAbrir: abrir)
        }
    }

    private var acciones: AccionesAhora {
        AccionesAhora(
            timbrar: { a, p in NxHaptics.tick(); Task { await modelo.timbrar(a, p) } },
            admitir: { a, e, pasa in NxHaptics.tick(); Task { await modelo.admitir(a, e, pasa) } },
            entrar: { centro.entrarReunion(Int64($0)) },
            abrir: abrir,
            copiar: { UIPasteboard.general.string = $0; modelo.mensaje = "Enlace copiado" }
        )
    }

    private func abrir(_ id: Int) { destino = .ficha(id, grabar: false) }

    // MARK: Minutas

    @ViewBuilder
    private var minutas: some View {
        if let error = modelo.errorMinutas { NxErrorBlock(message: error, onRetry: { Task { await modelo.cargarMinutas() } }) }
        if let todas = modelo.minutas {
            let pasadas = todas.filter { ReunionesTablero.yaPaso($0, hoy: modelo.hoy) }
            let encontradas = ReunionesTablero.buscar(pasadas, buscar)
            let visibles = encontradas.filter(filtroMinutas.pasa)
            NxEncabezadoDeModulo(
                pastillas: ReunionesTablero.filtrosDeMinutas(encontradas, elegido: filtroMinutas).map { c in
                    PastillaDeConsulta(etiqueta: c.filtro.etiqueta, conteo: c.cuantas, seleccionada: c.filtro == filtroMinutas) { filtroMinutas = c.filtro }
                },
                consulta: $buscar,
                placeholder: "Título, proyecto, cliente o persona",
                comoMenu: true
            )
            if visibles.isEmpty { sinMinutas(hayPasadas: !pasadas.isEmpty) }
            ForEach(ReunionesTablero.porDia(visibles, hoy: modelo.hoy) { ReunionesTablero.claveDia($0.fecha) }) { dia in
                DiaDeReuniones(dia: dia, hoy: modelo.hoy, onAbrir: abrir)
            }
            if modelo.hayMas {
                NxSecondaryButton("Ver más antiguas", loading: modelo.cargandoMas, enabled: !modelo.cargandoMas, fullWidth: true) {
                    Task { await modelo.masAntiguas() }
                }
            }
            BotonDeTextoReunion(titulo: "Lecciones aprendidas", icono: "lightbulb", centrado: true) { hoja = .lecciones }
                .accessibilityIdentifier("reuniones-lecciones")
        } else if modelo.errorMinutas == nil {
            NxSkeletonList(itemCount: 5, itemHeight: 72)
        }
    }

    private func sinMinutas(hayPasadas: Bool) -> some View {
        let q = buscar.nilSiVacio
        let titulo: String
        if let q {
            titulo = "Nada coincide con «\(q)»"
        } else if filtroMinutas == .porAprobar {
            titulo = "Ninguna minuta por aprobar"
        } else {
            titulo = hayPasadas ? "Ninguna con este filtro" : "Aún no hay reuniones"
        }
        return NxEmptyState(
            title: titulo, subtitle: "", systemImage: CoreExtraModule.reuniones.systemImage,
            actionLabel: q != nil || filtroMinutas != .todas ? "Ver todas" : nil,
            onAction: {
                buscar = ""
                filtroMinutas = .todas
            }
        )
    }

    // MARK: Hojas y pantallas

    private func salirDeLaHoja(a siguiente: Destino) {
        alCerrarHoja = siguiente
        hoja = nil
    }

    @ViewBuilder
    private func presentada(_ h: Hoja) -> some View {
        switch h {
        case .quienes:
            HojaPersonas(
                titulo: "¿Quién está en la reunión?",
                subtitulo: "Solo ellos y sus jefes verán la reunión, la minuta y los acuerdos. Dirección las ve todas.",
                fuente: personas,
                elegidas: Set([yo].compactMap { $0 }),
                etiqueta: { _ in "Empezar a grabar" },
                guardando: modelo.empezando,
                motivoSinNadie: "Elige al menos a una persona.",
                nota: "A los de fuera los agregas después, en los datos de la reunión.",
                onCerrar: { hoja = nil },
                onConfirmar: { ids in
                    NxHaptics.tick()
                    Task {
                        guard let id = await modelo.crearParaGrabar(ids) else { return }
                        salirDeLaHoja(a: .ficha(id, grabar: true))
                    }
                }
            )
            .nxAvisoCorto($modelo.mensaje)
        case .nueva:
            NuevaReunionView(onAbrir: { salirDeLaHoja(a: .ficha($0, grabar: false)) })
        case .acuerdos:
            HojaAcuerdosAbiertos(
                onCerrar: { hoja = nil },
                onAbrirReunion: { salirDeLaHoja(a: .ficha($0, grabar: false)) },
                onAbrirActividad: { salirDeLaHoja(a: .actividad($0)) },
                onCambio: { Task { await modelo.refrescar() } }
            )
        case .lecciones:
            HojaLecciones(onCerrar: { hoja = nil }, onAbrirReunion: { salirDeLaHoja(a: .ficha($0, grabar: false)) })
        case .llamada(let elegida):
            HojaLlamada(
                // La fila puede haber cambiado mientras la hoja está abierta (se contestó, ya tiene minuta).
                f: historial.filas?.first { $0.id == elegida.id } ?? elegida,
                yo: yo,
                hoy: modelo.hoy,
                puedeLlamar: historial.encendidas == true && !centro.activa,
                onCerrar: { hoja = nil },
                onLlamar: { ids, video in
                    hoja = nil
                    centro.llamar(ids.map(Int64.init), video: video)
                },
                onVerReunion: { salirDeLaHoja(a: .ficha($0, grabar: false)) }
            )
        }
    }

    @ViewBuilder
    private func pantalla(_ d: Destino) -> some View {
        switch d {
        case .ficha(let id, let grabar):
            ReunionDetalleView(reunionId: id, empezarAGrabar: grabar).nxBrandNavBar(title: "Reunión")
        case .actividad(let id):
            ActivityCoreDetailView(activityId: id, initialTab: nil)
        }
    }
}
