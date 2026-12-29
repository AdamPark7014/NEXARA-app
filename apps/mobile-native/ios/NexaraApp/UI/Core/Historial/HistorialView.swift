import SwiftUI
import UIKit
import Combine

// MARK: - Historial de un registro
//
// «Quién cambió qué, con su antes y su después», en su versión de teléfono: filtros Todo · Cambios · Notas,
// separadores por día, una fila por movimiento y, abajo, el campo para agregar una nota. Hoy se abre desde
// el detalle de una actividad; el mismo `tipo` sirve para cotizaciones, proyectos y vehículos
// (`ExpedienteRepository`). Su gemela en Android es `ui/console/historial/HistorialScreen.kt`.
//
// Solo usa las piezas y los colores del sistema de diseño (`NxColors`, `NxSpacing`, `NxEmptyState`…).
// La app se pinta siempre en claro (`UIUserInterfaceStyle = Light`); como aquí no hay ningún color
// propio, el día que el sistema tenga oscuro esta pantalla lo toma sin cambios.

// MARK: Letra que sigue el tamaño del sistema

/// Mismos cuerpos de letra que `NxType` (15, 13, 12), pero que crecen con el tamaño de texto que la
/// persona eligió en Ajustes. `NxType` es de tamaño fijo a propósito; el Historial es lectura larga y
/// tiene que poder agrandarse sin cortar nada, así que todo su texto envuelve en vez de truncar.
private struct HistorialLetra: ViewModifier {
    @ScaledMetric private var tamano: CGFloat
    private let peso: Font.Weight

    init(base: CGFloat, peso: Font.Weight, relativoA estilo: Font.TextStyle) {
        _tamano = ScaledMetric(wrappedValue: base, relativeTo: estilo)
        self.peso = peso
    }

    func body(content: Content) -> some View {
        content.font(NxFont.fijo(size: tamano, weight: peso))
    }
}

extension View {
    func historialLetra(_ base: CGFloat, peso: Font.Weight = .regular, relativoA estilo: Font.TextStyle = .body) -> some View {
        modifier(HistorialLetra(base: base, peso: peso, relativoA: estilo))
    }
}

// MARK: Pantalla

/// Pantalla «Historial» de un registro. Va dentro de un `NavigationStack`; quien la empuja le pone la
/// barra (`.nxBrandNavBar(title: "Historial")`).
struct ExpedienteHistorialView: View {
    @StateObject private var store: HistorialStore
    /// «Deshacer» de cada cambio (`DeshacerHistorial.swift`).
    @StateObject private var deshacer: DeshacerHistorialModelo
    /// «AN-0407 · Instalar 14 cámaras»: lo que dice de qué registro es este historial.
    private let encabezado: String?
    /// «esta actividad»: para los textos del estado vacío.
    private let etiquetaRegistro: String

    @Environment(\.dynamicTypeSize) private var tamanoDeLetra

    init(
        tipo: String,
        registroId: Int,
        encabezado: String? = nil,
        etiquetaRegistro: String = "esta actividad"
    ) {
        _store = StateObject(wrappedValue: HistorialStore(tipo: tipo, registroId: registroId))
        _deshacer = StateObject(wrappedValue: DeshacerHistorialModelo(tipo: tipo, registroId: registroId))
        self.encabezado = encabezado
        self.etiquetaRegistro = etiquetaRegistro
    }

