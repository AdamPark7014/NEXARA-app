import SwiftUI

// Mesa de clientes en el teléfono (Adam, 16-12-2026): al abrir el canal «Prospectos» no sale el canal corrido sino un
// hilo por prospecto, con un toque para escribirle por WhatsApp y la hoja de quién ve cada hilo. Paridad con la web
// (`apps/web/components/chat/MesaClientes.tsx`) y con Android (`ui/chat/ChatMesaViews.kt`). Las reglas de lo que se
// pinta están en `ChatMesa`; la API (`chat/mesa-clientes`) decide quién ve qué. Todo es solo en línea: una nota o un
// cambio de personas que no llegó se dice, no se encola.

// MARK: - Estado

@MainActor
final class ChatMesaStore: ObservableObject {
    /// Primera carga, sin nada que enseñar todavía.
    @Published private(set) var cargando = true
    @Published private(set) var cargada = false
    @Published private(set) var errorDeLista: String?
    /// Quien mira lleva la mesa (gerencia): puede meter y sacar gente de un hilo.
    @Published private(set) var lleva = false
    @Published private(set) var hilos: [ChatMesaHilo] = []
    /// `leadId` del hilo abierto; `nil` = la lista de prospectos.
    @Published private(set) var elegido: Int64?
    /// Notas del hilo abierto; `nil` = todavía cargando.
    @Published private(set) var notas: [ChatMesaMensaje]?
    @Published private(set) var errorDeHilo: String?
    @Published private(set) var guardando = false
    @Published var errorDeNota: String?
    /// La nota que no se guardó vuelve al redactor.
    @Published var borradorDeVuelta: String?
    /// Personal de la empresa para «Agregar a alguien»; `nil` = sin pedir o cargando.
    @Published private(set) var personal: [ChatMesaPersonal]?
    /// Hay un cambio de personas en curso (agregar o quitar).
    @Published private(set) var moviendo = false
    /// Lo último que pasó en la hoja de personas, para decirlo ahí mismo.
    @Published var avisoDePersonas: String?
    @Published private(set) var avisoEsError = false

    let yoId: Int64
    private var leyendo = false
    /// Llegó algo nuevo mientras se leía: al terminar se lee otra vez, para no quedarse con lo de antes.
    private var otraVez = false

    private static let sinConexion = "Revisa tu conexión e intenta de nuevo."

    init() {
        yoId = Int64(SessionStore.shared.currentUser?.id ?? "") ?? 0
    }

    /// Lee los prospectos y, si hay un hilo abierto, sus notas. La primera vez enseña el esqueleto; después va en
    /// silencio (llega con cada mensaje nuevo del canal o cuando la persona jala la lista).
    func refrescar() async {
        guard !leyendo else {
            otraVez = true
            return
        }
        leyendo = true
        cargando = !cargada
        do {
            let lista = try await ChatRepository.shared.mesaClientes()
            lleva = lista.lleva
            hilos = lista.hilos
            cargada = true
            errorDeLista = nil
        } catch {
            errorDeLista = error.toUserMessage(fallback: Self.sinConexion)
        }
        cargando = false
        if let abierto = elegido { await leerHilo(abierto, enSilencio: true) }
        leyendo = false
        if otraVez {
            otraVez = false
            await refrescar()
        }
    }

    func abrir(_ leadId: Int64) {
        guard elegido != leadId else { return }
        elegido = leadId
        notas = nil
        errorDeHilo = nil
        errorDeNota = nil
        avisoDePersonas = nil
        borradorDeVuelta = nil
        Task { await leerHilo(leadId, enSilencio: false) }
    }

    /// Vuelve a la lista de prospectos.
    func cerrarHilo() {
        guard elegido != nil else { return }
        elegido = nil
        notas = nil
        errorDeHilo = nil
        errorDeNota = nil
        avisoDePersonas = nil
        borradorDeVuelta = nil
    }

    func reintentarHilo() {
        guard let abierto = elegido else { return }
        errorDeHilo = nil
        Task { await leerHilo(abierto, enSilencio: false) }
    }

