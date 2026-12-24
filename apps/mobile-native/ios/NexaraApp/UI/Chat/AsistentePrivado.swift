import SwiftUI

// Chat privado con Nexi (Adam, 16-12-2026): fijado arriba de la lista de conversaciones, se guarda en
// el servidor y solo lo ve esa persona. Paridad con `apps/web/components/chat/AsistenteChat.tsx` y con Android
// `ui/chat/AsistentePrivado.kt`. Las reglas de lo que se ve están en `AsistenteConversacion` y `ChatAsistente`; aquí
// va quién pide qué al servidor y la pantalla.

// MARK: - Estado

/// La conversación privada: lo guardado, lo que se pregunta en esta sesión y en qué va cada cosa. El API corta la IA
/// a los ~16 s y la petición vence a los 30 s (`ApiClient`): si no llega respuesta, la pregunta se queda con su error.
@MainActor
final class AsistentePrivadoStore: ObservableObject {
    @Published private(set) var cargando = true
    /// La conversación no se pudo leer y no hay nada que enseñar.
    @Published private(set) var errorDeCarga: String?
    @Published private(set) var turnos: [ChatTurnoPrivado] = []
    @Published private(set) var hayMas = false
    @Published private(set) var trayendoAnteriores = false
    /// Clave de la pregunta que espera respuesta; mientras, no se manda otra.
    @Published private(set) var esperando: String?
    /// Acaba de contestar: el orbe suelta sus ondas.
    @Published private(set) var hablo = false
    /// Cuántas respuestas llegaron en esta sesión: con cada una se vuelve a leer el cupo del día.
    @Published private(set) var respuestas = 0
    @Published private(set) var propuestas: [String: ChatCreacionPropuesta] = [:]
    @Published private(set) var borrando = false
    /// Algo no se pudo (traer anteriores, borrar, abrir un mensaje directo): se dice sobre el redactor.
    @Published var aviso: String?

    private var consecutivo = 0
    private var leyendo = false

    private static let noRespondio = "El asistente no respondió: intenta de nuevo."
    /// Cuánto dura «acaba de contestar» (las dos ondas del orbe).
    private static let milisegundosHablando = 2_400

    private func ahora() -> String { NxFormat.isoString(NxClock.now) }

    /// Lee la conversación guardada. Se llama cada vez que se abre el chat: ahí llega también lo que se preguntó
    /// arrobando al asistente en un canal y se contestó en privado. Con una pregunta en el aire no se toca nada.
    func cargar() async {
        guard !leyendo, esperando == nil else { return }
        leyendo = true
        cargando = turnos.isEmpty
        errorDeCarga = nil
        do {
            let conversacion = try await ChatRepository.shared.conversacionAsistente()
            if esperando == nil {
                turnos = AsistenteConversacion.alRecargar(turnos, guardados: conversacion.mensajes)
                hayMas = conversacion.hayMas
            }
        } catch {
            // Con conversación en pantalla, un refresco que falla no la tapa.
            if turnos.isEmpty { errorDeCarga = error.toUserMessage(fallback: "Revisa tu conexión e intenta de nuevo.") }
        }
        cargando = false
        leyendo = false
    }

    func traerAnteriores() async {
        guard !trayendoAnteriores, hayMas, let desde = AsistenteConversacion.masViejoGuardado(turnos) else { return }
        trayendoAnteriores = true
        aviso = nil
        do {
            let conversacion = try await ChatRepository.shared.conversacionAsistente(antesDe: desde)
            turnos = AsistenteConversacion.conAnteriores(turnos, viejos: conversacion.mensajes)
            hayMas = conversacion.hayMas
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudieron traer los mensajes anteriores.")
        }
        trayendoAnteriores = false
    }

    /// Devuelve `false` si no se mandó (vacío o ya hay una pregunta en el aire): el borrador se queda.
    @discardableResult
    func preguntar(_ texto: String) -> Bool {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !limpio.isEmpty, esperando == nil else { return false }
        consecutivo += 1
        let clave = "l-\(consecutivo)"
        turnos = AsistenteConversacion.conPregunta(turnos, clave: clave, texto: limpio, ahora: ahora())
        esperando = clave
        hablo = false
        aviso = nil
        mandar(clave: clave, texto: limpio)
        return true
    }

