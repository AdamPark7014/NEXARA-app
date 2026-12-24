import SwiftUI

/// «Prestados» para quien gestiona vehículos: quién trae cada unidad, hasta cuándo y quién pide más tiempo. De ahí se presta, se extiende,
/// se contesta, se cancela lo que nadie recogió y se registra la salida o el regreso por la persona. Espejo: `PrestamosGestion.kt`.
struct PrestamosDeQuienGestiona: View {
    typealias Reglas = PrestamosReglas

    let filas: [FilaVehiculo]
    let error: String?
    /// Registrar servicios, papeles y corregir unidades.
    let inventario: Bool
    let onReintentar: () -> Void
    let onChecklist: (ChecklistRequest) -> Void
    /// Algo cambió: el aviso y a releer.
    let onListo: (String) -> Void

    @State private var abierta: FilaVehiculo?
    @State private var prestando = false
    @State private var mantenimiento = false
    /// La salida o el regreso por abrir en cuanto cierre la hoja del préstamo.
    @State private var porAbrir: ChecklistRequest?

    var body: some View {
        let prestados = Reglas.prestados(filas)
        let daMantenimiento = inventario && !filas.isEmpty
        let sePuedePrestar = !Reglas.prestables(filas).isEmpty
        VStack(alignment: .leading, spacing: 8) {
            if let error { NxRefreshErrorBanner(message: error, onRetry: onReintentar) }
            if !prestados.isEmpty || sePuedePrestar || daMantenimiento {
                NxSectionHeader(title: "Prestados") {
                    if sePuedePrestar { NxTextButton("Prestar") { prestando = true } }
                }
                NxAgrupada {
                    if prestados.isEmpty { NxFila(titulo: "Nadie trae vehículo") }
                    ForEach(Array(prestados.enumerated()), id: \.element.id) { i, v in
                        if i > 0 { NxAgrupadaDivisor() }
                        let estado = Reglas.estado(v)
                        NxFila(titulo: Reglas.nombre(v), subtitulo: Reglas.resumen(v, ahora: NxClock.now), onClick: { abierta = v }) {
                            NxStatusChip(text: estado.texto, tone: estado.tono).fixedSize()
                        }
                    }
                    if daMantenimiento {
                        NxAgrupadaDivisor()
                        NxFila(
                            titulo: "Mantenimiento y papeles",
                            subtitulo: "Servicios, seguro, verificación y datos de la unidad",
                            chevron: true,
                            onClick: { mantenimiento = true }
                        )
                    }
                }
            }
        }
        .sheet(item: $abierta, onDismiss: abrirPendiente) { v in
            HojaDelPrestamo(
                v: v,
                onChecklist: { req in
                    porAbrir = req
                    abierta = nil
                },
                onListo: { aviso in
                    abierta = nil
                    onListo(aviso)
                }
            )
        }
        .sheet(isPresented: $mantenimiento) { HojaMantenimiento(filas: filas, onCambio: onListo) }
        .sheet(isPresented: $prestando) { HojaPrestarVehiculo(filas: filas, onListo: onListo) }
    }

    private func abrirPendiente() {
        guard let req = porAbrir else { return }
        porAbrir = nil
        onChecklist(req)
    }
}

/// Un préstamo de cerca: quién lo trae, cómo hablarle y lo que sigue.
private struct HojaDelPrestamo: View {
    typealias Reglas = PrestamosReglas

    let v: FilaVehiculo
    let onChecklist: (ChecklistRequest) -> Void
    let onListo: (String) -> Void

    private enum Hoja: String, Identifiable {
        case extender, negar, cancelar, reportar
        var id: String { rawValue }
    }

    @Environment(\.dismiss) private var dismiss
    @State private var hoja: Hoja?

    private var nombre: String { Reglas.nombre(v) }
    private var prestamoId: Int { v.prestamoId ?? 0 }
    private var salida: ChecklistVehiculoAccion? { Reglas.accion(v, devolucion: false) }
    private var regreso: ChecklistVehiculoAccion? { Reglas.accion(v, devolucion: true) }

