import SwiftUI

// Tarjetas de las ligas de un mensaje y panel del asistente sobre el redactor de un canal —
// paridad Android `ui/chat/ChatLigaViews.kt` y la web
// (`apps/web/components/chat/EntityCards.tsx`, `AsistentePanel.tsx`).

// MARK: - Caché de tarjetas en el entorno

private struct ChatLigaTarjetasKey: EnvironmentKey {
    static let defaultValue: [String: ChatTarjetaLiga] = [:]
}

private struct ChatRecargarLigaKey: EnvironmentKey {
    static let defaultValue: (String) async -> Void = { _ in }
}

extension EnvironmentValues {
    /// Tarjetas ya pedidas por el chat (`ChatStore.ligaTarjetas`). La conversación
    /// y la hoja del hilo las ponen; las burbujas las leen.
    var chatLigaTarjetas: [String: ChatTarjetaLiga] {
        get { self[ChatLigaTarjetasKey.self] }
        set { self[ChatLigaTarjetasKey.self] = newValue }
    }

    /// Vuelve a pedir una tarjeta (después de aprobar una cotización desde ella). Lo pone la conversación.
    var chatRecargarLiga: (String) async -> Void {
        get { self[ChatRecargarLigaKey.self] }
        set { self[ChatRecargarLigaKey.self] = newValue }
    }
}

// MARK: - Cotización abierta desde una liga

/// Cotización que se abre encima del chat al tocar su liga (el shell todavía
/// abre la lista con un enlace de cotización; desde el chat se ve la ficha).
struct ChatCotizacionLiga: Identifiable, Equatable {
    let id: Int
}

/// Quién presenta la ficha: la conversación, o la hoja del hilo si está abierta.
@MainActor
final class ChatLigaSheets: ObservableObject {
    static let shared = ChatLigaSheets()
    @Published var cotizacion: ChatCotizacionLiga?
    private init() {}
}

/// La ficha de la cotización en una hoja con «Cerrar».
struct ChatCotizacionSheet: View {
    let item: ChatCotizacionLiga
    let onClose: () -> Void

    var body: some View {
        NavigationStack {
            CotizacionDetalleView(cotizacionId: item.id)
                .nxBrandNavBar(title: "Cotización", showsBell: false)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cerrar", action: onClose)
                    }
                }
        }
    }
}

// MARK: - Tarjetas

/// Tarjetas de las ligas que trae el cuerpo de un mensaje (hasta tres):
/// pastillas `[…](/erp/…)` y folios escritos sueltos. Sin dato todavía, «Cargando…».
struct ChatLigaCards: View {
    let body_: String
    /// El menú de mantener pulsado de su mensaje está abierto: los toques de las tarjetas se ignoran (`ChatMenuGuarda`).
    let bloqueada: Bool
    @Environment(\.chatLigaTarjetas) private var tarjetas

    init(body: String, bloqueada: Bool = false) {
        body_ = body
        self.bloqueada = bloqueada
    }

