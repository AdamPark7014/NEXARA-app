import SwiftUI

// Las hojas de «Vacaciones y permisos»: pedir, los días de una persona, dar días a varias, la ficha de una ausencia y lo que
// no se pudo dar. El error de un envío sale dentro de la hoja abierta, que no se cierra ni pierde lo llenado.

/// Chips para elegir uno, en renglones.
struct OpcionesEnChips<Valor: Hashable>: View {
    let opciones: [(valor: Valor, texto: String)]
    let elegida: Valor
    let onElegir: (Valor) -> Void

    var body: some View {
        CoreFlowLayout(spacing: 8) {
            ForEach(opciones, id: \.valor) { opcion in
                NxFilterPill(label: opcion.texto, selected: opcion.valor == elegida) { onElegir(opcion.valor) }
            }
        }
    }
}

private struct Nota: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Un error dentro de una hoja.
struct ErrorEnHoja: View {
    let texto: String?

    var body: some View {
        if let texto {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
                .nxSeVe(texto)
        }
    }
}

private struct HorasView: View {
    @Binding var horas: HorasDePermiso
    let habilitado: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: NxSpacing.s) {
                NxHoraCampo(label: "Se va", value: $horas.desde, fondoEtiqueta: NxColors.elevada)
                NxHoraCampo(label: "Regresa", value: $horas.hasta, fondoEtiqueta: NxColors.elevada)
            }
            .disabled(!habilitado)
            if horas.hasta == "18:00" {
                Text("18:00 es la salida: ya no regresa.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .padding(.leading, 16)
            }
        }
    }
}

struct PedirDiasView: View {
    @ObservedObject var modelo: AusenciasModelo

    @State private var que = AusenciasReglas.Que.vacaciones
    @State private var conGoce = true
    @State private var mes = AusenciasReglas.mes(de: AttendanceClock.dayString(NxClock.now))
    @State private var fechas: Set<String> = []
    @State private var horas = HorasDePermiso(desde: "16:00", hasta: "18:00")
    @State private var motivo = ""

    private var falta: String? { AusenciasReglas.faltaParaPedir(que, elegidos: fechas, horas: horas, motivo: motivo) }

    var body: some View {
        NxSheet(
            title: "Pedir días o permiso",
            actionLabel: que.boton,
            actionEnabled: falta == nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                OpcionesEnChips(opciones: AusenciasReglas.Que.allCases.map { (valor: $0, texto: $0.rawValue) }, elegida: que) { nuevo in
                    que = nuevo
                    // Un permiso por horas es de un solo día.
                    if nuevo == .horas { fechas = Set(fechas.sorted().prefix(1)) }
                }
                CalendarioDeDias(
                    mes: mes,
                    onMes: { mes = $0 },
                    elegidos: fechas,
                    onTocar: { dia in
                        if que == .horas {
                            fechas = [dia]
                        } else if fechas.remove(dia) == nil {
                            fechas.insert(dia)
                        }
                    },
                    // Una incapacidad se avisa después de que empezó.
                    minimo: que == .incapacidad ? nil : AttendanceClock.dayString(NxClock.now)
                )
                if !fechas.isEmpty { Nota(texto: AusenciasReglas.enPalabras(fechas)) }
                if que != .incapacidad, let aviso = AusenciasReglas.avisoDeDomingo(fechas) { Nota(texto: aviso) }
                if que == .horas { HorasView(horas: $horas, habilitado: !modelo.enviando) }
                if que == .horas || que == .dia {
                    OpcionesEnChips(opciones: [(valor: true, texto: "Con goce"), (valor: false, texto: "Sin goce")], elegida: conGoce) {
                        conGoce = $0
                    }
                }
                CampoDelineado(
                    etiqueta: que == .vacaciones ? "Motivo (opcional)" : "Motivo",
                    texto: $motivo,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 500
                )
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }

    private func enviar() {
        guard falta == nil else { return }
        modelo.pedir(
            tipo: AusenciasReglas.tipo(de: que, conGoce: conGoce),
            fechas: fechas,
            horas: que == .horas ? horas : nil,
            motivo: motivo,
            onFaltan: { fechas = $0 }
        )
    }
}

struct PersonaAusenciasView: View {
    @ObservedObject var modelo: AusenciasModelo
    let persona: PersonaAusencias

