import SwiftUI

// MARK: - Mi día (maqueta v4, 24-12-2026)
//
// Una tarjeta compacta (el dibujo de Asistencia, el estado, la hora grande y su botón) y dos listas: «Hoy» (entrada, comida,
// salida, ubicación y «Corregir mi jornada») y «Esta semana». Sin mapa ni anillo: el recorrido vive en «Trayectoria».
// Otro día, falta justificada o una jornada abierta de hace más de 24 h siguen con `MiJornadaCard`.
//
// Nada cambia de lo que se registra ni de quién ve qué: `onMark("entrada" | "salida")` es el mismo camino de permiso, cámara y
// confirmación de siempre.

// MARK: - La semana (modelo)

/// La semana de lunes a viernes de `attendance/range` (lo propio), leída una vez y de ahí al «Historial».
@MainActor
final class AsistenciaSemanaModelo: ObservableObject {
    @Published private(set) var lunes: Date
    @Published private(set) var dias: [AsistenciaPremiumReglas.DiaHistorial] = []
    @Published private(set) var cargando = false
    @Published private(set) var error: String?
    @Published private(set) var cargadaAlgunaVez = false

    init() {
        lunes = PerfilV2Rules.lunesDe(NxClock.now)
    }

    var esSemanaActual: Bool { lunes == PerfilV2Rules.lunesDe(NxClock.now) }

    var resumen: AsistenciaPremiumReglas.ResumenSemana { AsistenciaPremiumReglas.resumenSemana(dias) }

    /// Una semana hacia atrás (-1) o hacia adelante (+1); no pasa de la actual.
    func mover(_ semanas: Int) async {
        guard let nuevo = AttendanceClock.calendar.date(byAdding: .day, value: 7 * semanas, to: lunes) else { return }
        if nuevo > PerfilV2Rules.lunesDe(NxClock.now) { return }
        lunes = nuevo
        // Los días de la semana anterior no se quedan a la vista bajo el título de la nueva.
        dias = []
        cargadaAlgunaVez = false
        error = nil
        await cargar()
    }

    func cargar() async {
        let pedido = lunes
        guard let viernes = AttendanceClock.calendar.date(byAdding: .day, value: 4, to: pedido) else { return }
        cargando = true
        error = nil
        defer { cargando = false }
        do {
            let rango = try await ConsoleRepository.shared.attendanceRangeItem(
                from: AttendanceClock.dayString(pedido),
                to: AttendanceClock.dayString(viernes),
                hierarchy: false
            )
            // Si mientras tanto se cambió de semana, esta respuesta ya no sirve.
            guard pedido == lunes else { return }
            dias = AsistenciaPremiumReglas.semana(
                lunes: pedido,
                hoy: NxClock.now,
                registros: AsistenciaPremiumReglas.registros(desde: rango.raw)
            )
            cargadaAlgunaVez = true
        } catch {
            guard pedido == lunes else { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar tu historial")
        }
    }
}

// MARK: - Mi día

struct AsistenciaMiDiaView: View {
    @ObservedObject var vm: AttendanceVM
    /// `entrada` / `salida`: el camino de siempre (permiso, cámara y confirmación).
    let onMark: (String) -> Void

    @ObservedObject private var tracker = ShiftGpsTracker.shared
    @StateObject private var posicion = AsistenciaPosicionModelo()
    @StateObject private var datos = AsistenciaDiaStore()
    @StateObject private var semana = AsistenciaSemanaModelo()
    @Environment(\.scenePhase) private var scenePhase
    @State private var verHistorial = false

    private enum Fase {
        case sinEntrada, enJornada, completada, justificada
    }

    private var fase: Fase {
        if vm.isOpen { return .enJornada }
        if vm.hasExitToday && vm.hasEntryToday { return .completada }
        if vm.miFalta != nil { return .justificada }
        return .sinEntrada
    }

    private var entradaFecha: Date? { AttendanceClock.parse(vm.inicioIso) }

