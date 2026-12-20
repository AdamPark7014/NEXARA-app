import SwiftUI
import UIKit

// MARK: - Dirección v2 (04-12-2026): listas agrupadas, tipografía de sistema, hápticos, deslizar
//
// Reglas de la crítica (`direccion-v2/CRITICA.md`):
//  - Tipografía del SISTEMA con Dynamic Type (SF Pro): cuerpo 17, secundario 15, mínimo 13.
//  - Listas AGRUPADAS sin borde: superficie blanca sobre el fondo, separador fino con sangría 16, radio
//    continuo 20. La tarjeta (con borde) queda solo para el protagonista de la pantalla.
//  - Una sola cabecera por pestaña raíz: el título grande NATIVO de la barra de navegación (Ola 1, 19-12).
//  - Gestos con su acción de VoiceOver equivalente, y háptico al terminar de registrar.

// MARK: Tipografía por nivel (Dynamic Type)

enum NxV2Type {
    /// Título grande de pantalla raíz (34 con la letra por omisión).
    static let pantalla = NxFont.titulo(34, relativeTo: .largeTitle)
    /// Título de bloque protagonista (22).
    static let titulo = NxFont.titulo(22, relativeTo: .title2)
    /// Encabezado de sección (17 seminegrita).
    static let seccion = Font.system(.headline, weight: .semibold)
    /// Cuerpo (17).
    static let cuerpo = Font.system(.body, weight: .regular)
    static let cuerpoFuerte = Font.system(.body, weight: .semibold)
    /// Secundario (15).
    static let secundario = Font.system(.subheadline, weight: .regular)
    static let secundarioFuerte = Font.system(.subheadline, weight: .semibold)
    /// Mínimo (13): chips, horas, insignias, pie de las filas.
    static let nota = Font.system(.footnote, weight: .regular)
    static let notaFuerte = Font.system(.footnote, weight: .semibold)
    /// Cifra protagonista (usa `.monospacedDigit()` al pintarla).
    static let cifra = NxFont.titulo(22, relativeTo: .title2)
    static let cifraGrande = NxFont.titulo(34, relativeTo: .largeTitle)
}

// MARK: Hápticos

/// Respuesta al tacto: tick al elegir, éxito al aprobar/registrar/terminar, aviso al rechazar un gesto.
enum NxHaptics {
    static func tick() { enPrincipal { UISelectionFeedbackGenerator().selectionChanged() } }
    static func exito() { enPrincipal { UINotificationFeedbackGenerator().notificationOccurred(.success) } }
    static func rechazo() { enPrincipal { UINotificationFeedbackGenerator().notificationOccurred(.warning) } }
    static func impacto() { enPrincipal { UIImpactFeedbackGenerator(style: .light).impactOccurred() } }

    private static func enPrincipal(_ trabajo: @escaping () -> Void) {
        if Thread.isMainThread {
            trabajo()
        } else {
            DispatchQueue.main.async(execute: trabajo)
        }
    }
}

// MARK: Lista agrupada

enum NxAgrupadaMedidas {
    /// Radio continuo de la lista agrupada: el MISMO de toda tarjeta y botón (`NxRadius.l` = `NxRadius.boton` = 16; Ola 1,
    /// «un solo radio de tarjeta»; antes 20).
    static let radio: CGFloat = NxRadius.l
    /// Sangría del separador (alineado con el texto, después del margen).
    static let sangria: CGFloat = 16
}

/// «Esta fila vive dentro de una lista agrupada»: lo pone `NxAgrupada` para todo lo que lleva dentro. Las filas que antes
/// eran tarjetas con borde (`NxPanelShell`, `MoreTarjeta`, `nxCardSurface`, `nxCard`) se pintan entonces planas, sin
/// fondo ni borde propios: la superficie y los separadores son los del grupo. Así una pantalla de consulta pasa de «una
/// tarjeta por fila» a una lista agrupada nativa sin reescribir el contenido de cada fila.
private struct NxEnListaKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var nxEnLista: Bool {
        get { self[NxEnListaKey.self] }
        set { self[NxEnListaKey.self] = newValue }
    }
}