    private var suyas: [Ausencia] { AusenciasReglas.delMes(modelo.equipo?.ausencias, userId: persona.id, mes: modelo.mes) }

    private var ocupados: [String: String] {
        var salida: [String: String] = [:]
        for a in suyas { for dia in AusenciasReglas.diasDe(a) { salida[dia] = a.etiqueta ?? "Ocupado" } }
        return salida
    }

    var body: some View {
        let puede = persona.puedeAsignar == true
        let elegidos = modelo.eleccion[persona.id] ?? []
        NxSheet(
            title: persona.nombre ?? "Días",
            cancelLabel: "Cerrar",
            actionLabel: puede ? "Dar días" : nil,
            actionEnabled: !elegidos.isEmpty,
            disabledReason: puede && elegidos.isEmpty ? "Toca los días que le quieres dar" : nil,
            size: .alta,
            onCancel: { modelo.cerrar() },
            onAction: puede ? { modelo.hoja = .dar } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if suyas.isEmpty {
                    Nota(texto: "No tiene vacaciones ni permisos este mes.")
                } else {
                    NxFormGroup {
                        ForEach(Array(suyas.enumerated()), id: \.element.id) { i, a in
                            if i > 0 { NxInsetDivider() }
                            NxFila(
                                titulo: a.etiqueta ?? "",
                                subtitulo: AusenciasReglas.cuando(a),
                                chevron: true,
                                onClick: { modelo.hoja = .ficha(a, nombre: persona.nombre ?? "", puedeQuitar: puede) }
                            )
                        }
                    }
                }
                if puede {
                    CalendarioDeDias(
                        mes: modelo.mes,
                        onMes: { modelo.mover(a: $0) },
                        elegidos: elegidos,
                        onTocar: { modelo.alternar(persona.id, $0) },
                        ocupados: ocupados
                    )
                    if !elegidos.isEmpty {
                        Nota(texto: AusenciasReglas.enPalabras(elegidos))
                        NxSecondaryButton("Elegir a alguien más", fullWidth: true) { modelo.cerrar() }
                    }
                } else if modelo.equipo?.administra == true {
                    Nota(texto: "Tus propios días los aprueba dirección. Pídelos en «Lo mío».")
                }
            }
        }
    }
}

struct DarDiasView: View {
    @ObservedObject var modelo: AusenciasModelo

    @State private var tipo = AusenciasReglas.vacaciones
    @State private var porHoras = false
    @State private var horas = HorasDePermiso(desde: "16:00", hasta: "18:00")
    @State private var motivo = ""

    private var conHoras: Bool { porHoras && AusenciasReglas.admiteHoras(tipo) }
    private var falta: String? { conHoras ? AusenciasReglas.horasMal(horas) : nil }

    var body: some View {
        NxSheet(
            title: "Dar \(AusenciasReglas.cuantos(modelo.diasElegidos))",
            actionLabel: "Dar",
            actionEnabled: falta == nil && modelo.diasElegidos > 0 && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.dar(tipo: tipo, horas: conHoras ? horas : nil, motivo: motivo) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    let elegidas = modelo.eleccion.keys.sorted()
                    ForEach(Array(elegidas.enumerated()), id: \.element) { i, id in
                        if i > 0 { NxInsetDivider() }
                        let fechas = modelo.eleccion[id] ?? []
                        NxFila(
                            titulo: modelo.equipo?.personas?.first { $0.id == id }?.nombre ?? "",
                            subtitulo: "\(AusenciasReglas.enPalabras(fechas)) · \(AusenciasReglas.cuantos(fechas.count))"
                        )
                    }
                }
                OpcionesEnChips(opciones: AusenciasReglas.tipos.map { (valor: $0.clave, texto: $0.texto) }, elegida: tipo) { tipo = $0 }
                if let nota = AusenciasReglas.tipos.first(where: { $0.clave == tipo })?.nota { Nota(texto: nota) }
                if AusenciasReglas.admiteHoras(tipo) {
                    OpcionesEnChips(opciones: [(valor: false, texto: "Todo el día"), (valor: true, texto: "Unas horas")], elegida: porHoras) {
                        porHoras = $0
                    }
                    if porHoras { HorasView(horas: $horas, habilitado: !modelo.enviando) }
                }
                CampoDelineado(etiqueta: "Motivo (opcional)", texto: $motivo, habilitado: !modelo.enviando, maxLargo: 300)
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }
}

