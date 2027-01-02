import SwiftUI

/// La actividad a la que se carga un viático o un vehículo (Adam, 28-12-2026: «debe de haber un porqué de los gastos con una actividad
/// ligada… y si no está, deben solicitárselas a sus superiores»). Busca en la API, no en una lista recortada.
/// Web: `ElegirActividad.tsx`; espejo Android: `ElegirActividad.kt`.
struct CampoActividadDelGasto: View {
    @Binding var elegidas: [ActividadAsignable]
    let habilitado: Bool
    var varias = false
    /// Un gasto se captura después: también ofrece lo terminado hace poco.
    var terminadas = false
    /// Propone la que trae corriendo; se puede cambiar. No al asignarle a otra persona: su trabajo es otro.
    var proponer = false

    @State private var eligiendo = false

    var body: some View {
        let abrir: (() -> Void)? = habilitado ? { eligiendo = true } : nil
        NxFormGroup(header: varias ? "Actividades que cubre" : "Actividad") {
            ForEach(Array(elegidas.enumerated()), id: \.element.id) { i, a in
                if i > 0 { NxInsetDivider() }
                NxFila(
                    titulo: AsignarReglas.titulo(a),
                    subtitulo: AsignarReglas.detalle(a),
                    chevron: !varias && habilitado,
                    onClick: varias ? nil : abrir,
                    trailing: {
                        if varias && habilitado {
                            NxTextButton("Quitar") { elegidas.removeAll { $0.id == a.id } }
                        }
                    }
                )
            }
            if elegidas.isEmpty || varias {
                if !elegidas.isEmpty { NxInsetDivider() }
                NxFila(
                    titulo: elegidas.isEmpty ? "Elige la actividad" : "Agregar otra actividad",
                    chevron: habilitado,
                    onClick: abrir
                )
                .comoInvitacion(elegidas.isEmpty)
            }
        }
        .task {
            guard proponer, elegidas.isEmpty, let suya = await HerramientasRepository.shared.actividadSugerida(), elegidas.isEmpty else { return }
            elegidas = [suya]
        }
        .sheet(isPresented: $eligiendo) {
            HojaBuscarActividad(elegidas: elegidas, terminadas: terminadas, onElegir: elegir)
        }
    }

    private func elegir(_ a: ActividadAsignable) {
        if !varias {
            elegidas = [a]
        } else if elegidas.contains(where: { $0.id == a.id }) {
            elegidas.removeAll { $0.id == a.id }
        } else {
            elegidas.append(a)
        }
    }
}

private struct HojaBuscarActividad: View {
    let elegidas: [ActividadAsignable]
    let terminadas: Bool
    let onElegir: (ActividadAsignable) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""
    @State private var lista: [ActividadAsignable]?
    @State private var error: String?
    @State private var solicitando = false

    private var buscado: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NxSheet(title: "¿A qué actividad?", size: .completa, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $consulta, placeholder: "Trabajo, cliente, proyecto o persona")
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await buscar() } })
                } else if let lista {
                    resultados(lista)
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 56)
                }
            }
        }
        .task(id: consulta) {
            // Al abrir se pide enseguida; al escribir se espera a que termine la palabra.
            if !buscado.isEmpty {
                try? await Task.sleep(nanoseconds: 300_000_000)
                if Task.isCancelled { return }
            }
            await buscar()
        }
        .sheet(isPresented: $solicitando) { HojaSolicitarActividad(inicial: buscado) }
    }

    @ViewBuilder
    private func resultados(_ visibles: [ActividadAsignable]) -> some View {
        if visibles.isEmpty {
            SinNada(texto: buscado.isEmpty ? "No hay actividades abiertas." : "Ninguna coincide con «\(buscado)».")
        }
        NxFormGroup {
            ForEach(visibles) { a in
                NxFila(
                    titulo: AsignarReglas.titulo(a),
                    subtitulo: AsignarReglas.detalle(a),
                    onClick: {
                        onElegir(a)
                        dismiss()
                    },
                    trailing: { if elegidas.contains(where: { $0.id == a.id }) { PalomaDeElegida() } }
                )
                NxInsetDivider()
            }
            NxFila(
                titulo: "¿No está? Solicítala",
                subtitulo: "Se la pides a quien crea las actividades.",
                chevron: true,
                onClick: { solicitando = true }
            )
        }
    }

    @MainActor
    private func buscar() async {
        do {
            let halladas = try await AsignacionesRepository.shared.buscarActividades(consulta, terminadas: terminadas)
            guard !Task.isCancelled else { return }
            lista = halladas
            error = nil
        } catch {
            guard !Task.isCancelled else { return }
            lista = nil
            self.error = error.toUserMessage(fallback: "No se pudieron cargar las actividades")
        }
    }
}