    /// «Reintentar» en una pregunta que falló: sale la misma, sin repetirse en pantalla.
    func reintentar(_ clave: String) {
        guard esperando == nil, let turno = turnos.first(where: { $0.clave == clave && $0.error != nil }) else { return }
        turnos = AsistenteConversacion.sinError(turnos, clave: clave)
        esperando = clave
        hablo = false
        mandar(clave: clave, texto: turno.texto)
    }

    private func mandar(clave: String, texto: String) {
        Task {
            do {
                let respuesta = try await ChatRepository.shared.preguntarAsistente(
                    texto: texto, channelId: nil, modo: ChatAsistente.modoPrivado
                )
                guard AsistenteConversacion.sirve(respuesta) else {
                    turnos = AsistenteConversacion.conError(turnos, clave: clave, error: Self.noRespondio)
                    esperando = nil
                    return
                }
                turnos = AsistenteConversacion.conRespuesta(turnos, clave: "r-\(clave)", respuesta: respuesta, ahora: ahora())
                esperando = nil
                hablo = true
                respuestas += 1
                NxHaptics.tick()
                try? await Task.sleep(for: .milliseconds(Self.milisegundosHablando))
                // Si mientras tanto salió otra pregunta, `hablo` ya se apagó y no se toca.
                if esperando == nil { hablo = false }
            } catch {
                turnos = AsistenteConversacion.conError(
                    turnos, clave: clave, error: error.toUserMessage(fallback: Self.noRespondio)
                )
                esperando = nil
            }
        }
    }

    static func clavePropuesta(_ turno: String, _ indice: Int) -> String { "\(turno)-\(indice)" }

    /// «Crear» en una propuesta de «asígnale a…»: `POST activities` con el cuerpo que trajo. Nunca sola.
    func crear(turno: String, indice: Int, propuesta: ChatPropuestaAsistente) {
        let clave = Self.clavePropuesta(turno, indice)
        if propuestas[clave] == .creando { return }
        propuestas[clave] = .creando
        Task {
            do {
                let creada = try await ChatRepository.shared.crearActividadPropuesta(propuesta.payload)
                if creada.id > 0 {
                    propuestas[clave] = .creada(id: creada.id, anNumber: creada.anNumber)
                } else if creada.enCola {
                    propuestas[clave] = .enCola
                } else {
                    propuestas[clave] = .fallo("No se pudo crear la actividad.")
                }
            } catch {
                propuestas[clave] = .fallo(error.toUserMessage(fallback: "No se pudo crear la actividad."))
            }
        }
    }

    func descartar(turno: String, indice: Int) {
        propuestas[Self.clavePropuesta(turno, indice)] = .descartada
    }

    /// Borra la conversación guardada. Lo demás de la plataforma no se toca.
    func borrar() async {
        guard !borrando, esperando == nil else { return }
        borrando = true
        aviso = nil
        do {
            try await ChatRepository.shared.borrarConversacionAsistente()
            turnos = []
            hayMas = false
            propuestas = [:]
            hablo = false
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudo borrar la conversación.")
        }
        borrando = false
    }
}

// MARK: - Pantalla

struct AsistentePrivadoView: View {
    /// El chat que la aloja: de ahí salen el cupo del día, las tarjetas de las ligas y los mensajes directos.
    @ObservedObject var chat: ChatStore
    @StateObject private var store = AsistentePrivadoStore()
    /// El PDF que hizo Nexi se abre en el visor propio, como un adjunto del chat.
    @StateObject private var visor = ChatAttachmentViewer()
    @State private var borrador = ""
    @State private var confirmarBorrar = false

    private var esperando: Bool { store.esperando != nil }

    private var presencia: ChatEstadoPresencia {
        AsistenteConversacion.presencia(
            esperando: esperando,
            hablo: store.hablo,
            escribiendo: !borrador.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        )
    }

    private var filas: [AsistenteConversacion.Fila] {
        AsistenteConversacion.conDias(store.turnos) { ChatTime.dayKey($0) }
    }

    private var textosDelAsistente: [String] {
        store.turnos.filter { !$0.mio }.map(\.texto)
    }

