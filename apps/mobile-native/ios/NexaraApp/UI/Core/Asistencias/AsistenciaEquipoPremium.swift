import SwiftUI

// MARK: - Equipo (maqueta v4, 24-12-2026)
//
// Las cifras del día en una tira («12 con entrada · 2 sin entrada · 1 en comida»; tocar una filtra) y la gente en listas por
// estado: primero quien no ha entrado, con «Justificar» ahí mismo, y luego quien está en jornada, con sus horas a la derecha.
// El mapa en vivo vive en Inicio y en «Trayectoria». Nada se recalcula: las cifras salen de las mismas filas que las listas.

// MARK: Cifras y secciones

enum AsistenciaEquipoListas {
    static let conEntrada = "con"
    static let sinEntrada = "sin"
    static let conRetardo = "tarde"
    static let enComida = "comida"
    static let salieron = "salieron"

    /// Cuántas personas se ven por sección antes de «Ver los N».
    static let limite = 6

    struct Seccion: Identifiable, Equatable {
        let estado: AttendanceEstado
        let titulo: String
        var id: String { estado.rawValue }
    }

    /// El orden de las secciones: primero lo que pide atención.
    static let secciones: [Seccion] = [
        Seccion(estado: .ausente, titulo: "Sin entrada"),
        Seccion(estado: .sinSalida, titulo: "Sin salida"),
        Seccion(estado: .presente, titulo: "En jornada"),
        Seccion(estado: .completo, titulo: "Ya salieron"),
        Seccion(estado: .justificada, titulo: "Falta justificada"),
    ]

    /// Las secciones que tocan con ese filtro (`nil` = todas).
    static func secciones(filtro: String?) -> [Seccion] {
        switch filtro {
        case conEntrada: return secciones.filter { $0.estado != .ausente && $0.estado != .justificada }
        case sinEntrada: return secciones.filter { $0.estado == .ausente }
        case salieron: return secciones.filter { $0.estado == .completo }
        default: return secciones
        }
    }

    /// Al pie de las cifras: cuántos checaron lejos, sin contarlos renglón por renglón. `nil` si nadie.
    static func pieDeCifras(fueraDeSitio lejos: Int) -> String? {
        if lejos <= 0 { return nil }
        return lejos == 1 ? "1 persona checó fuera de sitio" : "\(lejos) personas checaron fuera de sitio"
    }

    /// Con entrada, sin entrada, cuántos llegaron tarde (solo si hubo) y «en comida» si se sabe (solo hoy); si no, cuántos ya salieron.
    static func cifras(_ estados: [AttendanceEstado], tarde: Int = 0, enComida comiendo: Int?) -> [NxMetric] {
        guard !estados.isEmpty else { return [] }
        let con = estados.filter { $0 != .ausente && $0 != .justificada }.count
        let sin = estados.filter { $0 == .ausente }.count
        let tercera = comiendo.map { NxMetric(clave: enComida, etiqueta: "En comida", valor: "\($0)") }
            ?? NxMetric(clave: salieron, etiqueta: "Ya salieron", valor: "\(estados.filter { $0 == .completo }.count)")
        var cifras = [
            NxMetric(clave: conEntrada, etiqueta: "Con entrada", valor: "\(con)"),
            NxMetric(clave: sinEntrada, etiqueta: "Sin entrada", valor: "\(sin)", color: sin > 0 ? NxColors.dangerText : nil),
        ]
        if tarde > 0 { cifras.append(NxMetric(clave: conRetardo, etiqueta: "Tarde", valor: "\(tarde)", color: NxColors.warningText)) }
        cifras.append(tercera)
        return cifras
    }
}

// MARK: Mi entrada, de pasada

/// Para quien manda gente y también checa: en «Equipo» solo aparece mientras no ha registrado su entrada, con el botón ahí mismo
/// (el resto de su día vive en «Mía»), o si dejó abierta la jornada de otro día.
struct AsistenciaMiDiaFranja: View {
    @ObservedObject var vm: AttendanceVM
    let onMark: (String) -> Void

    private var visible: Bool {
        vm.canRegisterSelf && vm.isToday && !vm.jornadaPorSaber && (vm.openedOnAnotherDay || (vm.canMarkEntry && vm.miFalta == nil))
    }

    var body: some View {
        if visible {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                LocationPermissionBanner(
                    message: "La asistencia registra tu GPS al marcar entrada o salida.",
                    requestOnAppear: true
                )
                if vm.openedOnAnotherDay {
                    MiJornadaCard(vm: vm, onMark: onMark)
                } else {
                    franja
                }
            }
        }
    }

    private var franja: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                NxIconoTintado(clave: "asistencia", lado: 46)
                VStack(alignment: .leading, spacing: 2) {
                    Text(vm.jornadaSinLeer ? "No se pudo leer tu jornada" : "Aún no registras tu entrada")
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(vm.jornadaSinLeer ? "Si ya registraste tu entrada, no la repitas." : "Se guardan tu foto y el lugar")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
            if vm.jornadaSinLeer, let error = vm.mineError {
                NxRefreshErrorBanner(message: error, onRetry: { Task { await vm.loadMine() } })
            }
            NxBotonMarca(
                ChecadaEnCola.letrero("entrada", registrando: vm.checkInLoading, enCola: vm.entradaEnCola),
                systemImage: AsisIcono.entrada,
                loading: vm.checkInLoading,
                // Con la entrada ya en la cola del teléfono (sin señal) no se ofrece otra.
                enabled: vm.canMarkEntry && !vm.entradaEnCola
            ) {
                onMark("entrada")
            }
            if let aviso = MotivosAvisoRules.avisoDelDia(
                esHoy: vm.isToday,
                jornadaAbierta: vm.isOpen,
                hayEntrada: vm.hasEntryToday
            ) {
                MotivoAvisoFranja(aviso: aviso)
            }
            AsistenciaPieDelDia(vm: vm)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }
}

/// «Desde las 08:52 · 4 h 12 min» (maqueta 21-12; igual que Android `AsistenciaFranjaTexto`).
enum AsistenciaFranjaTexto {
    static func desde(inicioIso: String?, ahora: Date) -> String {
        let hora = AttendanceClock.shortTime(inicioIso)
        guard let inicio = AttendanceClock.parse(inicioIso) else { return "Desde las \(hora)" }
        let minutos = max(0, Int(ahora.timeIntervalSince(inicio) / 60))
        let lapso = minutos >= 60 ? "\(minutos / 60) h \(minutos % 60) min" : "\(minutos) min"
        return "Desde las \(hora) · \(lapso)"
    }
}
