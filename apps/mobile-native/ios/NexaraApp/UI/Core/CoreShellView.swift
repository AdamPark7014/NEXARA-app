import SwiftUI
import UIKit

/// Lo que se abre encima del shell desde un enlace, un push o la campana.
private enum CoreShellOverlay: Identifiable {
    case notifications
    case activity(id: Int, tab: String?)
    case person(userId: Int)
    case comidas
    /// Un módulo del hub directo (deep link o push).
    case extra(CoreExtraModule)
    /// Un viático concreto: el aviso trae su id y hay que abrir ÉSE, no la lista.
    case viatico(id: Int)
    case proyecto(id: Int)
    /// Una cotización o una reunión: su aviso abre ÉSA, no la lista donde habría que buscarla.
    case cotizacion(id: Int)
    case reunion(id: Int)
    /// Una factura (`/erp/invoicing/:id`): la liga del chat abre ÉSA.
    case factura(id: Int)
    /// Clientes dejó de ser pestaña (v2): `/erp/clientes/:id` y `?sector=` se abren encima.
    case clientes(id: Int?, sector: String?)
    /// Mi perfil dejó de ser pestaña (v2): su enlace se abre encima.
    case perfil
    /// Un recibo de nómina (`/erp/recibos-nomina/:id`): el aviso y la liga del chat traen su id y abren ÉSE.
    case reciboNomina(id: Int)
    /// «Mis recibos de nómina» (`/erp/recibos-nomina` sin id).
    case recibosNomina
    /// Vacaciones y permisos (`/erp/ausencias`).
    case ausencias
    /// `todas`: las que se deciden en Usuarios (`/erp/hr/incidencias`); si no, «Mis incidencias». Con id se abre ésa encima.
    case incidencias(todas: Bool, id: Int?)

    var id: String {
        switch self {
        case .notifications: return "notifications"
        case .activity(let id, let tab): return "activity-\(id)-\(tab ?? "")"
        case .person(let userId): return "person-\(userId)"
        case .comidas: return "comidas"
        case .extra(let module): return "extra-\(module.rawValue)"
        case .viatico(let id): return "viatico-\(id)"
        case .proyecto(let id): return "proyecto-\(id)"
        case .cotizacion(let id): return "cotizacion-\(id)"
        case .reunion(let id): return "reunion-\(id)"
        case .factura(let id): return "factura-\(id)"
        case .clientes(let id, let sector): return "clientes-\(id ?? 0)-\(sector ?? "")"
        case .perfil: return "perfil"
        case .reciboNomina(let id): return "recibo-nomina-\(id)"
        case .recibosNomina: return "recibos-nomina"
        case .ausencias: return "ausencias"
        case .incidencias(let todas, let id): return "incidencias-\(todas)-\(id ?? 0)"
        }
    }
}

/// Las 5 pestañas del rediseño v2, en este orden: Inicio · Actividades · Chat ·
/// Asistencia · Módulos (la lanzadera; `mas` es su clave de siempre). Inicio y Más las tiene todo el personal; las otras tres
/// solo si el rol abre ese módulo (`CoreNavigation`). Clientes y Mi perfil
/// viven en «Más» (sus enlaces no cambian).
private enum CoreShellTab: String, Hashable, CaseIterable {
    case inicio, actividades, chat, asistencias, mas

    /// Texto de la barra inferior.
    var title: String {
        switch self {
        case .inicio: return "Inicio"
        case .actividades: return "Actividades"
        case .chat: return "Chat"
        case .asistencias: return "Asistencia"
        case .mas: return "Módulos"
        }
    }

    /// Título de la barra superior (Android `currentTitle` de `ConsoleNavHost`).
    var barTitle: String {
        switch self {
        case .inicio: return "Inicio"
        case .actividades: return "Actividades"
        case .chat: return "Chat"
        case .asistencias: return "Asistencia"
        case .mas: return "Módulos"
        }
    }

    /// Icono de contorno (inactiva): Android `Icons.Outlined.*`.
    var systemImage: String {
        switch self {
        // Adam 21-12: más claros y con relleno al elegirse (los de antes se leían como casillas y globos sueltos).
        case .inicio: return "house"
        case .actividades: return "list.bullet.clipboard"
        case .chat: return "bubble.left.and.bubble.right"
        case .asistencias: return "clock"
        case .mas: return "square.grid.2x2"
        }
    }

    /// Icono relleno (activa): Android `Icons.Filled.*`.
    var selectedSystemImage: String { systemImage + ".fill" }

    /// Dibujo de color de la barra de abajo (`NxIconoColor`, 21-12): el mismo estilo que los módulos.
    var dibujo: String {
        switch self {
        case .inicio: return "tab-inicio"
        case .actividades: return "tab-actividades"
        case .chat: return "tab-chat"
        case .asistencias: return "tab-asistencia"
        case .mas: return "tab-modulos"
        }
    }

