import SwiftUI

/// Cantidades, gente y horas del proyecto; de ahí salen los días. Con plan guardado, abre el reparto por persona.
struct PlaneacionHoja: View {
    let proyectoId: Int
    let plan: PlaneacionLeida
    let onCambio: (PlaneacionLeida) -> Void
    let onCerrar: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var f: PlaneacionReglas.Formulario
    @State private var inicial: PlaneacionReglas.Formulario
    @State private var problema: String?
    @State private var preguntaSalir = false
    @State private var repartiendo = false

    init(proyectoId: Int, plan: PlaneacionLeida, onCambio: @escaping (PlaneacionLeida) -> Void, onCerrar: @escaping () -> Void) {
        self.proyectoId = proyectoId
        self.plan = plan
        self.onCambio = onCambio
        self.onCerrar = onCerrar
        let deInicio = PlaneacionReglas.formulario(plan)
        _f = State(initialValue: deInicio)
        _inicial = State(initialValue: deInicio)
    }

    private var sucio: Bool { f != inicial }

    private func guardar() {
        problema = PlaneacionReglas.problema(f)
        guard problema == nil else { return }
        let cuerpo = PlaneacionReglas.cuerpo(f)
        envio.enviar("No se pudo guardar la planeación. Lo que escribiste sigue aquí.") {
            let nueva = try await CoreExtrasRepository.shared.guardarPlaneacion(proyectoId: proyectoId, cuerpo)
            let limpio = PlaneacionReglas.formulario(nueva)
            f = limpio
            inicial = limpio
            onCambio(nueva)
        }
    }

    var body: some View {
        NxSheet(
            title: "Planeación",
            cancelLabel: "Cerrar",
            actionLabel: "Guardar",
            actionEnabled: sucio && !envio.ocupado,
            actionLoading: envio.ocupado,
            size: .completa,
            dismissDisabled: envio.ocupado,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: problema ?? envio.error)
                nota(PlaneacionReglas.resumen(f))
                if PlaneacionReglas.sePuedeRepartir(plan) {
                    NxFormGroup {
                        NxFila(
                            titulo: "Repartir entre el equipo",
                            subtitulo: sucio ? "Guarda primero la planeación" : "Cuánto le toca a cada persona",
                            chevron: !sucio,
                            onClick: sucio ? nil : { repartiendo = true }
                        )
                    }
                } else if plan.tienePlan == true {
                    nota("Para repartir el plan, suma al equipo a quienes van a trabajar en campo.")
                }
                HStack(spacing: NxSpacing.s) {
                    campo("Personas", $f.personas, .numberPad, 3)
                    campo("Horas por día", $f.jornada, .numberPad, 2)
                }
                NxSegmented(options: ["De día", "De noche"], selectedIndex: f.deNoche ? 1 : 0) { f.deNoche = $0 == 1 }
                NxSegmented(options: ["Local", "Foráneo"], selectedIndex: f.foraneo ? 1 : 0) { f.foraneo = $0 == 1 }
                nota("Horas c/u es lo que tarda una persona en una pieza o en un metro.")
                ForEach($f.filas) { $fila in
                    renglon($fila)
                }
                if f.filas.count < PlaneacionReglas.maxFilas {
                    NxTextButton("Otro concepto") { f.agregarFila() }
                }
            }
        }
        .onChange(of: f) { _, _ in problema = nil }
        .sheet(isPresented: $repartiendo) {
            RepartoHoja(proyectoId: proyectoId, plan: plan, onCambio: onCambio, onCerrar: { repartiendo = false })
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func campo(_ etiqueta: String, _ texto: Binding<String>, _ teclado: UIKeyboardType, _ largo: Int) -> some View {
        CampoDelineado(etiqueta: etiqueta, texto: texto, teclado: teclado, habilitado: !envio.ocupado, maxLargo: largo)
    }

    private func renglon(_ fila: Binding<PlaneacionReglas.Fila>) -> some View {
        let clave = fila.wrappedValue.clave
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            CampoDelineado(etiqueta: "Concepto", texto: fila.concepto, habilitado: !envio.ocupado, maxLargo: 80)
            HStack(alignment: .center, spacing: NxSpacing.s) {
                campo("Cantidad", fila.cantidad, .decimalPad, 9)
                campo("Horas c/u", fila.horas, .decimalPad, 6)
                Button { f.quitarFila(clave) } label: {
                    Image(systemName: "xmark")
                        .foregroundStyle(NxColors.muted)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Quitar concepto")
                .disabled(envio.ocupado)
            }
        }
    }
}

