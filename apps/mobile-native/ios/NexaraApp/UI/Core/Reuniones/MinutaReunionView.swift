import SwiftUI

/// La minuta de una reunión (Adam, 20-12-2026): lo que la IA sacó de la grabación, para leerla, corregirla, mandarla y
/// convertir sus acuerdos en actividades. Mismo contenido que el panel de minuta de la web.
///
/// Estados: sin grabación (se ofrece grabar o pegar texto) · grabación abierta (retomar o generar con lo que hay) ·
/// armándose (se pregunta cada 4 s) · lista · con error. Todo lo que cambia algo es solo en línea y tiene su cerrojo
/// (`ocupado`) para que un segundo toque no repita nada.
struct MinutaReunionView: View {
    let reunionId: Int
    var estadoInicial: GrabacionEstado? = nil
    /// Dentro de la pantalla de grabación: ya hay barra y no se vuelve a ofrecer grabar.
    var embebida = false
    var onListo: (() -> Void)? = nil
    /// Avisa a la pantalla de atrás que algo cambió (minuta nueva, acuerdos asignados…).
    var onCambio: (() -> Void)? = nil

    private enum Accion: Hashable { case cargando, pdf, enviar, regenerar, borrar, concluir }

    private enum Hoja: String, Identifiable {
        case editar, acuerdos, pegarTexto, transcripcion
        var id: String { rawValue }
    }

    private enum Pregunta: String, Identifiable {
        case regenerar, borrar, enviar
        var id: String { rawValue }
    }

    @State private var estado: GrabacionEstado?
    @State private var cargando = true
    @State private var fallo: String?
    @State private var ocupado: Accion?
    @State private var aviso: String?
    @State private var pdf: Data?
    @State private var hoja: Hoja?
    @State private var pregunta: Pregunta?
    @State private var grabando = false
    @ObservedObject private var red = NetworkMonitor.shared

