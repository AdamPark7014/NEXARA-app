import SwiftUI
import UIKit

// iPad y pantallas grandes como la web (16-12-2026; igual que Android 12854462, que Adam aprobó con «Sí, súbelo a
// main»). Desde 740 × 500 pt (`NxAcomodo.escritorio`) no hay riel ni barra inferior: arriba la barra de la web (logo,
// buscar, Asignar, chat, tema, campana y tu foto) e Inicio con saludo, los cuadros grandes con sus cifras y la
// cuadrícula de módulos. Mismas reglas que `apps/web/lib/inicio-cuadros.ts` y `InicioEscritorioRules` de Android.
// iOS no lleva el orbe del Asistente en la esquina: aquí el chat es su ícono en la barra (con el asistente fijado
// arriba de la lista), como el resto de la app.

enum InicioEscritorioRules {
    /// El orbe de la barra abre directo a Nexi; con mensajes sin leer abre la lista, que es lo que espera.
    static func abreNexi(asistentePrivado: Bool, sinLeer: Int) -> Bool { asistentePrivado && sinLeer <= 0 }

    /// El mosaico más chico y el hueco entre mosaicos (`CUADRO_MIN` y gap de la web).
    static let cuadroMin: CGFloat = 128
    static let cuadroHueco: CGFloat = 12
    static let columnasMax = 9
    /// Desde aquí las cuatro áreas van en una sola fila (Adam: «los 4 grandes en una sola fila»), también con el iPad parado.
    static let anchoCuatroEnFila: CGFloat = 700
    /// Con menos, tres áreas apretadas parten las palabras: cada una en su renglón.
    static let anchoTresEnFila: CGFloat = 560
    /// Un cuadro más angosto lleva el dibujo arriba y el texto debajo, a todo su ancho.
    static let cuadroAngosto: CGFloat = 260
    /// Con menos (iPad parado) lo que te espera hoy va bajo el saludo, no a su lado.
    static let anchoChipsAlLado: CGFloat = 900

    /// «Buenos días», «Buenas tardes» o «Buenas noches», como la web.
    static func saludo(hora: Int) -> String {
        switch hora {
        case 5...11: return "Buenos días"
        case 12...18: return "Buenas tardes"
        default: return "Buenas noches"
        }
    }

    /// «Buenos días, Christian»: solo el primer nombre.
    static func titulo(hora: Int, nombre: String?) -> String {
        let primero = ActividadesTexto.primerNombre(nombre)
        return primero.isEmpty ? saludo(hora: hora) : "\(saludo(hora: hora)), \(primero)"
    }

    /// Las columnas que caben (3 a 9); si el último renglón quedaría con un solo mosaico, una menos. Con pocos
    /// mosaicos no pasa de los que hay. Como `columnasDeCuadros` de la web y Android.
    static func columnas(n: Int, ancho: CGFloat) -> Int {
        let caben = min(max(Int((ancho + cuadroHueco) / (cuadroMin + cuadroHueco)), 3), columnasMax)
        let huerfano = { (cols: Int) -> Bool in n > cols && n % cols == 1 }
        let cols = (huerfano(caben) && caben > 3 && !huerfano(caben - 1)) ? caben - 1 : caben
        return max(1, min(cols, max(n, 1)))
    }

    /// Cuántas áreas por renglón: hasta tres caben siempre; cuatro, en fila solo si hay ancho.
    static func areasPorFila(n: Int, ancho: CGFloat) -> Int {
        if n > 3 && ancho < anchoCuatroEnFila { return 2 }
        // Tres apretadas partían las palabras y dos dejan una sola abajo: cada una en su renglón.
        if n == 3 && ancho < anchoTresEnFila { return 1 }
        return min(max(n, 1), 4)
    }