    var body: some View {
        contenido
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .safeAreaInset(edge: .bottom, spacing: 0) { pie }
            .background(NxColors.surface.ignoresSafeArea())
            .navigationTitle(ChatAsistente.nombre)
            .nxBrandNavBar(showsBell: false)
            .toolbar {
                ToolbarItem(placement: .principal) { cabecera }
                ToolbarItem(placement: .topBarTrailing) { opciones }
            }
            // Es una pantalla de detalle: la barra de pestañas se va mientras está a la vista.
            .nxOcultaBarraInferior()
            .environment(\.chatLigaTarjetas, chat.ligaTarjetas)
            .environment(\.chatRecargarLiga, { ref in await chat.recargarLiga(ref) })
            .task { await store.cargar() }
            .sheet(item: $visor.pdf) { item in
                NavigationStack {
                    PDFViewerScreen(title: item.title, data: item.data)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Cerrar") { visor.pdf = nil }
                            }
                        }
                }
            }
            // El asistente contestó: le queda una pregunta abierta menos.
            .onChange(of: store.respuestas) { _, cuantas in
                if cuantas > 0 { Task { await chat.refrescarEstadoAsistente() } }
            }
            .onChange(of: textosDelAsistente, initial: true) { _, textos in
                chat.pedirLigas(de: textos)
            }
            .onChange(of: borrador) { _, _ in
                if store.aviso != nil { store.aviso = nil }
            }
            .alert("¿Borrar tu conversación con el asistente?", isPresented: $confirmarBorrar) {
                Button("Borrar", role: .destructive) { Task { await store.borrar() } }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text("Se borra lo que le has preguntado y lo que te contestó. Tus actividades y lo demás de la plataforma no se tocan.")
            }
            .accessibilityIdentifier("chat-asistente-privado")
    }

    // MARK: Barra superior

    private var cabecera: some View {
        HStack(spacing: 10) {
            PresenciaAsistente(estado: presencia, talla: 30)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) {
                    Text(ChatAsistente.nombre)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    ChatInsigniaIA()
                }
                HStack(spacing: 4) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 10, weight: .semibold))
                    Text(ChatAsistente.soloTuLaVes)
                        .font(NxType.labelMedium)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .foregroundStyle(NxColors.muted)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(ChatAsistente.nombre), inteligencia artificial. \(ChatAsistente.soloTuLaVes)")
        .accessibilityAddTraits(.isHeader)
    }

    private var opciones: some View {
        Menu {
            // Sin conversación no hay nada que borrar: la opción se queda a la vista, apagada.
            Button(role: .destructive) {
                confirmarBorrar = true
            } label: {
                Label("Borrar conversación", systemImage: "trash")
            }
            .disabled(store.turnos.isEmpty || store.borrando || esperando)
        } label: {
            Image(systemName: "ellipsis")
                .rotationEffect(.degrees(90))
                .foregroundStyle(NxColors.fg)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Opciones del asistente")
    }

    // MARK: Contenido

    @ViewBuilder
    private var contenido: some View {
        if store.cargando {
            NxLoadingState(text: "Cargando tu conversación…")
                .frame(maxHeight: .infinity, alignment: .top)
        } else if let error = store.errorDeCarga {
            ScrollView {
                NxErrorBlock(message: error) {
                    Task { await store.cargar() }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
        } else if store.turnos.isEmpty {
            bienvenida
        } else {
            conversacion
        }
    }

    /// Conversación vacía: el asistente se presenta y propone por dónde empezar.
    private var bienvenida: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 0) {
                    // El halo del orbe se sale de su caja: el aire de alrededor es suyo.
                    PresenciaAsistente(estado: presencia, talla: 96)
                        .padding(28)
                    Text(ChatAsistente.bienvenidaTitulo)
                        .font(NxType.titleLarge)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    Text(ChatAsistente.textoDeBienvenida(chat.asistenteEstado))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 8)
                    VStack(spacing: 8) {
                        ForEach(ChatAsistente.preguntasParaEmpezar(chat.asistenteEstado), id: \.self) { pregunta in
                            ChatSugerenciaChip(texto: pregunta, habilitado: !esperando) { preguntar(pregunta) }
                        }
                    }
                    .padding(.top, 20)
                }
                .padding(.horizontal, 28)
                .padding(.vertical, 24)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollDismissesKeyboard(.interactively)
        }
    }

    private var conversacion: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if store.hayMas {
                        Button {
                            Task { await store.traerAnteriores() }
                        } label: {
                            HStack(spacing: 6) {
                                if store.trayendoAnteriores {
                                    ProgressView().controlSize(.small).tint(NxColors.brand)
                                }
                                Text("Ver mensajes anteriores")
                                    .font(NxType.labelLarge)
                                    .foregroundStyle(NxColors.brandText)
                            }
                            .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .disabled(store.trayendoAnteriores)
                    }
                    ForEach(filas) { fila in
                        if let turno = fila.turno {
                            turnoVista(turno)
                                .id(fila.id)
                        } else {
                            ChatDateDivider(label: ChatTime.dayLabel(fila.fecha ?? ""))
                        }
                    }
                    if esperando {
                        HStack(spacing: 8) {
                            PresenciaAsistente(estado: .pensando, talla: 28)
                            Text("Pensando…")
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.muted)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                                        .strokeBorder(NxColors.border, lineWidth: 1)
                                )
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("El asistente está pensando")
                        .id(Self.idPensando)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
            .defaultScrollAnchor(.bottom)
            .scrollDismissesKeyboard(.interactively)
            // Lo nuevo entra por abajo y la lista lo sigue. Al traer anteriores el último renglón no cambia: se queda.
            .onChange(of: store.turnos.last?.clave) { _, _ in bajar(proxy) }
            .onChange(of: store.esperando) { _, _ in bajar(proxy) }
        }
    }

    private static let idPensando = "asistente-pensando"

    private func bajar(_ proxy: ScrollViewProxy) {
        guard let ultimo = esperando ? Self.idPensando : store.turnos.last?.clave else { return }
        withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(ultimo, anchor: .bottom) }
    }

    private func turnoVista(_ turno: ChatTurnoPrivado) -> some View {
        // Solo el último renglón del asistente lleva su presencia al lado.
        var presenciaDelTurno: ChatEstadoPresencia?
        if !turno.mio, turno.clave == AsistenteConversacion.ultimoDelAsistente(store.turnos) {
            presenciaDelTurno = store.hablo ? .hablando : .reposo
        }
        return AsistenteTurnoVista(
            turno: turno,
            presencia: presenciaDelTurno,
            canal: turno.canalId.map { nombreDeCanal($0) ?? "un canal" },
            ocupado: esperando,
            propuestas: store.propuestas,
            onAbrirDm: abrirDm,
            onAbrirArchivo: { url, nombre in visor.open(url: url, name: nombre) },
            onReintentar: { store.reintentar(turno.clave) },
            onSugerencia: preguntar,
            onCrear: { indice, propuesta in store.crear(turno: turno.clave, indice: indice, propuesta: propuesta) },
            onDescartar: { indice in store.descartar(turno: turno.clave, indice: indice) }
        )
    }

    /// Nombre legible del canal donde se hizo una pregunta arrobándolo (`nil` = ya no está en la lista).
    private func nombreDeCanal(_ id: Int64) -> String? {
        chat.channels.first(where: { $0.id == id }).map(ChatChannelKind.title)
    }

    // MARK: Abajo

    private var pie: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Lo que no se pudo va primero; si no, cuántas preguntas abiertas le quedan hoy (solo cuando son pocas).
            if let nota = store.aviso ?? ChatAsistente.notaDeCupo(chat.asistenteEstado) {
                Text(nota)
                    .font(NxV2Type.nota)
                    .foregroundStyle(store.aviso != nil ? NxColors.dangerText : NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    .padding(.top, 6)
            }
            ChatRedactorSencillo(
                texto: $borrador,
                placeholder: "Pregúntale a Nexi",
                etiquetaEnviar: "Preguntar",
                ocupado: esperando,
                onEnviar: { preguntar(borrador) }
            )
        }
        .background(NxColors.surface.ignoresSafeArea(edges: .bottom))
    }

    // MARK: Acciones

    private func preguntar(_ texto: String) {
        // Lo escrito se limpia solo si de verdad salió: con una pregunta en el aire, el borrador se queda.
        let eraElBorrador = texto == borrador
        if store.preguntar(texto), eraElBorrador { borrador = "" }
    }

    /// «Preguntarle a…»: abre el mensaje directo con esa persona. Al abrirse, el chat cambia esta pantalla por la
    /// conversación; si no se pudo, se dice aquí.
    private func abrirDm(_ userId: Int64) {
        Task {
            await chat.openDm(userId: userId)
            if chat.selectedChannel == nil {
                store.aviso = chat.channelActionError ?? "No se pudo abrir el mensaje directo."
            }
        }
    }
}