/// Cuánto de cada concepto le toca a cada persona de campo.
private struct RepartoHoja: View {
    let proyectoId: Int
    let plan: PlaneacionLeida
    let onCambio: (PlaneacionLeida) -> Void
    let onCerrar: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var celdas: [PlaneacionReglas.Celda: String]
    @State private var preguntaSalir = false
    private let inicial: [PlaneacionReglas.Celda: String]

    init(proyectoId: Int, plan: PlaneacionLeida, onCambio: @escaping (PlaneacionLeida) -> Void, onCerrar: @escaping () -> Void) {
        self.proyectoId = proyectoId
        self.plan = plan
        self.onCambio = onCambio
        self.onCerrar = onCerrar
        let deInicio = PlaneacionReglas.celdas(plan)
        inicial = deInicio
        _celdas = State(initialValue: deInicio)
    }

    private var sucio: Bool { celdas != inicial }

    private func mandar(_ cuerpo: GuardarRepartoCuerpo) {
        envio.enviar("No se pudo guardar el reparto. Lo que escribiste sigue aquí.") {
            let nueva = try await CoreExtrasRepository.shared.guardarReparto(proyectoId: proyectoId, cuerpo)
            onCambio(nueva)
            onCerrar()
        }
    }

    var body: some View {
        let problema = PlaneacionReglas.problemaDelReparto(plan, celdas)
        NxSheet(
            title: "Reparto por persona",
            cancelLabel: "Cerrar",
            actionLabel: "Guardar",
            actionEnabled: sucio && problema == nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            size: .completa,
            dismissDisabled: envio.ocupado,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { mandar(PlaneacionReglas.cuerpoDelReparto(plan, celdas)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: problema ?? envio.error)
                if let reparto = plan.reparto {
                    Text(ProyectoDetalleRules.pieDelReparto(reparto))
                        .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                        .foregroundStyle(NxColors.muted)
                }
                ForEach(PlaneacionReglas.porRepartir(plan, celdas), id: \.self) { falta in
                    Text(falta)
                        .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                        .foregroundStyle(NxColors.warningText)
                }
                ForEach(plan.reparto?.personas ?? []) { p in
                    tarjeta(p)
                }
                if PlaneacionReglas.ajustado(plan) {
                    NxTextButton("Volver al reparto parejo") { mandar(GuardarRepartoCuerpo(parejo: true)) }
                        .disabled(envio.ocupado)
                }
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func tarjeta(_ p: PersonaDelReparto) -> some View {
        let carga = PlaneacionReglas.carga(plan, persona: p.userId, celdas)
        return MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text(p.nombre ?? "Persona")
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                Text(carga.texto)
                    .font(NxFont.texto(12, weight: .regular, relativeTo: .caption))
                    .foregroundStyle(NxColors.muted)
                if carga.pasaLaJornada {
                    NxStatusChip(text: "No cabe en su jornada", tone: .warning)
                }
                ForEach(PlaneacionReglas.conceptos(plan), id: \.self) { c in
                    CampoDelineado(
                        etiqueta: c,
                        texto: celda(PlaneacionReglas.Celda(persona: p.userId, concepto: c)),
                        teclado: .decimalPad,
                        habilitado: !envio.ocupado,
                        maxLargo: 9
                    )
                }
            }
        }
    }

    private func celda(_ cual: PlaneacionReglas.Celda) -> Binding<String> {
        Binding(get: { celdas[cual] ?? "" }, set: { if celdas[cual] ?? "" != $0 { celdas[cual] = $0 } })
    }
}