    /// Frase corta bajo cada módulo, la misma que `FRASE_DE_MODULO` de la web y de Android. Lo que no esté aquí va solo
    /// con su nombre.
    static let fraseDeModulo: [String: String] = [
        "resumen": "Tu día y tu equipo",
        "actividades": "Qué hace cada quien",
        "asistencia": "Entradas y salidas",
        CoreExtraModule.servicios.rawValue: "Tickets de clientes",
        CoreExtraModule.kpisEquipo.rawValue: "Rendimiento por rango",
        CoreExtraModule.ventas.rawValue: "CRM de vendedores",
        CoreExtraModule.cotizaciones.rawValue: "Borradores y envíos",
        CoreExtraModule.documentos.rawValue: "Con portada Nexara",
        CoreExtraModule.vehiculos.rawValue: "Estado y préstamos",
        CoreExtraModule.herramientas.rawValue: "Lo que traes y lo que hay",
        CoreExtraModule.almacen.rawValue: "Inventario y salidas",
        CoreExtraModule.reuniones.rawValue: "Internas y con clientes",
        CoreExtraModule.viaticos.rawValue: "Dinero para salir",
        CoreExtraModule.gastos.rawValue: "Gastos de campo",
        CoreExtraModule.pagosEmpleados.rawValue: "Pagos al personal",
        CoreExtraModule.facturas.rawValue: "Emitidas y por emitir",
        CoreExtraModule.usuarios.rawValue: "Perfiles y permisos",
        CoreExtraModule.aprobaciones.rawValue: "Lo que te toca decidir",
        CoreExtraModule.supervision.rawValue: "Plan y cierre del día",
        CoreExtraModule.control.rawValue: "Parámetros",
    ]

    struct Asistencia: Equatable {
        let presentes: Int
        let total: Int
        var tarde: Int = 0
        /// «con entrada» · «con entrada · 8 tarde».
        var etiqueta: String { tarde > 0 ? "con entrada · \(tarde) tarde" : "con entrada" }
    }

    /// Presentes = quien ya checó entrada hoy; sin equipo no hay dato.
    static func asistencia(entradas: [String?], tarde: Int = 0) -> Asistencia? {
        guard !entradas.isEmpty else { return nil }
        return Asistencia(presentes: entradas.filter { !($0 ?? "").isEmpty }.count, total: entradas.count, tarde: tarde)
    }

    /// Lo propio en el saludo: «Registrar tu entrada», «05:25 tu entrada» o «05:25 a 14:00 tu jornada». Las horas ya vienen cortas.
    static func miJornada(entrada: String?, salida: String?, abierta: Bool) -> (valor: String, etiqueta: String, falta: Bool) {
        guard let entrada else {
            // Abierta y sin entrada de hoy: es la de otro día.
            return abierta ? ("Cerrar", "tu jornada de otro día", true) : ("Registrar", "tu entrada", true)
        }
        guard !abierta, let salida else { return (entrada, "tu entrada", false) }
        return ("\(entrada) a \(salida)", "tu jornada", false)
    }

    /// La frase bajo el saludo; vacía mientras no se sabe. Solo habla de decisiones: «Todo va en orden» salía con trabajo sin empezar.
    static func fraseDelDia(porDecidir: Int?) -> String {
        guard let n = porDecidir else { return "" }
        switch n {
        case 0: return "Nada por aprobar."
        case 1: return "Una decisión te espera."
        default: return "\(n) decisiones te esperan."
        }
    }

    enum Tono: Equatable { case normal, alerta, peligro }

    struct Cifra: Equatable {
        let valor: String
        let etiqueta: String
        let tono: Tono
    }

    /// «12 en obra · 2 por cerrar · 1 en riesgo» → tres cifras con su tono. Lo que va mal (en riesgo, van tarde) en
    /// rojo si no es cero; lo que espera a alguien (por revisar, por cerrar) en ámbar si no es cero.
    static func cifras(de linea: String) -> [Cifra] {
        linea.components(separatedBy: " · ").compactMap { parte in
            let texto = parte.trimmingCharacters(in: .whitespaces)
            guard let espacio = texto.firstIndex(of: " ") else { return nil }
            let valor = String(texto[..<espacio])
            let etiqueta = String(texto[texto.index(after: espacio)...])
            guard let numero = Int(valor) else { return nil }
            let tono: Tono
            if numero > 0 && (etiqueta.contains("riesgo") || etiqueta.contains("tarde")) {
                tono = .peligro
            } else if numero > 0 && (etiqueta.contains("por revisar") || etiqueta.contains("por cerrar")) {
                tono = .alerta
            } else {
                tono = .normal
            }
            return Cifra(valor: valor, etiqueta: etiqueta, tono: tono)
        }
    }
}

