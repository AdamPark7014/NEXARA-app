import SwiftUI

/// «Asignar a esta actividad» (Adam, 25-12-2026): vehículo, viático, herramienta y material sin que los pidan, con la persona y el trabajo
/// ya puestos. Cada quien ve solo lo que la API le deja asignar; sin nada, no se pinta. Web: `AsignarAActividad.tsx`; espejo Android:
/// `AsignarAActividad.kt`.
struct AsignarAActividad: View {
    let actividad: ActividadFija
    let estatus: String
    /// Lo carga la pantalla: así, sin nada que asignar, no queda ni un hueco.
    let puede: PuedeAsignar?
    /// También lo carga la pantalla: se vuelve a leer cada vez que se asigna algo.
    let yaAsignado: [RecursoAsignado]
    /// El aviso para la barra de abajo; `nil` si ya salió uno con «Deshacer».
    let onListo: (String?) -> Void

    @State private var abierto: Recurso?

    var body: some View {
        let recursos = AsignarReglas.recursos(puede, estatus: estatus)
        if !recursos.isEmpty || !yaAsignado.isEmpty {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if !recursos.isEmpty {
                    NxSectionHeader(title: "Asignar a esta actividad", subtitle: "Queda apartado para la persona; al terminar, comprueba su uso.")
                        .padding(.top, NxSpacing.listGap)
                    HStack(spacing: 8) {
                        ForEach(recursos) { recurso in
                            Button {
                                NxHaptics.tick()
                                abierto = recurso
                            } label: {
                                celda(recurso)
                            }
                            .buttonStyle(NxPressableStyle())
                            .accessibilityLabel("Asignar \(recurso.rawValue.lowercased())")
                        }
                    }
                }
                if !yaAsignado.isEmpty { listaAsignada }
            }
            .sheet(item: $abierto) { recurso in
                switch recurso {
                case .vehiculo: HojaAsignarVehiculo(actividad: actividad, onListo: onListo)
                case .viatico: AsignarViaticoView(actividad: actividad) { onListo(nil) }
                case .herramienta: HojaAsignarHerramienta(actividad: actividad, onListo: onListo)
                case .material: HojaAsignarMaterial(actividad: actividad, onListo: onListo)
                }
            }
        }
    }

    /// Lo que ya tiene la actividad: sin esto se asignaba dos veces lo mismo. El viático abre su ficha.
    private var listaAsignada: some View {
        NxAgrupada(titulo: "Ya asignado") {
            ForEach(Array(yaAsignado.enumerated()), id: \.element) { indice, r in
                let recurso = AsignarReglas.recurso(de: r.tipo)
                if indice > 0 { NxAgrupadaDivisor() }
                NxAbreFicha(ficha: recurso == .viatico ? .viatico(r.id) : nil) { abre in
                    NxFila(
                        titulo: r.titulo ?? recurso.rawValue,
                        subtitulo: r.detalle,
                        chevron: abre,
                        leading: { NxIconoColorDibujo(clave: recurso.icono, lado: 26) },
                        trailing: {
                            if let estado = r.estado, !estado.isEmpty {
                                NxStatusChip(text: estado, tone: AsignarReglas.tono(r.tono)).fixedSize()
                            }
                        }
                    )
                }
            }
        }
    }

    private func celda(_ recurso: Recurso) -> some View {
        VStack(spacing: 6) {
            NxIconoColorDibujo(clave: recurso.icono, lado: 26)
            Text(recurso.rawValue)
                .font(NxV2Type.notaFuerte)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(NxColors.brandText)
        .frame(maxWidth: .infinity, minHeight: 72)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
    }
}