    /// Módulo de Core que la pestaña necesita; `nil` = la tiene todo el personal.
    var module: CoreModule? {
        switch self {
        case .actividades: return .actividades
        case .chat: return .chat
        case .asistencias: return .asistencias
        case .inicio, .mas: return nil
        }
    }
}

/// Shell de NEXARA Core (rediseño v2): título grande nativo en cada pestaña raíz y
/// barra inferior flotante de 5 destinos con insignias (`NxBarraFlotante`, maqueta v4). Después del login el personal
/// cae en Inicio. Menú = módulos de Core de `GET me/navigation` filtrados por rol (ver
/// `CoreNavigation`).
///
/// Es un `TabView` de verdad (Ola 1 del rediseño, 19-12-2026; antes escondía la barra del
/// sistema y dibujaba una propia): cada pestaña conserva su `NavigationStack` y su ciclo
/// `onAppear`/`onDisappear`. Lo que flota sobre la barra (aviso de demostración,
/// mini-reproductor) va como `safeAreaInset` de la pestaña: ocupa su propio lugar y nunca tapa
/// una fila. Las pantallas de detalle y los formularios esconden la barra inferior y eso que
/// flota (`nxBrandNavBar` / `nxOcultaBarraInferior`).
struct CoreShellView: View {
    @EnvironmentObject var session: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    /// iPad y pantallas anchas (16-12-2026): barra inferior o riel según el ancho (`NxAcomodo`).
    @State private var acomodo: NxAcomodo = .barraInferior
    /// Inicio en dos columnas (acostada o 840 pt de contenido), como Android.
    @State private var dosColumnas = false
    /// iPad acostado: el ancho que se reparten la lista y su detalle (`NxPaneles`); nil donde no caben los dos.
    @State private var anchoDePaneles: CGFloat?
    /// Lo que mide el área de contenido, para que la luz del fondo siga de largo detrás de la columna centrada.
    @State private var anchoDeContenido: CGFloat?
    @State private var marcoDelFondo: NxMarcoDelFondo?
    @ObservedObject private var deepLink = DeepLinkCoordinator.shared
    @StateObject private var inicio = InicioStore()
    @StateObject private var chrome = NxShellChrome()
    @State private var selected: CoreShellTab = .inicio
    @State private var overlay: CoreShellOverlay?
    @State private var chatChannelId: Int64?
    @State private var chatMessageId: Int64?
    /// Texto que se deja escrito al abrir la conversación («Pedir más información»); `ChatView` lo usa una vez.
    @State private var chatBorrador: String?
    @State private var chatNonce = 0
    /// El chat privado con Nexi está encendido: en iPad la barra lleva su orbe.
    @State private var asistentePrivado = false
    /// El orbe abre Chat directo en Nexi; `ChatView` lo usa una vez.
    @State private var chatAbreNexi = false
    /// Mensajes de chat sin leer (suma de `unreadCount` de los canales), para la insignia.
    @State private var chatUnread = 0
    /// Con el teclado arriba lo que flota sobre la barra (mini-reproductor, aviso) se esconde: no sube pegado al teclado.
    @State private var tecladoVisible = false
    /// 409 JORNADA_NO_ABIERTA: barrera para ir a checar entrada.
    @State private var barreraJornada = false