// MARK: - Un renglón de la conversación

/// Lo que la persona preguntó (a la derecha) o lo que el asistente contestó.
private struct AsistenteTurnoVista: View {
    let turno: ChatTurnoPrivado
    /// Solo el último renglón del asistente lleva su presencia al lado; `nil` = sin ella.
    let presencia: ChatEstadoPresencia?
    /// Canal donde se preguntó arrobándolo (`nil` = se preguntó aquí).
    let canal: String?
    let ocupado: Bool
    let propuestas: [String: ChatCreacionPropuesta]
    let onAbrirDm: (Int64) -> Void
    let onAbrirArchivo: (String, String) -> Void
    let onReintentar: () -> Void
    let onSugerencia: (String) -> Void
    let onCrear: (Int, ChatPropuestaAsistente) -> Void
    let onDescartar: (Int) -> Void

    private var hora: String? { ChatTime.messageTime(turno.createdAt).nilIfEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if turno.mio { pregunta } else { respuesta }
            if let error = turno.error {
                HStack(spacing: 8) {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Reintentar", action: onReintentar)
                        .buttonStyle(ChatTextButtonStyle(color: NxColors.dangerText))
                        .disabled(ocupado)
                        .opacity(ocupado ? 0.45 : 1)
                }
                .padding(.leading, 12)
                .padding(.trailing, 4)
                .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            }
            let sugerencias = turno.vivo?.sugerencias ?? []
            if !sugerencias.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(sugerencias, id: \.self) { sugerencia in
                            ChatSugerenciaChip(texto: sugerencia, habilitado: !ocupado) { onSugerencia(sugerencia) }
                        }
                    }
                }
                .padding(.leading, 36)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var pregunta: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(turno.texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            let pie = [canal.map { "Lo preguntaste en \($0)" }, hora].compactMap { $0 }.joined(separator: " · ")
            if !pie.isEmpty {
                Text(pie)
                    .font(NxType.labelSmall)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg2)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .frame(maxWidth: 300, alignment: .trailing)
        .frame(maxWidth: .infinity, alignment: .trailing)
    }

    private var respuesta: some View {
        HStack(alignment: .top, spacing: 8) {
            // El hueco se guarda aunque no lleve presencia: todas las respuestas quedan alineadas.
            Group {
                if let presencia {
                    PresenciaAsistente(estado: presencia, talla: 28)
                } else {
                    Color.clear
                }
            }
            .frame(width: 28, height: 28)
            VStack(alignment: .leading, spacing: 6) {
                let partes = ChatAsistente.separarArchivo(turno.texto)
                Text(ChatMarkup.attributed(partes.texto, primary: NxColors.fg, mention: NxColors.brand))
                    .font(NxType.bodyMedium)
                    .tint(NxColors.brand)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let archivo = partes.archivo {
                    Button {
                        onAbrirArchivo(archivo.url, archivo.nombre)
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "doc.richtext")
                                .foregroundStyle(NxColors.brand)
                            Text(archivo.nombre)
                                .font(NxType.bodyMedium.weight(.semibold))
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                                .truncationMode(.middle)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Text("Abrir PDF")
                                .font(NxType.bodyMedium.weight(.semibold))
                                .foregroundStyle(NxColors.brand)
                        }
                        .padding(.horizontal, 12)
                        .frame(minHeight: 48)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Abrir \(archivo.nombre)")
                }
                ChatLigaCards(body: partes.texto)
                if let vivo = turno.vivo {
                    ForEach(Array(vivo.propuestas.enumerated()), id: \.offset) { indice, propuesta in
                        ChatPropuestaVista(
                            propuesta: propuesta,
                            estado: propuestas[AsistentePrivadoStore.clavePropuesta(turno.clave, indice)],
                            onCrear: { onCrear(indice, propuesta) },
                            onDescartar: { onDescartar(indice) }
                        )
                    }
                    if let contacto = vivo.contacto {
                        Button("Preguntarle a \(contacto.nombre)") { onAbrirDm(contacto.id) }
                            .buttonStyle(ChatTextButtonStyle())
                            .padding(.leading, -12)
                    }
                }
                let pie = [turno.fuente.map { ChatAsistente.fuenteEnPalabras($0, base: turno.vivo?.base) }, hora]
                    .compactMap { $0 }
                    .joined(separator: " · ")
                if !pie.isEmpty {
                    Text(pie)
                        .font(NxType.labelSmall)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(NxColors.border, lineWidth: 1)
            )
        }
    }
}

