import SwiftUI

// MARK: - Equipo (Asistencia «Obra», 20-12-2026)
//
// La portada de «Equipo» para quien tiene gente a su cargo: arriba el mapa del equipo en vivo («7 con GPS · 1 sin señal»),
// el anillo «9/10 con entrada», quién sigue en jornada y quién no ha entrado, con «Escribir · Llamar · Justificar» ahí mismo.
// Debajo siguen, sin cambios, los filtros y la lista de personas (con su detalle, fotos y «Corregir»).
//
// Los datos son los de siempre: el estado de cada persona sale de las mismas filas que la lista (`vm.rows`) y el GPS de
// `gps/team` (solo dirección; a los demás el API contesta 403 y el mapa simplemente no se pinta). Nada se recalcula aquí.

// MARK: GPS del equipo

/// La última posición de quien tiene jornada abierta (`gps/team`), leída cada 30 s mientras la portada está a la vista.
@MainActor
final class AsistenciaGpsEquipoStore: ObservableObject {
    @Published private(set) var filas: [GpsTeamLocation] = []
    @Published private(set) var cargado = false

    func cargar() async {
        if let lista = try? await AsistenciasRepository.shared.gpsTeam() {
            filas = lista
            cargado = true
        }
    }

    /// Lee y se vuelve a leer cada 30 s hasta que la vista sale (la tarea se cancela sola).
    func seguir() async {
        while !Task.isCancelled {
            await cargar()
            try? await Task.sleep(nanoseconds: 30_000_000_000)
        }
    }

    var personas: [MapaEquipoRules.Persona] { MapaEquipoRules.personas(filas) }
}

// MARK: Portada del equipo

struct AsistenciaEquipoHero: View {
    let rows: [AttendanceDayRow]
    let esHoy: Bool
    /// Con mapa solo quien puede ver el GPS del equipo y solo hoy (`gps/team` es «ahora», no tiene día).
    let conMapa: Bool
    /// «Justificar falta» de una persona (`nil` = no se ofrece).
    let onJustificar: (AttendanceDayRow) -> (() -> Void)?

    @StateObject private var gps = AsistenciaGpsEquipoStore()
    @Environment(\.dynamicTypeSize) private var tamano

    private static let anillo: CGFloat = 116

    /// El universo de la portada: la gente a cargo, sin contarme (lo mío vive en la franja «Mi jornada»). El anillo, las
    /// leyendas, «Sin entrada» y la señal de GPS cuentan sobre este mismo grupo, para que las cifras no se contradigan.
    private var equipo: [AttendanceDayRow] {
        rows.filter { !$0.isMe }
    }

    private var resumen: AsistenciaPremiumReglas.ResumenEquipo {
        AsistenciaPremiumReglas.resumenEquipo(equipo.map { $0.estado })
    }

    /// Quien no ha entrado, en el orden de la lista.
    private var sinEntrada: [AttendanceDayRow] {
        equipo.filter { $0.estado == .ausente }
    }

    private var senal: AsistenciaPremiumReglas.SenalGps {
        AsistenciaPremiumReglas.senalGps(
            enJornada: equipo.filter { $0.estado == .presente }.map { $0.member.userId },
            conPunto: Set(gps.personas.map { $0.id })
        )
    }

    var body: some View {
        // Sin gente a cargo (solo yo en la lista) no hay equipo que resumir.
        if !equipo.isEmpty {
            VStack(spacing: 0) {
                if conMapa && esHoy { mapa }
                VStack(alignment: .leading, spacing: 16) {
                    resumenConAnillo
                    if !sinEntrada.isEmpty {
                        NxRowDivider()
                        sinEntradaBloque
                    }
                }
                .padding(NxSpacing.screenH)
            }
            .nxVidrio()
            .task(id: conMapa && esHoy) {
                if conMapa && esHoy { await gps.seguir() }
            }
        }
    }

    // MARK: Mapa

    private var mapa: some View {
        AsistenciaFranjaMapa {
            ZStack {
                AsistenciaMapaEquipoPortada(personas: gps.personas, alto: 150)
                AsistenciaCapaDeChips {
                    AsistenciaFilaChips {
                        AsistenciaChipTexto(texto: "Equipo en vivo", tono: .success)
                    }
                } abajo: {
                    AsistenciaFilaChips {
                        if gps.cargado && resumen.enJornada > 0 {
                            AsistenciaChipTexto(
                                texto: AsistenciaPremiumReglas.senalTexto(senal),
                                systemImage: AsisIcono.gps
                            )
                        }
                    }
                }
                .allowsHitTesting(false)
            }
        }
    }

    // MARK: Anillo y leyendas