    private var modules: [CoreModule] { CoreNavigation.modules(for: session.currentUser) }
    /// Módulos del hub «Más» (ver `CoreNavigation.extraModules`).
    private var extraModules: [CoreExtraModule] { CoreNavigation.extraModules(for: session.currentUser) }
    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }

    private var tabs: [CoreShellTab] {
        CoreShellTab.allCases.filter { tab in tab.module.map { modules.contains($0) } ?? true }
    }

    /// Android `conBarraInferior`: fuera en el detalle de actividad, en formularios (y con teclado). Rige lo que flota
    /// sobre la barra; la barra nativa se esconde sola con `.toolbar(.hidden, for: .tabBar)` en cada pantalla apilada.
    private var muestraFlotantes: Bool {
        !chrome.barraInferiorOculta && !tecladoVisible
    }

    /// La barra inferior flotante del teléfono: fuera en detalles y formularios, y en pantallas anchas.
    private var conBarraFlotante: Bool { !conMenuLateral && !chrome.barraInferiorOculta }

    /// La campana de la barra superior (en cualquier pantalla del shell) abre la bandeja.
    private var abrirNotificaciones: () -> Void {
        { present(.notifications) }
    }

    /// Pantalla ancha: menú a la izquierda y contenido centrado con tope, como la web de escritorio.
    private var conMenuLateral: Bool { acomodo != .barraInferior }

    /// Desde 740 × 500 pt: barra superior como la web e Inicio de cuadros, sin riel ni barra inferior.
    private var esEscritorio: Bool { acomodo == .escritorio }

    /// El Inicio de cuadros y los módulos con su detalle al lado llegan a las orillas, como la web.
    private var sinTopeDeAncho: Bool {
        !conMenuLateral || !chrome.conAnchoCompleto.isEmpty || panelDerecho != nil
    }

    /// El detalle de la lista a la vista, si caben los dos.
    private var panelDerecho: NxPanelDerecho? { anchoDePaneles == nil ? nil : chrome.panel }

    /// El ancho de la pestaña: el de la lista con su detalle al lado, o el tope de la web.
    private var anchoDePestana: CGFloat {
        if panelDerecho != nil, let anchoDePaneles { return NxPaneles.anchoLista(anchoDePaneles) }
        return sinTopeDeAncho ? .infinity : NxColumna.anchoContenido
    }

    /// Una cubierta tapa también el riel: su luz se mide con la pantalla entera.
    private var anchoDeCubierta: CGFloat? {
        guard conMenuLateral, let anchoDeContenido else { return nil }
        return anchoDeContenido + (acomodo == .riel ? NxBarraLateral.anchoRiel : 0)
    }

    /// Los destinos, iguales en la barra inferior y en el riel.
    private var destinos: [NxBottomBarItem] {
        tabs.map { tab in
            NxBottomBarItem(
                id: tab.rawValue,
                title: tab.title,
                systemImage: tab.systemImage,
                selectedSystemImage: tab.selectedSystemImage,
                badge: badgeCount(tab),
                badgeNoun: tab == .chat ? "sin leer" : (badgeCount(tab) == 1 ? "pendiente" : "pendientes"),
                badgeNeutra: tab == .actividades,
                dibujo: tab.dibujo
            )
        }
    }

    var body: some View {
        HStack(spacing: 0) {
            if acomodo == .riel {
                NxBarraLateral(
                    items: destinos,
                    selectedId: selected.rawValue,
                    onSelect: { id in
                        if let tab = CoreShellTab(rawValue: id) { selected = tab }
                    }
                )
            }
            VStack(spacing: 0) {
                if esEscritorio {
                    NxBarraSuperiorEscritorio(
                        // Una pantalla apilada ya trae su propia flecha: aquí no se repite (el logo sigue llevando a Inicio).
                        enInicio: selected == .inicio || chrome.traeSuFlecha,
                        chatSinLeer: chatUnread,
                        conChat: tabs.contains(.chat),
                        conAsistente: asistentePrivado,
                        onInicio: { selected = .inicio },
                        onBuscar: selected == .mas && !chrome.traeSuFlecha ? nil : { if tabs.contains(.mas) { selected = .mas } },
                        onChat: abrirChatDeLaBarra,
                        onCampana: { present(.notifications) },
                        onPerfil: { present(.perfil) }
                    )
                }
                HStack(spacing: 0) {
                TabView(selection: $selected) {
                    ForEach(tabs, id: \.self) { tab in
                        tabRoot(tab)
                            .safeAreaInset(edge: .bottom, spacing: 0) { flotantes(tab) }
                            // Con riel o escritorio los destinos ya están a un lado o arriba: sin barra inferior. Ronda 3
                            // (19-12-2026): también se esconde por ESTADO cuando una pantalla apilada la pide (`chrome`).
                            // Las capturas de CI mostraban la barra nativa bajo el detalle de actividad, el chat y la ficha
                            // de cotización: el `.toolbar(.hidden, for: .tabBar)` de la pantalla de adentro no ganaba al
                            // `.automatic` de aquí afuera. Ahora los dos dicen lo mismo y no hay a quién ganarle.
                            .toolbar(conMenuLateral || chrome.barraInferiorOculta ? Visibility.hidden : Visibility.automatic, for: .tabBar)
                            // La nativa solo aparta el lugar; la que se ve y se toca es `NxBarraFlotante` (maqueta v4, 24-12).
                            .background(NxBarraNativaInvisible(apartaLugar: conBarraFlotante))
                            .tabItem { Text(tab.title) }
                            .tag(tab)
                    }
                }
                .environment(\.nxDosColumnas, dosColumnas)
                .environment(\.nxAnchoDePaneles, anchoDePaneles)
                .environment(\.nxAnchoDelFondo, sinTopeDeAncho ? nil : anchoDeContenido)
                .overlay(alignment: .bottom) {
                    if conBarraFlotante && !tecladoVisible {
                        GeometryReader { geo in
                            NxBarraFlotante(
                                items: destinos,
                                selectedId: selected.rawValue,
                                areaSegura: geo.safeAreaInsets.bottom,
                                onSelect: { id in
                                    if let tab = CoreShellTab(rawValue: id) { selected = tab }
                                }
                            )
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                            .ignoresSafeArea(.container, edges: .bottom)
                        }
                        .transition(.opacity)
                    }
                }
                // En pantalla ancha el contenido no pasa de la columna de la web (tope como Android, 1000).
                .frame(maxWidth: anchoDePestana)
                .frame(maxWidth: panelDerecho == nil ? .infinity : anchoDePestana)
                .background { if !sinTopeDeAncho { NxFondoProfundo().ignoresSafeArea(edges: .bottom) } }
                // Lista con su detalle al lado: cada panel lleva su pila y su barra, como en Android.
                if let panelDerecho, let anchoDePaneles {
                    NxPanelDerechoView(panel: panelDerecho, ancho: anchoDePaneles - anchoDePestana)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                }
                .environment(\.nxMarcoDelFondo, esEscritorio ? marcoDelFondo : nil)
                .background {
                    GeometryReader { geo in
                        let marco = geo.frame(in: .global)
                        let nuevo = NxMarcoDelFondo(arriba: marco.minY, alto: marco.height)
                        Color.clear
                            .onAppear { marcoDelFondo = nuevo }
                            .onChange(of: nuevo) { _, m in marcoDelFondo = m }
                    }
                    .ignoresSafeArea(edges: .bottom)
                }
            }
        }
        .background(NxColors.surface.ignoresSafeArea())
        // El ancho decide el acomodo; al girar o al partir la pantalla del iPad se recalcula.
        .background {
            GeometryReader { geo in
                Color.clear
                    .onAppear { medir(geo.size) }
                    .onChange(of: geo.size) { _, nuevo in medir(nuevo) }
            }
            // El teclado no es otra pantalla: sin esto, al escribir en el iPad la barra de arriba se volvía un menú lateral.
            .ignoresSafeArea(.keyboard)
        }
        // La ficha de cualquier persona al tocar su foto o su nombre (27-12-2026).
        .nxConFichaDePersona()
        .environment(\.nxActividadEnCurso, inicio.enCurso != nil)
        .environment(\.nxDestinosDePersona, destinosDePersona)
        .environment(\.nxOpenNotifications, abrirNotificaciones)
        .environment(\.nxOpenPerfil, esEscritorio ? nil : { present(.perfil) })
        .environment(\.nxShellChrome, chrome)
        .fullScreenCover(item: $overlay) { item in
            overlayScreen(item)
                .nxConFichaDePersona()
                .environment(\.nxDestinosDePersona, destinosDePersona)
                // En pantalla ancha la cubierta (detalle de actividad, avisos…) también va con tope, centrada.
                .frame(maxWidth: conMenuLateral ? NxColumna.anchoContenido : .infinity)
                .environment(\.nxAnchoDelFondo, anchoDeCubierta)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(NxFondoProfundo().ignoresSafeArea())
                .environment(\.nxOpenNotifications, abrirNotificaciones)
                .environment(\.nxShellChrome, chrome)
        }
        .task { await JornadaCandado.sincronizarAlAbrir(client: ApiClient.shared) }
        .task { await refreshNavigationIfNeeded() }
        .task { await pollUnread() }
        .onAppear {
            JornadaCandado.onBlocked = { barreraJornada = true }
            syncSelection()
            applyDeepLink()
            actualizarBarraDeEstado()
        }
        .onDisappear { JornadaCandado.onBlocked = nil }
        .alert("Registra tu entrada para empezar", isPresented: $barreraJornada) {
            if modules.contains(.asistencias) {
                Button("Ir a checar entrada") {
                    barreraJornada = false
                    selected = .asistencias
                }
            }
            Button("Seguir consultando", role: .cancel) { barreraJornada = false }
        } message: {
            Text(JornadaCandado.mensaje + ". Puedes consultar, pero no operar hasta checar.")
        }
        .onChange(of: selected) { _, _ in actualizarBarraDeEstado() }
        .onChange(of: overlay?.id) { _, _ in actualizarBarraDeEstado() }
        .onChange(of: modules) { _, _ in syncSelection() }
        // De vuelta en primer plano: el menú se relee (como mucho cada 5 min).
        .onChange(of: scenePhase) { _, fase in
            guard fase == .active else { return }
            Task { await refreshNavigationIfNeeded() }
        }
        .onChange(of: deepLink.pending) { _, _ in applyDeepLink() }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in
            tecladoVisible = true
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
            tecladoVisible = false
        }
    }

    /// Lo que va pegado sobre la barra inferior de UNA pestaña, dentro de su área segura (`safeAreaInset`): ocupa su lugar y
    /// el contenido se detiene encima, así que nunca tapa la última fila (antes la cápsula «Demostración» se montaba sobre
    /// ella). Nada en detalles, formularios ni con el teclado arriba.
    @ViewBuilder
    private func flotantes(_ tab: CoreShellTab) -> some View {
        if muestraFlotantes {
            VStack(spacing: 0) {
                // Revisión a ojo 06-12: el aviso de demostración solo va en Inicio (donde no hay mini-reproductor); en las
                // demás pestañas se sale del demo con «Cerrar sesión» del perfil.
                // En el iPhone y el iPad con riel lo pone `InicioView` dentro de su propio scroll (un inset fuera del
                // `NavigationStack` no llega al contenido); aquí solo el Inicio de escritorio, que no tiene scroll propio.
                if tab == .inicio && esEscritorio && DemoMode.isActive && !DemoMode.sinBanner {
                    DemoBanner()
                        .padding(.bottom, NxSpacing.xs)
                }
                // El mini-reproductor (la actividad en curso sobre la barra, solo en Módulos) ya no vive aquí: va como inset
                // DENTRO de `ModulosView` (ver `tabRoot(.mas)`), porque un inset fuera del `NavigationStack` no llega al scroll.
            }
        }
    }

    /// Todo Core es claro arriba: Inicio pinta su cabecera sobre el fondo y las demás
    /// pantallas llevan la barra superior clara (canvas del 28-10), así que la hora y la
    /// batería van siempre en oscuro. Se reafirma al cambiar de pestaña o de cubierta por si
    /// algo de fuera (el portal, una hoja del sistema) la dejó en blanco. Ver `NxStatusBar`.
    private func actualizarBarraDeEstado() {
        NxStatusBar.textoBlanco(false)
    }

    /// Acomodo y columnas de Inicio según el tamaño de la pantalla (se llama al aparecer y al girar).
    private func medir(_ tamano: CGSize) {
        let nuevo = NxAcomodo.para(ancho: tamano.width, alto: tamano.height)
        acomodo = nuevo
        let lado: CGFloat = nuevo == .riel ? NxBarraLateral.anchoRiel : 0
        anchoDePaneles = NxPaneles.dos(ancho: tamano.width - lado, alto: tamano.height) ? tamano.width - lado : nil
        anchoDeContenido = tamano.width - lado
        let contenido = min(NxColumna.anchoContenido, tamano.width - lado)
        dosColumnas = nuevo != .barraInferior
            && NxColumna.dosColumnas(anchoContenido: contenido, ancho: tamano.width, alto: tamano.height)
    }

    private func badgeCount(_ tab: CoreShellTab) -> Int {
        switch tab {
        case .actividades: return inicio.pendientes
        case .chat: return chatUnread
        default: return 0
        }
    }

    // MARK: Pestañas

    /// El Inicio de siempre («Mi día»): en el iPhone es la pestaña; en escritorio, el mosaico «Resumen».
    /// `enPanel`: junto a los módulos en el iPad acostado, donde el saludo ya está al lado.
    private func inicioDeSiempre(enPanel: Bool = false) -> some View {
        InicioView(
            store: inicio,
            tieneActividades: modules.contains(.actividades),
            tieneAsistencia: modules.contains(.asistencias),
            onOpenNotifications: { present(.notifications) },
            onOpenActivity: { id, detailTab in present(.activity(id: id, tab: detailTab)) },
            onOpenActividades: { if modules.contains(.actividades) { selected = .actividades } },
            onOpenAsistencia: { if modules.contains(.asistencias) { selected = .asistencias } },
            onOpenComidas: { present(.comidas) },
            onOpenAprobaciones: abrirExtra(.aprobaciones),
            onOpenPagos: abrirExtra(.pagosEmpleados),
            onOpenDesempeno: abrirExtra(.kpisEquipo),
            onOpenPersona: { present(.person(userId: $0)) },
            onOpenExtra: { modulo in abrirExtra(modulo)?() },
            tieneClientes: modules.contains(.clientes),
            conVertientes: !esEscritorio,
            soloSaludo: esEscritorio,
            sinCabecera: enPanel,
            onOpenChat: { userId in abrirChatDirecto(userId: userId) },
            conAvisoDemo: !esEscritorio
        )
    }

    @ViewBuilder
    private func tabRoot(_ tab: CoreShellTab) -> some View {
        switch tab {
        case .inicio:
            if esEscritorio {
                // iPad y pantalla grande: cuadros grandes y módulos; «Resumen» abre el Inicio de siempre.
                InicioEscritorioView(
                    extras: extraModules,
                    showClientes: modules.contains(.clientes),
                    tieneActividades: modules.contains(.actividades),
                    tieneAsistencia: modules.contains(.asistencias),
                    onActividades: { if modules.contains(.actividades) { selected = .actividades } },
                    onAsistencia: { if modules.contains(.asistencias) { selected = .asistencias } },
                    onOpenActivity: { id in present(.activity(id: id, tab: InicioRules.tabEvidencias)) },
                    onOpenAprobaciones: abrirExtra(.aprobaciones),
                    onOpenTrabajo: { id in present(.activity(id: id, tab: nil)) },
                    resumen: { enPanel in inicioDeSiempre(enPanel: enPanel) }
                )
            } else {
                // Inicio pinta su propia cabecera («Mi día», fecha y campana): sin barra superior.
                NavigationStack { inicioDeSiempre() }
            }
        case .chat:
            // `ChatView` trae su propio NavigationStack y pone su barra superior dentro.
            ChatView(
                initialChannelId: chatChannelId,
                initialMessageId: chatMessageId,
                initialDraft: chatBorrador,
                onInitialDraftUsed: { chatBorrador = nil },
                abrirAsistente: chatAbreNexi,
                onAsistenteAbierto: { chatAbreNexi = false }
            )
            .id(chatNonce)
        case .actividades:
            NavigationStack {
                // La cabecera la pone ella misma: lleva «Asignar con IA» junto a la campana.
                ActividadesHomeView()
            }
        case .asistencias:
            NavigationStack {
                AttendanceView(onTerminarActividad: { id in
                    EvidenciaApertura.pedirCamara(id)
                    present(.activity(id: id, tab: InicioRules.tabEvidencias))
                })
                .nxRaizGrande(CoreShellTab.asistencias.barTitle, conPerfil: false) { EmptyView() }
            }
        case .mas:
            // La lanzadera «Módulos» pone su propia cabecera de pestaña (`NxPantallaGrande`).
            NavigationStack {
                ModulosView(
                    modules: extraModules,
                    showClientes: modules.contains(.clientes),
                    tieneActividades: modules.contains(.actividades),
                    onAbrirActividades: { if modules.contains(.actividades) { selected = .actividades } }
                )
                // Mini-reproductor (v2): la actividad en curso sobre la barra, solo en Módulos (capataz 13-12). En Inicio y
                // Actividades la tarjeta ya está a la vista; en Asistencia y Chat ocupaba ~14 % de la pantalla sin aportar.
                // Va aquí, dentro de la pila, para que el inset sí llegue al scroll y no tape la última fila (Ola 2, 19-12).
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if muestraFlotantes {
                        MiniReproductorHost(
                            store: inicio,
                            esInicio: false,
                            onAbrir: { id in present(.activity(id: id, tab: nil)) }
                        )
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func overlayScreen(_ item: CoreShellOverlay) -> some View {
        switch item {
        case .notifications:
            NavigationStack {
                NotificationsCenterView(onBack: { overlay = nil })
                    // En la bandeja no hace falta la campana: abrirla ya da todo por visto.
                    .nxBrandNavBar(title: "Notificaciones", showsBell: false)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .activity(let id, let tab):
            NavigationStack {
                ActivityCoreDetailView(activityId: id, initialTab: tab)
                    .nxBrandNavBar()
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .person(let userId):
            NavigationStack {
                TeamMemberDetailView(userId: userId, nombre: "", isSelf: userId == myId)
                    .nxBrandNavBar()
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .comidas:
            NavigationStack {
                ComidasView()
                    .nxBrandNavBar(title: "Comidas")
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .extra(let module):
            NavigationStack {
                // Mismo destino que en el hub: un enlace o un push a Vehículos,
                // Almacén o Proyectos abre su pantalla.
                CoreExtraDestination(module: module)
                    .nxBrandNavBar(title: module.title, modulo: module.rawValue)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .proyecto(let id):
            NavigationStack {
                ProyectoDetalleView(proyectoId: id)
                    .nxBrandNavBar(title: "Proyecto")
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .cotizacion(let id):
            NavigationStack {
                CotizacionDetalleView(cotizacionId: id)
                    .nxBrandNavBar(title: "Cotización")
                    .toolbar { closeItem }
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .reunion(let id):
            NavigationStack {
                ReunionDetalleView(reunionId: id, empezarAGrabar: false)
                    .nxBrandNavBar(title: "Reunión")
                    .toolbar { closeItem }
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .factura(let id):
            NavigationStack {
                FacturasView(abrirId: id)
                    .nxBrandNavBar(title: CoreExtraModule.facturas.title, modulo: CoreExtraModule.facturas.rawValue)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .viatico(let id):
            NavigationStack {
                ViaticosView(abrirId: id)
                    .nxBrandNavBar(title: CoreExtraModule.viaticos.title, modulo: CoreExtraModule.viaticos.rawValue)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
        case .clientes(let id, let sector):
            NavigationStack {
                ClientesHomeView(initialClientId: id, initialSectorSlug: sector)
                    .nxBrandNavBar(title: CoreModule.clientes.title)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        case .perfil:
            NavigationStack {
                MyProfileView()
                    .nxBrandNavBar(title: CoreModule.perfil.title)
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        case .reciboNomina(let id):
            NavigationStack {
                ReciboNominaDetalleView(reciboId: id)
                    .nxBrandNavBar(title: "Recibo de nómina")
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        case .ausencias:
            NavigationStack {
                AusenciasView()
                    .nxBrandNavBar(title: "Vacaciones y permisos")
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        case .incidencias(let todas, let id):
            NavigationStack {
                Group {
                    if todas, let user = session.currentUser, CoreNavigation.extraModules(for: user).contains(.usuarios) {
                        IncidenciasPorDecidirView(
                            puedeAplicar: CoreOrg.esDireccion(email: user.email, roleKey: user.roleKey) || user.isSuperAdmin,
                            abrir: id
                        )
                    } else {
                        MisIncidenciasView(abrir: id)
                    }
                }
                .nxBrandNavBar(title: "Incidencias")
                .toolbar { closeItem }
                // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                .navigationBarBackButtonHidden(true)
                .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        case .recibosNomina:
            NavigationStack {
                RecibosNominaView()
                    .nxBrandNavBar(title: "Mis recibos de nómina")
                    .toolbar { closeItem }
                    // Raíz de cubierta: sin el «volver» del sistema (salía junto a la flecha propia).
                    .navigationBarBackButtonHidden(true)
                    .volverDeslizando { overlay = nil }
            }
            .environmentObject(session)
        }
    }

    /// Cerrar una cubierta: flecha de volver #14171F sobre la barra clara, como el
    /// `ArrowBack` de Android. Se llama «Cerrar» para VoiceOver y para las pruebas de UI.
    private var closeItem: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button { overlay = nil } label: {
                Image(systemName: "chevron.backward")
                    .font(.system(size: 17, weight: .semibold))
                    // El verde de todas las flechas de volver.
                    .foregroundStyle(NxColors.brandText)
            }
            .tint(NxColors.brandText)
            .accessibilityLabel("Cerrar")
        }
    }

    // MARK: Navegación

    private func syncSelection() {
        if !tabs.contains(selected) {
            selected = .inicio
        }
    }

    /// Cambiar de cubierta en el mismo instante no la presenta: se cierra la
    /// actual y la nueva entra un momento después.
    private func present(_ next: CoreShellOverlay) {
        guard overlay != nil else {
            overlay = next
            return
        }
        overlay = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            overlay = next
        }
    }

    /// Inicio de dirección: abre un módulo de «Más» encima si el rol lo ve y ya tiene pantalla
    /// (la misma regla que los enlaces); si no, nil y el renglón cae a la pizarra.
    private func abrirExtra(_ module: CoreExtraModule) -> (() -> Void)? {
        guard extraModules.contains(module), CoreExtraDestination.tienePantallaNativa(module) else { return nil }
        return { present(.extra(module)) }
    }

    /// «Chat» en una persona del equipo (Inicio de dirección): abre su mensaje directo en la pestaña de Chat.
    /// El orbe de la barra abre directo a Nexi; con mensajes sin leer abre la lista, que es lo que espera.
    private func abrirChatDeLaBarra() {
        chatAbreNexi = InicioEscritorioRules.abreNexi(asistentePrivado: asistentePrivado, sinLeer: chatUnread)
        selected = .chat
    }

    /// A dónde llevan los botones de la ficha de una persona, según lo que tenga esta cuenta.
    private var destinosDePersona: NxDestinosDePersona {
        NxDestinosDePersona(
            escribir: modules.contains(.chat) ? { abrirChatDirecto(userId: Int($0)) } : nil,
            verDia: { present(.person(userId: Int($0))) },
            expediente: abrirExtra(.usuarios)
        )
    }

    private func abrirChatDirecto(userId: Int) {
        guard modules.contains(.chat) else { return }
        // Con una pantalla encima, el chat se abriría detrás de ella.
        overlay = nil
        Task { @MainActor in
            guard let canal = try? await ChatRepository.shared.openDm(userId: Int64(userId)), canal.id > 0 else {
                selected = .chat
                return
            }
            chatChannelId = canal.id
            chatMessageId = nil
            chatBorrador = nil
            chatNonce += 1
            selected = .chat
        }
    }

    @MainActor
    private func applyDeepLink() {
        guard let destination = deepLink.consumeCore() else { return }
        switch destination {
        case .notifications:
            present(.notifications)
        case .portal:
            selected = .inicio
        case .core(let link):
            open(link)
        }
    }

    private func open(_ link: CoreLink) {
        // Módulo del hub «Más»: se abre encima de la pestaña actual. Si su rol no
        // lo ve, o si la app todavía no tiene su pantalla, a casa (misma regla
        // que abajo): nunca se abre una ficha a medias.
        if let extra = link.extra {
            guard extraModules.contains(extra), CoreExtraDestination.tienePantallaNativa(extra) else {
                selected = .inicio
                return
            }
            // El aviso de un viático trae su id: abre ESE viático, no la lista.
            // Es la diferencia entre «te autorizaron algo» y saber qué.
            if extra == .viaticos, let id = link.entityId, id > 0 {
                present(.viatico(id: Int(id)))
            } else if extra == .proyectos, let id = link.entityId, id > 0 {
                present(.proyecto(id: Int(id)))
            } else if extra == .cotizaciones, let id = link.entityId, id > 0 {
                present(.cotizacion(id: Int(id)))
            } else if extra == .reuniones, let id = link.entityId, id > 0 {
                present(.reunion(id: Int(id)))
            } else if extra == .facturas, let id = link.entityId, id > 0 {
                present(.factura(id: Int(id)))
            } else {
                // Los avisos de material abren esa pestaña.
                if extra == .herramientas { PestanaDeHerramientas.shared.pedida = HerramientasReglas.vistaDeEnlace(link.tab) }
                present(.extra(extra))
            }
            return
        }
        // Módulo que su rol no ve: a casa, como `coreSurfaceRedirect`.
        guard modules.contains(link.module) else {
            selected = .inicio
            return
        }
        switch link.module {
        case .actividades:
            selected = .actividades
            if let vista = link.vista, ["mias", "equipo", "traslados"].contains(vista) {
                UserDefaults.standard.set(vista, forKey: coreActividadesVistaKey)
            }
            if let activityId = link.activityId {
                present(.activity(id: activityId, tab: link.tab))
            } else if let userId = link.boardUserId {
                present(.person(userId: userId))
            } else {
                // Lo que esté encima (Mi perfil) se cierra: si no, la pestaña se abre detrás y no se ve.
                overlay = nil
            }
        case .asistencias:
            selected = .asistencias
            if link.tab == "comidas" {
                present(.comidas)
            }
        case .chat:
            // Si hay una pantalla encima (una aprobación, la ficha de una persona), se cierra: si no, el chat se abre
            // detrás de ella y no se ve.
            overlay = nil
            selected = .chat
            chatChannelId = link.chatChannelId
            chatMessageId = link.chatMessageId
            chatBorrador = link.chatBorrador
            chatNonce += 1
        case .clientes:
            // `/erp/clientes/:id` y `?sector=` abren la ficha o la pestaña.
            present(.clientes(id: link.entityId.map { Int($0) }, sector: link.vista))
        case .perfil:
            // Los recibos de nómina cuelgan del Perfil: con id abre ESE recibo; sin él, la lista.
            if let reciboId = link.reciboNominaId, reciboId > 0 {
                present(.reciboNomina(id: reciboId))
            } else if link.tab == "recibos" {
                present(.recibosNomina)
            } else if link.tab == "ausencias" {
                present(.ausencias)
            } else if link.tab == "mis-incidencias" || link.tab == "incidencias-rh" {
                present(.incidencias(todas: link.tab == "incidencias-rh", id: link.entityId.map { Int($0) }))
            } else {
                present(.perfil)
            }
        }
    }

    // MARK: Datos

    /// `GET me/navigation` define el menú. Se pide al montar el shell y cada vez que la app
    /// vuelve a primer plano, como mucho cada 5 min (`AuthRepository.refreshNavigation`):
    /// cuando a alguien le dan o le quitan un módulo, la barra y «Más» cambian sin volver a
    /// entrar (`session` publica la sesión nueva). La primera de cada arranque no espera, así
    /// que las sesiones guardadas sin rutas (`navPaths`: dirección se quedaba sin Chat ni
    /// Asistencia) se completan al abrir; sin menú todavía (login sin red) se reintenta en
    /// cada vuelta. Si la petición falla se conserva el menú guardado. En demo no se pide nada.
    @MainActor
    private func refreshNavigationIfNeeded() async {
        guard let user = session.currentUser, !DemoMode.isActive else { return }
        await AuthRepository.shared.refreshNavigation(forzar: user.navModules == nil)
    }

    /// Como la web: el contador de no leídas se refresca cada 45 s. Con él se
    /// releen las insignias de Actividades (lo pendiente) y de Chat (sin leer).
    @MainActor
    private func pollUnread() async {
        if modules.contains(.chat) {
            asistentePrivado = (try? await ChatRepository.shared.estadoAsistente())?.privado == true
        }
        while !Task.isCancelled {
            await NotificationsBadgeStore.shared.refresh()
            if modules.contains(.actividades) {
                await inicio.load(enabled: true)
            }
            if modules.contains(.chat), let canales = try? await ChatRepository.shared.listChannels() {
                chatUnread = ChatV2Rules.totalSinLeer(canales.map { ChatChannelRow(raw: $0) })
            }
            try? await Task.sleep(nanoseconds: 45_000_000_000)
        }
    }
}

private extension View {
    /// Una cubierta no trae el gesto de volver del sistema: deslizar desde el borde izquierdo la cierra igual que su flecha. Va en la
    /// raíz y no en el `NavigationStack`, para que una pantalla abierta encima siga regresando un solo paso.
    func volverDeslizando(_ cerrar: @escaping () -> Void) -> some View {
        simultaneousGesture(
            DragGesture(minimumDistance: 24, coordinateSpace: .global).onEnded { gesto in
                let avance = gesto.translation
                if gesto.startLocation.x < 28, avance.width > 90, abs(avance.height) < avance.width / 2 { cerrar() }
            }
        )
    }
}