/// Quien solo agrega sus tareas (Lizeth, ventas y finanzas; Adam, 28-12-2026) la de otra persona la solicita.
struct BotonSolicitarActividad: View {
    let trabajo: String
    let paraQue: String
    @State private var abierta = false

    var body: some View {
        Button { abierta = true } label: {
            Text("¿Es para otra persona? Solicítala")
                .font(NxType.bodyMedium.weight(.semibold))
                .foregroundStyle(NxColors.fg)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $abierta) { HojaSolicitarActividad(inicial: trabajo, paraQue: paraQue) }
    }
}

private struct HojaSolicitarActividad: View {
    @Environment(\.dismiss) private var dismiss
    @State private var aQuien: PersonaParaAsignar?
    @State private var cargando = true
    @State private var trabajo: String
    @State private var nota: String
    private let paraQue: String
    @State private var enviando = false
    @State private var enviada = false
    @State private var error: String?

    init(inicial: String, paraQue: String = "") {
        _trabajo = State(initialValue: inicial)
        _nota = State(initialValue: paraQue)
        self.paraQue = paraQue
    }

    private var nombre: String? { aQuien.map(AsignarReglas.nombre) }
    private var sinTrabajo: Bool { trabajo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private var accion: String {
        if enviada { return "Listo" }
        if let nombre { return "Solicitar a \(nombre)" }
        return "Solicitar"
    }

    private var falta: String? {
        if enviada || cargando { return nil }
        if aQuien == nil { return "Pídesela a tu jefe por el chat" }
        return sinTrabajo ? "Escribe qué trabajo es" : nil
    }

    var body: some View {
        NxSheet(
            title: "Solicitar actividad",
            actionLabel: accion,
            actionEnabled: enviada || (aQuien != nil && !sinTrabajo && !enviando),
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { if enviada { dismiss() } else { solicitar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if enviada {
                    Text("Se la pedimos a \(nombre ?? "tu jefe")" + (paraQue.isEmpty ? ". Cuando la cree, búscala aquí y termina el registro." : ", que la crea y la asigna."))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    CampoDelineado(etiqueta: "Qué trabajo es", texto: $trabajo, habilitado: !enviando, maxLargo: 180)
                    CampoDelineado(
                        etiqueta: "Para qué la necesitas (opcional)", texto: $nota, multilinea: true, minLineas: 2, habilitado: !enviando, maxLargo: 500
                    )
                    if let error {
                        NxErrorBlock(message: error, onRetry: aQuien == nil ? { Task { await cargar() } } : nil)
                    }
                }
            }
        }
        .task { await cargar() }
    }

    @MainActor
    private func cargar() async {
        cargando = true
        error = nil
        do {
            aQuien = try await AsignacionesRepository.shared.opciones().solicitarA
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo leer a quién enviarla") }
        }
        cargando = false
    }

    private func solicitar() {
        guard let aQuien, !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await AsignacionesRepository.shared.solicitarActividad(a: aQuien.id, trabajo: trabajo, nota: nota)
                enviada = true
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo enviar la solicitud")
            }
            enviando = false
        }
    }
}