    private var salidaIso: String? {
        vm.myPunches
            .filter { !$0.isEntry }
            .max { (AttendanceClock.parse($0.timestamp) ?? .distantPast) < (AttendanceClock.parse($1.timestamp) ?? .distantPast) }?
            .timestamp
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            LocationPermissionBanner(
                message: "La asistencia registra tu GPS al marcar entrada o salida.",
                requestOnAppear: true
            )
            hero
            if vm.isToday && fase != .justificada && !vm.openedOnAnotherDay {
                // Maqueta v4 (21-12): «Hoy» y «Esta semana» en lenguaje de lista. Comidas, Horarios y Trayecto viven en los chips de arriba.
                if !vm.jornadaSinLeer && !vm.jornadaPorSaber { listaHoy }
                listaSemana
            } else {
                corregir(comoFila: false)
            }
        }
        .navigationDestination(isPresented: $verHistorial) {
            AsistenciaHistorialView()
                .nxBrandNavBar(title: "Mi historial")
        }
        .task { await posicion.seguir() }
        // Al volver a la app (tras dar el permiso en Ajustes o en el aviso) el chip no espera al siguiente tic.
        .onChange(of: scenePhase) { _, fase in
            if fase == .active { posicion.leerGuardada() }
        }
        .task(id: vm.isOpen) {
            await datos.cargar()
            await semana.cargar()
        }
    }

    // MARK: Hero

    /// Hay entrada de hoy, la jornada ya no está abierta y no hay salida (la cerró el sistema, o la corrigieron): no es «aún no
    /// registras tu entrada». Se queda con la tarjeta de siempre, que dice «Ya registraste tu entrada de hoy.».
    private var entradaSinJornada: Bool {
        vm.hasEntryToday && !vm.isOpen && !vm.hasExitToday
    }

    @ViewBuilder
    private var hero: some View {
        if vm.isToday && vm.jornadaPorSaber {
            NxSkeletonList(itemCount: 1, itemHeight: 132)
        } else if !vm.isToday || vm.openedOnAnotherDay || entradaSinJornada {
            MiJornadaCard(vm: vm, onMark: onMark)
        } else {
            switch fase {
            case .sinEntrada:
                heroEntrada
            case .enJornada:
                heroJornada
            case .completada:
                heroCompletada
            case .justificada:
                MiJornadaCard(vm: vm, onMark: onMark)
            }
        }
    }

