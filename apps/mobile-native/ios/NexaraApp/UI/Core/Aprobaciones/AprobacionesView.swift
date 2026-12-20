import SwiftUI

// MARK: - Estado de la bandeja

/// Aprobaciones: cargar la bandeja y decidir (`AprobacionesViewModel.kt`).
///
/// 1. **Una decisión a la vez.** Mientras una viaja, los botones de toda la
///    lista quedan bloqueados: con dos en vuelo, la recarga de la primera
///    reordenaría la lista bajo el dedo que iba a pulsar la segunda.
/// 2. **La fila sale cuando el servidor confirma**, no cuando se pulsa: si otro
///    director ya decidió ese paso, el servidor contesta 400 y la aprobación
///    sigue viva.
///
/// Pase lo que pase, se recarga contra el servidor.
@MainActor
final class AprobacionesModelo: ObservableObject {
    enum EstadoPantalla { case cargando, error, vacio, contenido }

    @Published private(set) var cargando = true
    @Published private(set) var refrescando = false
    /// Primera carga fallida: no hay nada que enseñar.
    @Published private(set) var error: String?
    @Published private(set) var filas: [AprobacionesRules.Pendiente] = []
    /// Refresco fallido con la bandeja vieja todavía en pantalla.
    @Published var avisoRefresco: String?
    /// La aprobación cuya decisión va en camino. Bloquea los botones de todas.
    @Published private(set) var decidiendo: Int?
    /// El servidor NO aceptó la decisión, y dice por qué.
    @Published var errorDecision: String?
    /// El servidor confirmó, y dice exactamente qué hizo.
    @Published var avisoDecision: String?
    @Published private(set) var filtro: AprobacionesRules.Filtro = .todas
    /// Evidencias en espera: lo que más le llega a dirección y a los encargados.
    @Published private(set) var evidencias = BandejaRules.Evidencias()
    /// Viáticos del equipo por aprobar; abren su pantalla.
    @Published private(set) var viaticos = 0
    /// Gastos por aprobar; abren su pantalla.
    @Published private(set) var gastos = 0
    /// Va en camino un lote. Bloquea también las decisiones sueltas.
    @Published private(set) var aprobandoLote = false

    private let repo = AprobacionesRepository.shared
    private var arrancado = false

