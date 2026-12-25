import SwiftUI

// MARK: - Mi historial (Asistencia «Obra», 20-12-2026)
//
// La semana de lunes a viernes de la persona: horas, días con jornada y entrada promedio en una lista, y un renglón por día con su entrada, su salida, sus horas y cómo quedó. Los datos son los de `attendance/range`
// (lo propio, el mismo que alimenta «Tu semana» del Perfil): nada se recalcula.
//
// Falta de API: «A tiempo / Retardo» por día y «Retardos N» necesitan que el API mande la tolerancia de cada día; el rango
// solo trae minutos y checadas. Aquí cada día se dice como quedó (En jornada, Completa, Sin salida…), sin inventar retardos.

struct AsistenciaHistorialView: View {
    @StateObject private var semana = AsistenciaSemanaModelo()

    private var etiqueta: String { AsistenciaPremiumReglas.etiquetaSemana(lunes: semana.lunes) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxPeriodNavigator(
                    titulo: etiqueta,
                    subtitulo: semana.esSemanaActual ? "Esta semana" : nil,
                    puedeIrAtras: true,
                    puedeIrAdelante: !semana.esSemanaActual,
                    motivoAdelante: "Esta es la semana en curso",
                    onAtras: { Task { await semana.mover(-1) } },
                    onAdelante: { Task { await semana.mover(1) } }
                )
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.xs)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxRecargable { await semana.cargar() }
        .background(NxFondoProfundo().ignoresSafeArea())
        .task { await semana.cargar() }
    }

    @ViewBuilder
    private var contenido: some View {
        if semana.cargadaAlgunaVez {
            tarjetaResumen
            listaDeDias
        } else if let error = semana.error {
            NxErrorBlock(message: error) { Task { await semana.cargar() } }
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        }
    }

    // MARK: Resumen

    private var tarjetaResumen: some View {
        let filas = AsistenciaPremiumReglas.filasSemana(semana.resumen)
        return NxAgrupada(vidrio: true) {
            ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                if i > 0 { NxAgrupadaDivisor() }
                NxFilaMaqueta(.dibujo(fila.dibujo), titulo: fila.titulo, subtitulo: fila.subtitulo) {
                    NxValorFila(valor: fila.valor, color: fila.tono == .marca ? NxColors.brandText : NxColors.fg)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    // MARK: Días

    private var listaDeDias: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                Text("Días")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                ShareLink(
                    item: AsistenciaPremiumReglas.textoExportable(
                        etiqueta: etiqueta,
                        dias: semana.dias,
                        resumen: semana.resumen
                    )
                ) {
                    Label("Exportar", systemImage: "square.and.arrow.up")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
            }
            NxAgrupada(vidrio: true) {
                ForEach(Array(semana.dias.enumerated()), id: \.offset) { indice, dia in
                    if indice > 0 { NxAgrupadaDivisor() }
                    fila(dia)
                }
            }
        }
    }

    /// «Lunes 14 / 08:52 a 18:04» y sus horas a la derecha; sin horas, cómo quedó el día.
    private func fila(_ dia: AsistenciaPremiumReglas.DiaHistorial) -> some View {
        NxFilaMaqueta(
            .ninguna,
            titulo: dia.esHoy ? "\(dia.corto) · hoy" : dia.corto,
            subtitulo: AsistenciaPremiumReglas.tramoDelDia(dia)
        ) {
            if dia.minutos > 0 {
                NxValorFila(valor: NxFormat.duracion(minutos: dia.minutos))
            } else {
                Text(dia.estado.etiqueta)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(color(dia.estado))
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func color(_ estado: AsistenciaPremiumReglas.EstadoDia) -> Color {
        switch estado {
        case .enJornada, .completa: return NxColors.successText
        case .sinSalida, .sinRegistro: return NxColors.warningText
        case .justificada: return NxColors.brandText
        case .porVenir: return NxColors.muted
        }
    }
}
