import SwiftUI

/// Prospectos dentro de Operativo (5.4) — Android `OperativoScreen`, pastilla «Prospectos». Quien escribió y sigue esperando: a
/// quien ya es cliente se le manda directo a su proyecto o a un ticket; lo demás se trabaja en Ventas.
struct ProspectosOperativoView: View {
    let datos: ProspectosVenta
    /// Terminó de mandar uno: el aviso y, si abrió proyecto, cuál.
    let onMandado: (String, Int?) -> Void

    @State private var abierto: ProspectoVenta?

    var body: some View {
        let filas = datos.filas ?? []
        Group {
            if filas.isEmpty {
                NxEmptyState(title: "Sin prospectos", subtitle: "Lo que llegue por el sitio aparece aquí.", systemImage: "person.badge.plus")
            } else {
                NxFormGroup {
                    ForEach(Array(filas.enumerated()), id: \.element.id) { i, p in
                        if i > 0 { NxInsetDivider() }
                        NxFila(
                            titulo: VentasReglas.quienEs(p),
                            subtitulo: VentasReglas.detalle(p),
                            chevron: true,
                            onClick: { abierto = p },
                            trailing: {
                                if !(p.yaEsCliente ?? []).isEmpty { NxStatusChip(text: "Ya es cliente", tone: .success).fixedSize() }
                            }
                        )
                    }
                }
            }
        }
        .sheet(item: $abierto) { p in
            FichaDeProspectoOperativoView(p: p, puedes: datos.puedes) { aviso, proyecto in
                abierto = nil
                onMandado(aviso, proyecto)
            }
        }
    }
}

private struct FichaDeProspectoOperativoView: View {
    let p: ProspectoVenta
    let puedes: PuedesMandar?
    let onMandado: (String, Int?) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var destino: ClienteReconocido?
    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        if let destino {
            MandarProspectoView(
                p: p, c: destino, guardando: guardando, error: error,
                onVolver: {
                    error = nil
                    self.destino = nil
                },
                onMandar: { mandar(a: destino, titulo: $0) }
            )
        } else {
            ficha
        }
    }

    private var ficha: some View {
        NxSheet(title: VentasReglas.quienEs(p), cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ContactoDeVentas(telefono: p.telefono, correo: p.correo)
                LoQueDejo(p: p)
                if let lleva = VentasReglas.limpio(p.tomadoPor?.nombre) { NotaDeVentas(texto: "Lo lleva \(lleva).") }
                ForEach(p.yaEsCliente ?? [], id: \.self) { c in
                    if VentasReglas.puede(puedes, c) {
                        NxPrimaryButton(VentasReglas.textoMandar(c)) { destino = c }
                        NotaDeVentas(texto: "Lo reconocimos por: \(VentasReglas.razonEnPalabras(c.por)).")
                    } else {
                        NotaDeVentas(texto: "Pide a tu jefe mandarlo a \(c.vertiente ?? "") de \(c.nombre ?? "").")
                    }
                }
            }
        }
    }

    private func mandar(a c: ClienteReconocido, titulo: String) {
        guard !guardando, let clienteId = c.id, let vertiente = c.vertiente else { return }
        guardando = true
        error = nil
        Task { @MainActor in
            do {
                let r = try await VentasRepository.shared.mandarDesdeOperativo(p.id, destino: vertiente, clienteId: clienteId, titulo: titulo)
                guardando = false
                onMandado(VentasReglas.avisoMandado(vertiente, cliente: c.nombre, folio: r.folio), vertiente == "proyecto" ? r.id : nil)
            } catch {
                guardando = false
                self.error = error.toUserMessage(fallback: "No se pudo mandar el prospecto")
            }
        }
    }
}