    var body: some View {
        NxSheet(title: nombre, cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(Reglas.resumen(v, ahora: NxClock.now)).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                    Text([Reglas.placas(v) ?? "Sin placas", v.destinoNombre?.nilSiVacio].compactMap { $0 }.joined(separator: " · "))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    EscribirBoton(userId: v.conQuien?.id)
                    LlamarBoton(telefono: v.conQuien?.telefono)
                }
                if let pedida = v.extension { masTiempo(pedida) }
                acciones
            }
        }
        .sheet(item: $hoja, content: contenido)
    }

    private func masTiempo(_ pedida: ExtensionPedida) -> some View {
        NxFormGroup(header: "Pide más tiempo") {
            NxFila(
                titulo: Reglas.instante(pedida.hasta).map { "Hasta \(Reglas.momento($0, ahora: NxClock.now))" } ?? "Sin fecha",
                subtitulo: pedida.motivo
            )
            NxInsetDivider()
            NxFila(titulo: "Dar más tiempo", chevron: true, onClick: { hoja = .extender })
            NxInsetDivider()
            NxFila(titulo: "No extender", chevron: true, onClick: { hoja = .negar })
        }
    }

    private var acciones: some View {
        NxFormGroup {
            if let regreso {
                NxFila(titulo: "Registrar regreso", subtitulo: "Con las fotos y el tablero", chevron: true, onClick: { abrir(regreso) })
                NxInsetDivider()
            }
            if let salida {
                NxFila(titulo: "Registrar salida", subtitulo: "Con las fotos y el tablero", chevron: true, onClick: { abrir(salida) })
                NxInsetDivider()
            }
            if prestamoId > 0, v.extension == nil {
                NxFila(titulo: "Extender préstamo", chevron: true, onClick: { hoja = .extender })
                NxInsetDivider()
            }
            if salida != nil {
                NxFila(titulo: "Cancelar el préstamo", chevron: true, onClick: { hoja = .cancelar })
                NxInsetDivider()
            }
            NxFila(titulo: "Reportar problema", chevron: true, onClick: { hoja = .reportar })
        }
    }

    private func abrir(_ accion: ChecklistVehiculoAccion) {
        onChecklist(ChecklistRequest(
            accion: accion,
            vehiculo: [nombre, Reglas.placas(v)].compactMap { $0 }.joined(separator: " · "),
            odometroInicio: nil,
            vehiculoId: v.id
        ))
    }

    @ViewBuilder
    private func contenido(_ hoja: Hoja) -> some View {
        switch hoja {
        case .extender:
            HojaMasTiempo(
                prestamoId: prestamoId, nombre: nombre, hasta: v.hasta, pedido: v.extension?.hasta, gestiona: true, onListo: onListo
            )
        case .negar:
            HojaConNotaOpcional(
                titulo: "No extender",
                texto: "\(v.conQuien?.nombre?.nilSiVacio ?? "Quien lo trae") regresa \(nombre) como estaba acordado. Se le avisa.",
                accion: "No extender",
                fallo: "No se pudo guardar la respuesta",
                onAccion: { try await VehiculosRepository.shared.negarExtension(prestamoId: prestamoId, nota: $0) },
                onListo: { onListo("Listo, ya se le avisó.") }
            )
        case .cancelar:
            HojaConNotaOpcional(
                titulo: "Cancelar el préstamo",
                texto: "\(v.conQuien?.nombre?.nilSiVacio ?? "Quien lo pidió") no ha pasado por \(nombre). Queda libre y se le avisa.",
                accion: "Cancelar préstamo",
                fallo: "No se pudo cancelar el préstamo",
                onAccion: { try await VehiculosRepository.shared.liberar(prestamoId: prestamoId, nota: $0) },
                onListo: { onListo("\(nombre) quedó libre.") }
            )
        case .reportar:
            HojaReportarVehiculo(vehiculoId: v.id, nombre: nombre) { onListo("Reporte enviado. Quedó en Revisión.") }
        }
    }
}
