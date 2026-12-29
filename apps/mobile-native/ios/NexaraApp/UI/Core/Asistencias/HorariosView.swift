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
    /// El día del equipo que se mira: hoy o uno que viene, para dejar puesta la hora de entrada.
    @State private var dia = AttendanceClock.today()

    /// Basta con que una de las dos cargas haya llegado: la otra falla con su aviso, no esconde lo que sí hay.
    private var hayDatos: Bool { (gestiona && (equipo != nil || !esHoy)) || (checa && mio != nil) }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso, !gestiona || equipo != nil {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { self.aviso = nil })
                }
                if let error, !hayDatos {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if !hayDatos {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                } else {
                    vacacionesYPermisos
                    if checa { contenidoMio }
                    if gestiona { contenidoEquipo }
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await cargar() }
        .task(id: dia) { await cargar() }
        .sheet(item: $cambiando) { persona in
            CambiarHorarioView(persona: persona, onListo: { Task { await cargar() } })
        }
    }

    private var vacacionesYPermisos: some View {
        NxFormGroup {
            NavigationLink {
                AusenciasView().nxBrandNavBar(title: "Vacaciones y permisos")
            } label: {
                NxFila(titulo: "Vacaciones y permisos", subtitulo: "Pide días, sal antes o mira quién descansa", chevron: true)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("horarios-ausencias")
        }
    }

    private var esHoy: Bool { dia == AttendanceClock.today() }

    private func mover(_ dias: Int) {
        equipo = nil
        dia = HorariosReglas.sumar(dia, dias)
    }

    @ViewBuilder
    private var contenidoEquipo: some View {
        let personas = equipo?.personas ?? []
        NxSectionHeader(title: "Tu equipo")
            .padding(.top, checa ? NxSpacing.listGap : 0)
        NxPeriodNavigator(
            titulo: (esHoy ? "Hoy, " : "") + HorariosReglas.dia(dia),
            puedeIrAtras: !esHoy,
            motivoAtras: "Los días que ya pasaron no se cambian",
            onAtras: { mover(-1) },
            onAdelante: { mover(1) }
        )
        if equipo == nil, let aviso {
            NxErrorBlock(message: aviso, onRetry: { Task { await cargar() } })
        } else if equipo == nil {
            NxSkeletonList(itemCount: 5, itemHeight: 56)
        } else if personas.isEmpty {
            NxEmptyState(
                title: "No tienes personas a tu cargo",
                subtitle: "Aquí aparece el horario de tu equipo.",
                systemImage: "calendar.badge.clock"
            )
        } else {
            VStack(spacing: 0) {
                ForEach(Array(personas.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxRowDivider() }
                    filaPersona(p)
                }
            }
            .nxCard(padding: 0)
            Text("Toca a una persona para cambiar su entrada o su salida de ese día.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    @ViewBuilder
    private func filaPersona(_ p: PersonaHorario) -> some View {
        let hoy = p.dias?.first
        if p.puedeProgramar == true, let hoy, !HorariosReglas.faltaTodoElDia(hoy) {
            Button { cambiando = p } label: { renglonPersona(p, hoy) }
                .buttonStyle(.plain)
                .accessibilityHint("Cambiar su horario")
        } else {
            renglonPersona(p, hoy)
        }
    }

    private func renglonPersona(_ p: PersonaHorario, _ hoy: DiaHorario?) -> some View {
        let entrada = AttendanceClock.parse(p.entradaHoyAt) != nil ? "Entró \(AttendanceClock.shortTime(p.entradaHoyAt))" : nil
        let falta = hoy.map { HorariosReglas.faltaTodoElDia($0) } ?? false
        let derecha = hoy.map { $0.trabaja == false && !falta ? "Descansa" : HorariosReglas.rango($0) } ?? ""
        let permiso = falta ? nil : hoy.flatMap { HorariosReglas.ausencia($0) }
        return HorarioRenglon(
            titulo: p.nombre ?? "",
            detalle: entrada ?? permiso ?? hoy?.horario?.motivo ?? p.puesto ?? "Sin entrada",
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
                if let permiso = HorariosReglas.ausencia(hoy), !HorariosReglas.faltaTodoElDia(hoy) {
                    Text(permiso).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
                }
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
                        detalle: (HorariosReglas.faltaTodoElDia(d) ? nil : HorariosReglas.ausencia(d)) ?? HorariosReglas.quienYPorQue(d),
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
                let pedido = dia
                let datos = try await HorariosRepository.shared.equipo(dia: pedido)
                guard pedido == dia else { return }
                equipo = datos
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
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                if let detalle, !detalle.isEmpty {
                    Text(detalle).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(valor)
                .font(NxFont.fijo(size: 15, weight: .semibold))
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

/// El jefe cambia el día de una persona: a qué hora entra, que se quede más tarde o que termine antes. Hoja única (`NxSheet`):
/// «Cancelar» a la izquierda, la acción a la derecha y, mientras la hora no sirva, por qué no se puede guardar.
struct CambiarHorarioView: View {
    private enum Modo: Int {
        case entrada, masTarde, antes
    }

    let persona: PersonaHorario
    let onListo: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var modo = Modo.entrada
    @State private var nuevaEntrada: String
    @State private var nuevaSalida: String
    @State private var hora = ""
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?
    /// Lo que el servidor avisó al programar: se lee y se confirma.
    @State private var avisos: [String] = []
    @State private var deSiempre = false

    init(persona: PersonaHorario, onListo: @escaping () -> Void) {
        self.persona = persona
        self.onListo = onListo
        let horario = persona.dias?.first?.horario
        _nuevaEntrada = State(initialValue: horario?.horaEntrada ?? "10:00")
        _nuevaSalida = State(initialValue: horario?.horaSalida ?? "18:00")
    }

    private var dia: DiaHorario? { persona.dias?.first }
    private var trabaja: Bool { dia?.trabaja == true }
    private var entrada: String? { dia?.horario?.horaEntrada }
    private var salida: String? { dia?.horario?.horaSalida }
    private var sugerencias: [String] {
        HorariosReglas.sugerencias(entrada: entrada, salida: salida, extender: modo == .masTarde)
    }
    private var falta: String? {
        modo == .entrada
            ? HorariosReglas.faltaParaProgramar(entrada: nuevaEntrada, salida: nuevaSalida)
            : HorariosReglas.falta(hora: hora, entrada: entrada, salida: salida, extender: modo == .masTarde)
    }
    private var accion: String { modo == .entrada && !avisos.isEmpty ? "Dejarlo así" : "Guardar" }

    var body: some View {
        NxSheet(
            title: "Cambiar horario",
            actionLabel: accion,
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
                    Text("\(HorariosReglas.diaConMayuscula(dia?.fecha)): \(trabaja ? dia.map { HorariosReglas.rango($0) } ?? "" : "descansa")")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                // En un día de descanso no hay salida que mover: solo se le pone horario.
                if trabaja {
                    NxSegmented(
                        options: ["Entrada", "Sale más tarde", "Sale antes"],
                        selectedIndex: modo.rawValue,
                        onSelect: { i in
                            modo = Modo(rawValue: i) ?? .entrada
                            hora = modo == .entrada ? "" : sugerencias.first ?? ""
                            limpiar()
                        }
                    )
                }
                if modo == .entrada { horas } else { nuevaHoraDeSalida }
                CampoDelineado(etiqueta: "Motivo (opcional)", texto: $motivo, habilitado: !enviando, maxLargo: 200)
                ForEach(avisos, id: \.self) { texto in
                    Text(texto)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ErrorEnHoja(texto: error)
                Text("Le avisamos. Sus retardos se miden con esta hora; lo que trabaje fuera de 10:00 a 18:00 es extra y se paga si se aprueba.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if dia?.programado == true {
                    NxSecondaryButton("Volver a su horario de siempre", enabled: !enviando, fullWidth: true) { volverAlDeSiempre() }
                }
                NxTextButton("Cambiar el de todos los días") { deSiempre = true }
                    .disabled(enviando)
            }
        }
        .sheet(isPresented: $deSiempre) {
            // Con otro horario de siempre, el día de esta hoja ya no es el que se leyó: se cierra y se vuelve a cargar.
            HorarioDeSiempreView(persona: persona) {
                onListo()
                dismiss()
            }
        }
        .onChange(of: nuevaEntrada) { _, _ in limpiar() }
        .onChange(of: nuevaSalida) { _, _ in limpiar() }
    }

    private var horas: some View {
        HStack(spacing: NxSpacing.s) {
            NxHoraCampo(label: "Entra", value: $nuevaEntrada, fondoEtiqueta: NxColors.elevada)
            NxHoraCampo(label: "Sale", value: $nuevaSalida, fondoEtiqueta: NxColors.elevada)
        }
        .disabled(enviando)
    }

    @ViewBuilder
    private var nuevaHoraDeSalida: some View {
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
    }

    private func limpiar() {
        error = nil
        avisos = []
    }

    private func guardar() {
        guard falta == nil else { return }
        let (como, entra, sale, nueva, texto) = (modo, nuevaEntrada, nuevaSalida, hora, motivo)
        let confirmado = !avisos.isEmpty
        cambiar { fecha in
            if como == .entrada {
                return try await HorariosRepository.shared.programar(
                    userId: persona.id, fecha: fecha, entrada: entra, salida: sale, motivo: texto, forzar: confirmado
                )
            }
            try await HorariosRepository.shared.cambiarSalida(
                userId: persona.id, fecha: fecha, hasta: nueva, motivo: texto, extender: como == .masTarde
            )
            return []
        }
    }

    private func volverAlDeSiempre() {
        cambiar { fecha in
            try await HorariosRepository.shared.quitar(userId: persona.id, fecha: fecha)
            return []
        }
    }

    /// Un cambio a la vez. `hacer` contesta los avisos por confirmar; sin avisos quedó guardado y la hoja se cierra.
    private func cambiar(_ hacer: @escaping (String) async throws -> [String]) {
        guard !enviando, let fecha = dia?.fecha else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                avisos = try await hacer(fecha)
                enviando = false
                if avisos.isEmpty {
                    onListo()
                    dismiss()
                }
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo cambiar el horario")
            }
        }
    }
}
