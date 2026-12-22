import SwiftUI

/// Inicio, «Mi día» (canvas «App · Mi día», 28-10; dirección v2, 04-12): la primera pestaña.
/// Espejo de `InicioScreen.kt` de Android.
///
/// Técnico y todo el personal que no es dirección (dirección v2, punto 2): el saludo y «Mi día» con la campana; la
/// jornada en UNA línea («En jornada · entrada 08:52 · GPS activo»; sin entrada, el botón «Registrar entrada»); el
/// único aviso que importa hoy; la tarjeta «Ahora» (la actividad en curso, con Foto / Pausar / Terminar adentro, sin
/// botón flotante); los accesos rápidos y «Lo que sigue hoy». Todo sale de lo que la app ya consulta:
/// `me/activities`, `attendance/current` y las checadas de hoy. En otras pestañas, el mini-reproductor
/// (`MiniReproductor.swift`) lleva la actividad en curso sobre la barra inferior.
///
/// Dirección general sigue con su tablero (`InicioCeoContenido`): esa rama no se toca aquí. Inicio no tiene barra
/// superior: trae su propia cabecera.
struct InicioView: View {
    @ObservedObject var store: InicioStore
    let tieneActividades: Bool
    let tieneAsistencia: Bool
    let onOpenNotifications: () -> Void
    let onOpenActivity: (Int, String?) -> Void
    let onOpenActividades: () -> Void
    let onOpenAsistencia: () -> Void
    let onOpenComidas: () -> Void
    /// Dirección general: a dónde lleva cada renglón de su tablero. nil = el rol no abre ese
    /// módulo y el renglón cae a la pizarra (`onOpenActividades`).
    var onOpenAprobaciones: (() -> Void)? = nil
    var onOpenPagos: (() -> Void)? = nil
    var onOpenDesempeno: (() -> Void)? = nil
    var onOpenPersona: (Int) -> Void = { _ in }
    /// Un acceso rápido abre su módulo. nil = Inicio lo empuja en su propia pila (`CoreExtraDestination`); el shell
    /// puede pasar aquí su cubierta (`{ módulo in abrirExtra(módulo)?() }`) para abrirlo como cualquier enlace.
    var onOpenExtra: ((CoreExtraModule) -> Void)? = nil
    /// Lleva Clientes (cuenta para las vertientes de arriba, como en Módulos).
    var tieneClientes: Bool = false
    /// En escritorio los cuadros grandes ya van arriba del «Resumen»: ahí no se repiten.
    var conVertientes: Bool = true
    /// Dirección: abre el chat directo con una persona del equipo (nil = no se pinta «Chat»).
    var onOpenChat: ((Int) -> Void)? = nil
    /// La cápsula «Demostración · datos ficticios» va DENTRO de esta pantalla (inset inferior del `ScrollView`): un inset
    /// puesto fuera de un `NavigationStack` no llega a su contenido en el iPhone y la cápsula tapaba «Lo que sigue /
    /// Ver todas» (Ola 2, 19-12). El shell la pone él mismo solo en el Inicio de escritorio.
    var conAvisoDemo: Bool = false

