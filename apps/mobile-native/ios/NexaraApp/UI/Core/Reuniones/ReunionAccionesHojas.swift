import SwiftUI

// Las hojas de quien conduce una reunión (Adam, 20-12-2026): pasar lista, registrar un acuerdo a mano y cerrarla.
// Mismas reglas que la web; todas son solo en línea y guardan con un cerrojo contra el doble toque.

// MARK: - Pasar lista

/// `PUT reuniones/:id/asistencia`. Reemplaza la lista completa: lo que no se manda sale de la reunión, por eso la hoja
/// parte de todos los convocados y deja agregar o quitar personas.
struct PasarListaHoja: View {
    let reunionId: Int
    let onCancelar: () -> Void
    let onGuardada: () -> Void

    @State private var renglones: [ReunionesAccionesRules.RenglonDeLista]
    @State private var eligiendo = false
    @State private var elegidos: Set<Int>
    @State private var guardando = false
    @State private var fallo: String?
    @StateObject private var fuente = ReunionPersonasFuente()
    @ObservedObject private var red = NetworkMonitor.shared

    init(reunion: ReunionDetalle, onCancelar: @escaping () -> Void, onGuardada: @escaping () -> Void) {
        self.reunionId = reunion.id
        self.onCancelar = onCancelar
        self.onGuardada = onGuardada
        let base = ReunionesAccionesRules.renglones(de: reunion)
        _renglones = State(initialValue: base)
        _elegidos = State(initialValue: Set(base.map(\.id)))
    }

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para guardar necesitas conexión." }
        if renglones.isEmpty { return "Agrega al menos a una persona" }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Pasar lista",
            actionLabel: "Guardar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormGroup(
                    header: ReunionesAccionesRules.resumenDeLista(renglones),
                    footer: "Marca a quienes estuvieron. Quien no esté en la lista no cuenta como convocado."
                ) {
                    if renglones.isEmpty {
                        Text("Nadie en la lista todavía.")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .padding(NxSpacing.screenH)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(renglones.indices, id: \.self) { i in
                        if i > 0 { NxInsetDivider() }
                        NxFormRow(renglones[i].nombre, trailing: {
                            Toggle("", isOn: $renglones[i].asistio)
                                .labelsHidden()
                                .tint(NxColors.brand)
                                .disabled(guardando)
                        })
                        .accessibilityElement(children: .combine)
                    }
                }
                HStack(spacing: 10) {
                    NxSecondaryButton("Estuvieron todos", systemImage: "checkmark.circle", enabled: !guardando && !renglones.isEmpty) {
                        for i in renglones.indices { renglones[i].asistio = true }
                    }
                    NxSecondaryButton("Agregar personas", systemImage: "person.badge.plus", enabled: !guardando) {
                        eligiendo = true
                    }
                }
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
        .task { await fuente.cargar() }
        .sheet(isPresented: $eligiendo) {
            ReunionElegirVariosHoja(
                titulo: "Quién está en la reunión",
                pie: "Quita la palomita de quien no tenga que estar en la lista.",
                elegidos: $elegidos,
                onListo: {
                    reconstruir()
                    eligiendo = false
                }
            )
        }
    }

    /// Deja la lista con las personas marcadas en el selector: conserva a los que ya estaban y agrega a los nuevos
    /// (que entran como «asistió», porque se agregan estando ahí).
    private func reconstruir() {
        var nueva = renglones.filter { elegidos.contains($0.id) }
        let conocidos = Set(nueva.map(\.id))
        for id in elegidos.sorted() where !conocidos.contains(id) {
            let nombre = fuente.personas.first(where: { $0.id == id })?.nombre ?? "Persona \(id)"
            nueva.append(ReunionesAccionesRules.RenglonDeLista(id: id, nombre: nombre, asistio: true))
        }
        renglones = nueva
    }

    private func guardar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        do {
            try await ReunionesRepository.shared.pasarLista(reunionId: reunionId, ReunionesAccionesRules.cuerpoDeLista(renglones))
            NxHaptics.exito()
            onGuardada()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo guardar la lista.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Acuerdo a mano

/// «Registrar algo nuevo»: un acuerdo, una lección o un riesgo (`POST reuniones/:id/acuerdos`). Un acuerdo necesita
/// responsable; con «Crear actividad» le llega a esa persona.
struct AcuerdoManualHoja: View {
    let reunionId: Int
    let onCancelar: () -> Void
    let onGuardado: () -> Void

    @State private var tipo = "ACUERDO"
    @State private var descripcion = ""
    @State private var responsableId: Int?
    @State private var fecha = ""
    @State private var comoActividad = true
    @State private var eligiendo = false
    @State private var guardando = false
    @State private var fallo: String?
    @StateObject private var fuente = ReunionPersonasFuente()
    @ObservedObject private var red = NetworkMonitor.shared

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para guardar necesitas conexión." }
        return ReunionesAccionesRules.motivoAcuerdo(tipo: tipo, descripcion: descripcion, responsableId: responsableId)
    }

    private var nombreDelResponsable: String? {
        guard let id = responsableId else { return nil }
        return fuente.personas.first(where: { $0.id == id })?.nombre ?? "Persona \(id)"
    }

    var body: some View {
        NxSheet(
            title: "Registrar",
            actionLabel: "Guardar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormGroup(header: "Qué es") {
                    NxFormRow("Tipo", trailing: {
                        Menu {
                            ForEach(ReunionesAccionesRules.tiposDeAcuerdo) { t in
                                Button(t.nombre) { tipo = t.clave }
                            }
                        } label: {
                            HStack(spacing: 4) {
                                Text(ReunionesAccionesRules.tiposDeAcuerdo.first(where: { $0.clave == tipo })?.nombre ?? "Acuerdo")
                                    .font(NxV2Type.cuerpo)
                                    .foregroundStyle(NxColors.brandText)
                                Image(systemName: "chevron.up.chevron.down")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                            .frame(minHeight: NxMetrics.minTap)
                            .contentShape(Rectangle())
                        }
                        .disabled(guardando)
                    })
                }
                NxOutlinedCampo(
                    label: tipo == "ACUERDO" ? "Qué se acordó" : (tipo == "RIESGO" ? "Qué riesgo hay" : "Qué se aprendió"),
                    text: $descripcion, multiline: true, minLines: 3, fondoEtiqueta: NxColors.elevada
                )
                if tipo == "ACUERDO" {
                    NxFormGroup(header: "Quién se encarga") {
                        NxFormRow(
                            nombreDelResponsable ?? "Elegir quién se encarga",
                            onClick: { eligiendo = true },
                            trailing: {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                        )
                        .disabled(guardando)
                    }
                    NxFechaCampo(label: "Fecha compromiso (opcional)", value: $fecha, fondoEtiqueta: NxColors.elevada)
                    NxFormGroup(footer: "La actividad le aparece a esa persona en su lista.") {
                        NxFormRow("Crear actividad", trailing: {
                            Toggle("", isOn: $comoActividad)
                                .labelsHidden()
                                .tint(NxColors.brand)
                                .disabled(guardando || responsableId == nil)
                        })
                    }
                }
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
        .task { await fuente.cargar() }
        .sheet(isPresented: $eligiendo) {
            ReunionElegirUnoHoja(
                titulo: "¿Quién se encarga?",
                opciones: fuente.comoOpciones,
                cargando: fuente.cargando,
                fallo: fuente.fallo,
                elegido: responsableId,
                onReintentar: { Task { await fuente.cargar() } },
                onElegir: { opcion in
                    responsableId = opcion?.id
                    eligiendo = false
                },
                onCancelar: { eligiendo = false }
            )
        }
    }

    private func guardar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        let cuerpo = ReunionesAccionesRules.cuerpoAcuerdo(
            tipo: tipo, descripcion: descripcion, responsableId: responsableId, fecha: fecha, comoActividad: comoActividad
        )
        do {
            try await ReunionesRepository.shared.registrarAcuerdo(reunionId: reunionId, cuerpo)
            NxHaptics.exito()
            onGuardado()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo guardar.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Marcar como realizada

/// `POST reuniones/:id/cerrar`: la deja «Realizada», con unas notas opcionales (la minuta a mano).
struct CerrarReunionHoja: View {
    let reunionId: Int
    let onCancelar: () -> Void
    let onCerrada: () -> Void

    @State private var notas: String
    @State private var guardando = false
    @State private var fallo: String?
    @ObservedObject private var red = NetworkMonitor.shared

    init(reunionId: Int, notasIniciales: String?, onCancelar: @escaping () -> Void, onCerrada: @escaping () -> Void) {
        self.reunionId = reunionId
        self.onCancelar = onCancelar
        self.onCerrada = onCerrada
        _notas = State(initialValue: notasIniciales ?? "")
    }

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para cerrarla necesitas conexión." }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Marcar como realizada",
            actionLabel: "Realizada",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .alta,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await cerrar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("La reunión queda como realizada. Si quieres, deja unas notas de lo que pasó.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxOutlinedCampo(label: "Notas (opcional)", text: $notas, multiline: true, minLines: 5, fondoEtiqueta: NxColors.elevada)
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
    }

    private func cerrar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        do {
            try await ReunionesRepository.shared.cerrar(reunionId: reunionId, notas: notas)
            NxHaptics.exito()
            onCerrada()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo cerrar la reunión.")
            NxHaptics.rechazo()
        }
    }
}