    private var puedeConducir: Bool { ReunionesAccionesRules.puedeConducir(SessionStore.shared.currentUser) }
    private var enLinea: Bool { red.isOnline || DemoMode.isActive }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
                }
                if let e = estado {
                    contenido(e)
                } else if cargando {
                    NxSkeletonList(itemCount: 3, itemHeight: 110)
                } else {
                    NxErrorState(message: fallo ?? "No se pudo abrir la minuta", retry: { Task { await cargar() } })
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task {
            if let inicial = estadoInicial, estado == nil {
                estado = inicial
                cargando = false
            }
            await cargar()
        }
        .task(id: estado?.estado) { await vigilarSiSeArma() }
        .navigationDestination(isPresented: Binding(get: { pdf != nil }, set: { if !$0 { pdf = nil } })) {
            if let pdf { PDFViewerScreen(title: "Acta de la reunión", data: pdf) }
        }
        .sheet(item: $hoja) { h in hojaDe(h) }
        .fullScreenCover(isPresented: $grabando) {
            GrabarReunionView(origen: .existente(reunionId)) { _ in
                grabando = false
                onCambio?()
                Task { await cargar() }
            }
        }
        .confirmationDialog(
            pregunta.map(titulo(de:)) ?? "",
            isPresented: Binding(get: { pregunta != nil }, set: { if !$0 { pregunta = nil } }),
            titleVisibility: .visible
        ) {
            if let p = pregunta {
                Button(boton(de: p), role: p == .enviar ? nil : .destructive) { responder(p) }
                Button("Cancelar", role: .cancel) {}
            }
        } message: {
            if let p = pregunta { Text(mensaje(de: p)) }
        }
    }

    // MARK: Contenido por estado

    @ViewBuilder
    private func contenido(_ e: GrabacionEstado) -> some View {
        if !e.disponible {
            NxEmptyState(
                title: "La minuta con IA no está disponible",
                subtitle: "Inténtalo más tarde. Mientras tanto puedes registrar los acuerdos a mano en la reunión.",
                systemImage: "sparkles"
            )
        } else if !e.existe {
            sinGrabacion
        } else {
            switch e.estado {
            case "LISTA":
                if let minuta = e.minuta { minutaLista(e, minuta) } else { sinGrabacion }
            case "CONCLUYENDO":
                armandose(e)
            case "ERROR":
                conError(e)
            default:
                grabacionAbierta(e)
            }
        }
    }

    private var sinGrabacion: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxEmptyState(
                title: "Todavía no hay minuta",
                subtitle: puedeConducir
                    ? "Graba la reunión con el micrófono del teléfono o pega una transcripción o tus notas, y la IA arma la minuta."
                    : "Quien conduce la reunión puede grabarla y generar su minuta.",
                systemImage: "waveform.badge.mic"
            )
            if puedeConducir {
                if !embebida {
                    NxPrimaryButton("Grabar reunión", systemImage: "mic.fill", enabled: enLinea && ocupado == nil) { grabando = true }
                }
                NxSecondaryButton("Pegar transcripción o notas", systemImage: "doc.on.clipboard", enabled: enLinea && ocupado == nil, fullWidth: true) {
                    hoja = .pegarTexto
                }
                if !enLinea { sinSenal }
            }
        }
    }

    private func grabacionAbierta(_ e: GrabacionEstado) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: 6) {
                NxStatusChip(text: "Grabación abierta", tone: .warning, systemImage: "record.circle")
                Text("Hay \(GrabacionReglas.reloj(ms: e.duracionMs)) de audio guardado, sin minuta.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                Text("Puedes seguir grabando o generar la minuta con lo que ya hay.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard(padding: NxSpacing.screenH)
            if puedeConducir {
                if !embebida {
                    NxPrimaryButton("Retomar grabación", systemImage: "mic.fill", enabled: enLinea && ocupado == nil) { grabando = true }
                }
                NxSecondaryButton(
                    "Generar la minuta con lo grabado", systemImage: "sparkles", loading: ocupado == .concluir,
                    enabled: enLinea && ocupado == nil, fullWidth: true
                ) { Task { await concluir() } }
                NxTextButton("Borrar la grabación", tint: NxColors.dangerText) { pregunta = .borrar }
                    .disabled(ocupado != nil || !enLinea)
                if !enLinea { sinSenal }
            }
        }
    }

    private func armandose(_ e: GrabacionEstado) -> some View {
        VStack(spacing: NxSpacing.m) {
            ProgressView().controlSize(.large).tint(NxColors.brand)
            Text(GrabacionReglas.textoDeAvance(GrabacionReglas.avance(e)))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text("Puede tardar un par de minutos. Puedes salir: se sigue armando.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, NxSpacing.l)
        .nxCard(padding: NxSpacing.screenH)
        .accessibilityElement(children: .combine)
    }

    private func conError(_ e: GrabacionEstado) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxErrorState(
                title: "No se pudo armar la minuta",
                message: e.error?.nilSiVacio ?? "La IA no pudo terminar la minuta.",
                systemImage: "exclamationmark.triangle"
            )
            if puedeConducir {
                NxPrimaryButton(
                    "Intentar de nuevo", systemImage: "arrow.clockwise", loading: ocupado == .regenerar,
                    enabled: enLinea && ocupado == nil
                ) { Task { await regenerar() } }
                NxTextButton("Borrar la grabación", tint: NxColors.dangerText) { pregunta = .borrar }
                    .disabled(ocupado != nil || !enLinea)
                if !enLinea { sinSenal }
            }
        }
    }

    private var sinSenal: some View {
        Text("Sin señal: conéctate para continuar.")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.warningText)
    }

    // MARK: La minuta

    @ViewBuilder
    private func minutaLista(_ e: GrabacionEstado, _ m: MinutaIA) -> some View {
        encabezado(e, m)
        if puedeConducir { barraDeAcciones(e, m) }

        // `ViewBuilder` junta hasta 10 piezas por bloque: se agrupan para que la lista larga no pase de ahí.
        Group {
            minutaParteUno(m)
        }
        Group {
            minutaParteDos(m)
        }
        Group {
            minutaParteTres(m)
        }
    }

    @ViewBuilder
    private func minutaParteUno(_ m: MinutaIA) -> some View {
        if !m.resumenEjecutivo.isEmpty {
            ReunionSeccion(titulo: "Resumen") {
                Text(m.resumenEjecutivo)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
        }
        lista("Lo más importante", m.loMasImportante)
        if !m.participantes.isEmpty {
            ReunionSeccion(titulo: "Quién habló", cuenta: m.participantes.count) {
                ForEach(Array(m.participantes.enumerated()), id: \.offset) { _, p in
                    Text([p.nombre, p.rol, p.organizacion].compactMap { $0?.nilSiVacio }.joined(separator: " · "))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        if !m.temas.isEmpty {
            MoreCabecera(titulo: "Temas", trailing: "\(m.temas.count)")
            ForEach(Array(m.temas.enumerated()), id: \.offset) { _, t in tarjetaDeTema(t) }
        }
    }

    @ViewBuilder
    private func minutaParteDos(_ m: MinutaIA) -> some View {
        lista("Decisiones", m.decisiones)
        if !m.acuerdos.isEmpty {
            ReunionSeccion(titulo: "Acuerdos", cuenta: m.acuerdos.count) {
                ForEach(Array(m.acuerdos.enumerated()), id: \.offset) { indice, a in
                    if indice > 0 { Divider() }
                    renglonDeAcuerdo(a)
                }
            }
        }
        lista("Pendientes", m.pendientes)
        lista("Preguntas abiertas", m.preguntasAbiertas)
    }

    @ViewBuilder
    private func minutaParteTres(_ m: MinutaIA) -> some View {
        if !m.riesgos.isEmpty {
            ReunionSeccion(titulo: "Riesgos", cuenta: m.riesgos.count) {
                ForEach(Array(m.riesgos.enumerated()), id: \.offset) { _, r in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(r.riesgo).font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                        if let mitigacion = r.mitigacion {
                            Text("Mitigación: \(mitigacion)").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        if !m.cifras.isEmpty {
            ReunionSeccion(titulo: "Cifras", cuenta: m.cifras.count) {
                ForEach(Array(m.cifras.enumerated()), id: \.offset) { _, c in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(c.dato).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                        if !c.contexto.isEmpty {
                            Text(c.contexto).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        lista("Próximos pasos", m.proximosPasos)
        lista("Lecciones", m.lecciones)
        if !m.seguimiento.isEmpty {
            ReunionSeccion(titulo: "Acuerdos de antes", cuenta: m.seguimiento.count) {
                ForEach(Array(m.seguimiento.enumerated()), id: \.offset) { indice, s in
                    if indice > 0 { Divider() }
                    renglonDeSeguimiento(s)
                }
            }
        }
    }

    private func encabezado(_ e: GrabacionEstado, _ m: MinutaIA) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: 6) {
                NxStatusChip(text: "Hecha con IA", tone: .brand, systemImage: "sparkles")
                if m.editadaAt != nil { NxStatusChip(text: "Corregida a mano", tone: .neutral) }
                if e.acuerdosConfirmadosAt != nil { NxStatusChip(text: "Acuerdos asignados", tone: .success, systemImage: "checkmark") }
            }
            if let titulo = m.tituloSugerido {
                Text(titulo)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let descripcion = m.descripcion {
                Text(descripcion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            let origen: String? = m.fuente == "notas" ? "De las notas que se pegaron" : (m.fuente == "transcripcion" ? "De la transcripción" : nil)
            let cuantas: String? = e.palabras > 0 ? "\(e.palabras) palabras" : nil
            let linea = [origen, cuantas].compactMap { $0 }.joined(separator: " · ")
            if !linea.isEmpty {
                Text(linea).font(NxType.labelSmall).foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }

    // MARK: Acciones

    private func barraDeAcciones(_ e: GrabacionEstado, _ m: MinutaIA) -> some View {
        let asuntos = MinutaReglas.asuntos(m)
        let hayPropuestas = !MinutaReglas.propuestas(de: m).isEmpty
        return VStack(spacing: 10) {
            if hayPropuestas, e.acuerdosConfirmadosAt == nil {
                NxPrimaryButton("Asignar acuerdos como actividades", systemImage: "checklist", enabled: enLinea && ocupado == nil) {
                    hoja = .acuerdos
                }
                .accessibilityIdentifier("minuta-asignar")
            }
            HStack(spacing: 10) {
                if asuntos.count >= 2 {
                    Menu {
                        Button("Acta completa") { Task { await verPdf(asunto: nil) } }
                        ForEach(asuntos, id: \.nombre) { a in
                            Button(a.nombre) { Task { await verPdf(asunto: a.nombre) } }
                        }
                    } label: {
                        etiquetaDeBoton("PDF", "doc.richtext", cargando: ocupado == .pdf)
                    }
                    .disabled(ocupado != nil)
                } else {
                    NxSecondaryButton("PDF", systemImage: "doc.richtext", loading: ocupado == .pdf, enabled: ocupado == nil, fullWidth: true) {
                        Task { await verPdf(asunto: nil) }
                    }
                }
                NxSecondaryButton("Enviar", systemImage: "paperplane", loading: ocupado == .enviar, enabled: enLinea && ocupado == nil, fullWidth: true) {
                    pregunta = .enviar
                }
                Menu {
                    Button { hoja = .editar } label: { Label("Corregir la minuta", systemImage: "pencil") }
                    Button { hoja = .transcripcion } label: { Label("Ver la transcripción", systemImage: "text.alignleft") }
                    Button { hoja = .pegarTexto } label: { Label("Pegar otra transcripción", systemImage: "doc.on.clipboard") }
                    Button { pregunta = .regenerar } label: { Label("Volver a generar", systemImage: "arrow.clockwise") }
                    Button(role: .destructive) { pregunta = .borrar } label: { Label("Borrar la grabación", systemImage: "trash") }
                } label: {
                    etiquetaDeBoton("Más", "ellipsis", cargando: false)
                }
                .disabled(ocupado != nil)
                .accessibilityLabel("Más acciones de la minuta")
            }
            if !enLinea { sinSenal }
        }
    }

    /// El aspecto de `NxSecondaryButton` para un `Menu`.
    private func etiquetaDeBoton(_ titulo: String, _ icono: String, cargando: Bool) -> some View {
        HStack(spacing: 6) {
            if cargando {
                ProgressView().tint(NxColors.brandText)
            } else {
                Image(systemName: icono).font(.system(size: 15, weight: .semibold))
            }
            Text(titulo).font(NxType.labelLarge)
        }
        .foregroundStyle(NxColors.brandText)
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        .contentShape(Rectangle())
    }

    private func verPdf(asunto: String?) async {
        await correr(.pdf, "No se pudo abrir el acta") {
            pdf = try await ReunionesRepository.shared.acta(id: reunionId, asunto: asunto)
        }
    }

    private func concluir() async {
        await correr(.concluir, "No se pudo generar la minuta") {
            estado = try await ReunionesRepository.shared.concluirGrabacion(reunionId: reunionId)
            onCambio?()
        }
    }

    private func regenerar() async {
        await correr(.regenerar, "No se pudo volver a generar la minuta") {
            estado = try await ReunionesRepository.shared.regenerarMinuta(reunionId: reunionId)
            onCambio?()
        }
    }

    private func borrar() async {
        await correr(.borrar, "No se pudo borrar la grabación") {
            try await ReunionesRepository.shared.borrarGrabacion(reunionId: reunionId)
            estado = GrabacionEstado.sinGrabacion
            aviso = "Se borró la grabación."
            onCambio?()
        }
    }

    private func enviar() async {
        await correr(.enviar, "No se pudo enviar la minuta") {
            let n = try await ReunionesRepository.shared.enviarMinuta(reunionId: reunionId)
            NxHaptics.exito()
            aviso = MinutaReglas.textoDeEnvio(enviados: n)
        }
    }

    /// Un solo trabajo a la vez: mientras corre uno, los demás botones están apagados.
    private func correr(_ accion: Accion, _ errorPor: String, _ trabajo: () async throws -> Void) async {
        guard ocupado == nil else { return }
        ocupado = accion
        defer { ocupado = nil }
        do {
            try await trabajo()
        } catch {
            aviso = error.toUserMessage(fallback: errorPor)
            NxHaptics.rechazo()
        }
    }

    private func responder(_ p: Pregunta) {
        switch p {
        case .regenerar: Task { await regenerar() }
        case .borrar: Task { await borrar() }
        case .enviar: Task { await enviar() }
        }
    }

    private func titulo(de p: Pregunta) -> String {
        switch p {
        case .regenerar: return "¿Volver a generar la minuta?"
        case .borrar: return "¿Borrar la grabación?"
        case .enviar: return "¿Enviar la minuta?"
        }
    }

    private func boton(de p: Pregunta) -> String {
        switch p {
        case .regenerar: return "Volver a generar"
        case .borrar: return "Borrar"
        case .enviar: return "Enviar"
        }
    }

    private func mensaje(de p: Pregunta) -> String {
        switch p {
        case .regenerar:
            return MinutaReglas.pedirConfirmarRegenerar(estado?.minuta)
                ? "Se pierden las correcciones que hiciste a mano."
                : "La IA vuelve a armar la minuta con lo que se dijo."
        case .borrar: return "Se borran el audio, la transcripción y la minuta. No se puede deshacer."
        case .enviar: return "Se manda por correo a los convocados que tienen correo."
        }
    }

    // MARK: Hojas

    @ViewBuilder
    private func hojaDe(_ h: Hoja) -> some View {
        switch h {
        case .editar:
            if let m = estado?.minuta {
                EditarMinutaHoja(reunionId: reunionId, minuta: m, onCancelar: { hoja = nil }) { nuevo in
                    estado = nuevo
                    hoja = nil
                    aviso = "Se guardaron las correcciones."
                    onCambio?()
                }
            }
        case .acuerdos:
            if let m = estado?.minuta {
                AcuerdosDeMinutaHoja(reunionId: reunionId, minuta: m, onCancelar: { hoja = nil }) { resultado in
                    hoja = nil
                    aviso = MinutaReglas.resultadoDeAcuerdos(resultado)
                    onCambio?()
                    Task { await cargar() }
                }
            }
        case .pegarTexto:
            PegarTextoHoja(
                reunionId: reunionId,
                reemplaza: estado?.minuta != nil && MinutaReglas.pedirConfirmarRegenerar(estado?.minuta),
                onCancelar: { hoja = nil }
            ) { nuevo in
                estado = nuevo
                hoja = nil
                onCambio?()
            }
        case .transcripcion:
            TranscripcionHoja(reunionId: reunionId, onCerrar: { hoja = nil })
        }
    }

    // MARK: Carga

    private func cargar() async {
        guard ocupado != .cargando else { return }
        let previo = ocupado
        if previo == nil { ocupado = .cargando }
        defer { if previo == nil { ocupado = nil } }
        if estado == nil { cargando = true }
        do {
            estado = try await ReunionesRepository.shared.grabacion(reunionId: reunionId)
            fallo = nil
        } catch {
            if let api = error as? ApiError, case .http(let codigo, _) = api, codigo == 403 {
                fallo = "Solo quien conduce las reuniones puede ver la minuta."
            } else {
                fallo = error.toUserMessage(fallback: "No se pudo abrir la minuta")
            }
            if estado != nil { aviso = "No se pudo actualizar; ves lo último que cargó." }
        }
        cargando = false
    }

    /// Mientras se arma la minuta, pregunta cada 4 s; se detiene sola al cambiar de estado o salir de la pantalla.
    private func vigilarSiSeArma() async {
        var intentos = 0
        while !Task.isCancelled, estado?.estado == "CONCLUYENDO", intentos < 150 {
            try? await Task.sleep(nanoseconds: UInt64(GrabacionReglas.consultaConcluyendoSegundos) * 1_000_000_000)
            if Task.isCancelled { return }
            if let nuevo = try? await ReunionesRepository.shared.grabacion(reunionId: reunionId) {
                estado = nuevo
                if nuevo.estado == "LISTA" { NxHaptics.exito(); onCambio?() }
            }
            intentos += 1
        }
    }

    // MARK: Piezas

    @ViewBuilder
    private func lista(_ titulo: String, _ renglones: [String]) -> some View {
        if !renglones.isEmpty {
            ReunionSeccion(titulo: titulo, cuenta: renglones.count) {
                ReunionVinetas(renglones: renglones)
            }
        }
    }

    private func tarjetaDeTema(_ t: MinutaTema) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(t.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let estadoTema = t.estado, let texto = MinutaReglas.estadoDeTema[estadoTema] {
                    NxStatusChip(text: texto, tone: tonoDeTema(estadoTema)).fixedSize()
                }
            }
            if let asunto = t.asunto?.nilSiVacio {
                Text(asunto).font(NxType.labelSmall).foregroundStyle(NxColors.muted)
            }
            if !t.resumen.isEmpty {
                Text(t.resumen)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !t.puntos.isEmpty { ReunionVinetas(renglones: t.puntos) }
            if !t.conclusion.isEmpty {
                Text("Conclusión: \(t.conclusion)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
        .textSelection(.enabled)
    }

    private func renglonDeAcuerdo(_ a: MinutaAcuerdo) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(a.descripcion)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text(lineaDeAcuerdo(a)).font(NxType.labelSmall).foregroundStyle(NxColors.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func lineaDeAcuerdo(_ a: MinutaAcuerdo) -> String {
        var partes: [String] = []
        if let dueno = a.responsable?.nombre.nilSiVacio ?? a.textoResponsable?.nilSiVacio {
            partes.append("Se encarga: \(dueno)")
        }
        if let f = a.fechaCompromiso, ReunionesRules.dia(f) != nil {
            partes.append("Para el \(ReunionesRules.cuando(f, hora: nil))")
        }
        partes.append("Prioridad \(MinutaReglas.etiquetaDePrioridad(a.prioridad).lowercased())")
        return partes.joined(separator: " · ")
    }

    private func renglonDeSeguimiento(_ s: MinutaSeguimiento) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(s.acuerdo)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let texto = MinutaReglas.estadoPrevio[s.estado] {
                    NxStatusChip(text: texto, tone: tonoDeSeguimiento(s.estado)).fixedSize()
                }
            }
            if let dueno = s.responsable {
                Text(dueno).font(NxType.labelSmall).foregroundStyle(NxColors.muted)
            }
            if let detalle = s.detalle {
                Text(detalle).font(NxType.bodySmall).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func tonoDeTema(_ clave: String) -> NxTone {
        switch clave {
        case "decidido": return .success
        case "en_seguimiento": return .info
        case "abierto": return .warning
        default: return .neutral
        }
    }

    private func tonoDeSeguimiento(_ clave: String) -> NxTone {
        switch clave {
        case "cumplido": return .success
        case "en_proceso": return .info
        case "sin_avance": return .warning
        case "bloqueado": return .danger
        default: return .neutral
        }
    }
}
