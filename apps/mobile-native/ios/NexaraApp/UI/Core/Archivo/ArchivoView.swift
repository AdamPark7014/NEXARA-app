import SwiftUI

/// El archivo de cotizaciones o de proyectos: se ve, se abre y se reactiva (Adam, 18-12-2026) — Android `ArchivoScreen`.
/// Un proyecto con la fecha de fin pasada pide la nueva con el selector de fecha del sistema.
struct ArchivoView: View {
    let tipo: ArchivoRules.Tipo
    @State private var filas: [ArchivoRules.Fila]?
    @State private var error: String?
    @State private var aviso: String?
    @State private var reactivando: Int?
    @State private var pideFecha: ArchivoRules.Fila?
    @State private var nuevaFecha = Date()
    @State private var abrir: ArchivoDestino?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(tipo.explicacion)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                if let error {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                }
                if let aviso {
                    Text(aviso).font(.subheadline).foregroundStyle(.secondary)
                }
                if let filas {
                    if filas.isEmpty {
                        NxEmptyState(title: tipo.vacio, subtitle: "Lo que pase de su fecha aparecerá aquí.", systemImage: "archivebox")
                    } else {
                        NxAgrupada {
                            ForEach(Array(filas.enumerated()), id: \.element.id) { indice, f in
                                if indice > 0 { NxAgrupadaDivisor() }
                                fila(f)
                            }
                        }
                    }
                } else if error == nil {
                    NxLoadingState(text: "Cargando el archivo…")
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if filas == nil { await cargar() } }
        .navigationDestination(item: $abrir) { d in
            if tipo == .cotizaciones {
                CotizacionDetalleView(cotizacionId: d.id, onCambio: {}).nxBrandNavBar(title: "Cotización")
            } else {
                ProyectoDetalleView(proyectoId: d.id).nxBrandNavBar(title: "Proyecto")
            }
        }
        .sheet(item: $pideFecha) { f in
            NavigationStack {
                Form {
                    Text("Su fecha de fin ya pasó. ¿Para cuándo queda ahora?")
                    DatePicker("Nueva fecha de fin", selection: $nuevaFecha, in: Date()..., displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "es_MX"))
                }
                .navigationTitle("Nueva fecha de fin")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { pideFecha = nil } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Reactivar") {
                            let fin = ArchivoRules.hoyEnMexico(nuevaFecha)
                            pideFecha = nil
                            Task { await reactivar(f, fin: fin) }
                        }
                    }
                }
            }
            .presentationDetents([.medium])
        }
    }

    private func fila(_ f: ArchivoRules.Fila) -> some View {
        HStack(spacing: 12) {
            Button { abrir = ArchivoDestino(id: f.id) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(f.titulo).font(.body.weight(.medium)).foregroundStyle(.primary).multilineTextAlignment(.leading)
                    Text(f.detalle).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button {
                if f.vencioFin {
                    nuevaFecha = Date()
                    pideFecha = f
                } else {
                    Task { await reactivar(f, fin: nil) }
                }
            } label: {
                if reactivando == f.id { ProgressView() } else { Text("Reactivar") }
            }
            .buttonStyle(.bordered)
            .disabled(reactivando != nil)
            .accessibilityHint("Lo regresa a la lista")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(minHeight: 44)
    }

    private func cargar() async {
        error = nil
        do {
            switch tipo {
            case .cotizaciones:
                filas = try await CotizacionesRepository.shared.archivo().compactMap(ArchivoRules.deCotizacion)
            case .proyectos:
                let hoy = ArchivoRules.hoyEnMexico()
                filas = try await CoreExtrasRepository.shared.proyectosArchivo().compactMap { ArchivoRules.deProyecto($0, hoy: hoy) }
            }
        } catch {
            if filas == nil { filas = [] }
            self.error = error.toUserMessage(fallback: "No se pudo cargar el archivo")
        }
    }

    private func reactivar(_ f: ArchivoRules.Fila, fin: String?) async {
        guard reactivando == nil else { return }
        reactivando = f.id
        error = nil
        aviso = nil
        do {
            switch tipo {
            case .cotizaciones: try await CotizacionesRepository.shared.reactivar(id: f.id)
            case .proyectos: try await CoreExtrasRepository.shared.reactivarProyecto(id: f.id, fin: fin)
            }
            NxHaptics.tick()
            filas?.removeAll { $0.id == f.id }
            aviso = tipo == .cotizaciones ? "Regresó a Cotizaciones como borrador." : "Regresó a Proyectos."
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo reactivar")
        }
        reactivando = nil
    }
}

/// `navigationDestination(item:)` pide `Identifiable` y `Hashable`.
struct ArchivoDestino: Identifiable, Hashable {
    let id: Int
}