    private func leerHilo(_ leadId: Int64, enSilencio: Bool) async {
        do {
            let lista = try await ChatRepository.shared.mesaMensajes(leadId: leadId)
            guard elegido == leadId else { return }
            notas = lista
            errorDeHilo = nil
        } catch {
            // Un refresco que falla con las notas ya en pantalla no las tapa.
            guard elegido == leadId, !(enSilencio && notas != nil) else { return }
            errorDeHilo = error.toUserMessage(fallback: Self.sinConexion)
        }
    }

    /// Guarda una nota interna en el hilo abierto. Si no llega, se dice y el texto vuelve al redactor.
    func guardarNota(_ texto: String) async {
        guard let leadId = elegido else { return }
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !limpio.isEmpty, !guardando else { return }
        guardando = true
        errorDeNota = nil
        do {
            let nota = try await ChatRepository.shared.mesaEscribir(leadId: leadId, texto: limpio)
            if elegido == leadId { notas = ChatMesa.trasGuardar(notas, nueva: nota) }
            guardando = false
            await refrescar()
        } catch {
            guardando = false
            NxHaptics.rechazo()
            errorDeNota = "No se guardó tu nota. \(error.toUserMessage(fallback: Self.sinConexion))"
            borradorDeVuelta = limpio
        }
    }

    /// El personal de la empresa, para que gerencia elija a quién agregar. Se pide al abrir la hoja.
    func pedirPersonal() async {
        guard lleva, personal == nil else { return }
        do {
            personal = try await ChatRepository.shared.mesaPersonal()
        } catch {
            avisoDePersonas = "No se pudo cargar al personal. \(error.toUserMessage(fallback: Self.sinConexion))"
            avisoEsError = true
        }
    }

    func agregar(_ persona: ChatMesaPersonal) async {
        guard let leadId = elegido, !moviendo else { return }
        moviendo = true
        avisoDePersonas = nil
        do {
            try await ChatRepository.shared.mesaAgregar(leadId: leadId, userId: persona.id)
            moviendo = false
            avisoDePersonas = ChatMesa.yaVe(persona.nombre)
            avisoEsError = false
            NxHaptics.exito()
            await refrescar()
        } catch {
            moviendo = false
            avisoDePersonas = "No se pudo agregar. \(error.toUserMessage(fallback: Self.sinConexion))"
            avisoEsError = true
            NxHaptics.rechazo()
        }
    }

