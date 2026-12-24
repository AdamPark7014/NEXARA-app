import SwiftUI

/// Un movimiento ya registrado: quién, a dónde, para qué, sus series y sus fotos. A una salida se le
/// agrega la que faltó. Espejo de `MovimientoAbierto.kt` en Android.
struct HojaDeMovimientoHecho: View {
    let movimiento: MovimientoDeAlmacen
    let opera: Bool
    let onHecho: (String) -> Void
    let onCerrar: () -> Void

    @State private var nuevas: [CapturedGeoPhoto] = []
    @State private var camara = false
    @State private var guardando = false
    @State private var error: String?

    private var agrega: Bool { EvidenciaSalidaReglas.agregaFotos(movimiento, opera: opera) }

    private var datos: [(que: String, valor: String)] {
        let m = movimiento
        var filas: [(que: String, valor: String)] = [("Cantidad", AlmacenReglas.cantidad(m.cantidad))]
        if let ruta = AlmacenReglas.rutaMovimiento(m) { filas.append(("Almacén", ruta)) }
        if let recibio = m.recibidoPor?.nombre?.nilSiVacio { filas.append(("Se lo llevó", recibio)) }
        if let actividad = m.activity { filas.append(("Actividad", EvidenciaSalidaReglas.textoActividad(actividad))) }
        filas.append(("Lo registró", AlmacenReglas.quienLoHizo(m)))
        if let cuando = AlmacenReglas.cuando(iso: m.createdAt) { filas.append(("Cuándo", cuando)) }
        if let folio = m.movementNumber?.nilSiVacio { filas.append(("Folio", folio)) }
        if let nota = m.notes?.nilSiVacio { filas.append(("Nota", nota)) }
        return filas
    }

    var body: some View {
        NxSheet(
            title: AlmacenReglas.etiquetaMovimiento(movimiento.type),
            actionLabel: agrega && !nuevas.isEmpty ? "Guardar" : nil,
            actionEnabled: !guardando,
            actionLoading: guardando,
            size: .alta,
            dismissDisabled: guardando,
            onCancel: onCerrar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(AlmacenReglas.tituloMovimiento(movimiento))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup {
                    ForEach(Array(datos.enumerated()), id: \.offset) { indice, dato in
                        if indice > 0 { NxInsetDivider() }
                        NxFila(titulo: dato.valor, subtitulo: dato.que)
                    }
                }
                if !movimiento.series.isEmpty {
                    Text("Números de serie")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                    Text(movimiento.series.joined(separator: "\n"))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .textSelection(.enabled)
                }
                let pendientes = EvidenciaSalidaReglas.pendientes(movimiento)
                if !pendientes.isEmpty {
                    Text(pendientes.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                MiniaturasDeEvidencia(
                    urls: EvidenciaPrestamoReglas.urls(movimiento.fotos), descripcion: "Foto de lo que salió"
                )
                if agrega {
                    FotosDeEvidencia(
                        titulo: movimiento.fotos.isEmpty ? "Foto de lo que salió" : "Agregar otra foto",
                        fotos: nuevas,
                        maximo: EvidenciaSalidaReglas.maxFotos,
                        habilitado: !guardando,
                        onTomar: { camara = true },
                        onQuitar: { quitada in nuevas.removeAll { $0.id == quitada.id } }
                    )
                }
                if let error { ErrorEnHoja(texto: error) }
            }
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Lo que salió",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { foto in
                    if nuevas.count < EvidenciaSalidaReglas.maxFotos { nuevas.append(foto) }
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    @MainActor
    private func guardar() async {
        guard !guardando, !nuevas.isEmpty else { return }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            try await EscaneoRepository.shared.evidenciaDeMovimiento(id: movimiento.id, fotos: nuevas)
            onHecho(nuevas.count == 1 ? "Foto guardada en el movimiento." : "Fotos guardadas en el movimiento.")
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron guardar las fotos")
        }
    }
}
