import SwiftUI

// MARK: - Mi día (Asistencia «Obra», 20-12-2026)
//
// «Mi día» con el lenguaje del Inicio nuevo (vidrio, anillo con brillo, botón de marca). Dos estados de hoy:
//  · Antes de la entrada: el mapa con tu punto y la precisión, el anillo vacío con la hora, lo que viene hoy y «Registrar entrada».
//  · En jornada: el mapa con «GPS activo», el anillo de horas trabajadas, la línea del día de 08 a 18 h, «Comida» y «Cerrar mi jornada».
// Jornada completada de hoy: el anillo con lo trabajado y «Deshacer mi salida» dentro de sus 10 minutos. Otro día, falta
// justificada o una jornada abierta de hace más de 24 h siguen con `MiJornadaCard` (mismos textos de siempre).
//
// Nada cambia de lo que se registra ni de quién ve qué: `onMark("entrada" | "salida")` es el mismo camino de permiso, cámara y
// confirmación de siempre. Los datos de la línea del día (actividades y comida) son lecturas; si faltan, no se pintan.

// MARK: Piezas

/// «Hoy / 4 actividades / La primera, a las 09:00»: un rótulo chico, la cifra y una línea de apoyo.
struct AsistenciaLeyenda: View {
    let titulo: String
    let valor: String
    var pie: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(titulo)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
            Text(valor)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let pie, !pie.isEmpty {
                Text(pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// La franja de mapa de una tarjeta de vidrio: esquinas de arriba del radio de la tarjeta y 1 pt hacia adentro para que el
/// filo de la tarjeta siga a la vista (el mismo gesto que el mapa de Inicio).
struct AsistenciaFranjaMapa<Contenido: View>: View {
    let contenido: Contenido

    init(@ViewBuilder _ contenido: () -> Contenido) {
        self.contenido = contenido()
    }

    var body: some View {
        contenido
            .clipShape(
                UnevenRoundedRectangle(
                    topLeadingRadius: NxRadius.l - 1,
                    bottomLeadingRadius: 0,
                    bottomTrailingRadius: 0,
                    topTrailingRadius: NxRadius.l - 1,
                    style: .continuous
                )
            )
            .padding(.top, 1)
            .padding(.horizontal, 1)
    }
}

/// La línea del día («Tu día · 08–18 h»): la pista con la jornada, la comida y las actividades del día, la marca de ahora y
/// las horas de abajo. Solo dibuja lo que `AsistenciaPremiumReglas.lineaDelDia` ya decidió.
struct AsistenciaLineaDelDia: View {
    let linea: AsistenciaPremiumReglas.Linea

    private var cielo: Color { NxColors.rgb(NxAnilloMedidas.cielo) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("Tu día")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                Text("\(linea.ejeDesde)–\(linea.ejeHasta) h")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                Spacer(minLength: 0)
            }
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                pista.frame(height: 40)
                ejes.frame(height: 18)
            }
            // La gráfica es de alto fijo: sus letras dejan de crecer en los tamaños más grandes.
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .accessibilityHidden(true)
            leyenda
                .accessibilityHidden(true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(leido)
    }

    private func x(_ hora: Double, _ ancho: CGFloat) -> CGFloat {
        CGFloat(AsistenciaPremiumReglas.fraccion(hora, ejeDesde: linea.ejeDesde, ejeHasta: linea.ejeHasta)) * ancho
    }

    private func tramo(_ bloque: AsistenciaPremiumReglas.Bloque, _ ancho: CGFloat) -> (inicio: CGFloat, largo: CGFloat) {
        let inicio = x(bloque.desde, ancho)
        let fin = x(bloque.hasta, ancho)
        return (inicio, max(4, fin - inicio))
    }

    private var pista: some View {
        GeometryReader { geo in
            let ancho = geo.size.width
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(NxColors.sunken)
                ForEach(Array(linea.actividades.enumerated()), id: \.offset) { _, bloque in
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(cielo)
                        .frame(width: tramo(bloque, ancho).largo, height: 14)
                        .offset(x: tramo(bloque, ancho).inicio, y: 6)
                }
                if let comida = linea.comida {
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(NxColors.warning.opacity(0.35))
                        .overlay(
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .strokeBorder(NxColors.warning, style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                        )
                        .frame(width: tramo(comida, ancho).largo, height: 14)
                        .offset(x: tramo(comida, ancho).inicio, y: 6)
                }
                if let jornada = linea.jornada {
                    Capsule()
                        .fill(NxColors.brand)
                        .frame(width: tramo(jornada, ancho).largo, height: 6)
                        .offset(x: tramo(jornada, ancho).inicio, y: 28)
                }
                if let ahora = linea.ahora {
                    Capsule()
                        .fill(NxColors.fg)
                        .frame(width: 2, height: 40)
                        .offset(x: min(max(0, x(ahora, ancho) - 1), max(0, ancho - 2)), y: 0)
                }
            }
        }
    }

    private var ejes: some View {
        GeometryReader { geo in
            let ancho = geo.size.width
            ZStack(alignment: .topLeading) {
                ForEach(linea.marcas, id: \.self) { marca in
                    Text("\(marca) h")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .monospacedDigit()
                        .lineLimit(1)
                        .frame(width: 40, height: 18)
                        .position(x: min(max(x(Double(marca), ancho), 20), max(20, ancho - 20)), y: 9)
                }
            }
        }
    }

    private var leyenda: some View {
        AsisFlowLayout(horizontal: 14, vertical: 6) {
            leyendaItem(color: NxColors.brand, texto: "Jornada")
            if linea.comida != nil { leyendaItem(color: NxColors.warning, texto: "Comida") }
            if !linea.actividades.isEmpty { leyendaItem(color: cielo, texto: "Actividades") }
            if linea.ahora != nil { leyendaItem(color: NxColors.fg, texto: "Ahora") }
        }
    }

    private func leyendaItem(color: Color, texto: String) -> some View {
        HStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 3, style: .continuous)
                .fill(color)
                .frame(width: 10, height: 10)
            Text(texto)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
        }
    }

