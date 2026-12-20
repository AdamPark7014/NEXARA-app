import SwiftUI

/// Mi jornada, en la MISMA tarjeta que Inicio (SISTEMA-APPS: una sola jerarquía): el icono del estado,
/// el título, UNA línea de ayuda y un solo botón (Android `MiJornadaCard`). «Registrar entrada» es el
/// único primario de la pantalla; «Cerrar mi jornada» y «Deshacer» son de contorno. Sin cronómetro con
/// segundos: el tiempo corrido va en la línea de ayuda («Desde las 14:05 · 4 h 5 min»).
struct MiJornadaCard: View {
    @ObservedObject var vm: AttendanceVM
    /// `entrada` / `salida`: abre la cámara.
    let onMark: (String) -> Void

    private var abierta: Bool { vm.isOpen }
    private var hayEntrada: Bool { vm.hasEntryToday }
    private var haySalida: Bool { vm.hasExitToday }
    private var esHoy: Bool { vm.isToday }

    private enum Fase {
        case sinEntrada, enJornada, completada, justificada
    }

    private var fase: Fase {
        if abierta { return .enJornada }
        if haySalida && hayEntrada { return .completada }
        if vm.miFalta != nil { return .justificada }
        return .sinEntrada
    }

    /// El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
    private var siguiente: String? {
        if vm.canMarkEntry { return "entrada" }
        if vm.canMarkExit { return "salida" }
        return nil
    }

    /// Hora de la última salida del día que se ve.
    private var salidaIso: String? {
        vm.myPunches
            .filter { !$0.isEntry }
            .max { (AttendanceClock.parse($0.timestamp) ?? .distantPast) < (AttendanceClock.parse($1.timestamp) ?? .distantPast) }?
            .timestamp
    }

    private var titulo: String {
        switch fase {
        case .enJornada: return "Jornada en curso"
        case .completada: return "Jornada completada"
        case .justificada: return FaltasJustificadas.etiqueta
        case .sinEntrada: return "Sin entrada registrada"
        }
    }

    /// Una línea de ayuda: lo que la persona necesita saber ahora.
    private func ayuda(ahora: Date) -> String {
        switch fase {
        case .enJornada:
            guard let inicio = AttendanceClock.parse(vm.inicioIso) else { return "Tu jornada está abierta." }
            let corrido = ahora.timeIntervalSince(inicio)
            // Más de 24 h no es un cronómetro: es una salida que se quedó sin registrar.
            if corrido >= 24 * 3600 { return NxFormat.jornadaAbierta(desde: inicio, ahora: ahora) }
            let desde = "Desde las \(AttendanceClock.shortTime(inicio))"
            return corrido < 60 ? desde : "\(desde) · \(NxFormat.jornadaAbierta(desde: inicio, ahora: ahora))"
        case .completada:
            let entrada = AttendanceClock.parse(vm.inicioIso)
            let salida = AttendanceClock.parse(salidaIso)
            guard let entrada, let salida else { return "Entrada y salida registradas." }
            let dura = NxFormat.duracion(segundos: salida.timeIntervalSince(entrada))
            return "\(AttendanceClock.shortTime(entrada)) a \(AttendanceClock.shortTime(salida)) · \(dura)"
        case .justificada:
            return "Este día quedó justificado."
        case .sinEntrada:
            return esHoy ? "Se toma una foto y tu ubicación." : "Solo se puede checar en el día de hoy."
        }
    }

    private var icono: String { fase == .sinEntrada ? "clock" : "checkmark" }

    private var iconoTinta: Color {
        switch fase {
        case .sinEntrada: return NxColors.fg2
        case .justificada: return AttendanceEstado.justificada.textColor
        case .enJornada, .completada: return NxColors.successText
        }
    }