    @ObservedObject private var session = SessionStore.shared
    @ObservedObject private var badge = NotificationsBadgeStore.shared
    @ObservedObject private var red = NetworkMonitor.shared
    @StateObject private var attendance = AttendanceVM()
    /// «Te toca decidir»: lo que espera la decisión de quien mira, con sus botones aquí mismo.
    @StateObject private var decidir = TeTocaDecidirModelo()
    @Environment(\.scenePhase) private var scenePhase
    @State private var photoType: String?
    /// Checada que espera a que se resuelva el aviso de ubicación (permiso o ubicación apagada).
    @State private var tipoPendiente: String?
    @State private var avisoUbicacion: AvisoUbicacionChecada?
    /// La hoja abierta: «Pausar» (motivo opcional) o la nota de la actividad.
    @State private var hoja: InicioHoja?
    /// La hoja «¿Cerrar tu jornada?» está abierta.
    @State private var preguntandoSalida = false
    /// Módulo de un acceso rápido que se empuja en la pila de Inicio.
    @State private var extraAbierto: CoreExtraModule?
    /// La cara de la cabecera abre «Mi perfil» en la pila de Inicio (paridad con Android, 07-12).
    @State private var perfilAbierto = false
    /// Cambios guardados sin señal que aún no salen (`OfflineMutationQueue`).
    @State private var enCola = 0
    /// Sube con cada recarga para que el Inicio de dirección vuelva a pedir lo suyo.
    @State private var refreshToken = 0
    /// La app pasó por segundo plano: al volver al frente se relee. Pasar por `inactive` solamente (Centro de control,
    /// Face ID, una alerta del sistema) no recarga: antes cada una disparaba todas las consultas de Inicio otra vez.
    @State private var volvioDelFondo = false
    /// Avisos en vivo de dirección: el tablero son siete consultas, se releen a lo más cada 30 s.
    @State private var ultimoEnVivoDireccion: Date?

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var muestraJornada: Bool { tieneAsistencia && attendance.canRegisterSelf }
    private var festivoDeHoy: FestivoRules.Estado {
        FestivoRules.estado(store.festivos, hoyMexico: AttendanceClock.today())
    }
    /// Los módulos que el rol abre y que ya tienen pantalla: de ahí salen los accesos rápidos.
    private var extras: [CoreExtraModule] {
        CoreNavigation.extraModules(for: session.currentUser).filter { CoreExtraDestination.tienePantallaNativa($0) }
    }
    /// Dirección general (Christian y su equivalente): el API no le da «Mis actividades»
    /// (403 «no aplica a dirección general»), así que Inicio le enseña el tablero del equipo
    /// (`InicioCeoContenido`, canvas «App · Inicio CEO»).
    /// En modo demo `CoreOrg.isCeo` es verdadero para la persona ficticia: ahí sí hay cola propia.
    /// En demo, solo con `NEXARA_DEMO_CEO=1` (captura de paridad del tablero de dirección).
    private var esDireccion: Bool {
        DemoMode.isActive
            ? DemoMode.inicioDireccion
            : CoreOrg.esDireccion(email: session.currentUser?.email, roleKey: session.currentUser?.roleKey)
    }
    /// «Sin conexión · 09:12» o «3 cambios por enviar»; nil = todo en orden. En el demo nada sale del teléfono.
    private var textoFranja: String? {
        if DemoMode.isActive { return nil }
        return InicioTecnicoV2Rules.franjaConexion(
            enLinea: red.isOnline,
            pendientes: enCola,
            hora: NxFormat.time(store.cargadoEnReloj)
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                // Dirección (la maqueta): «Hola, Valeria» es el título y arriba solo va la fecha; el técnico, «Mi día».
                InicioHeader(
                    titulo: esDireccion ? InicioRules.saludo(session.currentUser?.nombre) : "Mi día",
                    saludo: esDireccion ? nil : InicioRules.saludo(session.currentUser?.nombre),
                    grande: true,
                    persona: session.currentUser.map { (nombre: $0.nombre, url: $0.avatarUrl) },
                    onOpenNotifications: onOpenNotifications,
                    onAbrirPerfil: { perfilAbierto = true }
                )
                // Las 3 vertientes bajo el saludo, como la web y la maqueta (21-12). Solo quien lleva Proyectos o Clientes.
                if conVertientes {
                InicioVertientes(
                    extras: extras,
                    tieneClientes: tieneClientes,
                    tieneActividades: tieneActividades,
                    refreshToken: refreshToken,
                    onAbrir: { modulo in
                        if let onOpenExtra { onOpenExtra(modulo) } else { extraAbierto = modulo }
                    },
                    onActividades: onOpenActividades
                )
                }
                if !esDireccion, let franja = textoFranja {
                    InicioTecnicoFranja(texto: franja, sinConexion: !red.isOnline)
                }
                // Festivo (mockup aprobado el 29-10): si descansa, la banda sustituye a la jornada (ese
                // día no se checa); si le toca, la tarjeta del horario lleva el botón de entrada.
                let festivo = festivoDeHoy
                if festivo == .descansa, let festivos = store.festivos {
                    FestivoDescansaContenido(festivos: festivos)
                } else if muestraJornada {
                    // La dirección ya en jornada no ve su propia fila en Inicio (se checa y se termina en Asistencia):
                    // el Inicio es del equipo. Sin entrada sigue saliendo para poder registrarla.
                    if !(esDireccion && (attendance.hasEntryToday || attendance.isOpen)) {
                        tarjetaJornada
                    }
                } else if festivo == .labora, let hoy = store.festivos?.festivoHoy {
                    FestivoLaboraTarjeta(festivo: hoy, onEntrada: nil)
                }
                // El tablero de dirección lo pone en su lugar de siempre; para los demás va aquí. También en un día de
                // descanso: quien pidió el dinero o el permiso espera igual.
                if !esDireccion || festivo == .descansa {
                    TeTocaDecidirSeccion(
                        modelo: decidir,
                        abre: abreAlDecidir,
                        onOpenActivity: { onOpenActivity($0, InicioRules.tabEvidencias) },
                        onOpenAprobaciones: onOpenAprobaciones
                    )
                }
                // En un día de descanso no se checa (el servidor rechaza la entrada): no se ofrece «Iniciar»
                // ni el aviso de la actividad que sigue; la banda del festivo es todo lo de hoy.
                if festivo != .descansa {
                    if let aviso = InicioRules.aviso(store.open, miId: myId) {
                        InicioAvisoCard(aviso: aviso) {
                            if let id = aviso.activityId { onOpenActivity(id, nil) }
                        }
                    }
                    actividades
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.bottom, NxSpacing.xl)
        }
        // Aviso de demostración: ocupa su propio lugar sobre la barra inferior y la lista se detiene encima.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if conAvisoDemo && DemoMode.isActive && !DemoMode.sinBanner {
                DemoBanner()
                    .padding(.bottom, NxSpacing.xs)
                    // Ronda 3: fondo opaco de lado a lado; con la cápsula suelta la última fila pasaba por detrás de ella.
                    .background(NxColors.surface)
            }
        }
        // Fase 0 del Inicio premium (20-12): el fondo con profundidad sutil (dos halos de marca) en vez del gris plano.
        .background(NxFondoProfundo().ignoresSafeArea())
        // (Fase 0: se quitó la franja plana de `NxColors.surface` de 0 pt que iba aquí: con el halo de marca arriba a la
        // derecha, una franja del color liso bajo la hora habría cortado el degradado.)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await reload() }
        .task { await reload() }
        .onChange(of: scenePhase) { _, phase in
            // Al volver a la app desde segundo plano se relee todo, sin esperar al siguiente tic.
            if phase == .background { volvioDelFondo = true }
            if phase == .active, volvioDelFondo {
                volvioDelFondo = false
                Task { await reload() }
            }
        }
        .refreshOnModels(["Activity", "ActivityEvidence", "ServiceSheet"]) {
            // Los festivos cambian poco: un aviso en vivo los vuelve a pedir a lo más cada 10 min.
            await store.cargarFestivos(enVivo: true)
            if esDireccion {
                // El tablero de dirección lo pide su propio modelo al cambiar `refreshToken`: los avisos en vivo lo
                // espacian 30 s (antes cada aviso lo releía entero y además `cargarCeo` pedía lo mismo otra vez).
                let ahora = Date()
                if let previo = ultimoEnVivoDireccion, ahora.timeIntervalSince(previo) < 30 { return }
                ultimoEnVivoDireccion = ahora
                refreshToken += 1
            } else {
                await store.load(enabled: tieneActividades)
            }
        }
        // Se entera solo: cuando el project manager firma un viático, al dueño le aparece sin recargar.
        .refreshOnModels(TeTocaDecidirModelo.modelos, throttleSeconds: 1.5) { await decidir.cargar() }
        // La cola avisa desde donde la toque el reenvío (fuera del hilo principal): se recibe en el principal.
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            enCola = OfflineMutationQueue.shared.pendingCount
        }
        .fullScreenCover(isPresented: Binding(
            get: { photoType != nil },
            set: { if !$0 { photoType = nil } }
        )) {
            GeoPhotoCaptureView(
                title: photoType == "salida" ? "Tu foto de fin de jornada" : "Tu foto de entrada",
                confirmLabel: "Registrar con esta foto",
                requireLocation: false,
                onConfirm: { captured in
                    let type = photoType ?? "entrada"
                    let failure = await attendance.checkIn(type, photo: captured, confirmada: type == "salida")
                    if failure == nil { photoType = nil }
                    return failure
                },
                onCancel: { photoType = nil }
            )
        }
        .avisoUbicacionChecada($avisoUbicacion) {
            let tipo = tipoPendiente
            tipoPendiente = nil
            photoType = tipo
        }
        .alert(
            "No se pudo checar",
            isPresented: Binding(
                get: { attendance.checkInBloqueo != nil },
                set: { if !$0 { attendance.clearBloqueo() } }
            ),
            presenting: attendance.checkInBloqueo
        ) { _ in
            Button("Entendido", role: .cancel) { attendance.clearBloqueo() }
        } message: { mensaje in
            Text(mensaje + "\n\n" + ChecadaRechazo.ayuda(mensaje))
        }
        // Android `PausarPropiaDialog`: motivo opcional y «Pausar». O la nota de la actividad (mantener pulsado).
        .sheet(item: $hoja) { cual in
            contenidoDeHoja(cual)
        }
        // Un acceso rápido empuja su módulo en la pila de Inicio (con su flecha de volver).
        .navigationDestination(item: $extraAbierto) { modulo in
            CoreExtraDestination(module: modulo)
                .nxBrandNavBar(title: modulo.title, modulo: modulo.rawValue)
        }
        .navigationDestination(isPresented: $perfilAbierto) {
            MyProfileView()
                .nxBrandNavBar(title: CoreModule.perfil.title)
        }
        // «Mejor terminar la actividad» abre esa actividad en evidencia, con la cámara del paso.
        .terminarJornadaHoja(
            isPresented: $preguntandoSalida,
            vm: attendance,
            onTerminarActividad: { id in
                EvidenciaApertura.pedirCamara(id)
                onOpenActivity(id, InicioRules.tabEvidencias)
            },
            onConfirmar: { marcar("salida") }
        )
    }

    /// Qué puede abrir «Revisar» según las pantallas que tiene esta persona.
    private var abreAlDecidir: Set<DecisionesRules.Destino> {
        TeTocaDecidirSuelta.abre(extras: extras, firmas: onOpenAprobaciones != nil)
    }

    /// La jornada en una línea (técnico) o la tarjeta de siempre (dirección general): arriba si no hay entrada, y
    /// debajo del saludo si la hay.
    private var tarjetaJornada: some View {
        InicioJornadaCard(
            vm: attendance,
            festivo: festivoDeHoy == .labora ? store.festivos?.festivoHoy : nil,
            compacta: true,
            onMark: { marcar($0) },
            onTerminar: { preguntandoSalida = true },
            onDeshacer: { Task { await attendance.deshacerSalida() } },
            onComida: onOpenComidas,
            onVerJornada: onOpenAsistencia
        )
    }

    /// Antes de la foto de la checada: permiso y ubicación encendida (ver `AvisoUbicacionChecada`).
    private func marcar(_ tipo: String) {
        Task { @MainActor in
            if let aviso = await AvisoUbicacionChecada.revisar() {
                tipoPendiente = tipo
                avisoUbicacion = aviso
            } else {
                photoType = tipo
            }
        }
    }

    @ViewBuilder
    private func contenidoDeHoja(_ cual: InicioHoja) -> some View {
        switch cual {
        case .pausar(let item):
            PausarPropiaSheet(activityId: item.id) { _ in
                NxHaptics.exito()
                hoja = nil
                Task { await store.load(enabled: true) }
            }
        case .nota(let item):
            InicioNotaHoja(item: item) { hoja = nil }
        }
    }

    /// Un acceso rápido abre su módulo: por la cubierta del shell si la dio, o en la pila de Inicio.
    private func abrirAcceso(_ acceso: InicioTecnicoV2Rules.Acceso) {
        if let onOpenExtra {
            onOpenExtra(acceso.modulo)
        } else {
            extraAbierto = acceso.modulo
        }
    }

    // MARK: Actividades

    @ViewBuilder
    private var actividades: some View {
        if esDireccion {
            // Dirección v2 (04-12): resumen del día, aprobaciones con deslizar y deshacer, equipo por excepción
            // y dinero de la fuente única. La v1 (`InicioCeoContenido`) queda como respaldo sin usar.
            InicioDirectorV2Contenido(
                store: store,
                refreshToken: refreshToken,
                onOpenActividades: onOpenActividades,
                onOpenAprobaciones: onOpenAprobaciones,
                onOpenPagos: onOpenPagos,
                onOpenDesempeno: onOpenDesempeno,
                onOpenPersona: onOpenPersona,
                onOpenActivity: onOpenActivity,
                onOpenChat: onOpenChat,
                decidir: decidir,
                abreAlDecidir: abreAlDecidir
            )
        } else if tieneActividades {
            if store.loading && store.data == nil {
                InicioTecnicoEsqueleto()
            } else if let error = store.error, store.open.isEmpty {
                InicioTecnicoError(mensaje: error) {
                    Task { await store.load(enabled: true) }
                }
            } else if let actual = store.actual {
                InicioMetaDeHoy(hechas: store.hechasHoy, total: store.hechasHoy + store.open.count)
                InicioAhoraTarjeta(
                    item: actual,
                    cargado: store.cargadoEnReloj,
                    ocupado: store.accionEnCurso == actual.id,
                    error: store.accionError,
                    // Una sola acción primaria llena: si falta registrar la entrada, esa manda.
                    principalDeLaPantalla: !(muestraJornada && !attendance.hasEntryToday && !attendance.isOpen),
                    // A1 «Obra» (20-12): con las coordenadas del detalle, la tarjeta abre con un mapa real.
                    destino: store.destinos[actual.id],
                    onPrimary: { accion in Task { await primaria(accion, actual) } },
                    onPausar: {
                        store.accionError = nil
                        hoja = .pausar(actual)
                    },
                    onDetalle: { onOpenActivity(actual.id, nil) },
                    onNota: { hoja = .nota(actual) }
                )
                if let error = store.error {
                    NxRefreshErrorBanner(message: error, onRetry: { Task { await store.load(enabled: true) } })
                }
                InicioAccesosRapidos(extras: extras, onAbrir: { abrirAcceso($0) })
                InicioTuLugar(refreshToken: refreshToken, onAbrir: onOpenDesempeno)
                mapaDelEquipo
                let siguientes = store.siguientes
                if !siguientes.isEmpty {
                    InicioSiguientesLista(
                        items: siguientes,
                        onVerTodas: onOpenActividades,
                        onAbrir: { onOpenActivity($0.id, nil) }
                    )
                } else if store.open.count <= 1 {
                    InicioVerTodasRow(onClick: onOpenActividades)
                }
            } else {
                if store.hechasHoy > 0 {
                    InicioMetaDeHoy(hechas: store.hechasHoy, total: store.hechasHoy + store.open.count)
                }
                InicioTecnicoVacio(hechasHoy: store.hechasHoy, onVerTodas: onOpenActividades)
                InicioAccesosRapidos(extras: extras, onAbrir: { abrirAcceso($0) })
                InicioTuLugar(refreshToken: refreshToken, onAbrir: onOpenDesempeno)
                mapaDelEquipo
            }
            // Ola 6: lo que puede hacer si no trae nada corriendo, y su lista de pendientes.
            if store.data != nil, DemoMode.verQueSigue || QueSigueRules.mostrar(algoCorriendo: store.open.contains { $0.enCurso == true }) {
                QueSigueSection(
                    onOpenActivity: { onOpenActivity($0, nil) },
                    onOpenActividades: onOpenActividades,
                    hayAgenda: !store.siguientes.isEmpty
                )
            }
        } else if !tieneAsistencia {
            // Sin Actividades ni Asistencia: Inicio no se queda en blanco.
            InicioTecnicoVacio(hechasHoy: 0, onVerTodas: nil)
            mapaDelEquipo
        }
    }

    /// Supervisión y RH: su equipo (o todos) en el mapa, igual que dirección. Al técnico el API le contesta 403 y no sale:
    /// su mapa es el de la tarjeta «Ahora».
    private var mapaDelEquipo: some View {
        let u = session.currentUser
        return InicioMapaDelEquipo(
            refreshToken: refreshToken,
            miUsuarioId: u.flatMap { Int($0.id) },
            alcance: CoreOrg.esExterna(email: u?.email, roleKey: u?.roleKey) ? "todos" : "tu equipo",
            onAbrir: onOpenActividades
        )
    }

    // MARK: Acciones

    @MainActor
    private func reload() async {
        enCola = OfflineMutationQueue.shared.pendingCount
        refreshToken += 1
        // Los festivos van aparte, a la par de lo demás: si la API aún no los tiene, no retrasan nada.
        let tienda = store
        let festivos = Task { await tienda.cargarFestivos() }
        let modeloDecidir = decidir
        let porDecidir = Task { await modeloDecidir.refrescar() }
        // Dirección: su tablero lo pide `InicioDirectorModelo` (con el `refreshToken` de arriba); aquí no se repite.
        await store.load(enabled: tieneActividades && !esDireccion)
        if tieneAsistencia {
            await attendance.loadMine()
            await ShiftGpsTracker.shared.resumeIfNeeded()
        }
        await festivos.value
        await porDecidir.value
    }

    /// Un renglón de «Requiere tu atención» de dirección: aprobaciones y pagos abren su pantalla
    /// si el rol la tiene; lo demás (y lo que el rol no abre), la pizarra.
    private func abrirPendiente(_ clave: String) {
        switch clave {
        case InicioCeoRules.claveAprobaciones: (onOpenAprobaciones ?? onOpenActividades)()
        case InicioCeoRules.clavePagos: (onOpenPagos ?? onOpenActividades)()
        default: onOpenActividades()
        }
    }

    @MainActor
    private func primaria(_ accion: InicioRules.Accion, _ item: MyActivityItem) async {
        switch accion.kind {
        case .reanudar:
            if await store.reanudar(item.id) { NxHaptics.exito() }
        case .iniciar where accion.marcaInicio:
            if await store.iniciar(item.id) {
                NxHaptics.exito()
                if accion.abreCamara { EvidenciaApertura.pedirCamara(item.id) }
                onOpenActivity(item.id, accion.tab)
            }
        default:
            if accion.abreCamara { EvidenciaApertura.pedirCamara(item.id) }
            onOpenActivity(item.id, accion.tab)
        }
    }
}

