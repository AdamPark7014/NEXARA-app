import SwiftUI

// MARK: - Hoja modal ÚNICA (SISTEMA-APPS, ronda 2)
//
// Antes cada hoja se dibujaba a su manera (fondo, título, Cancelar/Cerrar/Atrás, márgenes 16/20, hoja
// completa para dos filas). Ahora todas son `NxSheet`:
//  - detent medio si el contenido es corto (`.corta`) y completo solo si de verdad lo necesita (`.alta`);
//  - título de 17 seminegrita CENTRADO;
//  - «Cancelar» arriba a la izquierda y la acción en un botón abajo, a la mano (igual en Android, 24-12-2026);
//  - margen de 16 y fondo de pantalla (`NxColors.surface`) con grupos blancos;
//  - nada deshabilitado sin decir por qué: `disabledReason` se pinta sobre el botón.
//
// Para presentar: `.sheet(item: $x) { NxSheet(title: "…", onCancel: { x = nil }) { … } }`.

/// Qué tan alta abre una hoja.
enum NxSheetSize {
    /// Contenido corto: abre al alto de su contenido (Ola 1, 19-12-2026: antes a la mitad, con la mitad de abajo vacía) y
    /// se puede subir a pantalla completa. Si la hoja no lleva su propio scroll (`scrolls: false`), abre a la mitad.
    case corta
    /// Formulario o lista: la misma receta que `corta` (abre a la mitad y se sube con el dedo). Una hoja que abría a
    /// toda altura con tres renglones quedaba medio vacía (Gasolina, Adjuntar, Pasar a un compañero).
    case alta
    /// Solo para lo que necesita toda la pantalla (un hilo de chat, la captura guiada, un editor de propuestas).
    case completa
    /// Una ficha con dos botones abajo (la hoja de aprobación): a dos tercios, para que el detalle se vea completo
    /// sin abrir a toda altura con media pantalla vacía. Se sube con el dedo.
    case ficha
    /// A la medida de su contenido (revisión a ojo 06-12: «Tu salida» y «Adjuntar o ligar» abrían a media pantalla
    /// con más de la mitad vacía). Mide lo que pinta y abre a ese alto; si no cabe, crece a pantalla completa.
    case ajustada

    var detents: Set<PresentationDetent> {
        switch self {
        case .corta, .alta, .ajustada: return [.medium, .large]
        case .completa: return [.large]
        case .ficha: return [.fraction(0.66), .large]
        }
    }
}

/// En el iPad la hoja va al centro y no hace caso de los detents: siempre medía lo mismo, así que un formulario salía cortado con
/// media pantalla libre abajo y un aviso de dos renglones, casi vacío. Aquí toma el alto de su contenido, sin pasarse de la pantalla.
struct NxTamanoEnTableta: ViewModifier {
    let alto: CGFloat?

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *), UIDevice.current.userInterfaceIdiom == .pad {
            content.presentationSizing(NxMedidaDeTableta(
                alto: NxAltoDeHojaEnTableta.de(contenido: alto, pantalla: UIScreen.main.bounds.height)
            ))
        } else {
            content
        }
    }
}

@available(iOS 18.0, *)
private struct NxMedidaDeTableta: PresentationSizing {
    let alto: CGFloat

    func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
        ProposedViewSize(width: NxAltoDeHojaEnTableta.ancho, height: alto)
    }
}

/// Las medidas, aparte para probarlas.
enum NxAltoDeHojaEnTableta {
    static let ancho: CGFloat = 600
    static let minimo: CGFloat = 260
    /// Lista propia o sin medir todavía.
    static let sinMedir: CGFloat = 760
    /// Lo que se deja ver de la pantalla de atrás, arriba y abajo.
    static let margen: CGFloat = 96

    static func de(contenido: CGFloat?, pantalla: CGFloat) -> CGFloat {
        min(max(contenido ?? sinMedir, minimo), max(pantalla - margen, minimo))
    }
}

