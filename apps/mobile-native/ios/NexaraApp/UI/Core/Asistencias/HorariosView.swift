import SwiftUI

/// Pestaña «Horarios» de Asistencias — espejo de `HorariosPanel.kt`.
/// Un fallo al refrescar no borra lo que ya se veía: lo dice en una cinta. Quien registra su jornada y además
/// tiene gente a su cargo ve las dos cosas, una debajo de la otra (su horario y el de su equipo): la única
/// navegación interna de Asistencia son sus pestañas, sin un segundo control encima.
struct HorariosView: View {
    let checa: Bool
    let gestiona: Bool

    @State private var mio: MiHorario?
    @State private var equipo: HorariosEquipo?
    @State private var error: String?
    @State private var aviso: String?
    @State private var cambiando: PersonaHorario?

    /// Basta con que una de las dos cargas haya llegado: la otra falla con su aviso, no esconde lo que sí hay.
    private var hayDatos: Bool { (gestiona && equipo != nil) || (checa && mio != nil) }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { self.aviso = nil })
                }
                if let error, !hayDatos {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if !hayDatos {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                } else {
                    if checa { contenidoMio }
                    if gestiona { contenidoEquipo }
                }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await cargar() }
        .task { await cargar() }
        .sheet(item: $cambiando) { persona in
            CambiarSalidaView(persona: persona, onListo: { Task { await cargar() } })
        }
    }

    @ViewBuilder
    private var contenidoEquipo: some View {
        let personas = equipo?.personas ?? []
        if personas.isEmpty {
            NxEmptyState(
                title: "No tienes personas a tu cargo",
                subtitle: "Aquí aparece el horario de tu equipo.",
                systemImage: "calendar.badge.clock"
            )
        } else {
            NxSectionHeader(
                title: "Tu equipo hoy",
                subtitle: HorariosReglas.diaConMayuscula(equipo?.hoy)
            )
            .padding(.top, checa ? NxSpacing.listGap : 0)
            VStack(spacing: 0) {
                ForEach(Array(personas.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxRowDivider() }
                    filaPersona(p)
                }
            }
            .nxCard(padding: 0)
            Text("Toca a una persona para que salga más tarde o antes.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    @ViewBuilder
    private func filaPersona(_ p: PersonaHorario) -> some View {
        let hoy = p.dias?.first
        if p.puedeProgramar == true && hoy?.trabaja == true {
            Button { cambiando = p } label: { renglonPersona(p, hoy) }
                .buttonStyle(.plain)
                .accessibilityHint("Cambiar su salida")
        } else {
            renglonPersona(p, hoy)
        }
    }

    private func renglonPersona(_ p: PersonaHorario, _ hoy: DiaHorario?) -> some View {
        let entrada = AttendanceClock.parse(p.entradaHoyAt) != nil ? "Entró \(AttendanceClock.shortTime(p.entradaHoyAt))" : nil
        let derecha = hoy.map { $0.trabaja == false ? "Descansa" : HorariosReglas.rango($0) } ?? ""
        return HorarioRenglon(
            titulo: p.nombre ?? "",
            detalle: entrada ?? hoy?.horario?.motivo ?? p.puesto ?? "Sin entrada",
            valor: derecha
        )
    }

    @ViewBuilder
    private var contenidoMio: some View {
        let dias = mio?.dias ?? []
        if let hoy = dias.first {
            VStack(alignment: .leading, spacing: 4) {
                Text("Tu horario · hoy, \(HorariosReglas.dia(hoy.fecha))")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                Text(HorariosReglas.rango(hoy).replacingOccurrences(of: "–", with: " a "))
                    .font(NxType.headlineSmall)
                    .foregroundStyle(NxColors.fg)
                if let nota = HorariosReglas.quienYPorQue(hoy) {
                    Text(nota).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
                }
                let pie = pieDeHoy(hoy)
                if !pie.isEmpty {
                    Text(pie).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard()
            NxSectionHeader(title: "Próximos días")
            VStack(spacing: 0) {
                ForEach(Array(dias.dropFirst().enumerated()), id: \.offset) { i, d in
                    if i > 0 { NxRowDivider() }
                    HorarioRenglon(
                        titulo: HorariosReglas.diaConMayuscula(d.fecha),
                        detalle: HorariosReglas.quienYPorQue(d),
                        valor: HorariosReglas.rango(d)
                    )
                }
            }
            .nxCard(padding: 0)
        } else {
            NxEmptyState(
                title: "Sin horario que mostrar",
                subtitle: "Desliza hacia abajo para volver a cargarlo.",
                systemImage: "calendar.badge.clock"
            )
        }
    }

    private func pieDeHoy(_ d: DiaHorario) -> String {
        var partes: [String] = []
        if AttendanceClock.parse(mio?.entradaHoyAt) != nil { partes.append("Entraste \(AttendanceClock.shortTime(mio?.entradaHoyAt)).") }
        if let m = d.extraMin, m > 0 { partes.append("Horas extra por aprobar: \(HorariosReglas.horas(m)).") }
        return partes.joined(separator: " ")
    }

    private func cargar() async {
        let hoy = AttendanceClock.today()
        var fallo: String?
        if gestiona {
            do {
                equipo = try await HorariosRepository.shared.equipo(dia: hoy)
            } catch is CancellationError {
                return
            } catch {
                fallo = error.toUserMessage(fallback: "No se pudieron cargar los horarios")
            }
        }
        if checa {
            do {
                mio = try await HorariosRepository.shared.mio(desde: hoy, hasta: HorariosReglas.sumar(hoy, 7))
            } catch is CancellationError {
                return
            } catch {
                fallo = fallo ?? error.toUserMessage(fallback: "No se pudieron cargar los horarios")
            }
        }
        if let fallo {
            // Con datos viejos a la vista, una cinta; sin nada que enseñar, el bloque de error.
            if hayDatos { aviso = fallo } else { error = fallo }
        } else {
            error = nil
            aviso = nil
        }
    }
}

/// Renglón denso: título y detalle a la izquierda, valor a la derecha.
struct HorarioRenglon: View {
    let titulo: String
    let detalle: String?
    let valor: String

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                if let detalle, !detalle.isEmpty {
                    Text(detalle).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(valor)
                .font(.system(size: 15, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .frame(minHeight: 52)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// El jefe hace que alguien salga más tarde o termine antes, hoy. Hoja única (`NxSheet`): «Cancelar» a la
/// izquierda, la acción a la derecha y, mientras la hora no sirva, por qué no se puede guardar.
struct CambiarSalidaView: View {
    let persona: PersonaHorario
    let onListo: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var extender = true
    @State private var hora = ""
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var dia: DiaHorario? { persona.dias?.first }
    private var entrada: String? { dia?.horario?.horaEntrada }
    private var salida: String? { dia?.horario?.horaSalida }
    private var sugerencias: [String] { HorariosReglas.sugerencias(entrada: entrada, salida: salida, extender: extender) }
    private var falta: String? { HorariosReglas.falta(hora: hora, entrada: entrada, salida: salida, extender: extender) }

    var body: some View {
        NxSheet(
            title: "Cambiar la salida de hoy",
            actionLabel: extender ? "Extender" : "Terminar antes",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(persona.nombre ?? "")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    Text("Hoy sale a las \(salida ?? "")")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                NxSegmented(
                    options: ["Se queda más tarde", "Termina antes"],
                    selectedIndex: extender ? 0 : 1,
                    onSelect: { i in
                        extender = i == 0
                        hora = sugerencias.first ?? ""
                        error = nil
                    }
                )
                if !sugerencias.isEmpty {
                    NxFormGroup(header: "Hora de salida sugerida") {
                        NxChoiceList(
                            opciones: sugerencias.map { NxOpcion(id: $0, titulo: $0) },
                            seleccion: sugerencias.contains(hora) ? hora : nil,
                            habilitado: !enviando,
                            onSelect: { hora = $0 }
                        )
                    }
                }
                CampoDelineado(etiqueta: "Hora de salida (24 h)", texto: $hora, habilitado: !enviando, maxLargo: 5)
                CampoDelineado(etiqueta: "Motivo (opcional)", texto: $motivo, habilitado: !enviando, maxLargo: 200)
                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text("Le avisamos por chat. La hora extra solo se paga si la apruebas después.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear { if hora.isEmpty { hora = sugerencias.first ?? "" } }
    }

    private func guardar() {
        guard falta == nil, !enviando, let fecha = dia?.fecha else { return }
        enviando = true
        error = nil
        let nueva = hora
        let texto = motivo
        let mas = extender
        Task { @MainActor in
            do {
                try await HorariosRepository.shared.cambiarSalida(
                    userId: persona.id,
                    fecha: fecha,
                    hasta: nueva,
                    motivo: texto,
                    extender: mas
                )
                enviando = false
                onListo()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo cambiar el horario")
            }
        }
    }
}
