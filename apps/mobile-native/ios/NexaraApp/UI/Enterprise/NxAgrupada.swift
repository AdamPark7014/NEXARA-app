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
    // Escala de la maqueta v4 que Adam aprobó el 21-12 («Exacto de eso hablo»), puesta el 24-12-2026: título 30, sección 19,
    // fila 15, apoyo 13 y nota 12. Antes el cuerpo iba en 17 y los títulos de fila se partían en dos renglones.
    /// Título grande de pantalla raíz (30 con la letra por omisión).
    static let pantalla = NxFont.titulo(30, relativeTo: .largeTitle)
    /// Título de bloque protagonista (22).
    static let titulo = NxFont.titulo(22, relativeTo: .title2)
    /// Encabezado de sección (19).
    static let seccion = NxFont.titulo(19, relativeTo: .title3)
    /// Lo que se lee de corrido (16): los mensajes del chat y del asistente.
    static let lectura = NxFont.texto(16, weight: .regular, relativeTo: .callout)
    /// Cuerpo y título de fila (15).
    static let cuerpo = NxFont.texto(15, weight: .regular, relativeTo: .subheadline)
    static let cuerpoFuerte = NxFont.texto(15, weight: .semibold, relativeTo: .subheadline)
    /// Secundario (13).
    static let secundario = NxFont.texto(13, weight: .regular, relativeTo: .footnote)
    static let secundarioFuerte = NxFont.texto(13, weight: .semibold, relativeTo: .footnote)
    /// Mínimo (12): horas, insignias, pie de las filas.
    static let nota = NxFont.texto(12, weight: .regular, relativeTo: .caption)
    static let notaFuerte = NxFont.texto(12, weight: .semibold, relativeTo: .caption)
    /// Cifra protagonista (usa `.monospacedDigit()` al pintarla).
    static let cifra = NxFont.titulo(22, relativeTo: .title2)
    static let cifraGrande = NxFont.titulo(32, relativeTo: .largeTitle)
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
    /// Radio continuo de la lista agrupada: el mismo de toda tarjeta (`NxRadius.l`, 22 en la maqueta v4).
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
                .overlay(forma.strokeBorder(NxColors.borderSubtle, lineWidth: 1))
                .nxSombraTarjeta()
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
                .clipShape(RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
                .background { superficie }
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

/// Las filas de un grupo: una debajo de otra en el iPhone y de dos en dos en el iPad acostado, donde una sola columna dejaba medio
/// renglón en blanco y la mitad de la lista fuera de la pantalla. Para renglones con acciones, que no abren una ficha (Android `NxParejas`).
/// `abierta`: en el iPad acostado la lista se acomoda a la izquierda y su detalle (`debajo`) sale a la derecha; como acordeón empujaba a
/// los demás y dejaba un hueco en blanco a su lado. En el iPhone, el detalle va debajo de su renglón.
struct NxParejas<Item: Identifiable, Fila: View, Debajo: View>: View {
    let items: [Item]
    let abierta: Item.ID?
    let fila: (Item) -> Fila
    let debajo: (Item) -> Debajo
    @Environment(\.nxAnchoDePaneles) private var ancho

    init(
        _ items: [Item],
        abierta: Item.ID?,
        @ViewBuilder fila: @escaping (Item) -> Fila,
        @ViewBuilder debajo: @escaping (Item) -> Debajo
    ) {
        self.items = items
        self.abierta = abierta
        self.fila = fila
        self.debajo = debajo
    }

    private struct Renglon: Identifiable {
        let primero: Item
        let segundo: Item?
        var id: Item.ID { primero.id }
    }

    private var renglones: [Renglon] {
        guard ancho != nil, items.count > 1 else { return items.map { Renglon(primero: $0, segundo: nil) } }
        return stride(from: 0, to: items.count, by: 2).map { i in
            Renglon(primero: items[i], segundo: i + 1 < items.count ? items[i + 1] : nil)
        }
    }

    @ViewBuilder
    var body: some View {
        let juntos = ancho != nil && items.count > 1
        if ancho != nil, let abierta, let deQuien = items.first(where: { $0.id == abierta }) {
            HStack(alignment: .top, spacing: 0) {
                lista
                debajo(deQuien)
                    .id(deQuien.id)
                    .padding(.top, 8)
                    .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .overlay { raya }
        } else {
            enRenglones(juntos)
        }
    }

    /// Todos, uno tras otro, mientras hay un detalle abierto a su derecha.
    private var lista: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { indice, item in
                if indice > 0 { NxAgrupadaDivisor() }
                celda(item)
                    .id(item.id)
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    private var raya: some View {
        Rectangle().fill(NxColors.border).frame(width: 1).allowsHitTesting(false).accessibilityHidden(true)
    }

    private func enRenglones(_ juntos: Bool) -> some View {
        ForEach(Array(renglones.enumerated()), id: \.element.id) { indice, renglon in
            if indice > 0 { NxAgrupadaDivisor() }
            if juntos {
                HStack(alignment: .top, spacing: 0) {
                    celda(renglon.primero)
                    if let segundo = renglon.segundo {
                        celda(segundo)
                            .id(segundo.id)
                    } else {
                        Color.clear.frame(maxWidth: .infinity, maxHeight: 0)
                    }
                }
                // Una raya entre las dos columnas: sin ella dos solicitudes con botones parecían una sola.
                .overlay {
                    if renglon.segundo != nil {
                        raya
                    }
                }
            } else {
                fila(renglon.primero)
                if renglon.primero.id == abierta {
                    debajo(renglon.primero)
                        .frame(maxWidth: .infinity, alignment: .topLeading)
                }
            }
        }
    }

    /// El renglón abierto va hundido: así se sabe de quién es el detalle de la derecha.
    private func celda(_ item: Item) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            fila(item)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(item.id == abierta ? NxColors.sunken : Color.clear)
    }
}

extension NxParejas where Debajo == EmptyView {
    init(_ items: [Item], @ViewBuilder fila: @escaping (Item) -> Fila) {
        self.init(items, abierta: nil, fila: fila, debajo: { _ in EmptyView() })
    }
}

/// Una lista de elementos como grupo agrupado, con los separadores puestos.
struct NxAgrupadaLista<Item: Identifiable, Fila: View>: View {
    let items: [Item]
    var titulo: String?
    var subtitulo: String?
    var pie: String?
    var vidrio: Bool
    /// De dos en dos en el iPad acostado (`NxParejas`).
    var enParejas: Bool
    let fila: (Item) -> Fila

    init(
        _ items: [Item],
        titulo: String? = nil,
        subtitulo: String? = nil,
        pie: String? = nil,
        vidrio: Bool = false,
        enParejas: Bool = false,
        @ViewBuilder fila: @escaping (Item) -> Fila
    ) {
        self.items = items
        self.titulo = titulo
        self.subtitulo = subtitulo
        self.pie = pie
        self.vidrio = vidrio
        self.enParejas = enParejas
        self.fila = fila
    }

    var body: some View {
        NxAgrupada(titulo: titulo, subtitulo: subtitulo, pie: pie, vidrio: vidrio) {
            if enParejas {
                NxParejas(items, fila: fila)
            } else {
                ForEach(Array(items.enumerated()), id: \.element.id) { indice, item in
                    if indice > 0 { NxAgrupadaDivisor() }
                    fila(item)
                }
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
    /// Una tercera línea en ámbar: lo que va tarde o pide atención (`extra` en Android).
    private var aviso: String?
    /// Aún no hay nada elegido: el texto invita («Elige a la persona»), no es un valor. Va en gris y sin negrita, como en Android.
    private var invitacion = false

    func conAviso(_ texto: String?) -> Self {
        var copia = self
        copia.aviso = texto
        return copia
    }

    func comoInvitacion(_ si: Bool) -> Self {
        var copia = self
        copia.invitacion = si
        return copia
    }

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
                    // Seminegrita, igual que `NxFila` de Android.
                    .font(invitacion ? NxV2Type.cuerpo : NxV2Type.cuerpoFuerte)
                    .foregroundStyle(invitacion ? NxColors.muted : tituloColor)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if let subtitulo, !subtitulo.isEmpty {
                    Text(subtitulo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let aviso {
                    Text(aviso).font(NxV2Type.secundario).foregroundStyle(NxColors.warningText)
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

/// Pantalla raíz: la cabecera la pone `nxRaizGrande`, la misma de Actividades y Asistencia. `accesorio` va a la DERECHA en la
/// barra (botón «nuevo»), antes de la campana y la foto. Quien la usa ya no debe esconder la barra de navegación.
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
        .nxRaizGrande(titulo) { accesorio }
    }
}

private struct NxRefrescarOpcional: ViewModifier {
    let accion: (() async -> Void)?

    @ViewBuilder
    func body(content: Content) -> some View {
        if let accion {
            content.nxRecargable { await accion() }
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