// MARK: - Piezas que también usan la lista, el canal y la mesa de clientes

/// «IA» junto al nombre del asistente: en la fila fijada, en su chat y en lo que publica en un grupo.
struct ChatInsigniaIA: View {
    var body: some View {
        Text("IA")
            .font(NxType.labelSmall.weight(.bold))
            .foregroundStyle(NxColors.brandText)
            .padding(.horizontal, 6)
            .padding(.vertical, 1)
            .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .accessibilityLabel("inteligencia artificial")
    }
}

/// Una pregunta sugerida: se toca y sale igual que si se hubiera escrito.
struct ChatSugerenciaChip: View {
    let texto: String
    var habilitado: Bool = true
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            Text(texto)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.brandText)
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(minHeight: 36)
                .background(NxColors.brandSoft, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado)
        .opacity(habilitado ? 1 : 0.45)
    }
}

/// La fila «Nexi» fijada arriba de la lista de conversaciones: misma altura y mismos márgenes que
/// `ChatV2FilaCanal`, con su presencia en el lugar de la foto. No se desliza: no se silencia, no se desfija y no trae
/// sin leer.
struct ChatFilaAsistente: View {
    let onAbrir: () -> Void

    var body: some View {
        Button(action: onAbrir) {
            HStack(alignment: .center, spacing: 12) {
                // 52 pt como la foto de las demás filas; el orbe va un poco menor para que su halo quepa.
                PresenciaAsistente(talla: 42)
                    .frame(width: 52, height: 52)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .center, spacing: 6) {
                        Text(ChatAsistente.nombre)
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        ChatInsigniaIA()
                        Image(systemName: "pin.fill")
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                        Spacer(minLength: 0)
                    }
                    HStack(spacing: 4) {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 11, weight: .regular))
                        Text(ChatAsistente.soloTuLaVes)
                            .font(NxV2Type.secundario)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    .foregroundStyle(NxColors.muted)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(ChatAsistente.nombre), inteligencia artificial, fijado. \(ChatAsistente.soloTuLaVes)")
            .accessibilityHint("Abre el chat con el asistente")
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("chat-fila-asistente")
    }
}