    /// `hayDatos` es «hay filas»: una bandeja limpia cae en VACÍO y enseña la
    /// buena noticia, no una barra de filtros en ceros.
    var estadoPantalla: EstadoPantalla {
        if BandejaRules.hayAlgo(filas: filas.count, evidencias: evidencias, viaticos: viaticos, gastos: gastos) { return .contenido }
        if cargando { return .cargando }
        if let error, !error.isEmpty { return .error }
        return .vacio
    }

    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await cargar(refresco: false)
    }

    func refrescar() async { await cargar(refresco: true) }

    func reintentar() {
        let refresco = !filas.isEmpty
        Task { await cargar(refresco: refresco) }
    }

    func descartarAvisoRefresco() { avisoRefresco = nil }

    /// La aprobación viva con ese id (`nil` si ya no está: alguien la decidió).
    func fila(_ aprobacionId: Int) -> AprobacionesRules.Pendiente? {
        filas.first { $0.aprobacionId == aprobacionId }
    }

    func descartarAvisoDecision() {
        avisoDecision = nil
        errorDecision = nil
    }

    /// Volver a tocar la celda o pastilla que ya filtra la quita.
    func alternarFiltro(_ opcion: AprobacionesRules.Filtro) {
        filtro = filtro == opcion ? .todas : opcion
    }

    func aprobar(_ aprobacionId: Int) { decidir(aprobacionId, aprobar: true, motivo: nil) }

    func rechazar(_ aprobacionId: Int, motivo: String) { decidir(aprobacionId, aprobar: false, motivo: motivo) }

    private func cargar(refresco: Bool) async {
        if refresco {
            refrescando = true
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            // A varios mandos el flujo de aprobaciones les contesta 403 y aun así tienen evidencias que
            // revisar: la bandeja solo falla si no se pudo leer ninguna de las dos.
            let revisiones = try? await CoreRepository.shared.revisionesPendientes()
            var firmas: [AprobacionesRules.Pendiente]?
            var fallaFirmas: Error?
            do {
                firmas = AprobacionesRules.ordenadas(try await repo.pendientes())
            } catch let problema {
                fallaFirmas = problema
            }
            if revisiones == nil, let fallaFirmas { throw fallaFirmas }
            viaticos = await contarViaticos()
            gastos = await contarGastos()
            evidencias = BandejaRules.separar(revisiones ?? [])
            filas = firmas ?? []
            cargando = false
            refrescando = false
            error = nil
            avisoRefresco = nil
        } catch let problema {
            // El mensaje del servidor viene rescatado: un 403 dice qué permiso falta.
            let mensaje = problema.toUserMessage(fallback: "No se pudieron cargar las aprobaciones")
            cargando = false
            refrescando = false
            if !BandejaRules.hayAlgo(filas: filas.count, evidencias: evidencias, viaticos: viaticos, gastos: gastos) {
                error = mensaje
            } else {
                avisoRefresco = mensaje
            }
        }
    }

    /// Lo de otras pantallas es un extra: si falla, esa fila no sale y la bandeja sigue.
    private func contarViaticos() async -> Int {
        guard ViaticoSesion.administra, let yo = ViaticoSesion.miId,
              let lista = try? await ViaticosRepository.shared.lista() else { return 0 }
        return lista.filter { $0.usuarioId != nil && $0.usuarioId != yo && $0.estaPendiente }.count
    }

    private func contarGastos() async -> Int {
        guard GastosRepository.administraGastos(),
              let lista = try? await GastosRepository.shared.lista() else { return 0 }
        return lista.filter(GastosRules.puedeAutorizar).count
    }

    /// Aprueba lo que te toca de un jalón; lo que no pasó se queda en la lista, con su motivo por separado.
    func aprobarLote(estrellas: Int, nota: String) {
        guard !aprobandoLote, decidiendo == nil else { return }
        let items = BandejaRules.loteDe(evidencias)
        guard !items.isEmpty, BandejaRules.calificacionValida(estrellas), BandejaRules.notaValida(nota) else { return }
        aprobandoLote = true
        errorDecision = nil
        avisoDecision = nil
        Task {
            do {
                let r = try await CoreRepository.shared.aprobarRevisionesLote(
                    items: items,
                    calificacion: estrellas,
                    observaciones: nota.trimmingCharacters(in: .whitespacesAndNewlines)
                )
                avisoDecision = BandejaRules.mensajeLote(aprobadas: r.aprobadas?.count ?? 0, fallidas: r.fallidas?.count ?? 0)
            } catch let problema {
                errorDecision = problema.toUserMessage(fallback: "No se pudieron aprobar")
            }
            aprobandoLote = false
            await cargar(refresco: true)
        }
    }

    private func decidir(_ aprobacionId: Int, aprobar: Bool, motivo: String?) {
        guard decidiendo == nil else { return }
        if !aprobar && !AprobacionesRules.motivoValido(motivo) {
            errorDecision = "Escribe el motivo del rechazo."
            return
        }
        decidiendo = aprobacionId
        errorDecision = nil
        avisoDecision = nil

        Task {
            do {
                let respuesta = try await repo.decidir(aprobacionId: aprobacionId, aprobar: aprobar, motivo: motivo)
                decidiendo = nil
                // Ahora sí: el servidor confirmó, la fila puede irse.
                filas.removeAll { $0.aprobacionId == aprobacionId }
                avisoDecision = AprobacionesRules.mensajeDeDecision(aprobado: aprobar, respuesta: respuesta)
            } catch let problema {
                decidiendo = nil
                errorDecision = problema.toUserMessage(fallback: "No se pudo registrar la decisión")
            }
            // Falle o no, la bandeja vuelve a pedirse: si otro decidió mientras
            // tanto, esa fila tiene que desaparecer aunque tu decisión fallara.
            await cargar(refresco: true)
        }
    }
}