    var body: some View {
        let refs = ChatLigas.refsDelMensaje(body_)
        if !refs.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(refs) { ref in
                    ChatLigaCard(ref: ref, tarjeta: tarjetas[ref.ref], bloqueada: bloqueada)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct ChatLigaCard: View {
    let ref: ChatRefLiga
    let tarjeta: ChatTarjetaLiga?
    var bloqueada: Bool = false

    /// Después de aprobar se vuelve a pedir esta tarjeta para que diga «Aprobada» (lo pone la conversación).
    @Environment(\.chatRecargarLiga) private var recargarLiga
    @State private var confirmando = false
    @State private var enviando = false
    @State private var aprobada = false
    @State private var fallo: String?

    private var tipo: ChatTipoLiga { tarjeta.flatMap { ChatTipoLiga(rawValue: $0.tipo) } ?? ref.tipo }
    private var folio: String? { tarjeta?.folio ?? ref.folio }
    /// Color del icono del tipo (texto/ícono AA): comercial y dinero en marca, operación en azul.
    private var tintaTipo: Color { tipo.esDeMarca ? NxColors.brandText : NxColors.infoText }

    private var href: String {
        if let h = tarjeta?.href, !h.isEmpty { return h }
        return ref.ref.hasPrefix("/") ? ref.ref : tipo.lista
    }

    // La cotización es una tarjeta ACCIONABLE (dirección v2): «Revisar» y, si le toca a quien la ve, «Aprobar».
    private var cotizacionId: Int? {
        tipo == .cotizacion ? ChatV2Rules.cotizacionId(de: href) : nil
    }

    private var esDireccion: Bool {
        let usuario = SessionStore.shared.currentUser
        return CoreOrg.esDireccion(email: usuario?.email, roleKey: usuario?.roleKey)
    }

    private var esperaAprobacion: Bool {
        ChatV2Rules.esperaAprobacion(
            tipo: tipo,
            acceso: tarjeta?.acceso == true,
            estado: tarjeta?.estado,
            esDireccion: esDireccion
        )
    }

    private var pideAprobar: Bool { esperaAprobacion && !aprobada }

    private var conAcciones: Bool {
        tipo == .cotizacion && cotizacionId != nil && tarjeta?.acceso == true
    }

    private var descripcion: String {
        var partes = [tipo.etiqueta + (folio.map { " \($0)" } ?? "")]
        if let tarjeta, tarjeta.acceso { partes.append(tarjeta.titulo) }
        if pideAprobar {
            partes.append(ChatV2Rules.chipEsperaAprobacion)
        } else if aprobada {
            partes.append("Aprobada")
        } else if let estado = tarjeta?.estado {
            partes.append(estado)
        }
        if let tarjeta, !tarjeta.acceso, let motivo = tarjeta.motivo { partes.append(motivo) }
        return partes.joined(separator: ", ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button {
                if bloqueada { return }
                ChatLinks.open(href)
            } label: {
                VStack(alignment: .leading, spacing: 3) {
                    encabezado
                    contenido
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(descripcion)
            .accessibilityHint("Abre el registro")
            if conAcciones {
                acciones
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
        .alert(ChatV2Rules.tituloConfirmarAprobar, isPresented: $confirmando) {
            Button("Aprobar") { aprobar() }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text(ChatV2Rules.textoConfirmarAprobar)
        }
        .accessibilityIdentifier("chat-liga-\(tipo.rawValue)")
    }

    // MARK: Partes

    private var encabezado: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                Image(systemName: tipo.systemImage)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(tintaTipo)
                Text(tipo.etiqueta)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.muted)
                if let folio, !folio.isEmpty {
                    Text(folio)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                Spacer(minLength: 4)
                if !pideAprobar && !aprobada, let tarjeta, tarjeta.acceso, let estado = tarjeta.estado, !estado.isEmpty {
                    NxStatusChip(text: estado, tone: ChatLigas.tonoDeEstado(estado).tone)
                }
            }
            if pideAprobar {
                // Ámbar y en su propio renglón: «Espera tu aprobación» es lo primero que hay que ver.
                NxStatusChip(text: ChatV2Rules.chipEsperaAprobacion, tone: .warning, systemImage: "clock")
                    .accessibilityIdentifier("chat-cotizacion-espera")
            } else if aprobada {
                NxStatusChip(text: "Aprobada", tone: .success, systemImage: "checkmark.circle")
            }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if let tarjeta {
            if tarjeta.acceso {
                Text(tarjeta.titulo.isEmpty ? ChatLigas.tituloGenerico(tipo, folio: folio) : tarjeta.titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                if !tarjeta.detalle.isEmpty {
                    Text(tarjeta.detalle.joined(separator: " · "))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                }
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    if let monto = tarjeta.monto {
                        Text(ChatLigas.formatoMonto(monto.total, moneda: monto.moneda))
                            .font(NxV2Type.cuerpoFuerte)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                        Text(monto.moneda)
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.muted)
                    }
                    Spacer(minLength: 0)
                    if !conAcciones { abrir }
                }
            } else {
                HStack(spacing: 4) {
                    Text(tarjeta.motivo ?? ChatLigas.sinAcceso)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                    Spacer(minLength: 0)
                    abrir
                }
            }
        } else {
            Text("Cargando…")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
        }
    }

    private var abrir: some View {
        HStack(spacing: 2) {
            Text("Abrir")
                .font(NxV2Type.notaFuerte)
            Image(systemName: "arrow.up.right.square")
                .font(.system(size: 12, weight: .semibold))
        }
        .foregroundStyle(NxColors.brandText)
    }

    /// «Revisar» (abre la cotización) y «Aprobar» (con confirmación: queda ganada y ya no se reabre), de 50 pt.
    private var acciones: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                NxSecondaryButton("Revisar", fullWidth: true) {
                    if bloqueada { return }
                    NxHaptics.tick()
                    ChatLinks.open(href)
                }
                .accessibilityIdentifier("chat-cotizacion-revisar")
                if pideAprobar {
                    NxPrimaryButton("Aprobar", loading: enviando, fullWidth: true) {
                        if bloqueada { return }
                        if ChatV2Rules.aprobacionPorHoja(monto: tarjeta?.monto) {
                            NxHaptics.tick()
                            ChatLinks.open(href)
                        } else {
                            confirmando = true
                        }
                    }
                    .accessibilityIdentifier("chat-cotizacion-aprobar")
                }
            }
            if aprobada {
                Text("Cotización aprobada.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.successText)
            }
            if let fallo {
                Text(fallo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func aprobar() {
        guard let id = cotizacionId, !enviando else { return }
        enviando = true
        fallo = nil
        let clave = ref.ref
        Task { @MainActor in
            do {
                try await CotizacionesRepository.shared.aprobar(id: id)
                NxHaptics.exito()
                aprobada = true
                await recargarLiga(clave)
            } catch {
                NxHaptics.rechazo()
                fallo = error.toUserMessage(fallback: "No se pudo aprobar la cotización")
            }
            enviando = false
        }
    }
}

// MARK: - Asistente

/// Lo que el asistente le contestó en privado a esta persona en el canal abierto, encima del redactor: la respuesta
/// de un API anterior en #general o, con los grupos encendidos, lo que no se podía publicar a la vista de todos (con
/// el porqué). Solo la ve quien pregunta y se borra al cerrar la app.
/// Las propuestas de «asígnale a…» se crean una por una con «Crear», nunca solas.
private struct ChatAsistenteAltoKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

struct ChatAsistentePanel: View {
    @ObservedObject var store: ChatStore
    /// Alto del contenido: el panel crece con él hasta 300 pt y luego se desplaza.
    @State private var alto: CGFloat = 0

    /// Cada canal enseña solo lo suyo (un turno sin canal es de un API anterior: se ve donde esté).
    private var turnos: [ChatTurnoAsistente] {
        let canal = store.selectedChannel?.id
        return store.asistenteTurnos.filter { $0.canalId == nil || $0.canalId == canal }
    }

    var body: some View {
        if !turnos.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                header
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(turnos) { turno in
                                turnoView(turno)
                                    .id(turno.id)
                            }
                        }
                        .padding(.horizontal, NxSpacing.screenH)
                        .padding(.bottom, 12)
                        .background(
                            GeometryReader { geo in
                                Color.clear.preference(key: ChatAsistenteAltoKey.self, value: geo.size.height)
                            }
                        )
                    }
                    .frame(height: min(max(alto, 44), 300))
                    .onPreferenceChange(ChatAsistenteAltoKey.self) { alto = $0 }
                    .onChange(of: store.asistenteTurnos) { _, _ in
                        guard let ultimo = turnos.last?.id else { return }
                        withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(ultimo, anchor: .bottom) }
                    }
                }
            }
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(NxColors.brand.opacity(0.25), lineWidth: 1)
            )
            .nxElevation(1)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 4)
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Nexi")
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            PresenciaAsistente(talla: 22, quieta: true)
                .frame(width: 26, height: 26)
            Text(ChatAsistente.nombre)
                .font(NxType.titleSmall.weight(.bold))
                .foregroundStyle(NxColors.fg)
            Text("Solo tú lo ves")
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 8)
                .padding(.vertical, 2)
                .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            Spacer(minLength: 0)
            Button {
                store.cerrarAsistente()
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cerrar el asistente")
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.top, 4)
    }

    @ViewBuilder
    private func turnoView(_ turno: ChatTurnoAsistente) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Spacer(minLength: 40)
                Text(ChatAsistente.preguntaVisible(turno.pregunta).nilIfEmpty ?? "…")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(NxColors.brandTint, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            }
            switch turno.estado {
            case .esperando:
                HStack(spacing: 8) {
                    ProgressView().controlSize(.small).tint(NxColors.brand)
                    Text("Buscando…")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            case .error:
                Text(turno.error ?? "El asistente no respondió: intenta de nuevo.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .accessibilityAddTraits(.isStaticText)
            case .listo:
                if let respuesta = turno.respuesta {
                    respuestaView(turno, respuesta)
                }
            }
        }
    }

    @ViewBuilder
    private func respuestaView(_ turno: ChatTurnoAsistente, _ respuesta: ChatRespuestaAsistente) -> some View {
        // Se le arrobó en un grupo y contestó en privado: dice por qué solo lo ve quien preguntó.
        if let aviso = respuesta.aviso {
            Text(aviso)
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.brandText)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
        }
        Text(ChatMarkup.attributed(respuesta.texto, primary: NxColors.fg, mention: NxColors.brand))
            .font(NxType.bodyMedium)
            .tint(NxColors.brand)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        ChatLigaCards(body: respuesta.texto)
        ForEach(Array(respuesta.propuestas.enumerated()), id: \.offset) { indice, propuesta in
            ChatPropuestaVista(
                propuesta: propuesta,
                estado: store.asistentePropuestas[ChatStore.clavePropuesta(turno.id, indice)],
                onCrear: { store.crearPropuesta(turnoId: turno.id, indice: indice, propuesta: propuesta) },
                onDescartar: { store.descartarPropuesta(turnoId: turno.id, indice: indice) }
            )
        }
        if !respuesta.sugerencias.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(respuesta.sugerencias, id: \.self) { sugerencia in
                        Button {
                            store.preguntarSugerencia(sugerencia)
                        } label: {
                            Text(sugerencia)
                                .font(NxType.labelMedium)
                                .foregroundStyle(NxColors.brandText)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 36)
                                .background(NxColors.brandSoft, in: Capsule())
                                .frame(minHeight: NxMetrics.minTap)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        Text(ChatAsistente.fuenteEnPalabras(respuesta.fuente, base: respuesta.base))
            .font(NxType.labelSmall)
            .foregroundStyle(NxColors.muted)
    }
}

