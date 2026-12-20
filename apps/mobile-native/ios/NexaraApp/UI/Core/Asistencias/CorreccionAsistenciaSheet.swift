import SwiftUI

// «Corregir» del detalle de una persona del equipo (Adam, 20-12-2026): poner la entrada o la salida que faltó, cambiar su
// hora, deshacer una salida de hoy (la jornada se reabre) o quitar una entrada mal puesta. Dirección, RH y los jefes
// con alcance; el API (`attendance/correccion/permisos`) dice a quién le sale cada acción y vuelve a exigirlo.
// Textos y reglas: `CorreccionAsistenciaReglas`. Todo es solo en línea.

/// Lo que pide abrir la hoja: la persona, el día y las acciones que aplican (ya calculadas).
struct CorreccionPedida: Identifiable {
    let objetivo: CorreccionObjetivo
    let acciones: [CorreccionAccion]

    var id: Int { objetivo.userId }
}

extension CorreccionObjetivo {
    /// De la fila de la persona en el día que se ve.
    init(row: AttendanceDayRow, fecha: String) {
        func hora(_ punch: AttendancePunch?) -> String? {
            guard let texto = punch?.timestamp, !texto.isEmpty else { return nil }
            return texto
        }
        self.init(
            userId: row.member.userId,
            nombre: row.member.displayName,
            fecha: fecha,
            soyYo: row.isMe,
            entradaId: row.entryPunch?.serverId,
            entradaIso: hora(row.entryPunch),
            salidaId: row.exitPunch?.serverId,
            salidaIso: hora(row.exitPunch)
        )
    }
}

/// Hoja única (`NxSheet`): elegir qué hacer (si aplica más de una cosa), la hora cuando toca y el motivo.
/// «Cancelar» a la izquierda y la acción a la derecha; mientras falte algo, la hoja dice qué.
struct CorreccionAsistenciaSheet: View {
    let objetivo: CorreccionObjetivo
    let acciones: [CorreccionAccion]
    let hoy: String
    /// Terminó bien: recibe el «Listo: …». Quien abrió la hoja recarga el equipo y la bitácora.
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var red = NetworkMonitor.shared
    @State private var accion: CorreccionAccion
    @State private var hora: Date
    @State private var motivo = ""
    @State private var conSalida = false
    /// El API contestó 409: apareció una salida que la pantalla no había visto y hay que confirmarla.
    @State private var salidaDescubierta = false
    @State private var enviando = false
    @State private var error: String?

    init(objetivo: CorreccionObjetivo, acciones: [CorreccionAccion], hoy: String, onListo: @escaping (String) -> Void) {
        self.objetivo = objetivo
        self.acciones = acciones
        self.hoy = hoy
        self.onListo = onListo
        let primera = acciones.first ?? .ponerEntrada
        _accion = State(initialValue: primera)
        _hora = State(initialValue: CorreccionAsistenciaReglas.horaInicial(
            primera, objetivo: objetivo, hoy: hoy, ahora: NxClock.now
        ))
    }

    // MARK: Derivados

    private var esHoy: Bool { objetivo.fecha == hoy }
    private var enLinea: Bool { red.isOnline || DemoMode.isActive }
    private var instante: Date? {
        accion.pideHora ? CorreccionAsistenciaReglas.instanteElegido(dia: objetivo.fecha, selector: hora) : nil
    }
    private var horaSalida: String? {
        objetivo.haySalida ? AttendanceClock.shortTime(objetivo.salidaIso) : nil
    }
    /// Quitar una entrada con salida pide confirmar que también se quita.
    private var pideConfirmarSalida: Bool {
        accion == .quitarEntrada && (objetivo.haySalida || salidaDescubierta)
    }

    private var falta: String? {
        if !enLinea { return "Sin conexión: esta acción necesita señal." }
        return CorreccionAsistenciaReglas.falta(
            accion: accion,
            motivo: motivo,
            instante: instante,
            ahora: NxClock.now,
            pideConfirmarSalida: pideConfirmarSalida,
            confirmaSalida: conSalida,
            horaSalida: horaSalida
        )
    }