    func quitar(_ persona: ChatMesaPersona) async {
        guard let leadId = elegido, !moviendo else { return }
        moviendo = true
        avisoDePersonas = nil
        do {
            try await ChatRepository.shared.mesaQuitar(leadId: leadId, userId: persona.id)
            moviendo = false
            avisoDePersonas = ChatMesa.yaNoVe(persona.nombre)
            avisoEsError = false
            NxHaptics.exito()
            await refrescar()
        } catch {
            moviendo = false
            avisoDePersonas = "No se pudo quitar. \(error.toUserMessage(fallback: Self.sinConexion))"
            avisoEsError = true
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Los prospectos

/// Lo que se ve al abrir el canal «Prospectos»: un renglón por prospecto. Al tocar uno se apila su hilo.
struct ChatMesaView: View {
    /// El chat que la aloja: de ahí salen el nombre del canal y el aviso de que llegó algo nuevo.
    @ObservedObject var chat: ChatStore
    @StateObject private var mesa = ChatMesaStore()

    private var titulo: String { chat.selectedChannel?.name.nilIfEmpty ?? "Prospectos" }

    private var hiloAbierto: Binding<Bool> {
        Binding(get: { mesa.elegido != nil }, set: { if !$0 { mesa.cerrarHilo() } })
    }

    /// A la persona la sacaron del hilo que leía (o ya no existe).
    private var hiloPerdido: Bool {
        mesa.elegido != nil && mesa.cargada && ChatMesa.hiloVigente(mesa.hilos, elegido: mesa.elegido) == nil
    }

    var body: some View {
        lista
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(NxColors.surface.ignoresSafeArea())
            .navigationTitle(titulo)
            .nxBrandNavBar(showsBell: false)
            .toolbar {
                ToolbarItem(placement: .principal) { cabecera }
            }
            // Es una pantalla de detalle: la barra de pestañas se va mientras está a la vista.
            .nxOcultaBarraInferior()
            .navigationDestination(isPresented: hiloAbierto) {
                ChatMesaHiloView(mesa: mesa)
            }
            // Cada mensaje nuevo que llega al canal (socket o sondeo) refresca la lista y el hilo abierto.
            .onChange(of: chat.messages.last?.id, initial: true) { _, _ in
                Task { await mesa.refrescar() }
            }
            // Vuelve a la lista en vez de quedarse en blanco.
            .onChange(of: hiloPerdido) { _, perdido in
                if perdido { mesa.cerrarHilo() }
            }
            .accessibilityIdentifier("chat-mesa")
    }

    private var cabecera: some View {
        HStack(spacing: 8) {
            Text(titulo)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .truncationMode(.tail)
            if !mesa.hilos.isEmpty {
                NxStatusChip(text: "\(mesa.hilos.count)", tone: .neutral)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            mesa.hilos.isEmpty
                ? titulo
                : "\(titulo), \(mesa.hilos.count) \(mesa.hilos.count == 1 ? "prospecto" : "prospectos")"
        )
        .accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder
    private var lista: some View {
        if mesa.cargando {
            ScrollView {
                NxSkeletonList(itemCount: 5, itemHeight: 84)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 12)
            }
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    if let error = mesa.errorDeLista {
                        NxErrorBlock(message: error) {
                            Task { await mesa.refrescar() }
                        }
                    }
                    if mesa.hilos.isEmpty {
                        if mesa.errorDeLista == nil {
                            NxEmptyState(
                                title: ChatMesa.vacioTitulo,
                                subtitle: ChatMesa.vacioTexto,
                                systemImage: "person.2"
                            )
                        }
                    } else {
                        Text("Llegan del asistente del sitio. Cada hilo lo ve gerencia y quien lo atiende.")
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.horizontal, 4)
                        NxAgrupada {
                            ForEach(Array(mesa.hilos.enumerated()), id: \.element.leadId) { indice, hilo in
                                if indice > 0 { ChatV2Divisor() }
                                ChatMesaFila(hilo: hilo) { mesa.abrir(hilo.leadId) }
                            }
                        }
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
            .nxRecargable { await mesa.refrescar() }
        }
    }
}

/// Un prospecto en la lista: quién es, lo último del hilo y quién lo atiende. Misma altura y márgenes que
/// `ChatV2FilaCanal`.
private struct ChatMesaFila: View {
    let hilo: ChatMesaHilo
    let onAbrir: () -> Void

    private var atiende: ChatMesa.Atiende { ChatMesa.quienAtiende(hilo.personas) }
    private var resumen: String { ChatMesa.resumenDeUltimo(hilo) }
    private var hora: String { hilo.ultimo.map { ChatTime.channelTime($0.cuando) } ?? "" }

    var body: some View {
        Button(action: onAbrir) {
            HStack(alignment: .center, spacing: 12) {
                NxAvatar(nombre: hilo.nombre, size: 52, estilo: .persona)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(hilo.nombre)
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        Spacer(minLength: 4)
                        if !hora.isEmpty {
                            Text(hora)
                                .font(NxV2Type.nota)
                                .monospacedDigit()
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                    }
                    Text(resumen)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    // Sin nadie que lo atienda, la fila lo marca: es lo que gerencia tiene que resolver.
                    NxStatusChip(text: atiende.texto, tone: atiende.asignado ? .neutral : .warning)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(hilo.nombre). \(atiende.texto). \(resumen)")
            .accessibilityHint("Abre el hilo")
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("chat-mesa-fila-\(hilo.leadId)")
    }
}

// MARK: - El hilo de un prospecto

struct ChatMesaHiloView: View {
    @ObservedObject var mesa: ChatMesaStore
    @State private var borrador = ""
    /// Lo que volvió al redactor porque no se guardó: ponerlo de vuelta no borra el aviso de por qué.
    @State private var devuelto: String?
    @State private var personasAbierto = false
    /// El hilo que se estaba viendo: al volver a la lista ya no hay uno elegido y la pantalla que sale es la misma.
    @State private var ultimo: ChatMesaHilo?

    private var vigente: ChatMesaHilo? { ChatMesa.hiloVigente(mesa.hilos, elegido: mesa.elegido) }

    private var filas: [ChatMesa.Fila] {
        ChatMesa.conDias(mesa.notas ?? []) { ChatTime.dayKey($0) }
    }

    var body: some View {
        Group {
            if let hilo = vigente ?? ultimo {
                pantalla(hilo)
            } else {
                NxColors.surface.ignoresSafeArea()
            }
        }
        .onChange(of: vigente, initial: true) { _, nuevo in
            if let nuevo { ultimo = nuevo }
        }
    }

    private func pantalla(_ hilo: ChatMesaHilo) -> some View {
        VStack(spacing: 0) {
            acciones(hilo)
            notas
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .safeAreaInset(edge: .bottom, spacing: 0) { pie(hilo) }
        .background(NxColors.surface.ignoresSafeArea())
        .navigationTitle(hilo.nombre)
        .nxBrandNavBar(showsBell: false)
        .toolbar {
            ToolbarItem(placement: .principal) { cabecera(hilo) }
        }
        .nxOcultaBarraInferior()
        .sheet(isPresented: $personasAbierto) {
            ChatMesaPersonasSheet(mesa: mesa) { personasAbierto = false }
        }
        // La nota que no se guardó vuelve al redactor (si no se escribió otra cosa mientras).
        .onChange(of: mesa.borradorDeVuelta) { _, texto in
            guard let texto else { return }
            if borrador.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                devuelto = texto
                borrador = texto
            }
            mesa.borradorDeVuelta = nil
        }
        .onChange(of: borrador) { _, nuevo in
            if nuevo != devuelto, mesa.errorDeNota != nil { mesa.errorDeNota = nil }
        }
        .accessibilityIdentifier("chat-mesa-hilo")
    }

    // MARK: Arriba

    private func cabecera(_ hilo: ChatMesaHilo) -> some View {
        HStack(spacing: 10) {
            NxAvatar(nombre: hilo.nombre, size: 32, estilo: .persona)
            VStack(alignment: .leading, spacing: 1) {
                Text(hilo.nombre)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .truncationMode(.tail)
                Text(ChatMesa.contacto(hilo))
                    .font(NxType.labelMedium)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .truncationMode(.middle)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    /// Lo que se hace con el prospecto: escribirle por fuera y ver quién lleva el hilo.
    private func acciones(_ hilo: ChatMesaHilo) -> some View {
        let atiende = ChatMesa.quienAtiende(hilo.personas)
        let sinContacto = hilo.whatsapp == nil && hilo.correo == nil
        return VStack(alignment: .leading, spacing: 8) {
            NxStatusChip(text: atiende.texto, tone: atiende.asignado ? .neutral : .warning)
            HStack(spacing: 8) {
                if let whatsapp = hilo.whatsapp {
                    NxPrimaryButton("Abrir WhatsApp", systemImage: "arrow.up.right.square") {
                        abrirFuera(whatsapp)
                    }
                } else if let correo = hilo.correo {
                    NxPrimaryButton("Escribir correo", systemImage: "envelope") {
                        abrirFuera("mailto:\(correo)")
                    }
                }
                NxSecondaryButton("Personas \(hilo.personas.count)", systemImage: "person.2", fullWidth: sinContacto) {
                    mesa.avisoDePersonas = nil
                    personasAbierto = true
                }
                .accessibilityLabel("Quién ve este hilo: \(hilo.personas.count) \(hilo.personas.count == 1 ? "persona" : "personas")")
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 4)
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(NxColors.borderSubtle)
                .frame(height: 1)
                .accessibilityHidden(true)
        }
    }

    private func abrirFuera(_ liga: String) {
        guard let url = URL(string: liga) else { return }
        NxHaptics.tick()
        UIApplication.shared.open(url)
    }

    // MARK: Las notas

    @ViewBuilder
    private var notas: some View {
        if mesa.notas == nil && mesa.errorDeHilo == nil {
            NxLoadingState(text: "Cargando el hilo…")
                .frame(maxHeight: .infinity, alignment: .top)
        } else {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 8) {
                        if let error = mesa.errorDeHilo {
                            NxErrorBlock(message: error) { mesa.reintentarHilo() }
                        }
                        ForEach(filas) { fila in
                            if let nota = fila.nota {
                                if nota.asistente {
                                    ChatMesaFicha(nota: nota)
                                        .id(fila.id)
                                } else {
                                    ChatMesaNota(nota: nota, mia: ChatMesa.esMia(nota, yoId: mesa.yoId))
                                        .id(fila.id)
                                }
                            } else {
                                ChatDateDivider(label: ChatTime.dayLabel(fila.fecha ?? ""))
                            }
                        }
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 12)
                }
                .defaultScrollAnchor(.bottom)
                .scrollDismissesKeyboard(.interactively)
                // Lo nuevo entra por abajo y la lista lo sigue.
                .onChange(of: mesa.notas?.last?.id) { _, ultimaNota in
                    guard let ultimaNota else { return }
                    withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("nota-\(ultimaNota)", anchor: .bottom) }
                }
            }
        }
    }

    // MARK: Abajo

    private func pie(_ hilo: ChatMesaHilo) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if mesa.errorDeNota == nil {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 10, weight: .semibold))
                        .accessibilityHidden(true)
                }
                // El prospecto no lee el hilo: se dice siempre, para que nadie le «conteste» aquí.
                Text(mesa.errorDeNota ?? ChatMesa.avisoInterno(hilo))
                    .font(NxV2Type.nota)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(mesa.errorDeNota != nil ? NxColors.dangerText : NxColors.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, 6)
            ChatRedactorSencillo(
                texto: $borrador,
                placeholder: ChatMesa.placeholderNota,
                etiquetaEnviar: "Guardar nota",
                ocupado: mesa.guardando,
                onEnviar: guardar
            )
        }
        .background(NxColors.surface.ignoresSafeArea(edges: .bottom))
    }

    private func guardar() {
        let texto = borrador
        devuelto = nil
        borrador = ""
        Task { await mesa.guardarNota(texto) }
    }
}

/// La ficha que deja el asistente cuando llega el prospecto: quién es y qué preguntó, a todo el ancho. El texto se
/// puede seleccionar para copiar el teléfono o el correo.
private struct ChatMesaFicha: View {
    let nota: ChatMesaMensaje

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                PresenciaAsistente(talla: 24, quieta: true)
                Text(ChatAsistente.nombre)
                    .font(NxType.labelLarge)
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(ChatTime.messageTime(nota.cuando))
                    .font(NxType.labelSmall)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
            }
            Text(nota.texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .textSelection(.enabled)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
    }
}