/// La hoja modal de toda la app. Ver el comentario de arriba.
struct NxSheet<Content: View>: View {
    let title: String
    var cancelLabel: String
    var actionLabel: String?
    var actionEnabled: Bool
    var actionLoading: Bool
    /// Por qué la acción está apagada («Elige a quién pagar»). Se ve solo mientras está apagada.
    var disabledReason: String?
    /// Segunda decisión, en texto de peligro bajo la primaria («Rechazar», «Quitar del plan»). Android `etiquetaDestructiva`.
    var destructiveLabel: String?
    let onDestructive: (() -> Void)?
    var size: NxSheetSize
    /// `false` cuando el contenido ya trae su propio `ScrollView` o `List`.
    var scrolls: Bool
    var dismissDisabled: Bool
    /// Bloquea solo el jalón hacia abajo (el «Cancelar» sigue vivo para preguntar antes de tirar el avance).
    var swipeDisabled: Bool
    let onCancel: () -> Void
    let onAction: (() -> Void)?
    let content: Content
    /// Lo que la hoja suma ABAJO fuera del desplazamiento (una barra fija de botones puesta con `safeAreaInset`): se suma al
    /// alto de las hojas que se miden a sí mismas (`.ajustada`, `.corta`). Sin esto abrían cortas y el contenido quedaba
    /// bajo la barra o con un hueco hasta ella (Ronda 3, 19-12-2026: la hoja de aprobación).
    var pieAlto: CGFloat
    /// Alto que mide el contenido (solo `.ajustada`).
    @State private var altoContenido: CGFloat = 0
    @StateObject private var escrita = NxHojaEscrita()
    @State private var preguntaSalir = false
    @Environment(\.nxHojaAcoplada) private var acoplada

    init(
        title: String,
        cancelLabel: String = "Cancelar",
        actionLabel: String? = nil,
        actionEnabled: Bool = true,
        actionLoading: Bool = false,
        disabledReason: String? = nil,
        destructiveLabel: String? = nil,
        onDestructive: (() -> Void)? = nil,
        size: NxSheetSize = .corta,
        scrolls: Bool = true,
        dismissDisabled: Bool = false,
        swipeDisabled: Bool = false,
        pieAlto: CGFloat = 0,
        onCancel: @escaping () -> Void,
        onAction: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.title = title
        self.cancelLabel = cancelLabel
        self.actionLabel = actionLabel
        self.actionEnabled = actionEnabled
        self.actionLoading = actionLoading
        self.disabledReason = disabledReason
        self.destructiveLabel = destructiveLabel
        self.onDestructive = onDestructive
        self.size = size
        self.scrolls = scrolls
        self.dismissDisabled = dismissDisabled
        self.swipeDisabled = swipeDisabled
        self.pieAlto = pieAlto
        self.onCancel = onCancel
        self.onAction = onAction
        self.content = content()
    }

    /// Barra (44), filo, indicador de arrastre y el margen de abajo del iPhone: lo que la hoja suma a su contenido.
    private static var marcoDeHoja: CGFloat { 104 }

    /// `.ajustada`, `.corta` y `.alta` (con scroll propio de la hoja) abren al alto de su contenido, como en Android; el resto, a su detent fijo.
    private var midePorSuCuenta: Bool { size == .ajustada || ((size == .corta || size == .alta) && scrolls) }

    /// Las hojas con `swipeDisabled` ya preguntan por su cuenta, y las de «Listo» no pierden nada: cambian lo de atrás al momento.
    private var cuidaLoEscrito: Bool { onAction != nil && actionLabel != "Listo" && !swipeDisabled && !dismissDisabled }

    private var detentes: Set<PresentationDetent> {
        guard midePorSuCuenta else { return size.detents }
        guard let alto = altoMedido else { return [.medium] }
        return [.height(alto), .large]
    }

    /// En el iPad también se miden las que en el iPhone abren a toda la pantalla.
    private var seMide: Bool { midePorSuCuenta || (scrolls && UIDevice.current.userInterfaceIdiom == .pad) }