    // MARK: Pantalla

    var body: some View {
        NxSheet(
            title: "Corregir asistencia",
            actionLabel: CorreccionAsistenciaReglas.textoBoton(accion),
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                encabezado
                if acciones.count > 1 { elegirAccion }
                Text(CorreccionAsistenciaReglas.nota(accion, objetivo: objetivo))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if accion.pideHora { filaHora }
                if pideConfirmarSalida { filaQuitarSalida }
                campoMotivo
                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .onChange(of: accion) { _, nueva in
            hora = CorreccionAsistenciaReglas.horaInicial(nueva, objetivo: objetivo, hoy: hoy, ahora: NxClock.now)
            conSalida = false
            error = nil
        }
    }

    private var encabezado: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(objetivo.nombre)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text(AttendanceClock.etiquetaDia(objetivo.fecha, esHoy: esHoy))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
        .accessibilityElement(children: .combine)
    }

    private var elegirAccion: some View {
        NxFormGroup(header: "¿Qué quieres hacer?") {
            NxChoiceList(
                opciones: acciones.map {
                    NxOpcion(
                        id: $0,
                        titulo: CorreccionAsistenciaReglas.titulo($0),
                        detalle: CorreccionAsistenciaReglas.detalle($0, objetivo: objetivo)
                    )
                },
                seleccion: accion,
                habilitado: !enviando,
                onSelect: { accion = $0 }
            )
        }
    }

    /// La hora, en la hora de la empresa y en el día que se ve (el selector solo da hora y minuto).
    private var filaHora: some View {
        NxFormGroup {
            NxFormRow(
                CorreccionAsistenciaReglas.etiquetaHora(accion),
                detalle: AttendanceClock.etiquetaDia(objetivo.fecha, esHoy: esHoy),
                trailing: {
                    DatePicker(
                        CorreccionAsistenciaReglas.etiquetaHora(accion),
                        selection: $hora,
                        displayedComponents: .hourAndMinute
                    )
                    .labelsHidden()
                    .tint(NxColors.brand)
                    .environment(\.timeZone, AttendanceClock.zone)
                    .environment(\.calendar, AttendanceClock.calendar)
                    .environment(\.locale, Locale(identifier: "es_MX"))
                    .disabled(enviando)
                }
            )
        }
    }

    private var filaQuitarSalida: some View {
        NxFormGroup {
            NxFormRow(
                CorreccionAsistenciaReglas.textoQuitarSalida(horaSalida: horaSalida),
                detalle: CorreccionAsistenciaReglas.ayudaQuitarSalida,
                trailing: {
                    Toggle(CorreccionAsistenciaReglas.textoQuitarSalida(horaSalida: horaSalida), isOn: $conSalida)
                        .labelsHidden()
                        .tint(NxColors.brand)
                        .disabled(enviando)
                }
            )
        }
    }

    private var campoMotivo: some View {
        VStack(alignment: .leading, spacing: 6) {
            CampoDelineado(
                etiqueta: "Motivo",
                texto: $motivo,
                ayuda: CorreccionAsistenciaReglas.ejemploMotivo(accion),
                multilinea: true,
                minLineas: 3,
                habilitado: !enviando,
                maxLargo: CorreccionAsistenciaReglas.motivoMaximo
            )
            CoreMotivoCounter(
                count: CorreccionAsistenciaReglas.motivoLimpio(motivo).count,
                minimo: CorreccionAsistenciaReglas.motivoMinimo
            )
            .padding(.horizontal, 16)
        }
    }

    // MARK: Guardar