/// Renglón sobre el redactor de un canal mientras el asistente contesta una mención.
struct ChatAsistenteContestando: View {
    var body: some View {
        HStack(spacing: 8) {
            PresenciaAsistente(estado: .pensando, talla: 18)
            Text(ChatAsistente.contestando)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ChatAsistente.contestando)
    }
}

/// Redactor de una sola cosa: texto y enviar. Lo usan el chat privado del asistente y las notas de la mesa de
/// clientes, que no llevan adjuntos, ligas ni nota de voz. Mismo campo y mismo botón que el redactor del chat.
struct ChatRedactorSencillo: View {
    @Binding var texto: String
    let placeholder: String
    let etiquetaEnviar: String
    /// Hay un envío en curso: se puede seguir escribiendo, pero no mandar otro.
    let ocupado: Bool
    let onEnviar: () -> Void

    private var puedeEnviar: Bool {
        !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !ocupado
    }

    var body: some View {
        HStack(alignment: .bottom, spacing: 6) {
            TextField("", text: $texto, prompt: Text(placeholder).foregroundColor(NxColors.muted), axis: .vertical)
                .lineLimit(1...5)
                .font(NxV2Type.lectura)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .frame(minHeight: NxMetrics.minTap)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .strokeBorder(NxColors.border, lineWidth: 1)
                )
                .accessibilityLabel(placeholder)
            Button(action: onEnviar) {
                Image(systemName: "paperplane.fill")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(puedeEnviar ? Color.white : NxColors.muted)
                    .frame(width: 40, height: 40)
                    .background(puedeEnviar ? NxColors.brand : NxColors.sunken, in: Circle())
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!puedeEnviar)
            .accessibilityLabel(etiquetaEnviar)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
    }
}
