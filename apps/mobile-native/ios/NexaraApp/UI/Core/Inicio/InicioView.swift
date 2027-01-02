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
    /// En escritorio el logo, la campana y la foto ya van en la barra: aquí queda solo el saludo.
    var soloSaludo: Bool = false
    /// Junto a los módulos en el iPad acostado: el saludo y la fecha ya están al lado.
    var sinCabecera: Bool = false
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
    @StateObject private var miLugar = MiLugarModelo()
    @Environment(\.scenePhase) private var scenePhase
    @State private var photoType: String?
    /// Checada que espera a que se resuelva el aviso de ubicación (permiso o ubicación apagada).
    @State private var tipoPendiente: String?
    @State private var avisoUbicacion: AvisoUbicacionChecada?
    /// La hoja abierta: «Pausar» (motivo opcional) o la nota de la actividad.
    @State private var hoja: InicioHoja?
    /// Sin actividad pero con algo pendiente (recoger la unidad, comprobar el viático).
    @State private var debeAlgo = false
    /// Lo que pidió y sigue sin autorizar, cuando no trae actividad: va debajo de «Sin actividades».
    @State private var enEspera: EnEsperaQueSigue?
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
    /// Ya contestó lo primero (actividades, jornada y lo que decide) o pasaron 2.5 s: cada respuesta empujaba lo de abajo.
    @State private var listo = false
    /// La app pasó por segundo plano: al volver al frente se relee. Pasar por `inactive` solamente (Centro de control,
    /// Face ID, una alerta del sistema) no recarga: antes cada una disparaba todas las consultas de Inicio otra vez.
    @State private var volvioDelFondo = false
    /// Avisos en vivo de dirección: el tablero son siete consultas, se releen a lo más cada 30 s.
    @State private var ultimoEnVivoDireccion: Date?

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var muestraJornada: Bool { tieneAsistencia && attendance.canRegisterSelf }
    /// «Asistencia de hoy»: quien lleva gente y no es dirección (su tablero ya la trae) ve cómo va su equipo, con las cifras del módulo.
    private var conAsistenciaDelEquipo: Bool { tieneAsistencia && attendance.canManageTeam && !esDireccion }
    /// Quien no checa (Recursos Humanos) abre con ella, donde los demás llevan su jornada; quien también checa la lleva junto al mapa
    /// de su equipo.
    private var equipoArriba: Bool { conAsistenciaDelEquipo && (!attendance.canRegisterSelf || !tieneActividades) }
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
            NxPilaDeSecciones {
                // «Hola, Valeria» y la fecha, para todos y en las dos apps (Adam, 24-12-2026: «que sean igualitos»).
                if sinCabecera {
                    Color.clear.frame(height: 4)
                } else {
                    InicioHeader(
                        titulo: InicioRules.saludo(session.currentUser?.nombre),
                        grande: true,
                        persona: session.currentUser.map { (nombre: $0.nombre, url: $0.avatarUrl) },
                        onOpenNotifications: onOpenNotifications,
                        onAbrirPerfil: { perfilAbierto = true },
                        soloSaludo: soloSaludo
                    )
                }
                // Las 3 vertientes bajo el saludo, como la web y la maqueta (21-12). Solo quien lleva Proyectos o Clientes.
                // Maqueta v4: en dirección van arriba; los demás abren con lo suyo y las llevan al final.
                if esDireccion { vertientes }
                if !esDireccion, let franja = textoFranja {
                    InicioTecnicoFranja(texto: franja, sinConexion: !red.isOnline)
                }
                // Festivo (mockup aprobado el 29-10): si descansa, la banda sustituye a la jornada (ese
                // día no se checa); si le toca, la tarjeta del horario lleva el botón de entrada.
                let festivo = festivoDeHoy
                if !esDireccion, tieneActividades, !listo {
                    InicioTecnicoEsqueleto()
                } else {
                if festivo == .descansa, let festivos = store.festivos {
                    FestivoDescansaContenido(festivos: festivos)
                } else if muestraJornada && !jornadaSabida {
                    // Recién abierta la app todavía no se sabe si ya entró: ni «Registrar entrada» ni «Sin entrada».
                    NxSkeletonList(itemCount: 1, itemHeight: 72)
                } else if muestraJornada && sinEntrada {
                    // Sin entrada, registrarla es lo primero. Ya en jornada baja a «Tu día»; dirección no ve su propia fila
                    // en Inicio (se checa y se termina en Asistencia): su Inicio es del equipo.
                    tarjetaJornada
                } else if !muestraJornada, festivo == .labora, let hoy = store.festivos?.festivoHoy, !FestivoRules.cifras(hoy).isEmpty {
                    // Quien no checa solo necesita saberlo si le pusieron horario.
                    FestivoLaboraTarjeta(festivo: hoy, onEntrada: nil)
                }
                // En un día de descanso no se checa: la asistencia del equipo no sale.
                if equipoArriba, festivo != .descansa { asistenciaDeHoy }
                // Dirección lo lleva en su tablero y los demás bajo «Ahora»; en un día de descanso va aquí para todos: quien
                // pidió el dinero o el permiso espera igual.
                if festivo == .descansa { teTocaDecidir }
                // En un día de descanso no se checa (el servidor rechaza la entrada): no se ofrece «Iniciar»
                // ni el aviso de la actividad que sigue; la banda del festivo es todo lo de hoy.
                if festivo != .descansa {
                    if let aviso = esDireccion ? InicioRules.avisoDeDireccion(store.open, miId: myId) : InicioRules.aviso(store.open, miId: myId) {
                        InicioAvisoCard(aviso: aviso) {
                            if let id = aviso.activityId { onOpenActivity(id, nil) }
                        }
                    }
                    actividades
                }
                if !esDireccion { vertientes }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.bottom, NxSpacing.xl)
        }
        .nxTapaLaHora()
        // Aviso de demostración: ocupa su propio lugar sobre la barra inferior y la lista se detiene encima.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if conAvisoDemo && DemoMode.isActive && !DemoMode.sinBanner {
                DemoBanner()
                    .padding(.bottom, NxSpacing.xs)
            }
        }
        // Fase 0 del Inicio premium (20-12): el fondo con profundidad sutil (dos halos de marca) en vez del gris plano.
        .background(NxFondoProfundo().ignoresSafeArea())
        // Al subir, las tarjetas se desvanecen bajo la hora en vez de cortarse en seco.
        .overlay(alignment: .top) {
            Color.clear
                .frame(height: 10)
                .background {
                    Rectangle()
                        .fill(.ultraThinMaterial)
                        .mask(LinearGradient(colors: [.black, .black, .clear], startPoint: .top, endPoint: .bottom))
                        .ignoresSafeArea(edges: .top)
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        // (Fase 0: se quitó la franja plana de `NxColors.surface` de 0 pt que iba aquí: con el halo de marca arriba a la
        // derecha, una franja del color liso bajo la hora habría cortado el degradado.)
        .toolbar(.hidden, for: .navigationBar)
        .nxRecargable { await reload() }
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
                await store.load(enabled: tieneActividades)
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
            // La checada que esperaba señal ya salió: se vuelve a leer el día.
            if attendance.checadaEnCola != nil { Task { await attendance.loadMine() } }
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
        // «Terminar la actividad» abre esa actividad en evidencia, con la cámara del paso.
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

    private var sinEntrada: Bool { !attendance.hasEntryToday && !attendance.isOpen }
    /// Ya se sabe si hoy hay entrada: o contestó el servidor, o ya se ve la checada.
    private var jornadaSabida: Bool { attendance.jornadaConsultada || !sinEntrada }

    /// «1 de 5 actividades hechas»; `nil` si hoy no hay ninguna.
    private var metaDeHoy: (hechas: Int, total: Int)? {
        let deHoy = store.open.filter { InicioRules.esDeHoy($0, ahora: NxClock.now) }
        let total = store.hechasHoy + deHoy.count
        // La ya entregada cuenta como hecha: solo falta que su jefe la revise (igual que Desempeño).
        let hechas = store.hechasHoy + deHoy.filter(InicioRules.yaEnviada).count
        return tieneActividades && !esDireccion && total > 0 ? (hechas, total) : nil
    }

    /// Las 3 vertientes. Solo salen a quien lleva Proyectos o Clientes.
    @ViewBuilder
    private var vertientes: some View {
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
    }

    private var hayQueDecidir: Bool {
        DecisionesRules.cuantas(decidir.grupos, sin: []) > 0 || decidir.sinLeer
    }

    /// Lo que decide y, pegado, lo que ya debe (la evidencia de su equipo, la unidad por recoger): antes eso salía hasta el final.
    private var loQueEspera: some View {
        VStack(alignment: .leading, spacing: 0) {
            teTocaDecidir
            if store.actual != nil || hayQueDecidir, store.data != nil {
                QueSigueSection(
                    onOpenActivity: { onOpenActivity($0, nil) },
                    onOpenActividades: onOpenActividades,
                    // Con el reloj andando solo queda lo que ya debe: al iniciar desaparecía el viático por comprobar.
                    hayAgenda: !store.siguientes.isEmpty || store.open.contains { $0.enCurso == true },
                    actualId: store.actual?.id,
                    modulos: extras,
                    onAbrirModulo: { modulo in
                        if let onOpenExtra { onOpenExtra(modulo) } else { extraAbierto = modulo }
                    },
                    soloLoSuyo: true,
                    // Sin nada que decidir encima no lleva separación propia.
                    onHay: hayQueDecidir ? nil : { _ in }
                )
            }
        }
    }

    private var teTocaDecidir: some View {
        TeTocaDecidirSeccion(
            modelo: decidir,
            abre: abreAlDecidir,
            onOpenActivity: { onOpenActivity($0, InicioRules.tabEvidencias) },
            onOpenAprobaciones: onOpenAprobaciones
        )
    }

    /// Cómo va hoy la asistencia del equipo: las cifras del módulo de Asistencia (con entrada, sin entrada, tarde) y, si faltan pocos,
    /// quiénes. Tocar una cifra abre la lista del equipo ya filtrada. Sin gente a cargo, o sin respuesta, no sale nada.
    @ViewBuilder
    private var asistenciaDeHoy: some View {
        let filas: [AttendanceDayRow] = attendance.rows.filter { !$0.isMe }
        let tarde: Int = filas.filter { ($0.member.minutosTarde ?? 0) > 0 }.count
        let cifras: [NxMetric] = AsistenciaEquipoListas.cifrasDeHoy(filas.map { $0.estado }, tarde: tarde)
        if !cifras.isEmpty {
            let sinEntrada: [String] = filas.filter { $0.estado == .ausente }.map { $0.member.displayName }
            let conEntrada: Int = filas.filter { $0.estado != .ausente && $0.estado != .justificada }.count
            VStack(alignment: .leading, spacing: 8) {
                NxSectionHeader(title: "Asistencia de hoy").padding(.horizontal, 4)
                ActividadesTiraDeCifras(
                    items: cifras,
                    seleccion: nil,
                    pie: AsistenciaEquipoListas.quienFalta(sinEntrada: sinEntrada, conEntrada: conEntrada)
                ) { clave in
                    abrirAsistenciaDelEquipo(clave)
                }
            }
        }
    }

    /// Abre Asistencia en «Equipo» con esa cifra ya elegida.
    private func abrirAsistenciaDelEquipo(_ clave: String) {
        AsistenciasPestanaPedida.shared.pedir(.equipo, filtro: clave)
        onOpenAsistencia()
    }

    /// «Tu día»: la meta y la jornada en la misma lista (maqueta v4).
    @ViewBuilder
    private var tuDia: some View {
        if muestraJornada && !sinEntrada {
            VStack(alignment: .leading, spacing: 8) {
                NxSectionHeader(title: "Tu día").padding(.horizontal, 4)
                tarjetaJornada
            }
        } else if let meta = metaDeHoy {
            VStack(alignment: .leading, spacing: 8) {
                NxSectionHeader(title: "Tu día").padding(.horizontal, 4)
                NxAgrupada { InicioMetaDeHoyFila(hechas: meta.hechas, total: meta.total) }
            }
        }
    }

    /// La jornada en una línea (técnico) o la tarjeta de siempre (dirección general): arriba si no hay entrada, y
    /// debajo del saludo si la hay.
    private var tarjetaJornada: some View {
        InicioJornadaCard(
            vm: attendance,
            festivo: festivoDeHoy == .labora ? store.festivos?.festivoHoy : nil,
            compacta: true,
            meta: metaDeHoy,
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
        // Asistencia es una pestaña de la barra, no un módulo que se abre encima.
        if acceso == .verAsistencia { onOpenAsistencia(); return }
        if acceso == .verIncidencias, let liga = DeepLinkParser.parseWebPath("/erp/hr/incidencias") {
            DeepLinkCoordinator.shared.ingest(destination: liga)
            return
        }
        HerramientasReglas.materialAlAbrir = acceso == .pedirMaterial
        HerramientasReglas.pedirAlAbrir = acceso == .pedirHerramienta
        NuevaCotizacionRules.nuevaAlAbrir = acceso == .cotizar
        FacturasReglas.nuevaAlAbrir = acceso == .facturar
        GasolinaRules.cargarAlAbrir = acceso == .cargarGasolina
        PrestamosReglas.pedirAlAbrir = acceso == .sacarVehiculo
        // El material se pide junto a la herramienta; en Almacén está la compra, que es otra cosa.
        let modulo = acceso == .pedirMaterial ? .herramientas : acceso.modulo
        if let onOpenExtra {
            onOpenExtra(modulo)
        } else {
            extraAbierto = modulo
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
            // Maqueta v4: primero lo de ahora; luego lo que decide, los accesos rápidos, su lugar, el mapa, su día y lo que sigue.
            if store.loading && store.data == nil {
                InicioTecnicoEsqueleto()
            } else if let error = store.error, store.open.isEmpty {
                InicioTecnicoError(mensaje: error) {
                    Task { await store.load(enabled: true) }
                }
                teTocaDecidir
                tuDia
            } else {
                ahora
                loQueEspera
                // A la vista sin bajar (Adam, 20-12-2026: «también debería tener accesos rápidos»).
                InicioAccesosRapidos(extras: extras, onAbrir: { abrirAcceso($0) })
                InicioTuLugar(modelo: miLugar, refreshToken: refreshToken, onAbrir: onOpenDesempeno)
                recorrido
                // Quien también checa lleva la asistencia de su gente junto al mapa de su equipo.
                if conAsistenciaDelEquipo, !equipoArriba { asistenciaDeHoy }
                mapaDelEquipo
                tuDia
                // Sin lugar todavía no hay nada que presumir: va después de «Tu día».
                InicioTuLugar(modelo: miLugar, refreshToken: refreshToken, onAbrir: onOpenDesempeno, sinLugar: true)
                let siguientes = store.siguientes
                if store.actual != nil, !siguientes.isEmpty {
                    InicioSiguientesLista(
                        items: siguientes,
                        onVerTodas: onOpenActividades,
                        onAbrir: { onOpenActivity($0.id, nil) }
                    )
                }
            }
            // Ola 6: lo que puede hacer si no trae nada corriendo, y su lista de pendientes.
            if store.data != nil, DemoMode.verQueSigue || QueSigueRules.mostrar(algoCorriendo: store.open.contains { $0.enCurso == true }) {
                QueSigueSection(
                    onOpenActivity: { onOpenActivity($0, nil) },
                    onOpenActividades: onOpenActividades,
                    hayAgenda: !store.siguientes.isEmpty,
                    actualId: store.actual?.id,
                    modulos: extras,
                    onAbrirModulo: { modulo in
                        if let onOpenExtra { onOpenExtra(modulo) } else { extraAbierto = modulo }
                    },
                    sinLoSuyo: true
                )
            }
        } else if !tieneAsistencia {
            // Sin Actividades ni Asistencia: Inicio no se queda en blanco.
            InicioTecnicoVacio(hechasHoy: 0, onVerTodas: nil)
            teTocaDecidir
            mapaDelEquipo
        } else {
            teTocaDecidir
            mapaDelEquipo
            tuDia
            InicioAccesosRapidos(extras: extras, onAbrir: { abrirAcceso($0) })
        }
    }

    /// La actividad de ahora o, sin nada pendiente, el vacío que lo dice.
    @ViewBuilder
    private var ahora: some View {
        if let actual = store.actual {
            InicioAhoraTarjeta(
                item: actual,
                cargado: store.cargadoEnReloj,
                ocupado: store.accionEnCurso == actual.id,
                error: store.accionError,
                // Una sola acción primaria llena: si falta registrar la entrada, esa manda.
                principalDeLaPantalla: !(muestraJornada && sinEntrada),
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
        } else if !decidir.leido && !decidir.sinLeer {
            // Todavía no se sabe si algo espera: no se afirma que no hay nada.
            NxEsqueletoAgrupada(filas: 1)
        } else if !hayQueDecidir {
            // Con algo por decidir no está «al día»: esa lista ocupa el lugar (decía «Todo al día» sobre 3 por aprobar).
            // Lo que ya debe (recoger la unidad, comprobar el viático) va primero: antes decía «Sin actividades» y eso quedaba abajo.
            VStack(spacing: 0) {
                QueSigueSection(
                    onOpenActivity: { onOpenActivity($0, nil) },
                    onOpenActividades: onOpenActividades,
                    modulos: extras,
                    onAbrirModulo: { modulo in
                        if let onOpenExtra { onOpenExtra(modulo) } else { extraAbierto = modulo }
                    },
                    soloLoSuyo: true,
                    onHay: { debeAlgo = $0 },
                    onEspera: { enEspera = $0 }
                )
                if !debeAlgo { InicioTecnicoVacio(hechasHoy: store.hechasHoy, onVerTodas: onOpenActividades) }
                // Lo que pidió y sigue sin autorizar va debajo de «Sin actividades», no en su lugar.
                if let enEspera {
                    EnEsperaFila(espera: enEspera, modulos: extras, onAbrirModulo: { modulo in
                        if let onOpenExtra { onOpenExtra(modulo) } else { extraAbierto = modulo }
                    })
                    .padding(.top, 12)
                }
            }
        }
    }

    /// «A dónde vas»: el lugar de la actividad de ahora y tu punto, con sus indicaciones.
    @ViewBuilder
    private var recorrido: some View {
        if let actual = store.actual, let destino = store.destinos[actual.id] {
            VStack(alignment: .leading, spacing: 8) {
                NxSectionHeader(title: "A dónde vas").padding(.horizontal, 4)
                InicioMapaAhora(destino: destino, lugar: InicioRules.lugar(actual))
            }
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
            onAbrir: onOpenActividades,
            onPersona: onOpenPersona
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
        // Sus propias actividades sí: si su puesto no las lleva, el 403 las deja fuera.
        // La primera vez todo va a la par y se enseña junto.
        let jornada = attendance
        let miJornada: Task<Void, Never>? = tieneAsistencia ? Task { await jornada.loadMine() } : nil
        // «Asistencia de hoy»: las entradas del equipo, a la par de lo demás.
        let equipoDeHoy: Task<Void, Never>? = conAsistenciaDelEquipo ? Task { await jornada.loadTeamDeHoy() } : nil
        if !listo, !esDireccion {
            let tope = Task {
                try? await Task.sleep(nanoseconds: 2_500_000_000)
                if !Task.isCancelled { listo = true }
            }
            let modeloLugar = miLugar
            let lugar = Task { await modeloLugar.precargar() }
            let pendiente = Task { await QueSigueSection.precargar() }
            await store.load(enabled: tieneActividades)
            await miJornada?.value
            await equipoDeHoy?.value
            await porDecidir.value
            await lugar.value
            await pendiente.value
            tope.cancel()
            listo = true
        } else {
            await store.load(enabled: tieneActividades)
        }
        if tieneAsistencia {
            await miJornada?.value
            await ShiftGpsTracker.shared.resumeIfNeeded()
        }
        await festivos.value
        await porDecidir.value
        await equipoDeHoy?.value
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
            .nxBrandNavBar(title: "Notas e historial")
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
    var soloSaludo: Bool = false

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
            onAbrirPerfil: onAbrirPerfil,
            soloSaludo: soloSaludo
        )
    }
}

/// La jornada de hoy. Técnico (`compacta`): UNA línea bajo el saludo («En jornada · entrada 08:52 · GPS activo»,
/// lo trabajado a la derecha) con «Comida» y «Terminar jornada» como texto; sin entrada sigue siendo la tarjeta
/// con su botón «Registrar entrada». Dirección general: la tarjeta blanca de siempre (Android `JornadaHero` +
/// `JornadaTarjeta`): el estado y su único botón, y la fila de comida mientras la jornada está abierta. La checada
/// es la misma de Asistencias (foto + GPS + aviso de rechazo) a través de `AttendanceVM`.
private struct InicioJornadaCard: View {
    @ObservedObject var vm: AttendanceVM
    @ObservedObject private var tracker = ShiftGpsTracker.shared
    @Environment(\.openURL) private var openURL
    /// Festivo que le toca laborar (Android `JornadaHero(festivo=…)`): su horario arriba y, sin
    /// entrada, su botón «Checar entrada» sustituye a esta tarjeta hasta que la hay.
    var festivo: Festivo? = nil
    /// La jornada abierta o cerrada va en una línea (técnico v2); `false` = la tarjeta de siempre.
    var compacta: Bool = false
    /// La meta del día, en la misma lista que la jornada.
    var meta: (hechas: Int, total: Int)? = nil
    let onMark: (String) -> Void
    /// «Terminar jornada»: abre la hoja que dice qué se detiene.
    let onTerminar: () -> Void
    /// «Deshacer · quedan N min», dentro de los 10 minutos.
    let onDeshacer: () -> Void
    let onComida: () -> Void
    let onVerJornada: () -> Void

    /// El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
    private var puedeEntrar: Bool { !vm.hasEntryToday && !vm.isOpen && !vm.entradaEnCola }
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
                    loading: vm.checkInLoading,
                    yaEntro: jornada != .sinEntrada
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
                        .font(NxFont.fijo(size: 13))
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
        let entrada = ActividadesTexto.hora(inicioIso)
        let derecha: String? = olvidada ? nil : InicioRules.tiempoJornada(trabajado)
        let textos = InicioTecnicoV2Rules.filaJornada(
            abierta: abierta,
            entrada: entrada,
            salida: ActividadesTexto.hora(salidaIso),
            gpsActivo: tracker.isTracking
        )
        let olvido = olvidada ? AttendanceClock.parse(inicioIso).map { NxFormat.jornadaAbierta(desde: $0, ahora: NxClock.resolve(now)) } : nil
        // Minutos que le quedan para deshacer su salida; nil si ya no se puede.
        let minutosDeshacer = abierta ? nil : TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahora: now)
        return NxAgrupada {
            if let meta {
                InicioMetaDeHoyFila(hechas: meta.hechas, total: meta.total)
                NxAgrupadaDivisor()
            }
            VStack(alignment: .leading, spacing: 0) {
                InicioJornadaLinea(
                    titulo: textos.titulo,
                    detalle: olvido ?? textos.detalle,
                    trabajado: derecha,
                    tono: olvidada || (abierta && !tracker.isTracking) ? .warning : (abierta ? .success : .neutral)
                )
                // Sin recorrido la jornada no cuenta bien: se arregla aquí, sin buscarlo en Asistencia.
                if abierta, !olvidada, !tracker.isTracking {
                    botonTexto("Activar ubicación", systemImage: "location", cargando: false) {
                        Task { @MainActor in
                            if await !vm.activarGpsManual(), let ajustes = URL(string: UIApplication.openSettingsURLString) { openURL(ajustes) }
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.bottom, 8)
                    .accessibilityIdentifier("inicio-activar-ubicacion")
                }
                accionesDeLinea(abierta: abierta, minutosDeshacer: minutosDeshacer)
                    .padding(.horizontal, 14)
                    .padding(.bottom, 12)
            }
        }
    }

    @ViewBuilder
    private func accionesDeLinea(abierta: Bool, minutosDeshacer: Int?) -> some View {
        if abierta {
            // Con letra grande los dos botones se apilan.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .center, spacing: 8) {
                    botonComida
                    botonTerminar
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
        botonTexto("Comida", systemImage: "fork.knife", cargando: false, tinta: NxColors.fg, accion: onComida)
    }

    private var botonTerminar: some View {
        botonTexto(ChecadaEnCola.letrero("salida", registrando: false, enCola: vm.salidaEnCola), systemImage: nil, cargando: vm.checkInLoading, tinta: NxColors.dangerText, accion: onTerminar)
            .disabled(vm.salidaEnCola)
    }

    /// Acción compacta de la jornada («Comida», «Terminar jornada», «Ver jornada»): el nivel 2 compacto del sistema de
    /// botones (`NxPillButtonStyle`: 44 pt, radio único `NxRadius.boton`, fondo neutro con un filo fino, igual que Android). Antes
    /// era una cápsula a la medida de 34 pt que no se parecía a ningún otro botón (Ola 2, 19-12).
    private func botonTexto(_ titulo: String, systemImage: String?, cargando: Bool, tinta: Color = NxColors.brandText, accion: @escaping () -> Void) -> some View {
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
        .buttonStyle(NxPillButtonStyle(fill: NxColors.sunken, foreground: tinta, border: NxColors.border, fullWidth: true))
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
                        .font(NxFont.fijo(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    Text(detalle)
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                        // «Terminar jornada» es ancho: el detalle tiene menos lugar en la jornada abierta.
                        .lineLimit(jornada == .enJornada ? 3 : 2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                switch jornada {
                case .sinEntrada:
                    // El botón va abajo, a todo el ancho (ver `sinEntrada`).
                    EmptyView()
                case .enJornada:
                    InicioJornadaBoton(
                        title: ChecadaEnCola.letrero("salida", registrando: vm.checkInLoading, enCola: vm.salidaEnCola),
                        systemImage: nil,
                        primario: false,
                        loading: vm.checkInLoading,
                        action: onTerminar
                    )
                    .disabled(vm.salidaEnCola)
                case .completada:
                    InicioJornadaBoton(title: "Ver", systemImage: "clock", primario: false, action: onVerJornada)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            if sinEntrada {
                // Misma tarjeta de entrada que Asistencia: una sola acción primaria, a todo el ancho.
                NxBotonMarca(
                    ChecadaEnCola.letrero("entrada", registrando: vm.checkInLoading, enCola: vm.entradaEnCola),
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
                            .font(NxFont.fijo(size: 15))
                            .foregroundStyle(NxColors.fg2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text("Deshacer · quedan \(minutosDeshacer) min")
                            .font(NxFont.fijo(size: 15, weight: .semibold))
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
                            .font(NxFont.fijo(size: 15, weight: .semibold))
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
/// verde lleno, «Terminar jornada» (sin icono) y «Ver» de contorno.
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
                    .font(NxFont.fijo(size: 15, weight: .semibold))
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
                Image(systemName: tono == .warning ? "pause" : tono == .info ? "calendar" : "exclamationmark.triangle")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(tono.tinta)
                    .frame(width: 36, height: 36)
                    .background(NxColors.card.opacity(0.7), in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(aviso.titulo)
                        .font(NxFont.fijo(size: 15, weight: .bold))
                        .foregroundStyle(tono.texto)
                        .lineLimit(2)
                    Text(aviso.detalle)
                        .font(NxFont.fijo(size: 13))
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