    private func guardar() {
        // Doble toque: la hoja ya está enviando.
        guard !enviando, falta == nil else { return }
        enviando = true
        error = nil
        let hecha = accion
        let motivoFinal = CorreccionAsistenciaReglas.motivoLimpio(motivo)
        let elegida = instante
        let quitaSalida = pideConfirmarSalida && conSalida
        Task { @MainActor in
            do {
                try await ejecutar(hecha, motivo: motivoFinal, instante: elegida, conSalida: quitaSalida)
                enviando = false
                onListo(CorreccionAsistenciaReglas.mensajeListo(
                    hecha,
                    nombre: objetivo.nombre,
                    hora: elegida.map { AttendanceClock.shortTime($0) },
                    conSalida: quitaSalida
                ))
                dismiss()
            } catch {
                enviando = false
                mostrar(error, de: hecha)
            }
        }
    }

    private func ejecutar(_ hecha: CorreccionAccion, motivo: String, instante: Date?, conSalida: Bool) async throws {
        let repo = CorreccionAsistenciaRepository.shared
        let iso = instante.map { CorreccionAsistenciaReglas.timestampIso($0) } ?? ""
        switch hecha {
        case .ponerEntrada, .ponerSalida:
            try await repo.ponerChecada(userId: objetivo.userId, tipo: hecha.tipoDeChecada, timestamp: iso, motivo: motivo)
        case .cambiarEntrada, .cambiarSalida:
            let id = try idDeLaChecada(hecha)
            try await repo.corregirHora(id: id, timestamp: iso, motivo: motivo)
        case .deshacerSalida:
            let id = try idDeLaChecada(hecha)
            try await repo.deshacerSalida(id: id, motivo: motivo)
        case .quitarEntrada:
            let id = try idDeLaChecada(hecha)
            try await repo.quitarEntrada(id: id, motivo: motivo, conSalida: conSalida)
        }
    }

    /// Sin el id que manda el API (versión vieja) no hay a qué checada aplicar el cambio.
    private func idDeLaChecada(_ hecha: CorreccionAccion) throws -> Int {
        guard let id = CorreccionAsistenciaReglas.idDeChecada(hecha, objetivo: objetivo) else {
            throw CoreError.message("No se encontró la checada. Actualiza la pantalla e inténtalo de nuevo.")
        }
        return id
    }

    /// El mensaje del servidor, tal cual. Un 409 al quitar una entrada es «ya tiene salida»: se pide la confirmación.
    private func mostrar(_ fallo: Error, de hecha: CorreccionAccion) {
        var codigo: Int?
        if let api = fallo as? ApiError, case .http(let code, _) = api { codigo = code }
        if hecha == .quitarEntrada, CorreccionAsistenciaReglas.esConflictoDeSalida(codigoHttp: codigo) {
            salidaDescubierta = true
            conSalida = false
        }
        let respaldo: String
        switch hecha {
        case .ponerEntrada, .ponerSalida: respaldo = "No se pudo registrar la checada"
        case .cambiarEntrada, .cambiarSalida: respaldo = "No se pudo corregir la checada"
        case .deshacerSalida: respaldo = "No se pudo deshacer la salida"
        case .quitarEntrada: respaldo = "No se pudo quitar la entrada"
        }
        error = fallo.toUserMessage(fallback: respaldo)
    }
}

// MARK: - Cambios de este día

/// «Cambios de este día»: lo que se corrigió ese día (horas cambiadas, checadas que puso otra persona, salidas
/// deshechas y entradas quitadas), con quién y por qué (`attendance/correccion/bitacora`). Sin cambios no se pinta nada.
struct BitacoraDiaSeccion: View {
    let eventos: [EventoBitacoraAsistencia]

    var body: some View {
        if !eventos.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("Cambios de este día")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                    .accessibilityAddTraits(.isHeader)
                ForEach(Array(eventos.enumerated()), id: \.offset) { _, evento in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(evento.texto)
                            .font(NxType.bodySmall.weight(.semibold))
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(evento.detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.leading, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .leading) {
                Rectangle()
                    .fill(NxColors.borderStrong)
                    .frame(width: 2)
            }
        }
    }
}