    private func hora(_ valor: Double) -> String {
        let minutos = Int((valor * 60).rounded())
        return String(format: "%02d:%02d", (minutos / 60) % 24, minutos % 60)
    }

    private var leido: String {
        var partes = ["Tu día, de \(linea.ejeDesde) a \(linea.ejeHasta) horas"]
        if let jornada = linea.jornada { partes.append("jornada de \(hora(jornada.desde)) a \(hora(jornada.hasta))") }
        if let comida = linea.comida { partes.append("comida de \(hora(comida.desde)) a \(hora(comida.hasta))") }
        if !linea.actividades.isEmpty { partes.append("\(linea.actividades.count) actividades con hora") }
        return partes.joined(separator: ". ")
    }
}

/// Un acceso de «Accesos rápidos»: icono en un círculo suave del color del módulo y su nombre.
private struct AsistenciaAccesoTile: View {
    let titulo: String
    let systemImage: String
    let acento: Color
    let accion: () -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            VStack(spacing: 8) {
                Image(systemName: systemImage)
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(acento)
                    .frame(width: 40, height: 40)
                    .background(acento.opacity(0.14), in: Circle())
                    .accessibilityHidden(true)
                Text(titulo)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 84)
            .padding(.vertical, 8)
            .nxVidrio()
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(titulo)
    }
}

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
    @Environment(\.dynamicTypeSize) private var tamano
    @Environment(\.nxAcentoModulo) private var acentoModulo
    @Environment(\.scenePhase) private var scenePhase

    private static let anillo: CGFloat = 116

    private enum Fase {
        case sinEntrada, enJornada, completada, justificada
    }

    private var fase: Fase {
        if vm.isOpen { return .enJornada }
        if vm.hasExitToday && vm.hasEntryToday { return .completada }
        if vm.miFalta != nil { return .justificada }
        return .sinEntrada
    }

    private var acento: Color { acentoModulo ?? NxColors.brandText }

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
                accesos
                tarjetaSemana
            }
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
        if !vm.isToday || vm.openedOnAnotherDay || entradaSinJornada {
            MiJornadaCard(vm: vm, onMark: onMark)
        } else {
            switch fase {
            case .sinEntrada:
                heroEntrada
            case .enJornada:
                heroJornada
                if tracker.isTracking {
                    GpsJornadaAviso(onDetener: { Task { await vm.detenerGpsManual() } })
                }
            case .completada:
                heroCompletada
            case .justificada:
                MiJornadaCard(vm: vm, onMark: onMark)
            }
        }
    }

    // MARK: Antes de la entrada

    private var heroEntrada: some View {
        VStack(spacing: 0) {
            mapaConChips(alto: 150, conActualizar: true, conGps: false)
            VStack(alignment: .leading, spacing: 16) {
                Text("Aún no registras tu entrada")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                disposicion {
                    relojVacio
                } leyendas: {
                    if let actividades = datos.actividades {
                        let resumen = AsistenciaPremiumReglas.resumenActividades(
                            total: actividades.total,
                            primeraHora: actividades.primeraHora
                        )
                        AsistenciaLeyenda(titulo: "Hoy", valor: resumen.titulo, pie: resumen.pie)
                    }
                    AsistenciaLeyenda(titulo: "Al registrar", valor: "Foto y lugar", pie: "Se guardan con tu entrada")
                }
                NxBotonMarca(
                    vm.checkInLoading ? "Registrando…" : "Registrar entrada",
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
        }
        .nxVidrio()
    }

    /// El anillo vacío con la hora de ahora en el centro.
    private var relojVacio: some View {
        TimelineView(.periodic(from: .now, by: 30)) { contexto in
            let ahora = NxClock.resolve(contexto.date)
            NxAnilloBrillo(avanceTiempo: nil, avanceEvidencia: nil, tamano: Self.anillo) {
                VStack(spacing: 0) {
                    Text(AttendanceClock.shortTime(ahora))
                        .font(NxV2Type.cifra)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    Text("ahora")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                }
                .padding(.horizontal, 18)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Son las \(AttendanceClock.shortTime(ahora))")
        }
    }

    // MARK: En jornada

    private var heroJornada: some View {
        VStack(spacing: 0) {
            mapaConChips(alto: 120, conActualizar: false, conGps: true)
            TimelineView(.periodic(from: .now, by: 30)) { contexto in
                let ahora = NxClock.resolve(contexto.date)
                cuerpoJornada(ahora: ahora)
            }
        }
        .nxVidrio()
    }

    private func cuerpoJornada(ahora: Date) -> some View {
        let trabajados = AsistenciaPremiumReglas.trabajadosSegundos(entrada: entradaFecha, salida: nil, ahora: ahora)
        let linea = AsistenciaPremiumReglas.lineaDelDia(
            entrada: entradaFecha,
            salida: nil,
            comida: datos.comida,
            actividades: datos.actividades?.plan ?? [],
            ahora: ahora
        )
        return VStack(alignment: .leading, spacing: 16) {
            disposicion {
                anilloHoras(trabajados: trabajados, ahora: ahora)
            } leyendas: {
                AsistenciaLeyenda(
                    titulo: "Jornada",
                    valor: "Entrada \(AttendanceClock.shortTime(entradaFecha ?? ahora))"
                )
                if let actividades = datos.actividades, actividades.total > 0 {
                    AsistenciaLeyenda(
                        titulo: "Actividades",
                        valor: AsistenciaPremiumReglas.hechasTexto(hechas: actividades.hechas, total: actividades.total),
                        pie: actividades.sigue
                    )
                }
            }
            botonesDeJornada
            AsistenciaLineaDelDia(linea: linea)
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
    }

    /// El anillo de horas: afuera lo trabajado contra una jornada de 8 h; adentro, las actividades hechas de las de hoy.
    private func anilloHoras(trabajados: TimeInterval, ahora: Date) -> some View {
        let actividades = datos.actividades
        let avanceActividades: Double? = actividades.flatMap {
            AsistenciaPremiumReglas.avanceActividades(hechas: $0.hechas, total: $0.total)
        }
        return NxAnilloBrillo(
            avanceTiempo: AsistenciaPremiumReglas.avanceHoras(trabajados),
            avanceEvidencia: avanceActividades,
            tamano: Self.anillo
        ) {
            VStack(spacing: 0) {
                Text(AsistenciaPremiumReglas.horasTexto(trabajados))
                    .font(NxV2Type.cifra)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text("h trabajadas")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 20)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(NxFormat.duracion(segundos: trabajados)) trabajadas")
    }

    /// «Comida» (abre Comidas) y «Cerrar mi jornada» (la hoja «Tu salida»). Uno junto al otro; si no caben, en columna.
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
        NxSecondaryButton("Comida", systemImage: AsisIcono.comida, fullWidth: true) {
            NxHaptics.tick()
            vm.tab = .comidas
        }
    }

    private var botonCerrar: some View {
        NxSecondaryButton(
            vm.checkInLoading ? "Registrando…" : "Cerrar mi jornada",
            loading: vm.checkInLoading,
            enabled: vm.canMarkExit && !vm.salidaEnCola,
            fullWidth: true,
            tint: NxColors.fg
        ) {
            onMark("salida")
        }
    }

    // MARK: Completada

    private var heroCompletada: some View {
        let entrada = entradaFecha
        let salida = AttendanceClock.parse(salidaIso)
        let trabajados = AsistenciaPremiumReglas.trabajadosSegundos(entrada: entrada, salida: salida, ahora: NxClock.now)
        return VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 8) {
                Image(systemName: AsisIcono.aprobado)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(NxColors.successText)
                    .accessibilityHidden(true)
                Text("Jornada completada")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
            }
            disposicion {
                anilloHoras(trabajados: trabajados, ahora: salida ?? NxClock.now)
            } leyendas: {
                if let entrada, let salida {
                    AsistenciaLeyenda(
                        titulo: "Jornada",
                        valor: "\(AttendanceClock.shortTime(entrada)) a \(AttendanceClock.shortTime(salida))",
                        pie: NxFormat.duracion(segundos: trabajados)
                    )
                }
                if let actividades = datos.actividades, actividades.total > 0 {
                    AsistenciaLeyenda(
                        titulo: "Actividades",
                        valor: AsistenciaPremiumReglas.hechasTexto(hechas: actividades.hechas, total: actividades.total)
                    )
                }
            }
            AsistenciaPieDelDia(vm: vm)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    // MARK: Mapa

    private func mapaConChips(alto: CGFloat, conActualizar: Bool, conGps: Bool) -> some View {
        let estado = AsistenciaPremiumReglas.estadoUbicacion(
            permiso: posicion.permiso,
            hayPunto: posicion.punto != nil,
            metros: posicion.precisionM
        )
        let precision = AsistenciaPremiumReglas.precisionTexto(posicion.precisionM)
        return AsistenciaFranjaMapa {
            ZStack {
                AsistenciaMapaPropio(punto: posicion.punto, alto: alto)
                AsistenciaCapaDeChips {
                    AsistenciaFilaChips {
                        if conGps {
                            AsistenciaChipTexto(
                                texto: "En jornada · \(AttendanceClock.shortTime(entradaFecha ?? NxClock.now))",
                                tono: .success
                            )
                        } else {
                            AsistenciaChipTexto(texto: estado.texto, tono: estado.tono)
                        }
                    } derecha: {
                        if conActualizar { botonActualizar }
                    }
                } abajo: {
                    AsistenciaFilaChips {
                        if conGps && tracker.isTracking {
                            AsistenciaChipTexto(texto: "GPS activo", tono: .success)
                        }
                        if let precision {
                            AsistenciaChipTexto(texto: precision, systemImage: AsisIcono.gps)
                        }
                    }
                }
            }
        }
    }

    private var botonActualizar: some View {
        Button {
            NxHaptics.tick()
            Task { await posicion.actualizar() }
        } label: {
            AsistenciaMapaChip {
                HStack(spacing: 6) {
                    if posicion.actualizando {
                        ProgressView().controlSize(.mini)
                    } else {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 12, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    Text("Actualizar")
                        .font(NxV2Type.notaFuerte)
                        .lineLimit(1)
                }
                .foregroundStyle(NxColors.brandText)
            }
            .fixedSize()
            .frame(minHeight: NxMetrics.minTap, alignment: .top)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(posicion.actualizando)
        .accessibilityLabel("Actualizar ubicación")
        .accessibilityHint("Vuelve a leer tu posición y su precisión")
    }

    // MARK: Accesos rápidos

    private var accesos: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Accesos rápidos")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            if tamano.isAccessibilitySize {
                VStack(spacing: 10) { tilesDeAcceso }
            } else {
                HStack(spacing: 10) { tilesDeAcceso }
            }
        }
    }

    @ViewBuilder
    private var tilesDeAcceso: some View {
        AsistenciaAccesoTile(titulo: vm.title(for: .comidas), systemImage: AsisIcono.comida, acento: acento) {
            vm.tab = .comidas
        }
        AsistenciaAccesoTile(titulo: vm.title(for: .horarios), systemImage: AsisIcono.calendario, acento: acento) {
            vm.tab = .horarios
        }
        if vm.tabs.contains(.trayectoria) {
            AsistenciaAccesoTile(titulo: "Trayecto", systemImage: AsisIcono.gps, acento: acento) {
                vm.tab = .trayectoria
            }
        }
    }

    // MARK: Esta semana

    private var tarjetaSemana: some View {
        let dias = semana.dias
        let minutos = semana.resumen.minutos
        let maximo = dias.map { $0.minutos }.max() ?? 0
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Esta semana")
                        .font(NxV2Type.seccion)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    if semana.cargadaAlgunaVez {
                        Text(PerfilV2Rules.textoTotal(minutos))
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.fg2)
                    }
                }
                Spacer(minLength: 8)
                NavigationLink {
                    AsistenciaHistorialView()
                        .nxBrandNavBar(title: "Mi historial")
                } label: {
                    HStack(spacing: 4) {
                        Text("Historial")
                            .font(NxV2Type.secundarioFuerte)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            if semana.cargadaAlgunaVez {
                HStack(alignment: .bottom, spacing: 10) {
                    ForEach(Array(dias.enumerated()), id: \.offset) { _, dia in
                        barraDelDia(dia, maximo: maximo)
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(descripcion(dias, minutos: minutos))
            } else if semana.cargando {
                NxSkeletonBlock(height: 72)
            } else if let error = semana.error {
                Text(error)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    private func barraDelDia(_ dia: AsistenciaPremiumReglas.DiaHistorial, maximo: Int) -> some View {
        let altura = CGFloat(PerfilV2Rules.alturaBarra(dia.minutos, maximo: maximo)) * 52
        let color: Color = dia.esHoy ? NxColors.brand : NxColors.brand.opacity(0.45)
        return VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(NxColors.sunken)
                    .frame(height: 52)
                if altura > 0 {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(color)
                        .frame(height: altura)
                }
            }
            Text(String(dia.nombre.prefix(1)))
                .font(NxV2Type.nota)
                .foregroundStyle(dia.esHoy ? NxColors.fg : NxColors.fg2)
            Text(PerfilV2Rules.horasCorto(dia.minutos))
                .font(NxV2Type.nota)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
    }

    private func descripcion(_ dias: [AsistenciaPremiumReglas.DiaHistorial], minutos: Int) -> String {
        let detalle = dias
            .filter { $0.estado != .porVenir }
            .map { dia -> String in
                dia.minutos > 0 ? "\(dia.nombre) \(NxFormat.duracion(minutos: dia.minutos))" : "\(dia.nombre) sin horas"
            }
            .joined(separator: ", ")
        return "Esta semana: \(PerfilV2Rules.textoTotal(minutos)). \(detalle)"
    }

    // MARK: Disposición

    /// El anillo a la izquierda y las leyendas a la derecha; con letra de accesibilidad, una debajo de otra.
    private func disposicion<A: View, L: View>(
        @ViewBuilder _ anillo: () -> A,
        @ViewBuilder leyendas: () -> L
    ) -> some View {
        let a = anillo()
        let l = leyendas()
        return Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 14) {
                    a
                    VStack(alignment: .leading, spacing: 12) { l }
                }
            } else {
                HStack(alignment: .center, spacing: 18) {
                    a
                    VStack(alignment: .leading, spacing: 12) { l }
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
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