/// Un grupo de filas sobre superficie blanca, SIN borde, con encabezado y pie opcionales. Cada fila va
/// separada de la siguiente por `NxAgrupadaDivisor` (o usa `NxAgrupadaLista`, que los pone solo).
struct NxAgrupada<Content: View>: View {
    var titulo: String?
    var subtitulo: String?
    var pie: String?
    /// Superficie de vidrio (Fase 0 del Inicio premium, 20-12) en vez de la tarjeta lisa. Solo Inicio la pide; por omisión
    /// el grupo se pinta como siempre.
    var vidrio: Bool
    let content: Content

    init(
        titulo: String? = nil,
        subtitulo: String? = nil,
        pie: String? = nil,
        vidrio: Bool = false,
        @ViewBuilder content: () -> Content
    ) {
        self.titulo = titulo
        self.subtitulo = subtitulo
        self.pie = pie
        self.vidrio = vidrio
        self.content = content()
    }

    @ViewBuilder
    private var superficie: some View {
        let forma = RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous)
        if vidrio {
            NxVidrioFondo(forma: forma)
        } else {
            forma.fill(NxColors.card)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let titulo, !titulo.isEmpty {
                // Al ras del borde de la tarjeta, como los títulos de las demás secciones y Android (con 4 pt quedaba corrido).
                NxSectionHeader(title: titulo, subtitle: subtitulo)
            }
            VStack(spacing: 0) { content }
                .environment(\.nxEnLista, true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background { superficie }
                .clipShape(RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
            if let pie, !pie.isEmpty {
                Text(pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
            }
        }
    }
}

/// Separador fino de las listas agrupadas.
struct NxAgrupadaDivisor: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.borderSubtle)
            .frame(height: 1)
            .padding(.leading, NxAgrupadaMedidas.sangria)
            .accessibilityHidden(true)
    }
}

/// Una lista de elementos como grupo agrupado, con los separadores puestos.
struct NxAgrupadaLista<Item: Identifiable, Fila: View>: View {
    let items: [Item]
    var titulo: String?
    var subtitulo: String?
    var pie: String?
    var vidrio: Bool
    let fila: (Item) -> Fila

    init(
        _ items: [Item],
        titulo: String? = nil,
        subtitulo: String? = nil,
        pie: String? = nil,
        vidrio: Bool = false,
        @ViewBuilder fila: @escaping (Item) -> Fila
    ) {
        self.items = items
        self.titulo = titulo
        self.subtitulo = subtitulo
        self.pie = pie
        self.vidrio = vidrio
        self.fila = fila
    }

    var body: some View {
        NxAgrupada(titulo: titulo, subtitulo: subtitulo, pie: pie, vidrio: vidrio) {
            ForEach(Array(items.enumerated()), id: \.element.id) { indice, item in
                if indice > 0 { NxAgrupadaDivisor() }
                fila(item)
            }
        }
    }
}

/// Fila de una lista agrupada: [izquierda] título 17 + subtítulo 15 · [derecha] flecha. 56 pt como
/// mínimo; crece con la letra. Con `onClick` toda la fila se toca.
struct NxFila<Leading: View, Trailing: View>: View {
    let titulo: String
    var subtitulo: String?
    var tituloColor: Color
    var chevron: Bool
    var onClick: (() -> Void)?
    let leading: Leading
    let trailing: Trailing

    init(
        titulo: String,
        subtitulo: String? = nil,
        tituloColor: Color = NxColors.fg,
        chevron: Bool = false,
        onClick: (() -> Void)? = nil,
        @ViewBuilder leading: () -> Leading,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.titulo = titulo
        self.subtitulo = subtitulo
        self.tituloColor = tituloColor
        self.chevron = chevron
        self.onClick = onClick
        self.leading = leading()
        self.trailing = trailing()
    }

    var body: some View {
        if let onClick {
            Button(action: onClick) { contenido }
                .buttonStyle(NxPressableStyle())
        } else {
            contenido
        }
    }