/// Las hojas que abre Inicio: una a la vez (varias `.sheet` sobre la misma vista se pisan).
private enum InicioHoja: Identifiable {
    case pausar(MyActivityItem)
    case nota(MyActivityItem)

    var id: String {
        switch self {
        case .pausar(let item): return "pausar-\(item.id)"
        case .nota(let item): return "nota-\(item.id)"
        }
    }
}

/// La nota de una actividad (mantener pulsado «Ahora»): el historial de la actividad con su campo de nota. El API
/// decide si esa persona puede escribir (`puedeComentar`); si no, solo lo lee.
private struct InicioNotaHoja: View {
    let item: MyActivityItem
    let onCerrar: () -> Void

    var body: some View {
        NavigationStack {
            ExpedienteHistorialView(
                tipo: InicioTecnicoV2Rules.tipoExpedienteActividad,
                registroId: item.id,
                encabezado: InicioRules.titulo(item)
            )
            .nxBrandNavBar(title: "Nota")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cerrar", action: onCerrar)
                        .tint(NxColors.brandText)
                }
            }
        }
    }
}

// MARK: - Piezas

private extension InicioRules.Tono {
    /// Color del texto/icono del tono (Android `NxTheme.colors`).
    var tinta: Color {
        switch self {
        case .danger: return NxColors.dangerText
        case .warning: return NxColors.warningText
        case .success: return NxColors.successText
        case .info: return NxColors.infoText
        case .neutral: return NxColors.fg2
        }
    }

