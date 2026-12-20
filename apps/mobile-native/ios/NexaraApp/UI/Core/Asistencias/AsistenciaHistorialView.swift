import SwiftUI

// MARK: - Mi historial (Asistencia «Obra», 20-12-2026)
//
// La semana de lunes a viernes de la persona: el anillo de horas contra la jornada semanal, los días con jornada, la entrada
// media y un renglón por día con su entrada, su salida, sus horas y cómo quedó. Los datos son los de `attendance/range`
// (lo propio, el mismo que alimenta «Tu semana» del Perfil): nada se recalcula.
//
// Falta de API: «A tiempo / Retardo» por día y «Retardos N» necesitan que el API mande la tolerancia de cada día; el rango
// solo trae minutos y checadas. Aquí cada día se dice como quedó (En jornada, Completa, Sin salida…), sin inventar retardos.

struct AsistenciaHistorialView: View {
    @StateObject private var semana = AsistenciaSemanaModelo()
    @Environment(\.dynamicTypeSize) private var tamano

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
        .refreshable { await semana.cargar() }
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
        let resumen = semana.resumen
        return Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 14) {
                    anillo(resumen)
                    leyendas(resumen)
                }
            } else {
                HStack(alignment: .center, spacing: 18) {
                    anillo(resumen)
                    leyendas(resumen)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    private func anillo(_ resumen: AsistenciaPremiumReglas.ResumenSemana) -> some View {
        NxAnilloBrillo(avanceTiempo: resumen.avance, avanceEvidencia: nil, tamano: 116) {
            VStack(spacing: 0) {
                Text(AsistenciaPremiumReglas.horasDecimalesTexto(resumen.minutos))
                    .font(NxV2Type.cifra)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text("de \(resumen.metaMinutos / 60) h")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 18)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            "\(NxFormat.duracion(minutos: resumen.minutos)) de \(resumen.metaMinutos / 60) horas de la semana"
        )
    }

    private func leyendas(_ resumen: AsistenciaPremiumReglas.ResumenSemana) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            AsistenciaLeyenda(
                titulo: "Días con jornada",
                valor: "\(resumen.diasConJornada) de \(resumen.diasTranscurridos)"
            )
            AsistenciaLeyenda(titulo: "Entrada media", valor: resumen.entradaMedia ?? "—")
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
            VStack(spacing: 0) {
                ForEach(Array(semana.dias.enumerated()), id: \.offset) { indice, dia in
                    if indice > 0 { NxRowDivider() }
                    fila(dia)
                }
            }
            .nxVidrio()
        }
    }

    private func fila(_ dia: AsistenciaPremiumReglas.DiaHistorial) -> some View {
        let horas = AsistenciaPremiumReglas.lineaDelDiaHistorial(dia)
        let detalle = horas.isEmpty ? AsistenciaPremiumReglas.detalleVacio(dia.estado) : horas
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 12) {
                textosDeFila(dia, detalle: detalle)
                NxStatusChip(text: dia.estado.etiqueta, tone: tono(dia.estado))
            }
            VStack(alignment: .leading, spacing: 6) {
                textosDeFila(dia, detalle: detalle)
                NxStatusChip(text: dia.estado.etiqueta, tone: tono(dia.estado))
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func textosDeFila(_ dia: AsistenciaPremiumReglas.DiaHistorial, detalle: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(dia.corto)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(dia.esHoy ? NxColors.brandText : NxColors.fg)
            if !detalle.isEmpty {
                Text(detalle)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .monospacedDigit()
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// El tono de cada estado, el mismo que usa la lista del equipo para los suyos.
    private func tono(_ estado: AsistenciaPremiumReglas.EstadoDia) -> NxTone {
        switch estado {
        case .enJornada: return .success
        case .completa: return .info
        case .sinSalida, .sinRegistro: return .warning
        case .justificada: return .brand
        case .porVenir: return .neutral
        }
    }
}