/// Una nota interna: la propia a la derecha; la de alguien más, con su cara y su nombre.
private struct ChatMesaNota: View {
    let nota: ChatMesaMensaje
    let mia: Bool

    private var hora: String { ChatTime.messageTime(nota.cuando) }
    private var autor: String? { nota.autorNombre?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty }

    private var texto: some View {
        Text(ChatMarkup.attributed(nota.texto, primary: NxColors.fg, mention: NxColors.brand))
            .font(NxType.bodyMedium)
            .tint(NxColors.brand)
            .fixedSize(horizontal: false, vertical: true)
    }

    var body: some View {
        if mia {
            VStack(alignment: .leading, spacing: 4) {
                texto
                Text(hora)
                    .font(NxType.labelSmall)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg2)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .frame(maxWidth: 300, alignment: .trailing)
            .frame(maxWidth: .infinity, alignment: .trailing)
        } else {
            HStack(alignment: .bottom, spacing: 8) {
                NxAvatar(nombre: autor ?? "Alguien", url: nota.autorAvatarUrl, size: 28, estilo: .persona)
                VStack(alignment: .leading, spacing: 4) {
                    Text(autor ?? "Alguien del equipo")
                        .font(NxType.labelMedium.weight(.semibold))
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                    texto
                    Text(hora)
                        .font(NxType.labelSmall)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                        .strokeBorder(NxColors.border, lineWidth: 1)
                )
                .frame(maxWidth: 300, alignment: .leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

// MARK: - Quién ve el hilo

/// «Quién ve este hilo»: las personas, quién es gerencia y, para quien lleva la mesa, agregar o quitar.
private struct ChatMesaPersonasSheet: View {
    @ObservedObject var mesa: ChatMesaStore
    let onCerrar: () -> Void
    @State private var porQuitar: ChatMesaPersona?

    /// El hilo, leído de la lista más reciente: al agregar o quitar a alguien la hoja lo refleja sola.
    private var hilo: ChatMesaHilo? { ChatMesa.hiloVigente(mesa.hilos, elegido: mesa.elegido) }

    private var quitarVisible: Binding<Bool> {
        Binding(get: { porQuitar != nil }, set: { if !$0 { porQuitar = nil } })
    }

    var body: some View {
        ChatDialog(
            title: ChatMesa.quienVe,
            error: mesa.avisoEsError ? mesa.avisoDePersonas : nil,
            dismissLabel: "Cerrar",
            size: .alta,
            onDismiss: onCerrar
        ) {
            if let hilo {
                Text(hilo.nombre)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                if let aviso = mesa.avisoDePersonas, !mesa.avisoEsError {
                    Text(aviso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.successText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxFormGroup {
                    ForEach(Array(hilo.personas.enumerated()), id: \.element.id) { indice, persona in
                        if indice > 0 { NxInsetDivider() }
                        filaDePersona(persona)
                    }
                }
                if mesa.lleva {
                    agregar(hilo)
                } else {
                    Text(ChatMesa.soloGerencia)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .task { await mesa.pedirPersonal() }
        .alert(
            porQuitar.map { ChatMesa.tituloQuitar($0) } ?? "",
            isPresented: quitarVisible,
            presenting: porQuitar
        ) { persona in
            Button("Quitar del hilo", role: .destructive) {
                Task { await mesa.quitar(persona) }
            }
            Button("Cancelar", role: .cancel) {}
        } message: { persona in
            Text(ChatMesa.textoQuitar(persona))
        }
    }

    private func filaDePersona(_ persona: ChatMesaPersona) -> some View {
        let nombre = persona.nombre?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? "Persona \(persona.id)"
        let puesto = persona.puesto?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        return HStack(spacing: 12) {
            NxAvatar(nombre: nombre, size: 36, estilo: .persona)
            VStack(alignment: .leading, spacing: 2) {
                Text(nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .truncationMode(.tail)
                if let puesto {
                    Text(puesto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            NxStatusChip(text: persona.gerencia ? "Gerencia" : "Atiende", tone: persona.gerencia ? .brand : .neutral)
            if ChatMesa.sePuedeQuitar(lleva: mesa.lleva, persona: persona) {
                Button("Quitar") { porQuitar = persona }
                    .buttonStyle(ChatTextButtonStyle(color: NxColors.dangerText))
                    .disabled(mesa.moviendo)
                    .opacity(mesa.moviendo ? 0.45 : 1)
                    .accessibilityLabel("Quitar a \(nombre) del hilo")
            }
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
    }

    @ViewBuilder
    private func agregar(_ hilo: ChatMesaHilo) -> some View {
        if let personal = mesa.personal {
            let candidatos = ChatMesa.porAgregar(personal, hilo: hilo)
            if candidatos.isEmpty {
                NxFormGroup(header: "Agregar a alguien") {
                    Text("Ya está todo el personal.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .padding(.horizontal, NxSpacing.screenH)
                        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                }
            } else {
                NxFormGroup(header: "Agregar a alguien", footer: ChatMesa.ayudaAgregar) {
                    ForEach(Array(candidatos.enumerated()), id: \.element.id) { indice, persona in
                        if indice > 0 { NxInsetDivider() }
                        HStack(spacing: 12) {
                            Text(ChatMesa.renglonDePersonal(persona))
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Button("Agregar al hilo") {
                                Task { await mesa.agregar(persona) }
                            }
                            .buttonStyle(ChatTextButtonStyle())
                            .disabled(mesa.moviendo)
                            .opacity(mesa.moviendo ? 0.45 : 1)
                        }
                        .padding(.leading, NxSpacing.screenH)
                        .padding(.trailing, 4)
                        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                    }
                }
            }
        } else if !mesa.avisoEsError {
            // Si no se pudo leer, el porqué ya se ve arriba en rojo.
            NxFormGroup(header: "Agregar a alguien") {
                NxSkeletonList(itemCount: 2, itemHeight: 44)
                    .padding(NxSpacing.screenH)
            }
        }
    }
}