/// A dónde se navega desde el Inicio de escritorio (dentro del `NavigationStack` de la pestaña).
enum EscritorioDestino: Hashable {
    case resumen
    case modulo(CoreExtraModule)
    case clientes
}

// MARK: - Barra superior

/// La barra de arriba en iPad y pantallas grandes, como la de la web.
struct NxBarraSuperiorEscritorio: View {
    /// En otra pestaña lleva la flecha de volver a Inicio.
    let enInicio: Bool
    let chatSinLeer: Int
    let conChat: Bool
    /// Con el chat privado de Nexi encendido va su orbe (Adam, 16-12-2026: «en lugar del ícono de mensajes»); sin él, el ícono.
    let conAsistente: Bool
    let onInicio: () -> Void
    /// nil = la pantalla ya trae ese mismo buscador (Módulos): arriba no se repite.
    let onBuscar: (() -> Void)?
    let onChat: () -> Void
    let onCampana: () -> Void
    let onPerfil: () -> Void

    @ObservedObject private var session = SessionStore.shared
    @Environment(\.colorScheme) private var esquema

    var body: some View {
        HStack(spacing: 8) {
            if !enInicio {
                Button(action: onInicio) {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Volver a Inicio")
            }
            Button(action: onInicio) {
                HStack(spacing: 10) {
                    Image("LogoNexara")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 26, height: 26)
                        .frame(width: 32, height: 32)
                        .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    Text("NEXARA")
                        .font(NxFont.display(size: 16))
                        .tracking(1)
                        .foregroundStyle(NxColors.fg)
                }
                .padding(6)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("NEXARA, ir a Inicio")
            .accessibilityIdentifier("escritorio-logo")

            // Buscar: abre Módulos con su búsqueda (módulo, cliente, folio o persona), como Ctrl K en la web.
            HStack {
                Spacer(minLength: 0)
                if let onBuscar { Button(action: onBuscar) {
                    HStack(spacing: 10) {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 16, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                        Text("Buscar módulo, cliente, folio o persona…")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 14)
                    .frame(maxWidth: 460, minHeight: 44)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Buscar módulo, cliente, folio o persona")
                .accessibilityIdentifier("escritorio-buscar") }
            }

            // «Asignar» con IA y voz: solo se pinta si la cuenta puede usarlo.
            AsignarConIaBoton()

            if conChat {
                Button(action: onChat) {
                    Group {
                        if conAsistente {
                            PresenciaAsistente(talla: 32)
                        } else {
                            Image(systemName: "bubble.left.and.bubble.right")
                                .font(.system(size: 17, weight: .regular))
                                .foregroundStyle(NxColors.fg)
                        }
                    }
                        .frame(width: 44, height: 44)
                        .overlay(alignment: .topTrailing) {
                            if chatSinLeer > 0 {
                                NxCountBadge(count: chatSinLeer).fixedSize().offset(x: -2, y: 4)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel((conAsistente ? "Nexi y tus chats" : "Chat") + (chatSinLeer > 0 ? ", \(chatSinLeer) sin leer" : ""))
                .accessibilityIdentifier("escritorio-chat")
            }

            // Tema claro / oscuro, como el botón de la web. Lo mismo que «Mi perfil › Tema».
            Button {
                NxHaptics.tick()
                let nuevo: TemaDeLaApp = esquema == .dark ? .claro : .oscuro
                UserDefaults.standard.set(nuevo.rawValue, forKey: TemaDeLaApp.clave)
                TemaDeLaApp.aplicar(nuevo)
            } label: {
                Image(systemName: esquema == .dark ? "sun.max" : "moon")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.fg)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(esquema == .dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro")
            .accessibilityIdentifier("escritorio-tema")

            NxBellButton(action: onCampana)

            if let user = session.currentUser {
                Button(action: onPerfil) {
                    NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 38, estilo: .persona)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Mi perfil")
                .accessibilityIdentifier("escritorio-perfil")
            }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 64)
        .background {
            Rectangle()
                .fill(.ultraThinMaterial)
                .overlay(NxColors.surface.opacity(0.72))
                .overlay(alignment: .bottom) { Rectangle().fill(NxColors.border).frame(height: 1) }
                .ignoresSafeArea(edges: .top)
        }
        .accessibilityElement(children: .contain)
    }
}

// MARK: - Inicio de cuadros

/// Inicio de iPad y pantalla grande: saludo, los tres cuadros grandes con sus cifras y abajo Resumen (el Inicio de
/// siempre), Actividades, Asistencia y los módulos de la persona.
struct InicioEscritorioView<Resumen: View>: View {
    let extras: [CoreExtraModule]
    let showClientes: Bool
    let tieneActividades: Bool
    let tieneAsistencia: Bool
    let onActividades: () -> Void
    let onAsistencia: () -> Void
    /// «Te toca decidir»: abrir las fotos de una evidencia y la bandeja de Aprobaciones.
    var onOpenActivity: (Int) -> Void = { _ in }
    var onOpenAprobaciones: (() -> Void)?
    /// «Te toca»: el trabajo que ya es suyo.
    var onOpenTrabajo: (Int) -> Void = { _ in }
    /// El Inicio de siempre. `true` = junto a los módulos (iPad acostado); `false` = su propia pantalla, desde «Resumen».
    @ViewBuilder let resumen: (Bool) -> Resumen

    @ObservedObject private var session = SessionStore.shared
    @StateObject private var modelo = ModulosModelo()
    @StateObject private var jornada = AttendanceVM(cargaResumenDelDia: false)
    @State private var camino: [EscritorioDestino] = []
    @State private var anchoCuadricula: CGFloat = 900

    private var esDireccion: Bool {
        DemoMode.isActive
            ? DemoMode.inicioDireccion
            : CoreOrg.esDireccion(email: session.currentUser?.email, roleKey: session.currentUser?.roleKey)
    }

    /// Con tu día al lado, a quien no checa (Recursos Humanos) ese panel le abre con «Asistencia de hoy» (`InicioView.equipoArriba`) y
    /// las mismas cifras: aquí no se repiten en otro formato. Dirección lleva su tablero, y quien también checa la lleva más abajo,
    /// junto al mapa: a ellos la cifra de aquí les sigue sirviendo.
    private func asistenciaAlLado(conPanel: Bool) -> Bool {
        conPanel && !esDireccion && (!jornada.canRegisterSelf || !tieneActividades)
    }

    private var visibles: [ModulosRules.Modulo] {
        ModulosRules.visibles(extras: extras, tieneClientes: showClientes, soloMiPlan: session.currentUser?.navSoloMiPlan == true)
    }

    private var vertientes: [ModulosRules.CuadroVertiente] {
        ModulosRules.vertientes(visibles: visibles)
    }

    private struct Mosaico: Identifiable {
        let id: String
        let etiqueta: String
        let simbolo: String
        let tinta: NxTinta
        /// Clave de su dibujo de color: los mismos íconos que en el iPhone y en la web.
        let clave: String
        let abrir: () -> Void
    }

    private func mosaicos(conPanel: Bool) -> [Mosaico] {
        var lista: [Mosaico] = conPanel ? [] : [
            Mosaico(id: "resumen", etiqueta: "Resumen", simbolo: "square.grid.2x2",
                    tinta: NxTintas.deModulo(.plataforma, variacion: 40), clave: "inicio") { camino.append(.resumen) },
        ]
        let actividadesArriba = vertientes.contains { $0.modulo == nil }
        if tieneActividades && !actividadesArriba {
            lista.append(Mosaico(id: "actividades", etiqueta: "Actividades", simbolo: "checkmark.square",
                                 tinta: NxTintas.deModulo(.equipo, variacion: -50), clave: "actividades", abrir: onActividades))
        }
        if tieneAsistencia {
            lista.append(Mosaico(id: "asistencia", etiqueta: "Asistencia", simbolo: "clock",
                                 tinta: NxTintas.deModulo(.equipo, variacion: 40), clave: "asistencia", abrir: onAsistencia))
        }
        for modulo in ModulosRules.sinVertientes(visibles: visibles, vertientes: vertientes) {
            lista.append(Mosaico(id: modulo.clave, etiqueta: modulo.etiquetaCorta, simbolo: modulo.icono,
                                 tinta: ModulosRules.tinta(de: modulo), clave: modulo.extra?.rawValue ?? modulo.clave) { camino.append(destino(de: modulo)) })
        }
        let orden = ModulosRules.ordenDeTira(lista.map(\.id), puesto: InicioTecnicoV2Rules.puesto(session.currentUser))
        return orden.compactMap { id in lista.first { $0.id == id } }
    }

    var body: some View {
        NavigationStack(path: $camino) {
            // Un solo Inicio en el iPad acostado: los módulos y, al lado, tu día, lo mismo que en el iPhone. Antes eran dos pantallas
            // («Inicio» y «Resumen») con los mismos pendientes. Parado no caben: ahí sigue el mosaico «Resumen».
            GeometryReader { geo in
                let conPanel = NxPaneles.dos(ancho: geo.size.width, alto: geo.size.height)
                // Quien ejecuta no tiene áreas: su día va a lo ancho y los módulos en la columna angosta, igual que en Android.
                let diaAncho = conPanel && vertientes.isEmpty
                HStack(spacing: 0) {
                    cuadros(conPanel: conPanel)
                        .frame(width: diaAncho ? Self.anchoTuDia : nil)
                    if conPanel {
                        Rectangle().fill(NxColors.border).frame(width: 1)
                        // Mide como un iPhone: con el aviso de pantalla ancha se partía en dos columnas de media palabra.
                        resumen(true)
                            .environment(\.nxDosColumnas, false)
                            .frame(width: diaAncho ? nil : Self.anchoTuDia)
                            .frame(maxWidth: diaAncho ? .infinity : nil)
                    }
                }
            }
            .nxScreenBackground()
            .nxAnchoCompleto()
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: EscritorioDestino.self) { destino in
                switch destino {
                case .resumen:
                    resumen(false)
                case .modulo(let modulo):
                    CoreExtraDestination(module: modulo)
                        .nxBrandNavBar(title: modulo.title, modulo: modulo.rawValue)
                case .clientes:
                    ClientesHomeView()
                        .nxBrandNavBar(title: CoreModule.clientes.title, modulo: ModulosRules.claveClientes)
                }
            }
        }
        .task(id: vertientes.map(\.id).joined(separator: ",")) {
            await modelo.cargarVertientes(vertientes.map(\.vertiente))
        }
        .task { await modelo.cargarPorDecidir() }
        .accessibilityIdentifier("inicio-escritorio")
    }

    /// Lo que mide «tu día» junto a los módulos: como un iPhone ancho.
    private static var anchoTuDia: CGFloat { 420 }

    /// El saludo, las áreas y los módulos. Con tu día al lado no repite «Resumen», lo que decides, lo tuyo ni tu entrada.
    private func cuadros(conPanel: Bool) -> some View {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    // Junto al saludo: sin pendientes no deja un hueco.
                    VStack(alignment: .leading, spacing: 0) {
                        cabecera(conPanel: conPanel)
                        if !conPanel {
                            TeTocaDecidirSuelta(extras: extras, onOpenActivity: onOpenActivity, onOpenAprobaciones: onOpenAprobaciones) {
                                Task { await modelo.cargarPorDecidir() }
                            }
                            QueSigueSection(
                                onOpenActivity: onOpenTrabajo,
                                onOpenActividades: onActividades,
                                modulos: extras,
                                onAbrirModulo: { camino.append(.modulo($0)) },
                                soloLoSuyo: true
                            )
                        }
                    }
                    if !vertientes.isEmpty { cuadrosGrandes }
                    Text("Módulos")
                        .font(NxFont.titulo(17, relativeTo: .headline))
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    cuadricula(conPanel: conPanel)
                }
                .background {
                    GeometryReader { geo in
                        Color.clear
                            .onAppear { anchoCuadricula = geo.size.width }
                            .onChange(of: geo.size.width) { _, nuevo in anchoCuadricula = nuevo }
                    }
                }
                .padding(24)
                .padding(.bottom, 48)
            }
            .nxRecargable {
                await modelo.cargarVertientes(vertientes.map(\.vertiente))
                await modelo.cargarPorDecidir()
                await cargarAsistencia()
            }
            // Al volver de registrar la entrada ya no la pide.
            .onAppear { Task { await cargarAsistencia() } }
    }

    private func cargarAsistencia() async {
        guard tieneAsistencia else { return }
        await jornada.loadMine()
        await modelo.cargarAsistencia(de: session.currentUser)
    }

    /// `nil` si no checa, si aún no contesta el servidor o si hoy tiene falta justificada.
    private var miJornada: (valor: String, etiqueta: String, falta: Bool)? {
        guard tieneAsistencia, jornada.canRegisterSelf, jornada.jornadaConsultada, !jornada.jornadaSinLeer, jornada.miFalta == nil else { return nil }
        let hora = { (entrada: Bool) -> String? in
            jornada.myPunches.filter { $0.isEntry == entrada }.map(\.timestamp).max().map { AttendanceClock.shortTime($0) }
        }
        return InicioEscritorioRules.miJornada(entrada: hora(true), salida: hora(false), abierta: jornada.isOpen)
    }

    private func destino(de modulo: ModulosRules.Modulo) -> EscritorioDestino {
        if let extra = modulo.extra { return .modulo(extra) }
        return .clientes
    }

    private func cabecera(conPanel: Bool) -> some View {
        let hora = Calendar.current.component(.hour, from: NxClock.now)
        let frase = conPanel ? "" : InicioEscritorioRules.fraseDelDia(porDecidir: modelo.porDecidir)
        let acomodo = anchoCuadricula >= InicioEscritorioRules.anchoChipsAlLado
            ? AnyLayout(HStackLayout(alignment: .center, spacing: 24))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
        // El saludo a la izquierda y lo que te espera hoy a la derecha, como la web; en el iPad parado, debajo.
        return acomodo {
            VStack(alignment: .leading, spacing: 2) {
                Text(InicioRules.fechaLarga(NxClock.now))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                Text(InicioEscritorioRules.titulo(hora: hora, nombre: session.currentUser?.nombre))
                    .font(NxFont.titulo(28, relativeTo: .title))
                    .tracking(-0.4)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                if !frase.isEmpty {
                    Text(frase).font(NxV2Type.secundario).foregroundStyle(NxColors.fg2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            chips(conPanel: conPanel)
        }
    }

    private func chips(conPanel: Bool) -> some View {
        HStack(spacing: 10) {
            if !conPanel, let n = modelo.porDecidir, n > 0 {
                chip("decidir", "\(n)", "te toca decidir", icono: "checkmark.circle", color: NxColors.warningText, abrir: onOpenAprobaciones)
            }
            // Lo propio primero: quien checa ve aquí si ya registró su entrada.
            if !conPanel, let mia = miJornada {
                chip("mi-jornada", mia.valor, mia.etiqueta, icono: "clock", color: mia.falta ? NxColors.warningText : NxColors.brandText, abrir: onAsistencia)
            }
            if let a = modelo.asistencia, !asistenciaAlLado(conPanel: conPanel) {
                chip("asistencia", "\(a.presentes) / \(a.total)", a.etiqueta, icono: "clock", color: a.tarde > 0 ? NxColors.warningText : NxColors.brandText, abrir: tieneAsistencia ? onAsistencia : nil)
            }
            if modelo.evidenciasPorRevisar > 0 {
                chip("revisar", "\(modelo.evidenciasPorRevisar)", modelo.evidenciasPorRevisar == 1 ? "evidencia por revisar" : "evidencias por revisar", icono: "eye", abrir: modelo.evidenciaUnica.map { id in { onOpenActivity(id) } } ?? onOpenAprobaciones ?? (tieneActividades ? onActividades : nil))
            }
        }
        .fixedSize()
    }

    private func chip(_ id: String, _ valor: String, _ etiqueta: String, icono: String, color: Color = NxColors.brandText, abrir: (() -> Void)?) -> some View {
        Button {
            NxHaptics.tick()
            abrir?()
        } label: {
            HStack(spacing: 8) {
                Image(systemName: icono).font(.system(size: 15, weight: .medium)).foregroundStyle(color)
                Text(valor).font(NxV2Type.secundarioFuerte).monospacedDigit().foregroundStyle(NxColors.fg)
                Text(etiqueta).font(NxV2Type.secundario).foregroundStyle(NxColors.fg2)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(NxColors.card, in: Capsule())
            .overlay(Capsule().strokeBorder(NxColors.border, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(NxPressableStyle())
        .allowsHitTesting(abrir != nil)
        .accessibilityLabel("\(valor) \(etiqueta)")
        .accessibilityIdentifier("escritorio-chip-\(id)")
    }

    /// Las cuatro áreas en una fila si hay ancho; si no, de dos en dos.
    private var cuadrosGrandes: some View {
        let porFila = InicioEscritorioRules.areasPorFila(n: vertientes.count, ancho: anchoCuadricula)
        let angosto = (anchoCuadricula - 16 * CGFloat(porFila - 1)) / CGFloat(porFila) < InicioEscritorioRules.cuadroAngosto
        let filas = stride(from: 0, to: vertientes.count, by: porFila).map { Array(vertientes[$0..<min($0 + porFila, vertientes.count)]) }
        return VStack(spacing: 16) {
            ForEach(Array(filas.enumerated()), id: \.offset) { _, fila in
                HStack(alignment: .top, spacing: 16) {
                    ForEach(fila) { cuadro in
                        CuadroGrandeEscritorio(cuadro: cuadro, cifras: modelo.cifrasVertientes[cuadro.vertiente], leyendo: !modelo.cifrasLeidas, angosto: angosto) {
                            NxHaptics.tick()
                            OperativoRules.areaPedida = OperativoRules.area(deTarjeta: cuadro.vertiente)
                            if let modulo = cuadro.modulo { camino.append(destino(de: modulo)) } else { onActividades() }
                        }
                    }
                    ForEach(0..<max(0, porFila - fila.count), id: \.self) { _ in
                        Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func cuadricula(conPanel: Bool) -> some View {
        let lista = mosaicos(conPanel: conPanel)
        let cols = InicioEscritorioRules.columnas(n: lista.count, ancho: anchoCuadricula)
        let filas = stride(from: 0, to: lista.count, by: cols).map { Array(lista[$0..<min($0 + cols, lista.count)]) }
        return VStack(spacing: 20) {
            ForEach(Array(filas.enumerated()), id: \.offset) { _, fila in
                HStack(alignment: .top, spacing: InicioEscritorioRules.cuadroHueco) {
                    ForEach(fila) { m in celda(m) }
                    ForEach(0..<(cols - fila.count), id: \.self) { _ in
                        Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func celda(_ m: Mosaico) -> some View {
        Button {
            NxHaptics.tick()
            m.abrir()
        } label: {
            VStack(spacing: 2) {
                Group {
                    if NxIconoColor.tiene(m.clave) {
                        NxIconoColorCuadro(clave: m.clave, lado: 56)
                    } else {
                        ModulosMosaico(tinta: m.tinta, simbolo: m.simbolo, lado: 56)
                    }
                }
                .padding(.bottom, 8)
                Text(m.etiqueta)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                if let frase = InicioEscritorioRules.fraseDeModulo[m.id] {
                    Text(frase)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                }
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .padding(.horizontal, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(m.etiqueta)
        .accessibilityIdentifier("escritorio-\(m.id)")
    }
}

/// Un cuadro grande (Proyectos, Servicios, Comercial, Operativo): su dibujo, nombre, frase y sus tres cifras.
private struct CuadroGrandeEscritorio: View {
    let cuadro: ModulosRules.CuadroVertiente
    let cifras: CifrasDeVertientes.Cifras?
    /// Mientras llegan, el cuadro guarda su renglón: aparecían de golpe y empujaban todo lo de abajo.
    let leyendo: Bool
    /// El dibujo arriba y las cifras en renglones: con cuatro en fila y el iPad parado, al lado no cabe la palabra.
    let angosto: Bool
    let abrir: () -> Void

    private var numeros: [InicioEscritorioRules.Cifra] {
        cifras.map { InicioEscritorioRules.cifras(de: $0.linea) } ?? []
    }

    private func color(_ tono: InicioEscritorioRules.Tono) -> Color {
        switch tono {
        case .normal: return NxColors.fg
        case .alerta: return NxColors.warningText
        case .peligro: return NxColors.dangerText
        }
    }

    private var cifrasEnColumnas: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(numeros.enumerated()), id: \.offset) { i, n in
                if i > 0 {
                    Rectangle().fill(NxColors.borderSubtle).frame(width: 1).padding(.horizontal, 10)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(n.valor)
                        .font(NxFont.titulo(20, relativeTo: .title3))
                        .monospacedDigit()
                        .foregroundStyle(color(n.tono))
                        .lineLimit(1)
                    Text(n.etiqueta)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var cifrasEnRenglones: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(numeros.enumerated()), id: \.offset) { _, n in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(n.valor)
                        .font(NxFont.titulo(18, relativeTo: .headline))
                        .monospacedDigit()
                        .foregroundStyle(color(n.tono))
                        .frame(minWidth: 22, alignment: .leading)
                    Text(n.etiqueta)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)
                }
            }
        }
    }

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: 20, style: .continuous)
        Button(action: abrir) {
            VStack(alignment: .leading, spacing: 14) {
                let acomodo = angosto ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
                acomodo {
                    if NxIconoColor.tiene(cuadro.vertiente.rawValue) {
                        NxIconoColorCuadro(clave: cuadro.vertiente.rawValue, lado: 48)
                    } else {
                        ModulosMosaico(tinta: cuadro.tinta, simbolo: cuadro.icono, lado: 48)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(cuadro.vertiente.titulo)
                            .font(NxFont.titulo(18, relativeTo: .headline))
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                        Text(cuadro.vertiente.frase)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg2)
                            .lineLimit(3, reservesSpace: angosto)
                            .multilineTextAlignment(.leading)
                    }
                    if !angosto { Spacer(minLength: 0) }
                }
                // Sin datos no hay número: el renglón ni se dibuja (nunca un cero falso).
                if numeros.isEmpty, leyendo {
                    HStack(spacing: 20) {
                        ForEach(0..<3, id: \.self) { _ in NxSkeletonBlock(height: 40) }
                    }
                }
                if !numeros.isEmpty {
                    // Con tres por fila las etiquetas se partían a media palabra («pros-pectos»): ahí cada cifra va en su renglón.
                    if angosto {
                        cifrasEnRenglones
                    } else {
                        ViewThatFits(in: .horizontal) {
                            cifrasEnColumnas
                            cifrasEnRenglones
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(NxColors.card, in: forma)
            .overlay(forma.strokeBorder(NxColors.border, lineWidth: 1))
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(([cuadro.vertiente.titulo, cuadro.vertiente.frase] + numeros.map { "\($0.valor) \($0.etiqueta)" }).joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("escritorio-vertiente-\(cuadro.vertiente.rawValue)")
    }
}