    var body: some View {
        VStack(spacing: 0) {
            lista
            if store.historial != nil && store.puedeComentar {
                compositor
            }
        }
        .nxScreenBackground()
        // La pantalla lleva su propio campo abajo: la barra de pestañas del shell estorbaría.
        .nxOcultaBarraInferior()
        .task { await store.cargar() }
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            store.colaCambio()
        }
        // Una nota guardada que el teléfono dejó de intentar: su texto vuelve al campo y se avisa.
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineMutationDiscarded)
                .receive(on: DispatchQueue.main)
        ) { notificacion in
            if let id = notificacion.userInfo?["id"] as? String {
                store.notaDescartada(id: id)
            }
        }
        .onChange(of: store.filtro) { _, nuevo in
            avisarAVoiceOver(HistorialReglas.anuncio(filtro: nuevo, visibles: store.visibles))
        }
        .onChange(of: store.errorDeNota) { _, nuevo in
            if let nuevo { avisarAVoiceOver(nuevo) }
        }
        .onChange(of: store.texto) { _, _ in
            store.textoCambio()
        }
        .sheet(item: $deshacer.confirmando) { confirmacion in
            HojaDeshacer(
                entrada: confirmacion.entrada,
                ocupado: deshacer.ocupadoId == confirmacion.id,
                onConfirmar: {
                    Task {
                        if await deshacer.confirmar() { await store.cargar() }
                    }
                },
                onCancelar: { deshacer.confirmando = nil }
            )
        }
    }

    /// «Deshacer», «Deshecho por…» y el mensaje del API debajo de una entrada del servidor (id «e<n>»).
    @ViewBuilder
    private func pieDeshacer(_ fila: HistorialFila) -> some View {
        if fila.id.hasPrefix("e"), let id = Int(fila.id.dropFirst()),
           let entrada = store.entradas.first(where: { $0.id == id }) {
            DeshacerPie(
                deshechaTexto: DeshacerReglas.textoDeshecha(entrada, todas: store.entradas),
                ofrecer: deshacer.ofrece(entrada),
                ocupado: deshacer.ocupadoId == id,
                aviso: deshacer.avisos[id],
                quien: fila.quien,
                onDeshacer: { deshacer.pedir(entrada) }
            )
        }
    }

    private func avisarAVoiceOver(_ texto: String) {
        UIAccessibility.post(notification: .announcement, argument: texto)
    }

    // MARK: Lista

    private var lista: some View {
        ScrollView {
            LazyVStack(spacing: 0, pinnedViews: [.sectionHeaders]) {
                cabecera
                if store.historial != nil, let mensaje = store.mensajeDeActualizacion {
                    NxRefreshErrorBanner(message: mensaje, onRetry: { Task { await store.cargar() } })
                        .padding(.horizontal, NxSpacing.screenH)
                        .padding(.vertical, NxSpacing.s)
                }
                cuerpo
                Color.clear.frame(height: NxSpacing.xl)
            }
        }
        .nxRecargable { await store.cargar() }
        .scrollDismissesKeyboard(.interactively)
        .avisoSnackbar($store.aviso)
        .avisoSnackbar($deshacer.listo)
    }

    /// Franja blanca de arriba: de qué registro es, cuántos movimientos hay y los filtros.
    private var cabecera: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            if let encabezado, !encabezado.isEmpty {
                Text(encabezado)
                    .historialLetra(15, peso: .semibold)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Sin ningún movimiento todavía no hay nada que contar ni que filtrar.
            if store.historial != nil, store.total > 0 {
                Text(HistorialReglas.contador(visibles: store.visibles, total: store.total))
                    .historialLetra(12, peso: .medium, relativoA: .caption)
                    .foregroundStyle(NxColors.muted)
                filtros
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card)
    }

    /// Todo · Cambios · Notas con el chip único de filtro (`NxFilterPill`: 36 visibles, 44 de toque).
    private var filtros: some View {
        NxFilterBar(horizontalPadding: 0) {
            ForEach(HistorialFiltro.allCases, id: \.self) { filtro in
                NxFilterPill(label: filtro.titulo, selected: store.filtro == filtro) {
                    store.filtro = filtro
                }
                .accessibilityLabel(filtro.etiquetaHablada)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Qué mostrar")
    }

    // MARK: Cuerpo

    @ViewBuilder
    private var cuerpo: some View {
        if store.historial == nil {
            sinHistorial
        } else {
            let secciones = store.secciones()
            if secciones.isEmpty {
                vacio
            } else {
                ForEach(secciones) { seccion in
                    Section {
                        ForEach(Array(seccion.filas.enumerated()), id: \.element.id) { indice, fila in
                            HistorialEntradaView(fila: fila)
                            pieDeshacer(fila)
                            if indice < seccion.filas.count - 1 {
                                NxRowDivider()
                            }
                        }
                    } header: {
                        HistorialDiaCabecera(titulo: seccion.titulo)
                    }
                }
                // Si llegaron tantas como se pidieron, puede haber más viejas sin mostrar.
                if store.entradas.count >= ExpedienteRepository.limiteDeEntradas {
                    Text("Se muestran los últimos \(ExpedienteRepository.limiteDeEntradas) movimientos.")
                        .historialLetra(12, relativoA: .caption)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, NxSpacing.screenH)
                        .padding(.vertical, NxSpacing.m)
                }
            }
        }
    }

    /// Todavía no hay historial a la vista: cargando, o el motivo por el que no llegó.
    @ViewBuilder
    private var sinHistorial: some View {
        if let fallo = store.fallo {
            switch fallo {
            case .sinConexion:
                NxErrorState(
                    title: "Sin conexión",
                    message: ApiError.noConnectionMessage,
                    systemImage: "wifi.slash",
                    retry: { Task { await store.cargar() } }
                )
            case .sesionVencida:
                NxEmptyState(
                    title: "Tu sesión venció",
                    subtitle: "Inicia sesión de nuevo para ver el historial.",
                    systemImage: "lock.fill",
                    actionLabel: "Iniciar sesión",
                    onAction: { SessionExpiredNotice.shared.notify() }
                )
            case .sinPermiso:
                NxEmptyState(
                    title: "No puedes ver este historial",
                    subtitle: "El registro ya no existe o no tienes permiso para verlo.",
                    systemImage: "eye.slash"
                )
            case .otro(let mensaje):
                NxErrorState(
                    title: "No se pudo cargar el historial",
                    message: mensaje,
                    retry: { Task { await store.cargar() } }
                )
            }
        } else {
            NxSkeletonList(itemCount: 4)
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.m)
        }
    }

    /// Hay historial pero nada que enseñar con este filtro.
    @ViewBuilder
    private var vacio: some View {
        switch store.filtro {
        case .todo:
            NxEmptyState(
                title: "Aquí verás cada cambio de \(etiquetaRegistro)",
                subtitle: "Quién hizo cada cambio, qué dato cambió y cómo estaba antes. Se llena con la primera edición"
                    + (store.puedeComentar ? ", o con la primera nota que dejes." : "."),
                systemImage: "clock.arrow.circlepath"
            )
        case .cambios:
            NxEmptyState(
                title: "Todavía no hay cambios",
                subtitle: "Aquí aparece lo que alguien edite en \(etiquetaRegistro).",
                systemImage: "square.and.pencil"
            )
        case .notas:
            NxEmptyState(
                title: "Todavía no hay notas",
                subtitle: store.puedeComentar
                    ? "Escribe la primera en el campo de abajo."
                    : "Cuando alguien deje una nota, la verás aquí.",
                systemImage: "text.bubble"
            )
        }
    }

    // MARK: Agregar nota

    private var compositor: some View {
        VStack(spacing: 0) {
            NxRowDivider()
            composicion
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.s)
        }
        .background(NxColors.card)
    }

    @ViewBuilder
    private var composicion: some View {
        let campo = CampoDelineado(
            etiqueta: "Escribe una nota",
            texto: $store.texto,
            error: store.errorDeNota,
            ayuda: ayudaDeLargo,
            multilinea: true,
            habilitado: !store.enviando,
            fondo: NxColors.card,
            maxLargo: HistorialReglas.notaMaxima
        )
        let boton = NxPrimaryButton(
            "Agregar",
            loading: store.enviando,
            enabled: !HistorialReglas.limpiarNota(store.texto).isEmpty,
            fullWidth: tamanoDeLetra.isAccessibilitySize,
            action: { Task { await store.agregarNota() } }
        )
        .accessibilityHint("Agrega la nota al historial")
        if tamanoDeLetra.isAccessibilitySize {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                campo
                boton
            }
        } else {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                campo
                boton
            }
        }
    }

    /// «470 de 500» cuando ya falta poco para el tope. Cuenta igual que el error de «Agregar» y que el
    /// servidor (UTF-16, sin espacios en los bordes): un emoji vale 2.
    private var ayudaDeLargo: String? {
        HistorialReglas.ayudaDeLargo(store.texto)
    }
}