    var fondo: Color {
        switch self {
        case .danger: return NxColors.dangerSoft
        case .warning: return NxColors.warningSoft
        case .success: return NxColors.successSoft
        case .info: return NxColors.infoSoft
        case .neutral: return NxColors.sunken
        }
    }

    var texto: Color {
        switch self {
        case .danger: return NxColors.dangerText
        case .warning: return NxColors.warningText
        default: return NxColors.fg
        }
    }
}

/// Cabecera de «Mi día»: logo, fecha 13 gris, «Mi día» (o el saludo, en dirección) y la campana ÚNICA de la app
/// (`NxBellButton`: de contorno, 44 pt, con la insignia numérica de avisos sin leer, ahora sobre un círculo de vidrio), con la
/// cara de quien está en la app. Fase 0 del Inicio premium (20-12): el dibujo lo pone `NxCabeceraMarca`; aquí solo se decide
/// qué dice. Dirección general lee su saludo como título; el técnico, «Mi día» con el saludo en la línea de la fecha:
/// «Hola, Diego · Viernes 4 de diciembre».
private struct InicioHeader: View {
    var titulo: String = "Mi día"
    var saludo: String? = nil
    var grande: Bool = false
    /// Quién está en la app: su cara va a la derecha de la campana, como en las demás pestañas y en Android.
    var persona: (nombre: String, url: String?)? = nil
    let onOpenNotifications: () -> Void
    var onAbrirPerfil: (() -> Void)? = nil

