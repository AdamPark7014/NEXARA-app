import SwiftUI

/// «¿Qué sigue?» y Mis pendientes (Velocidad Core, Ola 6): en Mi día, cuando no traes nada corriendo.
/// «Empezar» crea la actividad a tu nombre y arranca el reloj, sin escribir nada.
@MainActor
struct QueSigueSection: View {
    let onOpenActivity: (Int) -> Void
    let onOpenActividades: () -> Void
    /// Capataz 13-12: si arriba ya está «Lo que sigue hoy», las sugerencias repetían la idea. Con agenda solo
    /// quedan tus pendientes; sin agenda, las sugerencias ocupan ese lugar.
    var hayAgenda: Bool = false
    /// La actividad de la tarjeta grande: aquí no se repite.
    var actualId: Int? = nil
    /// Los módulos que abre: con ellos, lo que debe (vehículo por recoger, viático por comprobar) lleva su botón.
    var modulos: [CoreExtraModule] = []
    var onAbrirModulo: (CoreExtraModule) -> Void = { _ in }
    /// Inicio de iPad: solo lo que ya es de la persona, sin ideas ni la lista de pendientes.
    var soloLoSuyo: Bool = false
    /// Lo suyo ya salió arriba: aquí solo quedan las ideas y la lista de pendientes.
    var sinLoSuyo: Bool = false
    /// Si pintó algo que ya debe: quien la llama no dice encima que está al día.
    var onHay: ((Bool) -> Void)? = nil
    /// Lo que pidió y sigue sin autorizar. Sin esto, su renglón va aquí, bajo «Te toca»; con esto lo recibe quien la llama y lo coloca.
    var onEspera: ((EnEsperaQueSigue?) -> Void)? = nil

    @State private var leidos: QueSigueRespuesta?
    /// Lo que Inicio pidió antes de pintarse y de quién es: la tarjeta sale con lo demás y no empuja al llegar.
    private static var previa: (quien: String, datos: QueSigueRespuesta)?
    static func precargar() async {
        guard let quien = SessionStore.shared.currentUser?.id, let q = try? await QueSigueRepository.shared.queSigue() else { return }
        previa = (quien, q)
    }
    private var datos: QueSigueRespuesta? {
        if let leidos { return leidos }
        guard let previa = Self.previa, previa.quien == SessionStore.shared.currentUser?.id else { return nil }
        return previa.datos
    }
    @State private var pendientes: [PendientePersonal] = []
    @State private var texto = ""
    @State private var ocupado = false
    @State private var error: String?
    /// El campo para anotar solo aparece al pedirlo: antes era un campo vacío fijo en Inicio.
    @State private var anotando = false