// MARK: Separador de día

/// «Hoy, sábado 28 de noviembre»: franja hundida con filo arriba y abajo. Queda fija mientras se
/// recorren los movimientos de ese día.
struct HistorialDiaCabecera: View {
    let titulo: String

    var body: some View {
        Text(titulo)
            .historialLetra(12, peso: .medium, relativoA: .caption)
            .foregroundStyle(NxColors.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
            .background(NxColors.sunken)
            .overlay(alignment: .top) { NxRowDivider() }
            .overlay(alignment: .bottom) { NxRowDivider() }
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: Una entrada

/// Un movimiento: sello con iniciales, «Nombre + frase», la hora, cada dato con su antes tachado y su
/// después en negritas, la nota en caja hundida y, si lo hizo Nexara sola, de dónde salió.
/// VoiceOver lo lee como una sola frase (`HistorialFila.hablado`).
struct HistorialEntradaView: View {
    let fila: HistorialFila

    @Environment(\.dynamicTypeSize) private var tamanoDeLetra
    @ScaledMetric(relativeTo: .body) private var ladoDelSello: CGFloat = 32

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.m) {
            sello
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                encabezado
                ForEach(Array(fila.campos.enumerated()), id: \.offset) { _, campo in
                    VStack(alignment: .leading, spacing: NxSpacing.xxs) {
                        Text(campo.etiqueta)
                            .historialLetra(12, relativoA: .caption)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        textoDelCambio(campo)
                            .historialLetra(13)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.top, NxSpacing.xs)
                }
                if let comentario = fila.comentario {
                    Text(comentario)
                        .historialLetra(15)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, NxSpacing.m)
                        .padding(.vertical, NxSpacing.s)
                        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                                .strokeBorder(NxColors.borderSubtle, lineWidth: 1)
                        )
                        .padding(.top, NxSpacing.xs)
                }
                if let detalle = fila.detalle {
                    Text(detalle)
                        .historialLetra(13)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, NxSpacing.xs)
                }
                if let origen = fila.origen {
                    lineaDeAviso(origen, icono: "gearshape", color: NxColors.infoText)
                }
                if fila.enCola {
                    lineaDeAviso(HistorialReglas.textoEnCola, icono: "clock", color: NxColors.warningText)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(fila.hablado)
    }