    /// Lo que mide la hoja completa; `nil` mientras no se sabe o si trae su propia lista.
    private var altoMedido: CGFloat? {
        guard seMide, altoContenido > 0 else { return nil }
        return altoContenido + Self.marcoDeHoja + pieAlto + altoDeAccion + (motivoVisible == nil ? 0 : 36)
    }

    /// Botón (54) y sus márgenes.
    private var altoDeAccion: CGFloat { (conAccion ? 74 : 0) + (conDestructiva ? 52 : 0) }
    private var conAccion: Bool { actionLabel != nil && onAction != nil }
    private var conDestructiva: Bool { destructiveLabel != nil && onDestructive != nil }

    private var motivoVisible: String? {
        guard actionLabel != nil, !actionEnabled, !actionLoading else { return nil }
        let motivo = (disabledReason ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return motivo.isEmpty ? nil : motivo
    }

    var body: some View {
        VStack(spacing: 0) {
            barra
            Rectangle().fill(NxColors.border).frame(height: 1).accessibilityHidden(true)
            if scrolls {
                NxDesplazaAlAviso {
                    ScrollView {
                        content
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(NxSpacing.screenH)
                            .background {
                                if seMide {
                                    GeometryReader { g in
                                        Color.clear
                                            .onAppear { altoContenido = g.size.height }
                                            .onChange(of: g.size.height) { _, alto in
                                                // Las de lista larga no se encogen mientras se busca en ellas.
                                                altoContenido = size == .completa ? max(altoContenido, alto) : alto
                                            }
                                    }
                                }
                            }
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .scrollBounceBehavior(.basedOnSize)
                }
            } else {
                content
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            // El filo dice que arriba hay más por bajar: sin él, el último campo parecía cortado por el botón.
            if scrolls && (conAccion || conDestructiva) {
                Rectangle().fill(NxColors.border).frame(height: 1).accessibilityHidden(true)
            }
            pieDeAccion
        }
        // Lo que se abra desde el contenido sí es una hoja: lleva su «Cancelar» y su filo.
        .environment(\.nxHojaAcoplada, false)
        .background(NxColors.elevada.ignoresSafeArea())
        .interactiveDismissDisabled(dismissDisabled || swipeDisabled || (cuidaLoEscrito && escrita.tocada))
        .nxEscuchaEscritura(escrita)
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive, action: onCancel)
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
        .presentationDetents(detentes)
        .modifier(NxTamanoEnTableta(alto: altoMedido))
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(NxRadius.l)
        .presentationBackground(NxColors.elevada)
        // En oscuro la hoja (#1A222C) y lo que queda detrás se separaban solo 1.2:1: un filo la despega.
        .overlay {
            UnevenRoundedRectangle(
                topLeadingRadius: NxRadius.l, bottomLeadingRadius: 0,
                bottomTrailingRadius: 0, topTrailingRadius: NxRadius.l, style: .continuous
            )
            .strokeBorder(acoplada ? Color.clear : NxColors.filoDeElevacion, lineWidth: 1)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    /// El botón principal de la hoja y, si está apagado, por qué.
    @ViewBuilder
    private var pieDeAccion: some View {
        if conAccion || conDestructiva {
            VStack(alignment: .center, spacing: 8) {
                if let motivo = motivoVisible {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let actionLabel, let onAction {
                    NxPrimaryButton(actionLabel, loading: actionLoading, enabled: actionEnabled, action: {
                        // Con el teclado arriba, el campo enfocado se quedaba con la vista y el aviso de error no se veía.
                        cerrarTeclado()
                        onAction()
                    })
                    .accessibilityHint(actionEnabled ? "" : (disabledReason ?? ""))
                }
                if let destructiveLabel, let onDestructive {
                    Button {
                        cerrarTeclado()
                        onDestructive()
                    } label: {
                        Text(destructiveLabel)
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.dangerText)
                            .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(NxPressableStyle())
                    .disabled(actionLoading)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 8)
            .padding(.bottom, 12)
        }
    }

    @ViewBuilder
    private var barra: some View {
        if acoplada { barraDePanel } else { barraDeHoja }
    }

    private func salir() {
        if cuidaLoEscrito && escrita.conAlgo { preguntaSalir = true } else { onCancel() }
    }

    /// En el panel derecho del iPad: título a la izquierda, como los demás detalles, y una equis para salir (igual que en Android).
    private var barraDePanel: some View {
        HStack(spacing: 8) {
            Text(title)
                .font(NxFont.titulo(20, relativeTo: .title3))
                .foregroundStyle(NxColors.fg)
                .lineLimit(2)
                .minimumScaleFactor(0.85)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            Button(action: salir) {
                Image(systemName: "xmark")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxBotonDeBarra())
            .disabled(dismissDisabled)
            .accessibilityLabel(cancelLabel)
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 8)
        .frame(minHeight: 52)
    }

    /// Cancelar a la izquierda y el título al centro. La acción va abajo, a la mano (igual que en Android).
    private var barraDeHoja: some View {
        ZStack {
            Text(title)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .padding(.horizontal, 96)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 0) {
                Button(action: salir) {
                    Text(cancelLabel)
                        .font(NxFont.texto(17, relativeTo: .body))
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxBotonDeBarra())
                .disabled(dismissDisabled)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, NxSpacing.screenH)
        }
        .frame(minHeight: 52)
    }
}

// MARK: - Grupos y filas de formulario

/// Un grupo de filas en superficie blanca (radio 16, borde 1) con encabezado y pie opcionales. Es el
/// reemplazo de las listas sin diseño dentro de una hoja: cada fila va separada por `NxInsetDivider`.
struct NxFormGroup<Content: View>: View {
    var header: String?
    var footer: String?
    let content: Content

    init(header: String? = nil, footer: String? = nil, @ViewBuilder content: () -> Content) {
        self.header = header
        self.footer = footer
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let header, !header.isEmpty {
                // El título de sección de las maquetas, igual que en Android y en el resto de la app.
                Text(header)
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
            }
            VStack(spacing: 0) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                        .strokeBorder(NxColors.border, lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            if let footer, !footer.isEmpty {
                Text(footer)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
            }
        }
    }
}

/// Divisor de 1 px con el mismo sangrado de 16 a la izquierda en TODAS las listas y grupos.
struct NxInsetDivider: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.border)
            .frame(height: 1)
            .padding(.leading, NxSpacing.screenH)
            .accessibilityHidden(true)
    }
}

/// Elegir una entre opciones de una o dos palabras (rubro, categoría, día): chips en renglones, como en Android.
/// Con detalle o textos largos se usa `NxChoiceList`.
struct NxFormChips<ID: Hashable>: View {
    var header: String? = nil
    let opciones: [NxOpcion<ID>]
    let seleccion: ID?
    var habilitado: Bool = true
    let onSelect: (ID) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let header {
                Text(header)
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
            }
            CoreFlowLayout(spacing: 8) {
                ForEach(opciones) { opcion in
                    NxFilterPill(label: opcion.titulo, selected: opcion.id == seleccion) { onSelect(opcion.id) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .disabled(!habilitado)
    }
}

/// Una opción de `NxChoiceList`.
struct NxOpcion<ID: Hashable>: Identifiable {
    let id: ID
    let titulo: String
    var detalle: String? = nil
    var systemImage: String? = nil
}

/// Lista para ELEGIR una opción dentro de una hoja o un formulario: filas de 52 con separador, la elegida
/// con paloma de marca y fondo `brand-soft` (selección VISIBLE; antes eran renglones de texto sueltos).
struct NxChoiceList<ID: Hashable>: View {
    let opciones: [NxOpcion<ID>]
    let seleccion: ID?
    var habilitado: Bool = true
    let onSelect: (ID) -> Void

    var body: some View {
        ForEach(Array(opciones.enumerated()), id: \.element.id) { indice, opcion in
            if indice > 0 { NxInsetDivider() }
            fila(opcion)
        }
    }

    private func fila(_ opcion: NxOpcion<ID>) -> some View {
        let elegida = seleccion == opcion.id
        return Button {
            onSelect(opcion.id)
        } label: {
            HStack(alignment: .center, spacing: 12) {
                if let icono = opcion.systemImage {
                    Image(systemName: icono)
                        .font(.system(size: 17, weight: .regular))
                        .foregroundStyle(elegida ? NxColors.brandText : NxColors.fg2)
                        .frame(width: 24)
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(opcion.titulo)
                        .font(NxFont.texto(15, weight: elegida ? .semibold : .regular, relativeTo: .subheadline))
                        .foregroundStyle(elegida ? NxColors.brandText : NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let detalle = opcion.detalle, !detalle.isEmpty {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if elegida {
                    Image(systemName: "checkmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .background(elegida ? NxColors.brandSoft : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(elegida ? AccessibilityTraits.isSelected : [])
    }
}

/// Una fila de dato dentro de un `NxFormGroup`: etiqueta a la izquierda y valor a la derecha (o debajo si
/// es largo), con el mismo alto y sangrado que `NxChoiceList`. Pasa `onClick` para que toda la fila abra algo.
struct NxFormRow<Trailing: View>: View {
    let titulo: String
    var detalle: String?
    var onClick: (() -> Void)?
    let trailing: Trailing

    init(
        _ titulo: String,
        detalle: String? = nil,
        onClick: (() -> Void)? = nil,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.titulo = titulo
        self.detalle = detalle
        self.onClick = onClick
        self.trailing = trailing()
    }

    var body: some View {
        if let onClick {
            Button(action: onClick) { fila }
                .buttonStyle(.plain)
        } else {
            fila
        }
    }

    private var fila: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(titulo)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let detalle, !detalle.isEmpty {
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .contentShape(Rectangle())
    }
}

extension NxFormRow where Trailing == EmptyView {
    init(_ titulo: String, detalle: String? = nil, onClick: (() -> Void)? = nil) {
        self.init(titulo, detalle: detalle, onClick: onClick, trailing: { EmptyView() })
    }
}

// MARK: - Navegador de periodo único

/// «‹ periodo ›» centrado. Flechas de 44; la deshabilitada se queda visible pero tenue, y el porqué
/// («Es la semana más reciente») solo lo dice VoiceOver: escrito debajo era relleno (capataz 13-12). Lo usan Nómina, Desempeño, Trayectoria y todo lo que se mueve por
/// semanas, meses o días.
struct NxPeriodNavigator: View {
    let titulo: String
    var subtitulo: String? = nil
    var puedeIrAtras: Bool = true
    var puedeIrAdelante: Bool = true
    var motivoAtras: String? = nil
    var motivoAdelante: String? = nil
    /// El periodo se puede elegir: lo dice un triangulito junto al título, igual que en Android.
    var elegible: Bool = false
    let onAtras: () -> Void
    let onAdelante: () -> Void

    /// Ronda 3 (19-12-2026): una sola fila de 40 pt (antes ~46 con el título y la semana en dos líneas grandes). Con
    /// ancho de sobra el título y el subtítulo van en UNA línea («lun 23 nov – dom 29 nov · Semana pasada»); si no caben,
    /// en dos líneas chicas dentro de los mismos 40 pt. Las flechas siguen tocándose en 44 (el área de toque sobresale).
    private static let alto: CGFloat = 40

    var body: some View {
        HStack(spacing: 0) {
            flecha("chevron.left", activa: puedeIrAtras, nombre: "Periodo anterior", motivo: motivoAtras, accion: onAtras)
            HStack(spacing: 6) {
                centro
                if elegible {
                    Image(systemName: "arrowtriangle.down.fill")
                        .font(.system(size: 7, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityHidden(true)
                }
            }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
            flecha("chevron.right", activa: puedeIrAdelante, nombre: "Periodo siguiente", motivo: motivoAdelante, accion: onAdelante)
        }
        .frame(maxWidth: .infinity)
        .frame(height: Self.alto)
    }

    private var haySubtitulo: Bool { !(subtitulo ?? "").isEmpty }

    private var centro: some View {
        ViewThatFits(in: .horizontal) {
            // Una línea.
            HStack(spacing: 6) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                if haySubtitulo {
                    Text("·")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    Text(subtitulo ?? "")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            // Dos líneas chicas.
            VStack(spacing: 0) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                if haySubtitulo {
                    Text(subtitulo ?? "")
                        .font(NxFont.texto(12, relativeTo: .caption))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
            }
        }
    }

    private func flecha(
        _ icono: String,
        activa: Bool,
        nombre: String,
        motivo: String?,
        accion: @escaping () -> Void
    ) -> some View {
        Button {
            if activa { accion() }
        } label: {
            Image(systemName: icono)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(activa ? NxColors.brandText : NxColors.muted.opacity(0.35))
                .frame(width: NxMetrics.minTap, height: Self.alto)
                // Toque de 44 × 44 aunque la fila mida 40.
                .contentShape(Rectangle().inset(by: -2))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(nombre)
        .accessibilityHint(activa ? "" : (motivo ?? "No hay más periodos"))
    }
}

// MARK: - Barra de avance de un solo color

/// Barra de avance PLANA (SISTEMA-APPS: nada de degradado): pista `border`, relleno de un solo color y el
/// número al lado («33 %»). `valor` va de 0 a 1; `nil` = no se sabe (barra vacía, sin número).
struct NxProgressBar: View {
    let valor: Double?
    /// `nil` = la tinta del módulo en curso (`nxAcentoModulo`) o, fuera de un módulo, el verde de marca.
    var tint: Color? = nil
    var mostrarNumero: Bool = true
    var altura: CGFloat = 6
    @Environment(\.nxAcentoModulo) private var acento

    private var acotado: Double { min(max(valor ?? 0, 0), 1) }

    var body: some View {
        HStack(spacing: 10) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(NxColors.border)
                    Capsule()
                        .fill(tint ?? acento ?? NxColors.brand)
                        .frame(width: geo.size.width * CGFloat(acotado))
                }
            }
            .frame(height: altura)
            if mostrarNumero, valor != nil {
                Text(NxFormat.percent(Int((acotado * 100).rounded())))
                    .font(NxType.bodySmall)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(valor == nil ? "Avance desconocido" : "Avance \(NxFormat.percent(Int((acotado * 100).rounded())))")
    }
}

// MARK: - Tarjeta oscura plana

extension View {
    /// Fondo de una tarjeta oscura (jornada, banda de actividad): superficie PLANA del token oscuro, radio
    /// de tarjeta y sin sombra ni resplandor (SISTEMA-APPS: ningún degradado).
    func nxDarkCard(padding: CGFloat = NxSpacing.screenH) -> some View {
        self
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(NxColors.filoDeElevacion, lineWidth: 1)
                    .allowsHitTesting(false)
            )
    }
}

// MARK: - Formatos de resumen

extension NxFormat {
    /// «$305,732.50 MXN»: los resúmenes de dinero dicen la moneda (SISTEMA-APPS).
    static func mxnResumen(_ value: Double) -> String {
        "\(mxn(value)) MXN"
    }

    /// «$305,733 MXN» sin centavos, para KPIs.
    static func mxnResumenEntero(_ value: Double) -> String {
        "\(mxnWhole(value)) MXN"
    }
}

/// Estilo de los botones de la barra de una hoja. `.plain` atenúa a la mitad un botón desactivado (la letra gris de
/// «Guardar» bajaba a 2.1:1); este lo deja en su color (`muted`, 5.6:1) y solo cambia al presionar.
struct NxBotonDeBarra: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}