    private var iconoFondo: Color {
        switch fase {
        case .sinEntrada: return NxColors.sunken
        case .justificada: return AttendanceEstado.justificada.textColor.opacity(0.12)
        case .enJornada, .completada: return NxColors.successSoft
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: icono)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(iconoTinta)
                    .frame(width: 36, height: 36)
                    .background(iconoFondo, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    // El tiempo corrido se refresca cada 30 s mientras la jornada está abierta.
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(ayuda(ahora: NxClock.resolve(context.date)))
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .monospacedDigit()
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            if let falta = vm.miFalta {
                FaltaJustificadaNota(justificacion: falta)
            }

            boton

            // La salida honesta ante los avisos insistentes: dejar el motivo (lo revisa su jefe directo).
            // Va como texto centrado bajo el botón (sin raya ni segundo botón grande: Ola 2, 19-12-2026).
            if let aviso = MotivosAvisoRules.avisoDelDia(esHoy: esHoy, jornadaAbierta: abierta, hayEntrada: hayEntrada) {
                MotivoAvisoFranja(aviso: aviso)
                    .frame(maxWidth: .infinity, alignment: .center)
            }

            if esHoy && !abierta && salidaIso != nil {
                // Los minutos se refrescan solos mientras la ventana de 10 minutos sigue abierta.
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    if let minutos = TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahora: NxClock.resolve(context.date)) {
                        NxSecondaryButton(
                            "Deshacer mi salida · quedan \(minutos) min",
                            enabled: !vm.checkInLoading,
                            fullWidth: true
                        ) {
                            Task { await vm.deshacerSalida() }
                        }
                    }
                }
            }

            if let notice = vm.checkInNotice, !notice.isEmpty {
                AsisIconText(
                    text: notice,
                    systemImage: vm.checkInNoticeIsError ? AsisIcono.error : AsisIcono.aprobado,
                    fontSize: 13,
                    color: vm.checkInNoticeIsError ? NxColors.dangerText : NxColors.successText,
                    iconSize: 16
                )
            }

            // Solo las checadas que traen un aviso o una corrección: las horas ya van en la línea de ayuda.
            let conAviso = vm.myPunches
                .sorted { $0.timestamp < $1.timestamp }
                .filter { !AttendanceBadges.de($0).isEmpty || !$0.correcciones.isEmpty }
            if !conAviso.isEmpty {
                NxRowDivider()
                ForEach(conAviso) { punch in
                    checada(punch)
                }
            }
        }
        .nxCard(padding: NxSpacing.screenH)
    }

    /// El único botón de la tarjeta: lo que la persona vino a hacer.
    @ViewBuilder
    private var boton: some View {
        if siguiente != nil || vm.checkInLoading {
            if siguiente == "salida" {
                NxSecondaryButton(
                    vm.checkInLoading ? "Registrando…" : "Cerrar mi jornada",
                    loading: vm.checkInLoading,
                    fullWidth: true
                ) {
                    onMark("salida")
                }
            } else {
                NxPrimaryButton(
                    vm.checkInLoading ? "Registrando…" : "Registrar entrada",
                    systemImage: AsisIcono.entrada,
                    loading: vm.checkInLoading,
                    enabled: siguiente != nil
                ) {
                    onMark("entrada")
                }
            }
        } else if esHoy && hayEntrada && !haySalida {
            Text("Ya registraste tu entrada de hoy.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    /// Una checada del día con aviso: tipo con icono, hora y lo que el servidor dijo de ella.
    private func checada(_ punch: AttendancePunch) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                AsisIconText(
                    text: punch.isEntry ? "Entrada" : "Salida",
                    systemImage: punch.isEntry ? AsisIcono.entrada : AsisIcono.salida,
                    fontSize: 13,
                    color: NxColors.fg2,
                    iconSize: 16
                )
                Spacer(minLength: 8)
                Text(AttendanceClock.shortTime(punch.timestamp))
                    .font(NxType.bodySmall)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
            }
            let avisos = AttendanceBadges.de(punch)
            if !avisos.isEmpty {
                AvisosChecada(avisos: avisos)
            }
            ForEach(Array(punch.correcciones.enumerated()), id: \.offset) { _, correccion in
                Text(AttendanceBadges.correccionTexto(correccion))
                    .font(NxType.labelMedium)
                    .foregroundStyle(AttendanceBadges.morado)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// Rastreo activo: se dice en pantalla, no solo en el indicador del sistema
/// (Android `GpsJornadaAviso`). «Dejar de compartir» es un botón de contorno, no texto suelto.
struct GpsJornadaAviso: View {
    let onDetener: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                AsisIconText(
                    text: "Compartiendo ubicación de jornada",
                    systemImage: AsisIcono.gps,
                    fontSize: 13,
                    weight: .semibold,
                    color: NxColors.fg,
                    iconSize: 16
                )
                Text("Se apaga sola al registrar tu salida.")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.fg2)
            }
            Button("Dejar de compartir", action: onDetener)
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.infoSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }
}