    /// Círculo con las iniciales. Gris para una persona; azul con «N» cuando lo hizo Nexara sola.
    /// El color solo acompaña: el nombre y la frase dicen quién fue.
    private var sello: some View {
        let lado = min(ladoDelSello, 56)
        return ZStack {
            Circle().fill(fila.delSistema ? NxColors.infoSoft : NxColors.sunken)
            if !fila.delSistema {
                Circle().strokeBorder(NxColors.border, lineWidth: 1)
            }
            Text(fila.iniciales)
                .historialLetra(12, peso: .semibold, relativoA: .caption)
                .foregroundStyle(fila.delSistema ? NxColors.infoText : NxColors.fg2)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }

    /// «Luis García cambió la entrega» y la hora a la derecha (debajo, si la letra es muy grande).
    @ViewBuilder
    private var encabezado: some View {
        if tamanoDeLetra.isAccessibilitySize {
            VStack(alignment: .leading, spacing: NxSpacing.xxs) {
                frase
                horaDeLaEntrada
            }
        } else {
            HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                frase
                    .frame(maxWidth: .infinity, alignment: .leading)
                horaDeLaEntrada
            }
        }
    }

    private var frase: some View {
        (Text(fila.quien).fontWeight(.semibold).foregroundColor(NxColors.fg)
            + Text(fila.titulo.isEmpty ? "" : " " + fila.titulo).foregroundColor(NxColors.fg2))
            .historialLetra(15)
            .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private var horaDeLaEntrada: some View {
        if let hora = fila.hora {
            Text(hora)
                .monospacedDigit()
                .historialLetra(12, relativoA: .caption)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: true, vertical: false)
        }
    }

    /// «sáb 28 nov, 18:00» tachado, una flecha y «lun 30 nov, 18:00» en negritas. Sin color
    /// de por medio: el antes se distingue por el tachado y el después por la negrita.
    private func textoDelCambio(_ campo: HistorialFilaCampo) -> Text {
        let antes: Text
        if let previo = campo.antes {
            antes = Text(previo).strikethrough(true, color: NxColors.fg4).foregroundColor(NxColors.muted)
        } else {
            antes = Text("Sin dato").foregroundColor(NxColors.muted)
        }
        let flecha = Text("  →  ").foregroundColor(NxColors.muted)
        let despues: Text
        if let nuevo = campo.despues {
            despues = Text(nuevo).fontWeight(.semibold).foregroundColor(NxColors.fg)
        } else {
            despues = Text("Sin dato").foregroundColor(NxColors.muted)
        }
        return antes + flecha + despues
    }

    private func lineaDeAviso(_ texto: String, icono: String, color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: NxSpacing.xs) {
            Image(systemName: icono)
                .imageScale(.small)
                .accessibilityHidden(true)
            Text(texto)
                .fixedSize(horizontal: false, vertical: true)
        }
        .historialLetra(12, relativoA: .caption)
        .foregroundStyle(color)
        .padding(.top, NxSpacing.xs)
    }
}

// MARK: Entrada desde el detalle de una actividad

/// La tarjeta que lleva del detalle de una actividad a su Historial («quién cambió qué»).
struct HistorialEnlaceTarjeta: View {
    var body: some View {
        NxPanelShell {
            HStack(alignment: .center, spacing: NxSpacing.m) {
                NxIconBadge(systemName: "clock.arrow.circlepath", size: 36)
                VStack(alignment: .leading, spacing: NxSpacing.xxs) {
                    Text("Quién cambió qué")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    Text("Cambios, notas y lo que Nexara hace sola.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .frame(minHeight: NxMetrics.minTap)
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre el historial de cambios y notas")
    }
}