    private var lineaFecha: String {
        let fecha = InicioRules.fechaLarga(NxClock.now)
        guard grande, let saludo else { return fecha }
        return "\(saludo) · \(fecha)"
    }

    var body: some View {
        NxCabeceraMarca(
            titulo: titulo,
            subtitulo: lineaFecha,
            persona: persona,
            onOpenNotifications: onOpenNotifications,
            onAbrirPerfil: onAbrirPerfil
        )
    }
}

/// La jornada de hoy. Técnico (`compacta`): UNA línea bajo el saludo («En jornada · entrada 08:52 · GPS activo»,
/// lo trabajado a la derecha) con «Comida» y «Cerrar mi jornada» como texto; sin entrada sigue siendo la tarjeta
/// con su botón «Registrar entrada». Dirección general: la tarjeta blanca de siempre (Android `JornadaHero` +
/// `JornadaTarjeta`): el estado y su único botón, y la fila de comida mientras la jornada está abierta. La checada
/// es la misma de Asistencias (foto + GPS + aviso de rechazo) a través de `AttendanceVM`.
private struct InicioJornadaCard: View {
    @ObservedObject var vm: AttendanceVM
    @ObservedObject private var tracker = ShiftGpsTracker.shared
    /// Festivo que le toca laborar (Android `JornadaHero(festivo=…)`): su horario arriba y, sin
    /// entrada, su botón «Checar entrada» sustituye a esta tarjeta hasta que la hay.
    var festivo: Festivo? = nil
    /// La jornada abierta o cerrada va en una línea (técnico v2); `false` = la tarjeta de siempre.
    var compacta: Bool = false
    let onMark: (String) -> Void
    /// «Cerrar mi jornada»: abre la hoja que dice qué se detiene.
    let onTerminar: () -> Void
    /// «Deshacer · quedan N min», dentro de los 10 minutos.
    let onDeshacer: () -> Void
    let onComida: () -> Void
    let onVerJornada: () -> Void