/// Una propuesta de «asígnale a…»: se crea solo al tocar «Crear», nunca sola. La usan el panel del canal y el chat
/// privado del asistente; cada uno guarda en qué va (`estado`) y hace la llamada.
struct ChatPropuestaVista: View {
    let propuesta: ChatPropuestaAsistente
    let estado: ChatCreacionPropuesta?
    let onCrear: () -> Void
    let onDescartar: () -> Void

    var body: some View {
        if estado != .descartada {
            VStack(alignment: .leading, spacing: 4) {
                Text(propuesta.titulo)
                    .font(NxType.bodyMedium.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                Text([propuesta.responsable.map { "Para \($0)" } ?? "Sin responsable", propuesta.cuando]
                    .compactMap { $0 }
                    .joined(separator: " · "))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                if !propuesta.faltantes.isEmpty {
                    Text("Falta: \(propuesta.faltantes.joined(separator: ", ")). Complétala en Mi equipo › Asignar actividad.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                }
                ForEach(propuesta.avisos, id: \.self) { aviso in
                    Text(aviso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                acciones
                if case .fallo(let mensaje) = estado {
                    Text(mensaje)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                }
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(NxColors.brandTint, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.brand.opacity(0.2), lineWidth: 1)
            )
        }
    }

    @ViewBuilder
    private var acciones: some View {
        switch estado {
        case .creada(let id, let anNumber):
            Button(anNumber.map { "Creada \($0) · Abrir" } ?? "Creada · Abrir") {
                ChatLinks.open("/erp/actividades/\(id)")
            }
            .buttonStyle(ChatTextButtonStyle())
        case .enCola:
            Text("Sin señal: se creará al volver la conexión.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        default:
            let creando = estado == .creando
            HStack(spacing: 4) {
                Button(creando ? "Creando…" : "Crear", action: onCrear)
                    .buttonStyle(ChatTextButtonStyle())
                    .disabled(creando || !propuesta.faltantes.isEmpty)
                    .opacity(creando || !propuesta.faltantes.isEmpty ? 0.45 : 1)
                Button("Descartar", action: onDescartar)
                    .buttonStyle(ChatTextButtonStyle(color: NxColors.muted))
                    .disabled(creando)
            }
        }
    }
}