    var body: some View {
        // Un `Group` vacío no aparece y su `.task` no corre: nunca llegaban los datos.
        VStack(alignment: .leading, spacing: 12) {
            if let datos {
                let sugerencias: [SugerenciaQueSigue] = datos.aplica ? visibles(datos.sugerencias) : []
                let esperaAqui: EnEsperaQueSigue? = onEspera == nil ? enEspera : nil
                if !sugerencias.isEmpty || esperaAqui != nil {
                    VStack(alignment: .leading, spacing: 12) {
                        if !sugerencias.isEmpty { tarjetaSugerencias(datos, sugerencias) }
                        if let esperaAqui { EnEsperaFila(espera: esperaAqui, modulos: modulos, onAbrirModulo: onAbrirModulo) }
                    }
                    .padding(.top, soloLoSuyo && onHay == nil ? 16 : 0)
                }
                if datos.aplica, !soloLoSuyo { tarjetaPendientes }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await recargar() }
        // Al aprobar algo arriba, lo que ya debe se vuelve a leer y no anuncia lo que ya resolvió.
        .refreshOnModels(TeTocaDecidirModelo.modelos, throttleSeconds: 1.5) { await recargar() }
        .onChange(of: haySugerencias, initial: true) { _, hay in onHay?(hay) }
        .onChange(of: enEspera, initial: true) { _, espera in onEspera?(espera) }
    }

    /// Lo que pidió y nadie ha decidido: solo junto a lo suyo, y aunque no lleve actividades propias.
    private var enEspera: EnEsperaQueSigue? {
        guard soloLoSuyo, let espera = datos?.enEspera, !espera.filas.isEmpty else { return nil }
        return espera
    }

    /// El error sale una vez: en la tarjeta de arriba si la hay, o en los pendientes.
    private var haySugerencias: Bool { !visibles(datos?.sugerencias ?? []).isEmpty }

    /// Con agenda arriba solo queda lo que ya debe: las ideas para llenar el rato estorban.
    private func visibles(_ todas: [SugerenciaQueSigue]) -> [SugerenciaQueSigue] {
        if soloLoSuyo {
            return todas.filter { s in
                QueSigueRules.esTrabajoSuyo(s) && (actualId == nil || QueSigueRules.actividadDe(s.href) != actualId) && (!hayAgenda || QueSigueRules.esSuya(s))
            }
        }
        return todas.filter { !QueSigueRules.saleArriba($0) && !(sinLoSuyo && QueSigueRules.esTrabajoSuyo($0)) }.filter { (actualId == nil || QueSigueRules.actividadDe($0.href) != actualId) && (!hayAgenda || QueSigueRules.esSuya($0)) }
    }

    private func recargar() async {
        // Sin red o con una API vieja, esta parte no estorba: el resto de Mi día sigue.
        guard let q = try? await QueSigueRepository.shared.queSigue() else { return }
        leidos = q
        if let p = try? await QueSigueRepository.shared.pendientes() { pendientes = p }
    }

    private func correr(porDefecto: String, _ accion: @escaping () async throws -> Void) {
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                try await accion()
            } catch {
                self.error = error.toUserMessage(fallback: porDefecto)
            }
            await recargar()
            ocupado = false
        }
    }

    private func arrancar(_ accion: @escaping () async throws -> ActividadArrancada) {
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                let r = try await accion()
                ocupado = false
                onOpenActivity(r.activityId)
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo empezar")
                await recargar()
                ocupado = false
            }
        }
    }

    private func tarjetaSugerencias(_ d: QueSigueRespuesta, _ sugerencias: [SugerenciaQueSigue]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(hayAgenda || soloLoSuyo ? "Te toca" : "¿Qué sigue?")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            if let error {
                Text(error).nxSeVe(error)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.dangerText)
            }
            ForEach(sugerencias) { s in
                filaSugerencia(s)
            }
            if !hayAgenda, !soloLoSuyo, let resumen = d.resumen {
                Text(resumen)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .nxCardSurface()
    }

    private func filaSugerencia(_ s: SugerenciaQueSigue) -> some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(s.titulo)
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let detalle = s.detalle {
                    Text(detalle)
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            botonSugerencia(s)
        }
    }

    @ViewBuilder
    private func botonSugerencia(_ s: SugerenciaQueSigue) -> some View {
        switch QueSigueRules.boton(de: s, modulos: modulos) {
        case .empezar:
            NxBotonDeFila(titulo: "Empezar", habilitado: !ocupado) { arrancar { try await QueSigueRepository.shared.empezar(clave: s.clave) } }
        case .abrirActividad:
            NxBotonDeFila(titulo: "Abrir", habilitado: !ocupado) {
                if let id = QueSigueRules.actividadDe(s.href) { onOpenActivity(id) }
            }
        case .abrirActividades:
            NxBotonDeFila(titulo: "Abrir", habilitado: !ocupado) { onOpenActividades() }
        case .abrirModulo:
            NxBotonDeFila(titulo: "Abrir", habilitado: !ocupado) {
                if let m = QueSigueRules.modulo(de: s.href, modulos: modulos) { onAbrirModulo(m) }
            }
        case .ninguno:
            EmptyView()
        }
    }

    private var tarjetaPendientes: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Mis pendientes")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                Spacer()
                if !anotando {
                    Button {
                        NxHaptics.tick()
                        anotando = true
                    } label: {
                        Label("Anotar", systemImage: "plus")
                            .font(NxFont.fijo(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                            .frame(minHeight: NxMetrics.minTap)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("pendientes-anotar")
                }
            }
            if !haySugerencias, let error {
                Text(error)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.dangerText)
            }
            if anotando {
            // Campo de 50 (como los botones) con el contorno del sistema, y «Agregar» como botón de contorno legible:
            // apagado se lee gris con su borde, no gris sobre gris.
            HStack(spacing: 8) {
                TextField("Anota un pendiente…", text: $texto)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(.horizontal, 12)
                    .frame(minHeight: NxMetrics.primaryButtonHeight)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                    )
                    .accessibilityLabel("Anota un pendiente")
                NxSecondaryButton(
                    "Agregar",
                    enabled: !(ocupado || !QueSigueRules.pendienteValido(texto))
                ) { agregar() }
            }
            }
            ForEach(pendientes) { p in
                filaPendiente(p)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 6)
        .nxCardSurface()
    }

    private func agregar() {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        correr(porDefecto: "No se pudo guardar tu pendiente") {
            try await QueSigueRepository.shared.agregar(texto: limpio)
            await MainActor.run { texto = ""; anotando = false }
        }
    }

    private func filaPendiente(_ p: PendientePersonal) -> some View {
        HStack(spacing: 8) {
            Button {
                correr(porDefecto: "No se pudo palomear") { try await QueSigueRepository.shared.palomear(id: p.id) }
            } label: {
                Image(systemName: "square")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.fg2)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .disabled(ocupado)
            .accessibilityLabel("Palomear \(p.texto)")
            Text(p.texto)
                .font(NxFont.fijo(size: 15))
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
            NxBotonDeFila(titulo: "Empezar", habilitado: !ocupado) { arrancar { try await QueSigueRepository.shared.empezarPendiente(id: p.id) } }
            Button {
                correr(porDefecto: "No se pudo borrar") { try await QueSigueRepository.shared.borrar(id: p.id) }
            } label: {
                Image(systemName: "trash")
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(NxColors.muted)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Borrar \(p.texto)")
            .disabled(ocupado)
        }
    }
}