struct FichaAusenciaView: View {
    @ObservedObject var modelo: AusenciasModelo
    let ausencia: Ausencia
    /// nil = es de quien mira.
    let nombre: String?
    let puedeQuitar: Bool

    @State private var rechazando = false
    @State private var motivo = ""

    private var comoVa: String {
        switch ausencia.estado {
        case "PENDING": return "Falta que lo aprueben."
        case "REJECTED": return (ausencia.motivoRechazo ?? "").isEmpty ? "No se aprobó." : "No se aprobó: \(ausencia.motivoRechazo ?? "")"
        case "APPROVED": return (ausencia.decidio ?? "").isEmpty ? "Aprobado." : "Lo aprobó \(ausencia.decidio ?? "")."
        default: return "Cancelado."
        }
    }

    var body: some View {
        NxSheet(
            title: ausencia.etiqueta ?? "Permiso",
            cancelLabel: "Cerrar",
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 4) {
                    if let nombre, !nombre.isEmpty {
                        Text(nombre).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
                    }
                    Text(AusenciasReglas.cuando(ausencia)).font(NxType.titleMedium).foregroundStyle(NxColors.fg)
                    if let porque = ausencia.motivo, !porque.isEmpty {
                        Text(porque)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Nota(texto: comoVa)
                ErrorEnHoja(texto: modelo.errorEnvio)
                acciones
                if ausencia.estado == "APPROVED" || ausencia.estado == "REJECTED" {
                    CorregirBoton(modulo: .permiso, registro: String(ausencia.id), version: ausencia.estado ?? "") {
                        Task {
                            if nombre == nil { await modelo.cargarMio() } else { await modelo.cargarEquipo() }
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var acciones: some View {
        let libre = !modelo.enviando
        if ausencia.puedeDecidir == true && rechazando {
            CampoDelineado(etiqueta: "Por qué no se aprueba", texto: $motivo, habilitado: libre, maxLargo: 300)
            let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
            NxPrimaryButton("Rechazar", loading: modelo.enviando, enabled: libre && limpio.count >= 3) {
                modelo.decidir(ausencia, aprobar: false, motivo: limpio)
            }
            NxSecondaryButton("Volver", enabled: libre, fullWidth: true) { rechazando = false }
        } else if ausencia.puedeDecidir == true {
            NxPrimaryButton("Aprobar", loading: modelo.enviando, enabled: libre) {
                modelo.decidir(ausencia, aprobar: true, motivo: nil)
            }
            NxSecondaryButton("Rechazar", enabled: libre, fullWidth: true) { rechazando = true }
        } else if nombre == nil && ausencia.estado == "PENDING" {
            NxSecondaryButton("Cancelar solicitud", loading: modelo.enviando, enabled: libre, fullWidth: true) { modelo.cancelar(ausencia) }
        } else if puedeQuitar && ausencia.estado == "APPROVED" {
            NxSecondaryButton(
                ausencia.desde == ausencia.hasta ? "Quitar" : "Quitar todos los días",
                loading: modelo.enviando,
                enabled: libre,
                fullWidth: true,
                tint: NxColors.dangerText
            ) { modelo.quitar(ausencia) }
        }
    }
}

struct DiasOmitidosView: View {
    @ObservedObject var modelo: AusenciasModelo
    let omitidos: [DiaOmitido]

    var body: some View {
        NxSheet(title: "Hubo días que no se dieron", cancelLabel: "Cerrar", onCancel: { modelo.cerrar() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Nota(texto: "Lo demás ya quedó guardado y avisado.")
                NxFormGroup {
                    ForEach(Array(omitidos.enumerated()), id: \.offset) { i, o in
                        if i > 0 { NxInsetDivider() }
                        NxFila(titulo: o.nombre ?? "", subtitulo: "\(HorariosReglas.diaConMayuscula(o.fecha)): \(o.motivo ?? "")")
                    }
                }
            }
        }
    }
}
