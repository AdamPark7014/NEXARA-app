import SwiftUI

/// «Grabar reunión» (Adam, 20-12-2026): el flujo de la web, completo y para el teléfono.
///
/// 1. `.nueva`: «¿Quién está en la reunión?» (al menos una persona). Se pide el micrófono ANTES de crear la reunión: si lo
///    niegan no queda una reunión vacía. Después se crea la reunión de hoy (tipo que toca, hora de ahora) con ellas.
/// 2. `.existente`: se graba una reunión ya convocada (retoma una grabación abierta si la hay).
/// 3. Grabando: reloj, onda del micrófono, pausa, «Terminar y generar minuta». El audio sube cada ~20 s; sin señal se guarda
///    en el teléfono y sube solo (`MotorGrabacionReunion`).
/// 4. Al terminar se arma la minuta con IA y se abre ahí mismo.
///
/// Se presenta a pantalla completa (sin deslizar para cerrar: una grabación no se pierde por un dedo de más).
struct GrabarReunionView: View {
    enum Origen {
        case nueva
        case existente(Int)
    }

    let origen: Origen
    /// `true` si cambió algo (se creó la reunión o ya hay minuta): la pantalla de atrás se recarga.
    let onCerrar: (Bool) -> Void

    @State private var reunionId: Int?
    @State private var presentes: Set<Int> = []
    @State private var creando = false
    @State private var fallo: String?
    @State private var sinPermiso = false
    @State private var creada = false
    @StateObject private var personas = ReunionPersonasFuente()
    @ObservedObject private var red = NetworkMonitor.shared
    @Environment(\.scenePhase) private var scenePhase

    init(origen: Origen, onCerrar: @escaping (Bool) -> Void) {
        self.origen = origen
        self.onCerrar = onCerrar
        if case .existente(let id) = origen { _reunionId = State(initialValue: id) }
    }

    var body: some View {
        NavigationStack {
            Group {
                if let id = reunionId {
                    GrabacionEnCursoView(reunionId: id) { conCambio in
                        onCerrar(conCambio || creada)
                    }
                } else if sinPermiso {
                    PermisoMicrofonoVista(
                        onAjustes: { GrabadoraReunion.abrirAjustes() },
                        onReintentar: { sinPermiso = false; Task { await empezar() } }
                    )
                    .navigationTitle("Grabar reunión")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { cerrarSinGrabar }
                } else {
                    pasoPresentes
                        .navigationTitle("Grabar reunión")
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { cerrarSinGrabar }
                }
            }
            .background(NxColors.surface.ignoresSafeArea())
        }
        .interactiveDismissDisabled(true)
        .task { await personas.cargar() }
        .onChange(of: scenePhase) { _, fase in
            // Volvió de Ajustes: si ya dio el permiso, sigue.
            if fase == .active, sinPermiso, GrabadoraReunion.permiso() == .concedido {
                sinPermiso = false
                Task { await empezar() }
            }
        }
    }