    private var contenido: some View {
        HStack(alignment: .center, spacing: 12) {
            leading
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(tituloColor)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if let subtitulo, !subtitulo.isEmpty {
                    Text(subtitulo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
            if chevron {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
    }
}

extension NxFila where Leading == EmptyView {
    init(
        titulo: String,
        subtitulo: String? = nil,
        tituloColor: Color = NxColors.fg,
        chevron: Bool = false,
        onClick: (() -> Void)? = nil,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.init(
            titulo: titulo,
            subtitulo: subtitulo,
            tituloColor: tituloColor,
            chevron: chevron,
            onClick: onClick,
            leading: { EmptyView() },
            trailing: trailing
        )
    }
}

extension NxFila where Leading == EmptyView, Trailing == EmptyView {
    init(
        titulo: String,
        subtitulo: String? = nil,
        tituloColor: Color = NxColors.fg,
        chevron: Bool = false,
        onClick: (() -> Void)? = nil
    ) {
        self.init(
            titulo: titulo,
            subtitulo: subtitulo,
            tituloColor: tituloColor,
            chevron: chevron,
            onClick: onClick,
            leading: { EmptyView() },
            trailing: { EmptyView() }
        )
    }
}

// MARK: Cabecera grande (la del sistema)

enum NxPantallaGrandeMedidas {
    /// Ya no se usa (la cabecera es la barra de navegación del sistema); se conserva el nombre para no romper referencias.
    static let margenSuperior: CGFloat = 41
}

/// Pantalla raíz con título grande NATIVO (Ola 1 del rediseño, 19-12-2026): el título lo pone la barra de navegación del
/// sistema (`nxRaizGrande`), con la misma tipografía, posición y colapso que Actividades y Asistencia; antes era un
/// título dibujado a mano dentro del scroll, con la barra oculta, y se movía distinto en cada pestaña. `accesorio` va a la
/// DERECHA en la barra (avatar, botón «nuevo»), no junto al título. Quien la usa ya no debe esconder la barra de navegación.
struct NxPantallaGrande<Accesorio: View, Content: View>: View {
    let titulo: String
    let accesorio: Accesorio
    let content: Content
    var refrescar: (() async -> Void)?

    init(
        titulo: String,
        refrescar: (() async -> Void)? = nil,
        @ViewBuilder accesorio: () -> Accesorio,
        @ViewBuilder content: () -> Content
    ) {
        self.titulo = titulo
        self.refrescar = refrescar
        self.accesorio = accesorio()
        self.content = content()
    }

    /// Sin accesorio (`EmptyView`) la barra no lleva botón a la derecha.
    private var hayAccesorio: Bool { Accesorio.self != EmptyView.self }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                content
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.s)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .modifier(NxRefrescarOpcional(accion: refrescar))
        .nxScreenBackground()
        .nxRaizGrande(titulo)
        .toolbar {
            if hayAccesorio {
                ToolbarItem(placement: .topBarTrailing) {
                    accesorio
                }
            }
        }
    }
}

private struct NxRefrescarOpcional: ViewModifier {
    let accion: (() async -> Void)?

    @ViewBuilder
    func body(content: Content) -> some View {
        if let accion {
            content.refreshable { await accion() }
        } else {
            content
        }
    }
}

extension NxPantallaGrande where Accesorio == EmptyView {
    init(titulo: String, refrescar: (() async -> Void)? = nil, @ViewBuilder content: () -> Content) {
        self.init(titulo: titulo, refrescar: refrescar, accesorio: { EmptyView() }, content: content)
    }
}

// MARK: Deslizar para actuar

/// Una acción que aparece al deslizar una fila.
struct NxAccionDeslizar: Identifiable {
    let id: String
    let titulo: String
    let systemImage: String
    let fondo: Color
    let accion: () -> Void
}

/// Fila que se desliza a la izquierda (acciones `trailing`) o a la derecha (`leading`). Cada acción mide
/// 76 de ancho; un deslizamiento largo dispara la primera. Los gestos no sirven con VoiceOver ni con
/// control por botón: cada acción también es una acción personalizada de la fila.
struct NxSwipeFila<Content: View>: View {
    var trailing: [NxAccionDeslizar]
    var leading: [NxAccionDeslizar]
    let content: Content

    @State private var reposo: CGFloat = 0
    @State private var arrastre: CGFloat = 0

    private let anchoAccion: CGFloat = 76

    init(
        trailing: [NxAccionDeslizar] = [],
        leading: [NxAccionDeslizar] = [],
        @ViewBuilder content: () -> Content
    ) {
        self.trailing = trailing
        self.leading = leading
        self.content = content()
    }

    private var desplazamiento: CGFloat { reposo + arrastre }
    private var maximoIzquierda: CGFloat { -anchoAccion * CGFloat(trailing.count) }
    private var maximoDerecha: CGFloat { anchoAccion * CGFloat(leading.count) }

    var body: some View {
        ZStack {
            // Las acciones solo existen mientras la fila se desplaza: en reposo no asoman por las esquinas.
            if desplazamiento != 0 {
                HStack(spacing: 0) {
                    HStack(spacing: 0) {
                        ForEach(leading) { a in boton(a) }
                    }
                    Spacer(minLength: 0)
                    HStack(spacing: 0) {
                        ForEach(trailing) { a in boton(a) }
                    }
                }
            }
            content
                .frame(maxWidth: .infinity)
                .background(NxColors.card)
                .offset(x: desplazamiento)
                .simultaneousGesture(arrastrar)
                .simultaneousGesture(
                    TapGesture().onEnded { if reposo != 0 { cerrar() } }
                )
        }
        .clipped()
        .modifier(NxAccionesDeVoz(acciones: trailing + leading))
    }

    private func boton(_ a: NxAccionDeslizar) -> some View {
        Button {
            cerrar()
            a.accion()
        } label: {
            VStack(spacing: 4) {
                Image(systemName: a.systemImage)
                    .font(.system(size: 20, weight: .semibold))
                    .accessibilityHidden(true)
                Text(a.titulo)
                    .font(NxV2Type.notaFuerte)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(Color.white)
            .frame(width: anchoAccion)
            .frame(maxHeight: .infinity)
            .background(a.fondo)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHidden(true)
    }

    private var arrastrar: some Gesture {
        DragGesture(minimumDistance: 18, coordinateSpace: .local)
            .onChanged { valor in
                guard abs(valor.translation.width) > abs(valor.translation.height) else { return }
                let destino = reposo + valor.translation.width
                let acotado = min(max(destino, maximoIzquierda - 36), maximoDerecha + 36)
                arrastre = acotado - reposo
            }
            .onEnded { valor in
                guard abs(valor.translation.width) > abs(valor.translation.height) else {
                    withAnimation(.easeOut(duration: 0.18)) { arrastre = 0 }
                    return
                }
                let fin = reposo + valor.translation.width
                var destino: CGFloat = 0
                var dispara: NxAccionDeslizar?
                if !trailing.isEmpty, fin < maximoIzquierda * 1.6 {
                    dispara = trailing.first
                } else if !leading.isEmpty, fin > maximoDerecha * 1.6 {
                    dispara = leading.first
                } else if !trailing.isEmpty, fin < maximoIzquierda / 2 {
                    destino = maximoIzquierda
                } else if !leading.isEmpty, fin > maximoDerecha / 2 {
                    destino = maximoDerecha
                }
                withAnimation(.easeOut(duration: 0.2)) {
                    reposo = destino
                    arrastre = 0
                }
                if let dispara {
                    NxHaptics.impacto()
                    dispara.accion()
                }
            }
    }

    private func cerrar() {
        withAnimation(.easeOut(duration: 0.2)) {
            reposo = 0
            arrastre = 0
        }
    }
}

/// Cada acción de deslizar también se ofrece a VoiceOver y a Control por botón.
private struct NxAccionesDeVoz: ViewModifier {
    let acciones: [NxAccionDeslizar]

    func body(content: Content) -> some View {
        acciones.reduce(AnyView(content)) { vista, a in
            AnyView(vista.accessibilityAction(named: Text(a.titulo)) { a.accion() })
        }
    }
}