    /// El dibujo de Asistencia, el estado en verde (si hay), la línea grande y una de apoyo.
    private func cabeza(estado: String?, titulo: String, pie: String?) -> some View {
        HStack(alignment: .center, spacing: 12) {
            NxIconoTintado(clave: "asistencia", lado: 48)
            VStack(alignment: .leading, spacing: 2) {
                if let estado {
                    HStack(spacing: 6) {
                        Circle().fill(NxColors.successText).frame(width: 7, height: 7)
                        Text(estado)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.successText)
                    }
                }
                Text(titulo)
                    .font(NxFont.titulo(19, relativeTo: .title3))
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                if let pie, !pie.isEmpty {
                    Text(pie)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var avisoDelDia: some View {
        if let aviso = MotivosAvisoRules.avisoDelDia(
            esHoy: vm.isToday,
            jornadaAbierta: vm.isOpen,
            hayEntrada: vm.hasEntryToday
        ) {
            MotivoAvisoFranja(aviso: aviso)
        }
    }

    // MARK: Antes de la entrada

    private var heroEntrada: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let error = vm.mineError, vm.jornadaSinLeer {
                cabeza(estado: nil, titulo: "No se pudo leer tu jornada", pie: "Si ya registraste tu entrada, no la repitas.")
                NxRefreshErrorBanner(message: error, onRetry: { Task { await vm.loadMine() } })
            } else {
                cabeza(estado: nil, titulo: "Aún no registras tu entrada", pie: "Se guardan tu foto y el lugar")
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
            if let aviso = AsistenciaPremiumReglas.avisoPrecision(posicion.precisionM) {
                AsisIconText(
                    text: aviso,
                    systemImage: AsisIcono.error,
                    fontSize: 13,
                    color: NxColors.warningText,
                    iconSize: 16
                )
            }
            avisoDelDia
            AsistenciaPieDelDia(vm: vm)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    // MARK: En jornada

    private var heroJornada: some View {
        TimelineView(.periodic(from: .now, by: 30)) { contexto in
            let ahora = NxClock.resolve(contexto.date)
            VStack(alignment: .leading, spacing: 14) {
                cabeza(
                    estado: "En jornada",
                    titulo: AsistenciaFranjaTexto.desde(inicioIso: vm.inicioIso, ahora: ahora),
                    pie: "Al terminar se guardan tu foto y el lugar"
                )
                botonesDeJornada
                avisoDelDia
                AsistenciaPieDelDia(vm: vm)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .nxVidrio()
    }

    /// «Comida» (abre Comidas) y «Terminar jornada» (la hoja «Tu salida»), mitad y mitad como en Inicio. Uno junto al otro; si no caben, en columna.
    private var botonesDeJornada: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                botonComida
                botonCerrar
            }
            VStack(spacing: 10) {
                botonComida
                botonCerrar
            }
        }
    }

    private var botonComida: some View {
        NxSecondaryButton("Comida", systemImage: AsisIcono.comida, fullWidth: true, tint: NxColors.fg) {
            NxHaptics.tick()
            vm.tab = .comidas
        }
    }

    private var botonCerrar: some View {
        NxSecondaryButton(
            ChecadaEnCola.letrero("salida", registrando: vm.checkInLoading, enCola: vm.salidaEnCola),
            loading: vm.checkInLoading,
            enabled: vm.canMarkExit && !vm.salidaEnCola,
            fullWidth: true,
            tint: NxColors.dangerText
        ) {
            onMark("salida")
        }
    }

    // MARK: Completada

    private var heroCompletada: some View {
        let entrada = entradaFecha
        let salida = AttendanceClock.parse(salidaIso)
        var titulo = "Hasta mañana"
        if let entrada, let salida {
            let trabajados = AsistenciaPremiumReglas.trabajadosSegundos(entrada: entrada, salida: salida, ahora: NxClock.now)
            titulo = "\(AttendanceClock.shortTime(entrada)) a \(AttendanceClock.shortTime(salida)) · \(NxFormat.duracion(segundos: trabajados))"
        }
        return VStack(alignment: .leading, spacing: 14) {
            cabeza(estado: "Jornada completada", titulo: titulo, pie: nil)
            AsistenciaPieDelDia(vm: vm)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    private var botonActualizar: some View {
        NxBotonDeFila(titulo: posicion.actualizando ? "Buscando…" : "Actualizar", habilitado: !posicion.actualizando) {
            Task { await posicion.actualizar() }
        }
        .accessibilityLabel("Actualizar ubicación")
        .accessibilityHint("Vuelve a leer tu posición y su precisión")
    }

    /// Poner o cambiar una checada de hoy o de los seis días anteriores.
    private func corregir(comoFila: Bool) -> some View {
        CorregirBoton(
            modulo: .asistencia,
            registro: AttendanceClock.today(),
            dias: CorregirReglas.dias(hoy: AttendanceClock.today()),
            etiqueta: "Corregir mi jornada",
            comoFila: comoFila,
            onHecho: { Task { await vm.refresh(initial: false) } }
        )
    }

    // MARK: Hoy (lista)

    private var listaHoy: some View {
        let filas = AsistenciaPremiumReglas.filasHoy(
            entrada: entradaFecha,
            comida: datos.comida,
            salida: AttendanceClock.parse(salidaIso),
            ahora: NxClock.now,
            ventanaComida: datos.ventanaComida,
            finComida: datos.finComida
        )
        return NxSeccionMaqueta("Hoy", identificador: "asistencia-hoy") {
            NxAgrupada(vidrio: true) {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                    if i > 0 { NxAgrupadaDivisor() }
                    filaLista(fila)
                }
                if let ubicacion = filaUbicacion {
                    NxAgrupadaDivisor()
                    ubicacion
                }
                corregir(comoFila: true)
                NxAgrupadaDivisor()
                NavigationLink {
                    AusenciasView().nxBrandNavBar(title: "Vacaciones y permisos")
                } label: {
                    NxFilaMaqueta(.dibujo("asistencia"), titulo: "Pedir permiso o vacaciones", subtitulo: "Salir antes, unas horas o varios días")
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("asistencia-pedir-permiso")
            }
        }
    }

    /// La ubicación (antes en el mapa): permiso, precisión y «GPS activo», con «Actualizar».
    private var filaUbicacion: AnyView? {
        let estado = AsistenciaPremiumReglas.estadoUbicacion(
            permiso: posicion.permiso,
            hayPunto: posicion.punto != nil,
            metros: posicion.precisionM
        )
        let precision = AsistenciaPremiumReglas.precisionTexto(posicion.precisionM)
        if tracker.isTracking {
            return AnyView(
                NxFilaMaqueta(.dibujo("operativo"), titulo: "Compartiendo tu ubicación", subtitulo: "Se apaga sola al terminar") {
                    NxBotonDeFila(titulo: "Detener") { Task { await vm.detenerGpsManual() } }
                }
            )
        }
        return AnyView(
            NxFilaMaqueta(.dibujo("operativo"), titulo: estado.texto, subtitulo: precision) {
                botonActualizar
            }
        )
    }

    private func filaLista(_ fila: AsistenciaPremiumReglas.FilaLista) -> some View {
        let color: Color = {
            switch fila.tono {
            case .marca: return NxColors.brandText
            case .normal: return NxColors.fg
            case .apagado: return NxColors.muted
            }
        }()
        return NxFilaMaqueta(.dibujo(fila.dibujo), titulo: fila.titulo, subtitulo: fila.subtitulo) {
            NxValorFila(valor: fila.valor, color: color)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("asistencia-fila-\(fila.id)")
    }

    // MARK: Esta semana (lista)

    private var listaSemana: some View {
        NxSeccionMaqueta("Esta semana", accion: "Ver historial", identificador: "asistencia-semana", onAccion: abrirHistorial) {
            NxAgrupada(vidrio: true) {
                if semana.cargadaAlgunaVez {
                    let filas = AsistenciaPremiumReglas.filasSemana(semana.resumen)
                    ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                        if i > 0 { NxAgrupadaDivisor() }
                        filaLista(fila)
                    }
                } else if semana.cargando {
                    NxSkeletonBlock(height: 56).padding(14)
                } else if let error = semana.error {
                    Text(error).nxSeVe(error)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    /// Quien solo checa tiene su chip «Semana»; quien manda gente la abre como página.
    private func abrirHistorial() {
        if vm.tabs.contains(.semana) { vm.tab = .semana } else { verHistorial = true }
    }
}

// MARK: - Pie del día

/// Lo que va al pie de «Mi día» (y de la franja de quien también manda gente): «Deshacer mi salida» (10 minutos), lo que dijo el
/// servidor al registrar —también «Sin señal: tu entrada se enviará…»— y las checadas con aviso o corrección.
struct AsistenciaPieDelDia: View {
    @ObservedObject var vm: AttendanceVM

    private var salidaIso: String? {
        vm.myPunches
            .filter { !$0.isEntry }
            .max { (AttendanceClock.parse($0.timestamp) ?? .distantPast) < (AttendanceClock.parse($1.timestamp) ?? .distantPast) }?
            .timestamp
    }

    @ViewBuilder
    var body: some View {
        if vm.isToday && !vm.isOpen && salidaIso != nil {
            // Los minutos se refrescan solos mientras la ventana de 10 minutos sigue abierta.
            TimelineView(.periodic(from: .now, by: 30)) { contexto in
                if let minutos = TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahora: NxClock.resolve(contexto.date)) {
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
        let conAviso = vm.myPunches
            .sorted { $0.timestamp < $1.timestamp }
            .filter { !AttendanceBadges.de($0).isEmpty || !$0.correcciones.isEmpty }
        if !conAviso.isEmpty {
            NxRowDivider()
            ForEach(conAviso) { punch in
                checadaConAviso(punch)
            }
        }
    }

    private func checadaConAviso(_ punch: AttendancePunch) -> some View {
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
                // Hoy la hora ya está arriba y en la lista «Hoy»: aquí solo de cuál checada es el aviso.
                if !vm.isToday {
                    Text(AttendanceClock.shortTime(punch.timestamp))
                        .font(NxType.bodySmall)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                }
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
