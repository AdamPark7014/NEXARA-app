import SwiftUI

/// Los cuatro pasos que llevan cantidades o fotos: aprobar, entregar, comprobar y recibir lo que sobró. Si falla, lo capturado sigue ahí.
/// Espejo de `HojasDeMaterial.kt`.
struct HojaDePasoDeMaterial: View {
    typealias Reglas = MaterialReglas

    let paso: MaterialReglas.Paso
    let x: SolicitudMaterial
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var valores: [Int: String]
    @State private var fotos: [CapturedGeoPhoto] = []
    @State private var camara = false
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    private let filas: [RenglonMaterial]

    init(paso: MaterialReglas.Paso, x: SolicitudMaterial, onListo: @escaping (String) -> Void) {
        self.paso = paso
        self.x = x
        self.onListo = onListo
        filas = Reglas.renglones(paso, x)
        _valores = State(initialValue: Dictionary(
            filas.map { ($0.id, Reglas.comoTexto(Reglas.propuesta(paso, $0, x))) },
            uniquingKeysWith: { primero, _ in primero }
        ))
    }

    private var falta: String? { Reglas.falta(paso, x, valores: valores, fotos: fotos.count) }

    var body: some View {
        NxSheet(
            title: Reglas.tituloDelPaso(paso, x),
            actionLabel: paso.boton,
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(Reglas.trabajo(x))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                ErrorEnHoja(texto: error)
                if let ayuda = paso.ayuda {
                    Text(ayuda)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxFormGroup {
                    ForEach(Array(filas.enumerated()), id: \.element.id) { i, r in
                        if i > 0 { NxInsetDivider() }
                        renglon(r)
                    }
                }
                if let titulo = paso.foto {
                    FotosDeEvidencia(
                        titulo: titulo,
                        fotos: fotos,
                        maximo: Reglas.maxFotos,
                        habilitado: !enviando,
                        onTomar: { camara = true },
                        onQuitar: { quitada in fotos.removeAll { $0.id == quitada.id } }
                    )
                }
                if paso == .comprobar {
                    CampoDelineado(
                        etiqueta: "Nota (opcional)", texto: $nota, multilinea: true, minLineas: 2, habilitado: !enviando, maxLargo: 500
                    )
                }
            }
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: paso.foto ?? "",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                subtitulo: paso == .entregar ? "Encuadra todo lo que se lleva." : "Que se vea en dónde quedó.",
                onConfirm: { foto in
                    if fotos.count < Reglas.maxFotos { fotos.append(foto) }
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    private func renglon(_ r: RenglonMaterial) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            NxFila(
                titulo: Reglas.nombre(r),
                subtitulo: Reglas.detalle(paso, r, x),
                leading: { FotoDePieza(url: r.imagenUrl, tipo: .material) },
                trailing: { EmptyView() }
            )
            if paso.conCantidad {
                CampoCantidad(
                    unidad: Reglas.unidad(r),
                    valor: Binding(get: { valores[r.id] ?? "" }, set: { valores[r.id] = $0 }),
                    habilitado: !enviando
                )
            }
        }
    }

    private func enviar() {
        guard !enviando, falta == nil else { return }
        var cantidades: [Int: Double] = [:]
        for r in filas { cantidades[r.id] = Reglas.cantidad(valores[r.id] ?? "", unidad: Reglas.unidad(r)) ?? 0 }
        let definitivas = cantidades
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                let repo = MaterialRepository.shared
                switch paso {
                case .aprobar: try await repo.aprobar(id: x.id, cantidades: definitivas)
                case .entregar: try await repo.entregar(id: x.id, fotos: fotos)
                case .comprobar: try await repo.comprobar(id: x.id, usadas: definitivas, nota: nota, fotos: fotos)
                case .recibir: try await repo.recibir(id: x.id, cantidades: definitivas)
                }
                onListo(paso.listo)
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo guardar")
            }
            enviando = false
        }
    }
}

struct HojaRechazarMaterial: View {
    let x: SolicitudMaterial
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var falta: String? {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines).count < MaterialReglas.motivoMinimo ? "Escribe por qué no." : nil
    }

    var body: some View {
        NxSheet(
            title: "Rechazar material",
            actionLabel: "Rechazar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .ajustada,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text("\(MaterialReglas.persona(x)) recibe el motivo en su aviso.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                ErrorEnHoja(texto: error)
                CampoDelineado(
                    etiqueta: "Por qué no", texto: $motivo, multilinea: true, minLineas: 2, habilitado: !enviando, maxLargo: 300
                )
            }
        }
    }

    private func enviar() {
        guard !enviando, falta == nil else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await MaterialRepository.shared.rechazar(id: x.id, motivo: motivo)
                onListo("Rechazado. Ya le avisamos.")
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo rechazar")
            }
            enviando = false
        }
    }
}