    private var cerrarSinGrabar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("Cerrar") { onCerrar(creada) }
                .disabled(creando)
        }
    }

    // MARK: ¿Quién está en la reunión?

    private var pasoPresentes: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("¿Quién está en la reunión?")
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                    Text("Elige a las personas que están contigo. Solo ellas y sus jefes verán la reunión y su minuta.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ReunionSelectorPersonas(
                    fuente: personas,
                    elegidos: $presentes,
                    miId: SessionStore.shared.currentUser.flatMap { Int($0.id) },
                    onReintentar: { Task { await personas.cargar() } }
                )
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
            .padding(NxSpacing.screenH)
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 8) {
                if !red.isOnline && !DemoMode.isActive {
                    Text("Sin señal: para empezar necesitas conexión. Ya grabando, el audio se guarda y sube solo.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                } else if presentes.isEmpty {
                    Text("Elige al menos a una persona.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                NxPrimaryButton(
                    "Empezar a grabar",
                    systemImage: "mic.fill",
                    loading: creando,
                    enabled: !presentes.isEmpty && !creando && (red.isOnline || DemoMode.isActive)
                ) { Task { await empezar() } }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .background(NxColors.surface)
        }
    }

    /// Permiso del micrófono primero; luego se crea la reunión de hoy con los presentes y se abre la grabación.
    private func empezar() async {
        guard !creando, !presentes.isEmpty, reunionId == nil else { return }
        creando = true
        fallo = nil
        defer { creando = false }
        if !DemoMode.isActive {
            switch GrabadoraReunion.permiso() {
            case .negado:
                sinPermiso = true
                return
            case .noPreguntado:
                if await GrabadoraReunion.pedirPermiso() == false {
                    sinPermiso = true
                    return
                }
            case .concedido:
                break
            }
        }
        var b = ReunionesAccionesRules.borradorNuevo()
        b.hora = ReunionesAccionesRules.hora(de: NxClock.now)
        b.convocados = presentes
        do {
            let id = try await ReunionesRepository.shared.crear(ReunionesAccionesRules.cuerpoNueva(b))
            creada = true
            NxHaptics.exito()
            reunionId = id
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo crear la reunión.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Permiso del micrófono

/// El micrófono está apagado para la app: dice por qué se necesita y lleva a Ajustes.
struct PermisoMicrofonoVista: View {
    let onAjustes: () -> Void
    let onReintentar: () -> Void

    var body: some View {
        VStack(spacing: NxSpacing.m) {
            Spacer(minLength: 0)
            ZStack {
                Circle().fill(NxColors.warningSoft)
                Image(systemName: "mic.slash.fill")
                    .font(.system(size: 30))
                    .foregroundStyle(NxColors.warningText)
            }
            .frame(width: 72, height: 72)
            .accessibilityHidden(true)
            Text("El micrófono está apagado")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text("Para grabar la reunión NEXARA necesita el micrófono. Actívalo en Ajustes › NEXARA › Micrófono y vuelve aquí.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxPrimaryButton("Abrir Ajustes", systemImage: "gearshape.fill", action: onAjustes)
            NxSecondaryButton("Ya lo activé", fullWidth: true, action: onReintentar)
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity)
    }
}

// MARK: - Grabando

/// La grabación de una reunión ya creada: lo que se ve mientras graba y después de terminar.
struct GrabacionEnCursoView: View {
    let reunionId: Int
    /// `true` si ya hay minuta.
    let onCerrar: (Bool) -> Void

    @StateObject private var motor: MotorGrabacionReunion
    @ObservedObject private var red = NetworkMonitor.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var barras: [Double] = Array(repeating: 0.06, count: 36)
    @State private var preguntaSalir = false
    @State private var preguntaTerminar = false

    init(reunionId: Int, onCerrar: @escaping (Bool) -> Void) {
        self.reunionId = reunionId
        self.onCerrar = onCerrar
        _motor = StateObject(wrappedValue: MotorGrabacionReunion(reunionId: reunionId))
    }

    var body: some View {
        Group {
            switch motor.fase {
            case .preparando:
                centrado { ProgressView("Preparando la grabación…").tint(NxColors.brand) }
            case .sinPermiso:
                PermisoMicrofonoVista(
                    onAjustes: { GrabadoraReunion.abrirAjustes() },
                    onReintentar: { Task { await motor.reintentarPermiso() } }
                )
            case .noDisponible(let motivo):
                mensaje(icono: "mic.slash", titulo: "No se puede grabar ahora", texto: motivo, boton: "Cerrar") { cerrar() }
            case .grabando, .pausada, .interrumpida:
                grabando
            case .subiendo:
                subiendo
            case .sinConcluir:
                mensaje(
                    icono: "icloud.and.arrow.up",
                    titulo: "Quedó audio por subir",
                    texto: "Faltan \(motor.enCola) partes por subir y no hay señal. Se quedan guardadas en el teléfono; cuando vuelva la señal toca «Reintentar» o abre otra vez «Grabar reunión» y se suben solas.",
                    boton: "Reintentar"
                ) { Task { await motor.terminar() } }
            case .concluyendo:
                concluyendo
            case .lista:
                MinutaReunionView(reunionId: reunionId, estadoInicial: motor.estado, embebida: true, onListo: { cerrar() })
            case .fallo(let texto):
                mensaje(
                    icono: "exclamationmark.triangle",
                    titulo: "No se pudo terminar",
                    texto: texto,
                    boton: motor.concluyo ? "Reintentar" : "Cerrar"
                ) { alFallar() }
            }
        }
        .background(NxColors.surface.ignoresSafeArea())
        .navigationTitle(titulo)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(motor.fase == .lista ? "Listo" : "Cerrar") { pedirCerrar() }
                    .accessibilityIdentifier("grabacion-cerrar")
            }
        }
        .task { await motor.preparar() }
        .onChange(of: motor.nivel) { _, nuevo in
            barras.append(nuevo)
            if barras.count > 36 { barras.removeFirst(barras.count - 36) }
        }
        .onChange(of: scenePhase) { _, fase in
            if fase == .active, motor.fase == .sinPermiso, GrabadoraReunion.permiso() == .concedido {
                Task { await motor.reintentarPermiso() }
            }
        }
        .confirmationDialog("¿Salir de la grabación?", isPresented: $preguntaSalir, titleVisibility: .visible) {
            Button("Terminar y generar minuta") { Task { await motor.terminar() } }
            Button("Salir sin minuta", role: .destructive) { cerrar() }
            Button("Seguir grabando", role: .cancel) {}
        } message: {
            Text("Lo ya subido queda guardado en la reunión; puedes retomarla después.")
        }
        .confirmationDialog("¿Terminar la reunión?", isPresented: $preguntaTerminar, titleVisibility: .visible) {
            Button("Terminar y generar minuta") { Task { await motor.terminar() } }
            Button("Seguir grabando", role: .cancel) {}
        } message: {
            Text("La IA arma la minuta con lo grabado.")
        }
    }

    private var titulo: String {
        switch motor.fase {
        case .lista: return "Minuta"
        case .concluyendo: return "Armando la minuta"
        default: return "Grabando reunión"
        }
    }

    private func pedirCerrar() {
        if motor.grabandoOPausada { preguntaSalir = true } else { cerrar() }
    }

    /// «Reintentar» si ya se pidió terminar (no hay nada más que grabar); si no, «Cerrar».
    private func alFallar() {
        if motor.concluyo {
            Task { await motor.terminar() }
        } else {
            cerrar()
        }
    }

    private func cerrar() {
        let conMinuta = motor.fase == .lista
        motor.salir()
        onCerrar(conMinuta)
    }

    // MARK: Pantallas

    private func centrado<C: View>(@ViewBuilder _ contenido: () -> C) -> some View {
        VStack { Spacer(minLength: 0); contenido(); Spacer(minLength: 0) }
            .frame(maxWidth: .infinity)
    }

    private func mensaje(icono: String, titulo: String, texto: String, boton: String, accion: @escaping () -> Void) -> some View {
        VStack(spacing: NxSpacing.m) {
            Spacer(minLength: 0)
            Image(systemName: icono)
                .font(.system(size: 34))
                .foregroundStyle(NxColors.warningText)
                .accessibilityHidden(true)
            Text(titulo)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxPrimaryButton(boton, action: accion)
            if boton != "Cerrar" {
                NxSecondaryButton("Cerrar", fullWidth: true) { cerrar() }
            }
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity)
    }

    private var concluyendo: some View {
        VStack(spacing: NxSpacing.m) {
            Spacer(minLength: 0)
            ProgressView().controlSize(.large).tint(NxColors.brand)
            Text(GrabacionReglas.textoDeAvance(motor.avance))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text("Puede tardar un par de minutos. Puedes cerrar esta pantalla: la minuta se sigue armando y la verás en la reunión.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Cerrar", fullWidth: true) { cerrar() }
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
    }

    private var subiendo: some View {
        VStack(spacing: NxSpacing.m) {
            Spacer(minLength: 0)
            ProgressView().controlSize(.large).tint(NxColors.brand)
            Text(motor.enCola > 0 ? "Subiendo el audio… (\(motor.enCola) por subir)" : "Terminando la grabación…")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            if motor.sinRed || !red.isOnline {
                Text("Sin conexión. El audio está guardado en el teléfono y sube en cuanto vuelva la señal.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.warningText)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                NxSecondaryButton("Reintentar ahora", systemImage: "arrow.clockwise", fullWidth: true) { motor.reintentarSubida() }
                NxTextButton("Dejar para después") { motor.dejarParaDespues() }
            }
            if let aviso = motor.avisoParte { ReunionAvisoDeError(texto: aviso) }
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity)
    }

    private var grabando: some View {
        let enPausa = motor.fase == .pausada
        let interrumpida = motor.fase == .interrumpida
        return ScrollView {
            VStack(spacing: NxSpacing.m) {
                NxStatusChip(
                    text: interrumpida ? "Interrumpida" : (enPausa ? "En pausa" : "Grabando"),
                    tone: interrumpida ? .warning : (enPausa ? .neutral : .danger),
                    systemImage: interrumpida ? "phone.down.fill" : (enPausa ? "pause.fill" : "record.circle.fill")
                )
                Text(GrabacionReglas.reloj(ms: motor.transcurridoMs))
                    .font(.system(size: 56, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .accessibilityLabel("Tiempo grabado \(GrabacionReglas.reloj(ms: motor.transcurridoMs))")
                onda(activa: !enPausa && !interrumpida)

                if interrumpida {
                    Text(motor.avisoParte ?? "Algo usó el micrófono (una llamada, por ejemplo). Lo grabado hasta ahí está a salvo. Toca «Seguir grabando» cuando puedas.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.warningText)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
                avisosDeSubida
                if GrabacionReglas.porLlegarAlTope(ms: motor.transcurridoMs) {
                    Text("Quedan \(GrabacionReglas.minutosQueFaltan(ms: motor.transcurridoMs)) min: la grabación se cierra sola a las 3 horas.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                }
                controles(enPausa: enPausa, interrumpida: interrumpida)
                enVivo
                Text("Deja el teléfono cerca de quienes hablan y la app abierta. Si te llaman, la grabación se pausa y la retomas aquí.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
    }

    private func onda(activa: Bool) -> some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach(Array(barras.enumerated()), id: \.offset) { _, nivel in
                Capsule()
                    .fill(activa ? NxColors.danger : NxColors.borderStrong)
                    .frame(width: 5, height: 6 + 54 * CGFloat(nivel))
            }
        }
        .frame(height: 64)
        .animation(.easeOut(duration: 0.15), value: motor.nivel)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var avisosDeSubida: some View {
        if motor.sinRed || (!red.isOnline && !DemoMode.isActive) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "wifi.slash").foregroundStyle(NxColors.warningText).accessibilityHidden(true)
                Text("Sin conexión. El audio se guarda en el teléfono\(motor.enCola > 0 ? " (\(motor.enCola) por subir)" : "") y sube solo cuando vuelva la señal.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(NxSpacing.s)
            .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        } else if motor.enCola > 1 {
            Text("Subiendo el audio… \(motor.enCola) partes por subir")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
        if motor.recuperadas > 0 {
            Text(motor.recuperadas == 1
                 ? "Había 1 parte de una grabación anterior sin subir: se está subiendo."
                 : "Había \(motor.recuperadas) partes de una grabación anterior sin subir: se están subiendo.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
        }
        if let aviso = motor.avisoParte, motor.fase != .interrumpida {
            ReunionAvisoDeError(texto: aviso)
        }
    }

    private func controles(enPausa: Bool, interrumpida: Bool) -> some View {
        VStack(spacing: 10) {
            if interrumpida || enPausa {
                NxPrimaryButton("Seguir grabando", systemImage: "mic.fill") { motor.reanudar() }
            } else {
                NxSecondaryButton("Pausar", systemImage: "pause.fill", fullWidth: true) { motor.pausar() }
            }
            NxPrimaryButton("Terminar y generar minuta", systemImage: "stop.circle.fill", tint: NxColors.danger) {
                preguntaTerminar = true
            }
            .accessibilityIdentifier("grabacion-terminar")
        }
    }

    /// Lo que la IA va anotando (se llena cuando el servidor ya transcribió los primeros minutos).
    @ViewBuilder
    private var enVivo: some View {
        let resumen = GrabacionReglas.resumen(motor.notas)
        let acuerdos = GrabacionReglas.ultimosAcuerdos(motor.notas)
        if resumen.temas + resumen.decisiones + resumen.acuerdos + resumen.pendientes > 0 {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text("Lo que se lleva")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                HStack(spacing: 8) {
                    cifra("\(resumen.temas)", "temas")
                    cifra("\(resumen.decisiones)", "decisiones")
                    cifra("\(resumen.acuerdos)", "acuerdos")
                    cifra("\(resumen.pendientes)", "pendientes")
                }
                if !acuerdos.isEmpty {
                    ReunionVinetas(renglones: acuerdos)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard(padding: NxSpacing.screenH)
        }
    }

    private func cifra(_ valor: String, _ etiqueta: String) -> some View {
        VStack(spacing: 2) {
            Text(valor).font(NxType.titleMedium).foregroundStyle(NxColors.fg)
            Text(etiqueta).font(NxType.labelSmall).foregroundStyle(NxColors.muted).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}