    /// El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
    private var puedeEntrar: Bool { !vm.hasEntryToday && !vm.isOpen }
    private var jornada: InicioRules.Jornada {
        InicioRules.jornada(abierta: vm.isOpen, hayEntrada: vm.hasEntryToday, haySalida: vm.hasExitToday)
    }

    /// «Checar entrada» del festivo: la misma checada que el botón «Entrada» de abajo (aviso de
    /// ubicación, foto y GPS). nil = ya hay entrada o jornada abierta: sin botón.
    private var entradaFestivo: (() -> Void)? {
        guard puedeEntrar else { return nil }
        return { onMark("entrada") }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let festivo {
                FestivoLaboraTarjeta(
                    festivo: festivo,
                    onEntrada: entradaFestivo,
                    loading: vm.checkInLoading
                )
            }
            if festivo == nil || jornada != .sinEntrada {
                // La cifra se refresca cada 30 s mientras la jornada está abierta.
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    cuerpo(now: context.date)
                }
            }
            if let notice = vm.checkInNotice, !notice.isEmpty {
                let esError = vm.checkInNoticeIsError
                HStack(alignment: .center, spacing: 6) {
                    Image(systemName: esError ? "exclamationmark.circle" : "checkmark.circle")
                        .font(.system(size: 15, weight: .regular))
                        .foregroundStyle(esError ? NxColors.dangerText : NxColors.successText)
                        .frame(width: 16, height: 16)
                        .accessibilityHidden(true)
                    Text(notice)
                        .font(.system(size: 13))
                        .foregroundStyle(esError ? NxColors.dangerText : NxColors.fg2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.horizontal, 4)
            }
        }
    }

    /// Última checada de ese tipo (la más reciente).
    private func ultima(_ punches: [AttendancePunch]) -> String? {
        punches.max { (CoreFormat.date($0.timestamp) ?? .distantPast) < (CoreFormat.date($1.timestamp) ?? .distantPast) }?.timestamp
    }

    @ViewBuilder
    private func cuerpo(now: Date) -> some View {
        if compacta && jornada != .sinEntrada {
            lineaDeJornada(now: now)
        } else {
            tarjeta(now: now)
        }
    }

    // MARK: Una línea (técnico v2)

    private func lineaDeJornada(now: Date) -> some View {
        let entradas = vm.myPunches.filter { $0.isEntry }
        let salidas = vm.myPunches.filter { !$0.isEntry }
        let abierta = jornada == .enJornada
        let inicioIso = vm.lastEntryAt ?? ultima(entradas)
        let salidaIso = ultima(salidas)
        let trabajado = AttendanceClock.elapsed(from: inicioIso, to: abierta ? nil : salidaIso, now: now)
        // Una jornada abierta más de 24 h no es un cronómetro sino un olvido («Sin salida desde el 3 dic»).
        let olvidada = abierta && InicioTecnicoV2Rules.sinSalida(segundos: trabajado)
        let texto = textoDeLinea(abierta: abierta, olvidada: olvidada, inicioIso: inicioIso, salidaIso: salidaIso, now: now)
        let derecha: String? = olvidada ? nil : InicioRules.tiempoJornada(trabajado)
        let tono: NxTone = olvidada ? .warning : (abierta ? .success : .neutral)
        // Minutos que le quedan para deshacer su salida; nil si ya no se puede.
        let minutosDeshacer = abierta ? nil : TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahora: now)
        return VStack(alignment: .leading, spacing: 0) {
            InicioJornadaLinea(texto: texto, trabajado: derecha, tono: tono)
            accionesDeLinea(abierta: abierta, minutosDeshacer: minutosDeshacer)
        }
        // Fase 0 del Inicio premium (20-12): la jornada en una cápsula de vidrio, no suelta sobre el fondo.
        .padding(.horizontal, 14)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    private func textoDeLinea(abierta: Bool, olvidada: Bool, inicioIso: String?, salidaIso: String?, now: Date) -> String {
        if olvidada, let desde = AttendanceClock.parse(inicioIso) {
            return NxFormat.jornadaAbierta(desde: desde, ahora: NxClock.resolve(now))
        }
        let entrada = ActividadesTexto.hora(inicioIso)
        if abierta {
            return InicioTecnicoV2Rules.lineaJornada(enJornada: true, entrada: entrada, gpsActivo: tracker.isTracking)
        }
        return InicioTecnicoV2Rules.lineaJornadaCompletada(entrada: entrada, salida: ActividadesTexto.hora(salidaIso))
    }

    @ViewBuilder
    private func accionesDeLinea(abierta: Bool, minutosDeshacer: Int?) -> some View {
        if abierta {
            // Con letra grande los dos botones se apilan.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .center, spacing: 8) {
                    botonComida
                    botonTerminar
                    Spacer(minLength: 0)
                }
                VStack(alignment: .leading, spacing: 4) {
                    botonComida
                    botonTerminar
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                botonTexto("Ver jornada", systemImage: "clock", cargando: false, accion: onVerJornada)
                if let minutosDeshacer {
                    botonDeshacer(minutosDeshacer)
                }
            }
        }
    }

    private var botonComida: some View {
        botonTexto("Comida", systemImage: "fork.knife", cargando: false, accion: onComida)
    }

    private var botonTerminar: some View {
        botonTexto("Cerrar mi jornada", systemImage: nil, cargando: vm.checkInLoading, accion: onTerminar)
    }

    /// Acción compacta de la jornada («Comida», «Cerrar mi jornada», «Ver jornada»): el nivel 2 compacto del sistema de
    /// botones (`NxPillButtonStyle` tintado: 44 pt, radio único `NxRadius.boton`, relleno suave de marca, sin marco). Antes
    /// era una cápsula a la medida de 34 pt que no se parecía a ningún otro botón (Ola 2, 19-12).
    private func botonTexto(_ titulo: String, systemImage: String?, cargando: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            HStack(alignment: .center, spacing: 6) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.system(size: 14, weight: .semibold))
                        .accessibilityHidden(true)
                }
                Text(cargando ? "Registrando…" : titulo)
                    .lineLimit(1)
            }
        }
        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.border))
        .disabled(cargando)
        .accessibilityLabel(cargando ? "Registrando" : titulo)
    }

    /// «¿Fue un error? Deshacer · quedan 8 min»: la salida se puede deshacer dentro de los 10 minutos.
    private func botonDeshacer(_ minutos: Int) -> some View {
        Button(action: onDeshacer) {
            Text("¿Fue un error? Deshacer · quedan \(minutos) min")
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.brandText)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 10)
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(vm.checkInLoading)
    }

    // MARK: Tarjeta (sin entrada, y la de dirección general)

    private func tarjeta(now: Date) -> some View {
        let abierta = vm.isOpen
        let entradas = vm.myPunches.filter { $0.isEntry }
        let salidas = vm.myPunches.filter { !$0.isEntry }
        let hayEntrada = !entradas.isEmpty
        let jornada = InicioRules.jornada(abierta: abierta, hayEntrada: hayEntrada, haySalida: !salidas.isEmpty)
        let inicioIso = vm.lastEntryAt ?? ultima(entradas)
        let salidaIso = ultima(salidas)
        let titulo: String
        let detalle: String
        switch jornada {
        case .enJornada:
            let trabajado = AttendanceClock.elapsed(from: inicioIso, to: nil, now: now)
            titulo = "Mi jornada"
            detalle = "Entraste \(ActividadesTexto.hora(inicioIso)) · \(InicioRules.horasMinutos(trabajado)) h"
                + (tracker.isTracking ? "" : " · GPS apagado")
        case .completada:
            let trabajado = AttendanceClock.elapsed(from: inicioIso, to: salidaIso, now: now)
            titulo = "Jornada completada · \(ActividadesTexto.hora(inicioIso)) – \(ActividadesTexto.hora(salidaIso))"
            detalle = "\(InicioRules.horasMinutos(trabajado)) h trabajadas · Entrada y salida registradas hoy"
        case .sinEntrada:
            titulo = "Sin entrada registrada"
            detalle = "Se toma una foto y tu ubicación al registrar la entrada"
        }
        // El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
        let puedeEntrar = !hayEntrada && !abierta
        let sinEntrada = jornada == .sinEntrada
        // Minutos que le quedan para deshacer su salida; nil si ya no se puede.
        let minutosDeshacer = abierta ? nil : TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahora: now)

        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: sinEntrada ? "clock" : "checkmark")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(sinEntrada ? NxColors.fg2 : NxColors.successText)
                    .frame(width: 36, height: 36)
                    .background(sinEntrada ? NxColors.sunken : NxColors.successSoft, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(titulo)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    Text(detalle)
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.muted)
                        // «Cerrar mi jornada» es ancho: el detalle tiene menos lugar en la jornada abierta.
                        .lineLimit(jornada == .enJornada ? 3 : 2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                switch jornada {
                case .sinEntrada:
                    // El botón va abajo, a todo el ancho (ver `sinEntrada`).
                    EmptyView()
                case .enJornada:
                    InicioJornadaBoton(
                        title: "Cerrar mi jornada",
                        systemImage: nil,
                        primario: false,
                        loading: vm.checkInLoading,
                        action: onTerminar
                    )
                case .completada:
                    InicioJornadaBoton(title: "Ver", systemImage: "clock", primario: false, action: onVerJornada)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            if sinEntrada {
                // Misma tarjeta de entrada que Asistencia: una sola acción primaria, a todo el ancho.
                NxBotonMarca(
                    "Registrar entrada",
                    systemImage: "rectangle.portrait.and.arrow.forward",
                    loading: vm.checkInLoading,
                    enabled: puedeEntrar
                ) { onMark("entrada") }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 16)
            }
            if let minutosDeshacer {
                NxRowDivider()
                Button(action: onDeshacer) {
                    HStack(alignment: .center, spacing: 12) {
                        Text("¿Fue un error?")
                            .font(.system(size: 15))
                            .foregroundStyle(NxColors.fg2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text("Deshacer · quedan \(minutosDeshacer) min")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                    }
                    .padding(.horizontal, 16)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .disabled(vm.checkInLoading)
            }
            if jornada == .enJornada {
                NxRowDivider()
                Button(action: onComida) {
                    HStack(alignment: .center, spacing: 12) {
                        Image(systemName: "fork.knife")
                            .font(.system(size: 15, weight: .regular))
                            .foregroundStyle(NxColors.fg2)
                            .frame(width: 18, height: 18)
                            .accessibilityHidden(true)
                        Text("Comida")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 16)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Tarjeta única de vidrio (Fase 0 del Inicio premium, 20-12): radio 16, filo de 1 pt.
        .nxVidrio()
    }
}

/// Botón de la tarjeta de jornada (Android `JornadaBoton`): 44 de alto, radio 12; «Entrada»
/// verde lleno, «Cerrar mi jornada» (sin icono) y «Ver» de contorno.
private struct InicioJornadaBoton: View {
    let title: String
    let systemImage: String?
    let primario: Bool
    var loading: Bool = false
    var enabled: Bool = true
    let action: () -> Void

    private var activo: Bool { enabled && !loading }

    var body: some View {
        Button(action: action) {
            HStack(alignment: .center, spacing: 6) {
                if loading {
                    ProgressView()
                        .controlSize(.small)
                        .tint(primario ? Color.white : NxColors.brand)
                        .frame(width: 16, height: 16)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.system(size: 15, weight: .medium))
                        .frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                }
                Text(loading ? "…" : title)
                    .font(.system(size: 15, weight: .semibold))
                    .lineLimit(1)
            }
            .foregroundStyle(primario ? NxColors.primarioTexto : NxColors.fg)
            .padding(.horizontal, 14)
            .frame(minHeight: NxMetrics.minTap)
            .background {
                if primario {
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .fill(NxColors.primario)
                } else {
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .fill(NxColors.card)
                        .overlay(
                            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                                .strokeBorder(NxColors.border, lineWidth: 1)
                        )
                }
            }
            .opacity(activo ? 1 : 0.6)
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .disabled(!activo)
        .fixedSize()
        .accessibilityLabel(loading ? "Registrando" : title)
    }
}

/// El único aviso de hoy (Android `AvisoCard`): fondo suave del tono, radio 16, icono en
/// una baldosa de 36 y flecha si abre la actividad.
private struct InicioAvisoCard: View {
    let aviso: InicioRules.Aviso
    let onTap: () -> Void

    var body: some View {
        let tono = aviso.tono
        Button(action: onTap) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: tono == .warning ? "pause" : "exclamationmark.triangle")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(tono.tinta)
                    .frame(width: 36, height: 36)
                    .background(NxColors.card.opacity(0.7), in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(aviso.titulo)
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(tono.texto)
                        .lineLimit(2)
                    Text(aviso.detalle)
                        .font(.system(size: 13))
                        .foregroundStyle(tono.texto.opacity(0.85))
                        .lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .multilineTextAlignment(.leading)
                if aviso.activityId != nil {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(tono.texto.opacity(0.7))
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tono.fondo, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .disabled(aviso.activityId == nil)
        .accessibilityElement(children: .combine)
    }
}

/// «Ver todas mis actividades» (Android `VerTodasRow`).
private struct InicioVerTodasRow: View {
    let onClick: () -> Void

    var body: some View {
        Button(action: onClick) {
            Text("Ver todas mis actividades")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.brandText)
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// Inicio de dirección general (Android `EquipoCard`): no tiene cola propia; su día es el del equipo.
private struct InicioEquipoCard: View {
    let onVerEquipo: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: "person.3")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .frame(width: 44, height: 44)
                    .background(NxColors.brandSoft, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Pizarra del equipo")
                        .font(.system(size: 17, weight: .bold))
                        .foregroundStyle(NxColors.fg)
                    Text("Quién está en campo, qué lleva cada persona y qué va atrasado.")
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if let onVerEquipo {
                NxBotonMarca("Ver la pizarra del equipo", action: onVerEquipo)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        // Vidrio de la Fase 0 del Inicio premium (20-12), radio único de tarjeta.
        .nxVidrio()
    }
}

#Preview("Inicio") {
    NavigationStack {
        InicioView(
            store: InicioStore(),
            tieneActividades: true,
            tieneAsistencia: true,
            onOpenNotifications: {},
            onOpenActivity: { _, _ in },
            onOpenActividades: {},
            onOpenAsistencia: {},
            onOpenComidas: {}
        )
    }
}