// MARK: - Lo que se revisa en otra parte (al pie, después de las aprobaciones)

/// Las evidencias que esperan revisión, en su propio grupo y DESPUÉS de las aprobaciones: el encabezado dice
/// qué son y cuántas te tocan, y cada fila abre su actividad. «Aprobar en lote» ya no vive aquí: es la
/// acción de la barra (la única acción primaria de la pantalla). Lista agrupada, sin borde, como el resto.
private struct SeccionEvidencias: View {
    let evidencias: BandejaRules.Evidencias

    var body: some View {
        let aLaVista = Array((evidencias.teTocan + evidencias.deOtros).prefix(BandejaRules.filasALaVista))
        let ahora = NxClock.now
        let faltan = evidencias.total - aLaVista.count

        NxAgrupada(titulo: "Evidencias por revisar", subtitulo: BandejaRules.resumen(evidencias)) {
            ForEach(Array(aLaVista.enumerated()), id: \.element.id) { indice, r in
                if indice > 0 { NxAgrupadaDivisor() }
                NavigationLink {
                    ActivityCoreDetailView(activityId: r.activityId, initialTab: "evidencias")
                        .nxBrandNavBar(title: "Actividad")
                } label: {
                    NxFila(
                        titulo: BandejaRules.titulo(r),
                        subtitulo: Self.sinVacio(BandejaRules.detalle(r, ahora: ahora)),
                        chevron: true
                    )
                }
                .buttonStyle(.plain)
                .accessibilityHint("Abre la actividad para revisar su evidencia")
            }
            if faltan > 0 {
                NxAgrupadaDivisor()
                Text("Y \(NxFormat.integer(faltan)) más. Las más viejas salen primero.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, NxSpacing.s)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.top, NxSpacing.sectionGap - NxSpacing.listGap)
    }

    private static func sinVacio(_ texto: String) -> String? { texto.isEmpty ? nil : texto }
}

/// Viáticos y gastos: se aprueban en su propia pantalla; aquí solo se avisa cuántos esperan. Un grupo con una
/// fila por pantalla, con los conteos que salen de los mismos datos que esas pantallas.
private struct SeccionViaticosYGastos: View {
    let viaticos: Int
    let gastos: Int

    var body: some View {
        NxAgrupada(titulo: "Viáticos y gastos", subtitulo: "Se aprueban en su propia pantalla.") {
            if viaticos > 0 {
                NavigationLink {
                    ViaticosView().nxBrandNavBar(title: CoreExtraModule.viaticos.title, modulo: CoreExtraModule.viaticos.rawValue)
                } label: {
                    NxFila(titulo: "Viáticos del equipo", subtitulo: Self.espera(viaticos), chevron: true)
                }
                .buttonStyle(.plain)
            }
            if viaticos > 0 && gastos > 0 { NxAgrupadaDivisor() }
            if gastos > 0 {
                NavigationLink {
                    GastosView().nxBrandNavBar(title: CoreExtraModule.gastos.title, modulo: CoreExtraModule.gastos.rawValue)
                } label: {
                    NxFila(titulo: "Gastos", subtitulo: Self.espera(gastos), chevron: true)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, NxSpacing.sectionGap - NxSpacing.listGap)
    }

    /// «1 espera tu aprobación» · «3 esperan tu aprobación».
    private static func espera(_ cuantos: Int) -> String {
        cuantos == 1 ? "1 espera tu aprobación" : "\(NxFormat.integer(cuantos)) esperan tu aprobación"
    }
}

// MARK: - Hoja del lote

/// Las estrellas se eligen, como al revisar una sola; la nota se puede editar. Igual que en la web. Es una
/// `NxSheet`: «Cancelar» arriba a la izquierda, «Aprobar» arriba a la derecha y, mientras esté apagado, la
/// hoja dice por qué.
private struct HojaDeLote: View {
    let cuantas: Int
    let onCancelar: () -> Void
    let onConfirmar: (Int, String) -> Void

    @State private var estrellas = 5 // 5★ ya puestas (Adam, 19-12)
    @State private var nota = BandejaRules.notaLote

    private var falta: String? { BandejaRules.faltaParaLote(estrellas: estrellas, nota: nota) }

    var body: some View {
        NxSheet(
            title: BandejaRules.tituloHojaLote(cuantas),
            actionLabel: "Aprobar",
            actionEnabled: falta == nil,
            disabledReason: falta,
            onCancel: onCancelar,
            onAction: { onConfirmar(estrellas, nota) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                NxFormGroup(
                    header: "Calificación",
                    footer: "Cada persona recibe su aviso, con la misma calificación y la misma nota."
                ) {
                    HStack(spacing: 4) {
                        ForEach(1...5, id: \.self) { n in
                            Button {
                                estrellas = n
                            } label: {
                                Image(systemName: n <= estrellas ? "star.fill" : "star")
                                    .font(.system(size: 28))
                                    .foregroundStyle(n <= estrellas ? NxColors.brandText : NxColors.muted)
                                    .nxTapTarget()
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(n) de 5 estrellas")
                        }
                    }
                    .padding(.vertical, 4)
                    .frame(maxWidth: .infinity)
                }
                NxFormGroup(header: "Nota") {
                    TextField("Nota", text: $nota, axis: .vertical)
                        .font(NxType.bodyLarge)
                        .foregroundStyle(NxColors.fg)
                        .tint(NxColors.brand)
                        .lineLimit(2...5)
                        .padding(.horizontal, NxSpacing.screenH)
                        .padding(.vertical, 14)
                        .frame(maxWidth: .infinity, minHeight: 52, alignment: .topLeading)
                }
            }
        }
    }
}

// MARK: - Pantalla

/// Aprobaciones (`/erp/approvals`) en el teléfono (`AprobacionesScreen.kt`).
///
/// Una sola cosa antes de la lista: los chips que filtran (Todas · Atrasadas · Tu aprobación es la última, con
/// su recuento y nada más). Después, el encabezado «Esperan tu aprobación» con UNA línea de suma en MXN y
/// la lista AGRUPADA (sin borde, como Cotizaciones). Cada fila dice QUÉ es, de QUIÉN, CUÁNTO y su único chip de
/// estado, y toda ella abre el DETALLE (`AprobacionDetalleView`): Aprobar y Rechazar viven ahí, donde se ve toda la
/// cadena de aprobaciones. «Aprobar en lote» (evidencias) es la acción de la barra.
///
/// Evidencias, viáticos y gastos que esperan aprobación se avisan al pie, después de las aprobaciones.
///
/// Va dentro del `NavigationStack` del hub «Más»: aquí no se crea otro.
struct AprobacionesView: View {
    @StateObject private var modelo = AprobacionesModelo()

    @State private var pidiendoLote = false
    @State private var abierta: AprobacionDestino?
    /// Capataz 13-12: aprobar desde la fila, con una sola confirmación que dice cuánto y qué (antes: abrir, aprobar, confirmar).
    @State private var porAprobar: AprobacionesRules.Pendiente?
    /// Búsqueda del sistema (Ronda 3, 19-12-2026): bajo el título grande, escondida hasta jalar la lista.
    @State private var consulta = ""

    @MainActor private var hayLote: Bool { !BandejaRules.loteDe(modelo.evidencias).isEmpty }

    var body: some View {
        let estado = modelo.estadoPantalla

        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // Avisos sobre lo que ya se ve: no son estados de pantalla.
                if let aviso = modelo.avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.descartarAvisoRefresco() })
                }
                if let texto = modelo.errorDecision ?? modelo.avisoDecision {
                    CintaDeDecision(
                        texto: texto,
                        fallo: modelo.errorDecision != nil,
                        onCerrar: { modelo.descartarAvisoDecision() }
                    )
                }

                switch estado {
                case .cargando:
                    NxEsqueletoAgrupada(filas: 4)
                case .error:
                    NxErrorBlock(message: modelo.error, onRetry: { modelo.reintentar() })
                case .vacio:
                    // El vacío aquí es una buena noticia y se dice como tal; sin botón: se actualiza jalando.
                    NxEmptyState(
                        title: "Nada por aprobar",
                        subtitle: "Cuando alguien necesite tu aprobación, aparece aquí y te llega un aviso.",
                        systemImage: CoreExtraModule.aprobaciones.systemImage
                    )
                case .contenido:
                    contenido(modelo.filas)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await modelo.refrescar() }
        .nxScreenBackground()
        .nxBuscar($consulta, prompt: "Buscar por solicitud, persona o folio", aplica: !modelo.filas.isEmpty)
        .task { await modelo.arrancar() }
        // La acción de la barra: aprobar de un jalón las evidencias que te tocan.
        .toolbar {
            if hayLote {
                ToolbarItem(placement: .topBarTrailing) {
                    if modelo.aprobandoLote {
                        ProgressView().controlSize(.small)
                    } else {
                        Button(BandejaRules.textoBotonLote) { pidiendoLote = true }
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(modelo.decidiendo == nil ? NxColors.brandText : NxColors.muted)
                            .disabled(modelo.decidiendo != nil)
                    }
                }
            }
        }
        .sheet(isPresented: $pidiendoLote) {
            HojaDeLote(
                cuantas: BandejaRules.loteDe(modelo.evidencias).count,
                onCancelar: { pidiendoLote = false },
                onConfirmar: { estrellas, nota in
                    pidiendoLote = false
                    modelo.aprobarLote(estrellas: estrellas, nota: nota)
                }
            )
        }
        .confirmationDialog(
            porAprobar.map { $0.traeImporte ? "¿Aprobar \($0.importe)?" : "¿Aprobar?" } ?? "",
            isPresented: Binding(get: { porAprobar != nil }, set: { if !$0 { porAprobar = nil } }),
            titleVisibility: .visible,
            presenting: porAprobar
        ) { fila in
            Button("Aprobar") {
                NxHaptics.exito()
                modelo.aprobar(fila.aprobacionId)
                porAprobar = nil
            }
            Button("Cancelar", role: .cancel) { porAprobar = nil }
        } message: { fila in
            Text(fila.tituloCompleto)
        }
        .navigationDestination(item: $abierta) { destino in
            AprobacionDetalleView(modelo: modelo, aprobacionId: destino.id)
                .nxBrandNavBar(title: "Aprobación")
        }
    }

    @ViewBuilder
    private func contenido(_ todas: [AprobacionesRules.Pendiente]) -> some View {
        if !todas.isEmpty {
            bandejaDeFirmas(todas)
        }
        // Con un filtro puesto solo se habla de aprobaciones; lo demás vuelve con «Todas».
        if todas.isEmpty || modelo.filtro == .todas {
            if modelo.evidencias.total > 0 {
                SeccionEvidencias(evidencias: modelo.evidencias)
            }
            if modelo.viaticos > 0 || modelo.gastos > 0 {
                SeccionViaticosYGastos(viaticos: modelo.viaticos, gastos: modelo.gastos)
            }
        }
    }

    @ViewBuilder
    private func bandejaDeFirmas(_ todas: [AprobacionesRules.Pendiente]) -> some View {
        let filtro = modelo.filtro
        let texto = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        let visibles = AprobacionesRules.aplicar(todas, filtro).filter { Self.coincide($0, texto) }
        let conteos = AprobacionesRules.conteos(todas)

        // Chips que SOLO filtran (el recuento va sin paréntesis y sin repetirse en otro lado).
        NxFilterBar {
            ForEach(AprobacionesRules.Filtro.allCases) { opcion in
                NxFilterPill(
                    label: opcion.etiqueta,
                    count: conteos[opcion],
                    selected: opcion == filtro,
                    onClick: { modelo.alternarFiltro(opcion) }
                )
            }
        }
        .nxSangradoHorizontal()

        if visibles.isEmpty && !texto.isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ninguna aprobación coincide con «\(texto)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else if visibles.isEmpty {
            vacioDelFiltro(filtro)
        } else {
            // Lista agrupada, sin borde: una fila por aprobación y toda la fila abre su detalle.
            NxAgrupada(
                titulo: filtro == .todas ? "Esperan tu aprobación" : filtro.etiqueta,
                subtitulo: AprobacionesRules.resumenImporte(visibles)
            ) {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, fila in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaDeAprobacion(
                        fila: fila,
                        decidiendo: modelo.decidiendo == fila.aprobacionId,
                        bloqueada: modelo.decidiendo != nil || modelo.aprobandoLote,
                        onAbrir: {
                            NxHaptics.tick()
                            abierta = AprobacionDestino(id: fila.aprobacionId)
                        },
                        onAprobar: { porAprobar = fila }
                    )
                }
            }
        }
    }

    /// ¿La fila contiene lo escrito en la búsqueda? Sin texto, todas. Mira lo que la fila dice: título, folio, concepto y quién la pide.
    private static func coincide(_ fila: AprobacionesRules.Pendiente, _ texto: String) -> Bool {
        guard !texto.isEmpty else { return true }
        let pajar = [fila.tituloCompleto, fila.concepto, fila.solicitaYFolio]
            .compactMap { $0 }
            .joined(separator: " ")
        return pajar.localizedCaseInsensitiveContains(texto)
    }

    @ViewBuilder
    private func vacioDelFiltro(_ filtro: AprobacionesRules.Filtro) -> some View {
        switch filtro {
        case .atrasadas:
            NxEmptyState(
                title: "Ninguna atrasada",
                subtitle: "Ninguna lleva más de dos días sin resolver. Vas al día.",
                systemImage: CoreExtraModule.aprobaciones.systemImage,
                actionLabel: "Ver todas",
                onAction: { modelo.alternarFiltro(.todas) }
            )
        case .cierran:
            NxEmptyState(
                title: "Tu aprobación no es la última",
                subtitle: "En todas, después de ti aprueba otra persona.",
                systemImage: CoreExtraModule.aprobaciones.systemImage,
                actionLabel: "Ver todas",
                onAction: { modelo.alternarFiltro(.todas) }
            )
        case .todas:
            NxEmptyState(
                title: "Nada en este filtro",
                subtitle: "Prueba con otro filtro.",
                systemImage: CoreExtraModule.aprobaciones.systemImage
            )
        }
    }
}

/// `Int` no es `Hashable` con nombre propio para `navigationDestination(item:)`: la aprobación que se abre.
struct AprobacionDestino: Hashable, Identifiable {
    let id: Int
}

// MARK: - Una pendiente

/// Una solicitud esperando tu aprobación, como una fila de la lista agrupada (la misma forma que Cotizaciones): a la
/// izquierda QUÉ es (título 17 seminegrita), de qué se trata y DE QUIÉN con el folio al final, y a quién cubres si es el
/// caso; a la derecha CUÁNTO (tabular, es el protagonista) con su ÚNICO chip de estado debajo («Atrasada · 3 días»).
/// Toda la fila abre la aprobación (Rechazar pide motivo y vive en el DETALLE); la palomita de la derecha aprueba ahí
/// mismo con una confirmación (capataz 13-12). Con letra muy grande la fila pasa a una sola columna.
private struct FilaDeAprobacion: View {
    let fila: AprobacionesRules.Pendiente
    var decidiendo = false
    var bloqueada = false
    let onAbrir: () -> Void
    var onAprobar: (() -> Void)? = nil

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            botonFila
            if let onAprobar, !tamano.isAccessibilitySize {
                Button(action: onAprobar) {
                    Group {
                        if decidiendo {
                            ProgressView().tint(Color.white)
                        } else {
                            Image(systemName: "checkmark").font(.system(size: 16, weight: .bold))
                        }
                    }
                    .foregroundStyle(Color.white)
                    .frame(width: 36, height: 36)
                    .background(bloqueada && !decidiendo ? NxColors.border : NxColors.brandDeep, in: Circle())
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .disabled(bloqueada)
                .padding(.trailing, NxSpacing.screenH - 6)
                .accessibilityLabel("Aprobar \(fila.tituloCompleto)")
                .accessibilityIdentifier("aprobacion-aprobar-\(fila.aprobacionId)")
            }
        }
    }

    private var botonFila: some View {
        Button(action: onAbrir) {
            contenido
                .padding(.leading, NxSpacing.screenH)
                .padding(.trailing, onAprobar != nil && !tamano.isAccessibilitySize ? 8 : NxSpacing.screenH)
                .padding(.vertical, NxSpacing.s + 2)
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(etiquetaAccesible)
        .accessibilityHint("Abre la aprobación para revisarla")
        .accessibilityIdentifier("aprobacion-fila-\(fila.aprobacionId)")
    }

    @ViewBuilder
    private var contenido: some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                textos
                monto
                chip
            }
        } else {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                textos
                    .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 6) {
                    monto
                    chip
                }
            }
        }
    }

    private var textos: some View {
        VStack(alignment: .leading, spacing: 2) {
            // Ronda 3 (19-12-2026): cada renglón en UNA línea (antes hasta 2 cada uno, filas de 5-6 líneas): título, concepto y
            // quién la pide con su folio. El texto completo va en el detalle y en la etiqueta de VoiceOver.
            Text(fila.titulo)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .multilineTextAlignment(.leading)
            if let concepto = fila.concepto {
                Text(concepto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .multilineTextAlignment(.leading)
            }
            if !fila.solicitaYFolio.isEmpty {
                Text(fila.solicitaYFolio)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .multilineTextAlignment(.leading)
            }
            // Delegación: a quién cubres y hasta cuándo, discreto (tono informativo, nunca de alarma). Rara vez sale; cuando
            // sale es la cuarta (y última) línea de la fila.
            if let cubresA = fila.cubresA {
                Text(cubresA)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .multilineTextAlignment(.leading)
            }
        }
    }

    /// El protagonista: el importe, tabular y a la derecha. Sin importe, lo dice con palabras y en chico.
    @ViewBuilder
    private var monto: some View {
        if fila.traeImporte {
            // Los centavos más chicos (`NxDinero`): en una lista el «.00» no compite con los pesos.
            NxDinero.texto(
                fila.importe,
                fuente: Font.system(.title3, weight: .bold),
                centavos: Font.system(.footnote, weight: .bold)
            )
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        } else {
            Text(AprobacionesRules.sinImporte)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
        }
    }

    /// La única señal de estado de la fila (rojo solo si es alarma).
    private var chip: some View {
        let estado = fila.chipEspera
        return NxStatusChip(text: estado.texto, tone: estado.tono)
            .fixedSize()
    }

    private var etiquetaAccesible: String {
        let partes: [String?] = [
            fila.tituloCompleto,
            fila.concepto,
            fila.solicita == "Sin solicitante" ? nil : "Lo pide \(fila.solicita)",
            fila.cubresA,
            fila.traeImporte ? fila.importe : AprobacionesRules.sinImporte,
            fila.chipEspera.texto,
        ]
        return partes.compactMap { $0 }.joined(separator: ", ")
    }
}

// MARK: - Cinta del resultado

/// Qué pasó con lo último que se decidió («Aprobada en nombre de Luis» si decidió un delegado). Cuando el
/// servidor dice que no (403 «No puedes aprobar lo que tú mismo solicitaste.», 400 «Esta aprobación ya fue
/// decidida»…), su texto se enseña tal cual: es la única pista de por qué no pasó nada al pulsar.
struct CintaDeDecision: View {
    let texto: String
    let fallo: Bool
    let onCerrar: () -> Void

    var body: some View {
        let tinta = fallo ? NxColors.dangerText : NxColors.successText
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(fallo ? "La decisión no se registró" : "Listo")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(tinta)
                Text(texto)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: onCerrar) {
                Text("Cerrar")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 12)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
        }
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .padding(.vertical, 10)
        .background(
            fallo ? NxColors.dangerSoft : NxColors.successSoft,
            in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        )
        .accessibilityElement(children: .contain)
    }
}