    private var resumenConAnillo: some View {
        Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 14) {
                    anilloEquipo
                    leyendas
                }
            } else {
                HStack(alignment: .center, spacing: 18) {
                    anilloEquipo
                    leyendas
                }
            }
        }
    }

    private var anilloEquipo: some View {
        NxAnilloBrillo(avanceTiempo: resumen.avance, avanceEvidencia: nil, tamano: Self.anillo) {
            VStack(spacing: 0) {
                Text(resumen.cifra)
                    .font(NxV2Type.cifra)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text("con entrada")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 18)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(resumen.conEntrada) de \(resumen.total) personas con entrada")
    }

    private var leyendas: some View {
        VStack(alignment: .leading, spacing: 12) {
            if esHoy {
                AsistenciaLeyenda(
                    titulo: "En jornada",
                    valor: "\(resumen.enJornada) ahora",
                    pie: resumen.completaron > 0 ? "Completaron \(resumen.completaron)" : nil
                )
            } else {
                AsistenciaLeyenda(
                    titulo: "Con entrada",
                    valor: AsistenciaPremiumReglas.personasTexto(resumen.conEntrada),
                    pie: resumen.completaron > 0 ? "Completaron \(resumen.completaron)" : nil
                )
            }
            AsistenciaLeyenda(
                titulo: "Sin entrada",
                valor: resumen.sinEntrada == 0 ? "Nadie" : AsistenciaPremiumReglas.personasTexto(resumen.sinEntrada),
                pie: AsistenciaPremiumReglas.nombresTexto(sinEntrada.map { CoreFormat.shortName($0.member.displayName) })
            )
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Sin entrada

    /// Hasta tres personas con «Escribir · Llamar · Justificar»; el resto se atiende desde el filtro «Sin entrada».
    private var sinEntradaBloque: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Sin entrada")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            ForEach(Array(sinEntrada.prefix(3))) { row in
                filaSinEntrada(row)
            }
        }
    }

    private func filaSinEntrada(_ row: AttendanceDayRow) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                NxAvatar(nombre: row.member.displayName, size: 36)
                VStack(alignment: .leading, spacing: 1) {
                    Text(row.member.displayName)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(AttendanceUx.notaSinEntrada(trabajando: row.trabajandoSinEntrada))
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            AsisFlowLayout(horizontal: 8, vertical: 8) {
                EscribirBoton(userId: row.member.userId, contorno: true)
                LlamarBoton(telefono: row.member.telefono, contorno: true)
                if let justificar = onJustificar(row) {
                    Button(action: justificar) {
                        Text("Justificar")
                            .font(NxType.labelLarge)
                            .foregroundStyle(NxColors.brandText)
                            .lineLimit(1)
                            .padding(.horizontal, 16)
                            .frame(minHeight: NxMetrics.minTap)
                            .overlay(
                                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                            )
                            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Justificar falta de \(row.member.displayName)")
                }
            }
        }
    }
}

// MARK: Mi jornada, de pasada

/// Para quien manda gente y también checa: «Aún no registras tu entrada» con el botón ahí mismo, o «En jornada desde las …» con
/// el cierre, y debajo lo que dijo el servidor (también «Sin señal: tu entrada se enviará…»), el motivo y las checadas con aviso.
/// Con la jornada completada, justificada, de otro día o cuando se ve otro día sale la tarjeta de siempre (`MiJornadaCard`).
/// Lo demás de su día (mapa, anillo, línea del día) vive en Inicio: aquí no se suma otra pestaña.
struct AsistenciaMiDiaFranja: View {
    @ObservedObject var vm: AttendanceVM
    let onMark: (String) -> Void

    @ObservedObject private var tracker = ShiftGpsTracker.shared

    /// Hoy, sin jornada abierta de otro día y con algo que marcar.
    private var activa: Bool {
        vm.isToday && !vm.openedOnAnotherDay && (vm.canMarkEntry || vm.canMarkExit)
    }

    var body: some View {
        if vm.canRegisterSelf {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                LocationPermissionBanner(
                    message: "La asistencia registra tu GPS al marcar entrada o salida.",
                    requestOnAppear: true
                )
                if activa {
                    franja
                } else {
                    MiJornadaCard(vm: vm, onMark: onMark)
                }
                if tracker.isTracking {
                    GpsJornadaAviso(onDetener: { Task { await vm.detenerGpsManual() } })
                }
            }
        }
    }

    private var franja: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Maqueta aprobada 21-12: el dibujo de Asistencia, el estado en verde y la hora grande; el cierre en rojo.
            HStack(alignment: .center, spacing: 12) {
                NxIconoTintado(clave: "asistencia", lado: 46)
                VStack(alignment: .leading, spacing: 2) {
                    if vm.canMarkEntry {
                        Text("Aún no registras tu entrada")
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        HStack(spacing: 6) {
                            Circle().fill(NxColors.success).frame(width: 7, height: 7).accessibilityHidden(true)
                            Text("En jornada")
                                .font(NxV2Type.notaFuerte)
                                .foregroundStyle(NxColors.successText)
                        }
                        TimelineView(.periodic(from: .now, by: 30)) { context in
                            Text(AsistenciaFranjaTexto.desde(inicioIso: vm.inicioIso, ahora: NxClock.resolve(context.date)))
                                .font(.system(size: 19, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
            if vm.canMarkEntry {
                NxBotonMarca(
                    vm.checkInLoading ? "Registrando…" : "Registrar entrada",
                    systemImage: AsisIcono.entrada,
                    loading: vm.checkInLoading,
                    // Con la entrada ya en la cola del teléfono (sin señal) no se ofrece otra.
                    enabled: vm.canMarkEntry && !vm.entradaEnCola
                ) {
                    onMark("entrada")
                }
            } else {
                NxSecondaryButton(
                    vm.checkInLoading ? "Registrando…" : "Cerrar mi jornada",
                    loading: vm.checkInLoading,
                    enabled: vm.canMarkExit && !vm.salidaEnCola,
                    fullWidth: true,
                    tint: NxColors.dangerText
                ) {
                    onMark("salida")
                }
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
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(NxColors.borderSubtle, lineWidth: 0.5))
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
