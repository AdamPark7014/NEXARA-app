import SwiftUI

/// «Obra» en Proyectos: lo que de verdad tomó cada trabajo contra lo calculado, y ligar a un proyecto lo que quedó suelto.
struct TiemposDeObraView: View {
    let proyectos: [ProyectoResumenFila]
    /// Cambia al jalar para refrescar.
    let vuelta: Int

    @State private var datos: TiemposObra?
    @State private var error: String?
    @State private var aviso: String?
    @State private var ligando: TiemposObra.PorSitio?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if let datos {
                if let error { MoreAvisoHecho(mensaje: error, fallo: true) { self.error = nil } }
                if let aviso {
                    Text(aviso)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                }
                contenido(datos)
            } else if let error {
                NxErrorState(message: error, retry: { Task { await cargar() } })
            } else {
                NxSkeletonList(itemCount: 4, itemHeight: 56)
            }
        }
        .task(id: vuelta) { await cargar() }
        .sheet(item: $ligando) { sitio in
            LigarObraView(sitio: sitio, proyectos: proyectos) { texto in
                aviso = texto
                Task { await cargar() }
            }
        }
    }

    @ViewBuilder
    private func contenido(_ d: TiemposObra) -> some View {
        if (d.actividades ?? 0) == 0 {
            NxEmptyState(
                title: "Sin obra terminada",
                subtitle: "Al terminar actividades de obra, aquí ves cuánto tomó cada trabajo.",
                systemImage: "clock"
            )
        } else {
            Text(ObraReglas.resumen(d))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            porTipo(d.porTipo ?? [])
            porSitio(d.porSitio ?? [])
        }
    }

    @ViewBuilder
    private func porTipo(_ tipos: [TiemposObra.PorTipo]) -> some View {
        if !tipos.isEmpty {
            NxAgrupada(titulo: "Lo que de verdad toma") {
                ForEach(tipos) { t in
                    if t.id != tipos.first?.id { NxInsetDivider() }
                    NxFila(titulo: t.tipo, subtitulo: ObraReglas.detalle(t), leading: { EmptyView() }, trailing: {
                        Text(ObraReglas.real(t))
                            .font(NxType.titleSmall)
                            .foregroundStyle(ObraReglas.sePaso(t) ? NxColors.dangerText : NxColors.fg)
                    })
                }
            }
        }
    }

    @ViewBuilder
    private func porSitio(_ sitios: [TiemposObra.PorSitio]) -> some View {
        if !sitios.isEmpty {
            NxAgrupada(titulo: "Por sitio") {
                ForEach(sitios) { s in
                    if s.id != sitios.first?.id { NxInsetDivider() }
                    NxFila(titulo: s.sitio, subtitulo: ObraReglas.detalle(s), leading: { EmptyView() }, trailing: {
                        estadoDeSitio(s)
                    })
                }
            }
        }
    }

    @ViewBuilder
    private func estadoDeSitio(_ s: TiemposObra.PorSitio) -> some View {
        let sueltas = ObraReglas.porLigar(s).count
        if sueltas > 0 {
            NxTextButton("Ligar \(sueltas)") { ligando = s }
        } else {
            Text("Ligadas")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    private func cargar() async {
        do {
            datos = try await ObraRepository.shared.obra()
            error = nil
        } catch is CancellationError {
            return
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los tiempos de obra")
        }
    }
}

private struct LigarObraView: View {
    let sitio: TiemposObra.PorSitio
    let proyectos: [ProyectoResumenFila]
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var elegido: Int?
    @State private var busca = ""
    @State private var error: String?
    @State private var enviando = false

    private var ids: [Int] { ObraReglas.porLigar(sitio) }

    private var opciones: [NxOpcion<Int>] {
        ProyectosRules.aplicar(proyectos, filtro: .todos, consulta: busca, clienteId: nil)
            .map { NxOpcion(id: $0.id, titulo: $0.title, detalle: $0.contextoTexto) }
    }

    var body: some View {
        NxSheet(
            title: "Ligar a un proyecto",
            actionLabel: "Ligar",
            actionEnabled: elegido != nil && !enviando,
            actionLoading: enviando,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { Task { await ligar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(ids.count == 1 ? "1 actividad de \(sitio.sitio)" : "\(ids.count) actividades de \(sitio.sitio)")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                ErrorEnHoja(texto: error)
                Text("Solo se ligan: no cambian de estatus ni se avisa a nadie. Si una no iba ahí, se cambia en su detalle.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if proyectos.count > 6 {
                    CampoDelineado(etiqueta: "Buscar proyecto o cliente", texto: $busca)
                }
                if opciones.isEmpty {
                    Text(proyectos.isEmpty ? "Todavía no hay proyectos a los que ligarlas." : "Ningún proyecto coincide.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                } else {
                    NxAgrupada {
                        NxChoiceList(opciones: opciones, seleccion: elegido, habilitado: !enviando, onSelect: { elegido = $0 })
                    }
                }
            }
        }
    }

    private func ligar() async {
        guard !enviando, let proyecto = elegido else { return }
        enviando = true
        error = nil
        do {
            let r = try await ObraRepository.shared.ligar(ids, a: proyecto)
            enviando = false
            onListo(ObraReglas.quedo(r))
            dismiss()
        } catch {
            enviando = false
            self.error = error.toUserMessage(fallback: "No se pudieron ligar")
        }
    }
}
