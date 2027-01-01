import XCTest
@testable import NexaraApp

// MARK: - Pruebas del detalle de actividad (ronda 1 del capataz, 03-12-2026)
//
// ESTADO: escritas sin un Mac y todavía sin haber corrido nunca; las compila y corre el trabajo
// «iOS · pruebas unitarias» de `.github/workflows/ci.yml` (mismo objetivo `NexaraAppTests` que
// `HistorialReglasTests`). Cubren lo que decide el detalle sin pintar nada:
//  · el icono de línea de cada evento del historial (el emoji del API NUNCA se pinta),
//  · el vocabulario único de estados («En curso», «Terminada», «Por empezar»),
//  · la hora relativa («hace 13 h», con espacio) y los formatos con año solo si no es el actual,
//  · el «cuándo» de un documento y el indicador de estado de cada paso de evidencia.
//
// Las fechas llevan `now` fijo y los textos que dependen del idioma del simulador (el nombre del mes)
// no se comparan completos: se miran las partes que no cambian (hora, día, año).

final class ActivityDetailRulesTests: XCTestCase {

    // MARK: Auxiliares

    private func fecha(_ iso: String) throws -> Date {
        try XCTUnwrap(NxFormat.parseISO(iso), iso)
    }

    // MARK: Iconos del historial

    func testTimelineSymbol_traduceElEmojiDelAPI() {
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "creada", icon: "\u{1F195}"), "plus.circle")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "asignada", icon: "\u{1F464}"), "person.crop.circle")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "inicio", icon: "\u{1F4F8}"), "camera")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "revision", icon: "\u{2705}"), "checkmark.circle")
        // «▶️» y «↩️» llegan con o sin el selector de variación (U+FE0F): es el mismo emoji.
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "inicio", icon: "\u{25B6}"), "play.circle")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "inicio", icon: "\u{25B6}\u{FE0F}"), "play.circle")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "devuelta", icon: "\u{21A9}\u{FE0F}"), "arrow.uturn.backward")
        // Con espacios alrededor también.
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: nil, icon: " \u{1F4E6} "), "shippingbox")
    }

    func testTimelineSymbol_sinEmojiConocidoMandaElTipo_yAlFinalUnReloj() {
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "material", icon: "\u{1F916}"), "shippingbox")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "creada", icon: nil), "plus.circle")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: "algo-nuevo", icon: "\u{1F916}"), "clock")
        XCTAssertEqual(ActivityDetailRules.timelineSymbol(kind: nil, icon: nil), "clock")
    }

    /// Lo que sale es siempre un nombre de SF Symbol en ASCII: nada de emojis como iconos.
    func testTimelineSymbol_nuncaDevuelveUnEmoji() {
        let emojis = ["\u{1F195}", "\u{1F464}", "\u{25B6}\u{FE0F}", "\u{1F4E4}", "\u{1F4F7}", "\u{1F4DD}", "\u{1F50D}",
                      "\u{2705}", "\u{21A9}\u{FE0F}", "\u{1F4CB}", "\u{1F680}", "\u{1F6AA}", "\u{26D4}", "\u{26A0}\u{FE0F}", "\u{1F4CD}"]
        for emoji in emojis {
            let simbolo = ActivityDetailRules.timelineSymbol(kind: nil, icon: emoji)
            XCTAssertTrue(simbolo.unicodeScalars.allSatisfy { $0.isASCII }, "\(emoji) → \(simbolo)")
            XCTAssertNotEqual(simbolo, "clock", "\(emoji) no tiene símbolo")
        }
    }

    func testTimelineTone() {
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "cumplida"), .success)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "no_cumplida"), .danger)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "cancelada"), .danger)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "reprogramada"), .warning)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "enviada"), .info)
        // La revisión depende de lo que pasó: ✅ aprobó, ↩️ devolvió.
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "revision", icon: "\u{2705}"), .success)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "revision", icon: "\u{21A9}\u{FE0F}"), .warning)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: "estado", icon: nil), .brand)
        XCTAssertEqual(ActivityDetailRules.timelineTone(kind: nil, icon: nil), .brand)
    }

    func testTimelineKindLabel_sinGuionBajo() {
        XCTAssertEqual(ActivityDetailRules.timelineKindLabel("por_revisar"), "Por revisar")
        XCTAssertEqual(ActivityDetailRules.timelineKindLabel("no_cumplida"), "No cumplida")
        XCTAssertEqual(ActivityDetailRules.timelineKindLabel(""), "Evento")
        XCTAssertEqual(ActivityDetailRules.timelineKindLabel(nil), "Evento")
    }

    // MARK: Cabecera: vocabulario único y chips relevantes

    func testEstado_vocabularioUnico() {
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "En Proceso", sesion: nil).label, "En curso")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "Finalizada", sesion: nil).label, "Terminada")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "Asignada", sesion: nil).label, "Por empezar")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "Por Validar", sesion: nil).label, "En revisión")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "Rechazada", sesion: nil).label, "Te la regresaron")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "No cumplida", sesion: nil).label, "No cumplida")
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "Cancelada", sesion: nil).label, "Cancelada")
        // Nunca «En Proceso» tal cual.
        for estatus in ["En Proceso", "en_proceso", "EN PROCESO"] {
            XCTAssertNotEqual(ActivityDetailRules.estado(estatus: estatus, sesion: nil).label, "En Proceso")
        }
    }

    func testLuzRelevante_soloLasQuePidenAtencion() {
        XCTAssertTrue(ActivityDetailRules.luzRelevante("rojo"))
        XCTAssertTrue(ActivityDetailRules.luzRelevante(" Amarillo "))
        XCTAssertFalse(ActivityDetailRules.luzRelevante("verde"))
        XCTAssertFalse(ActivityDetailRules.luzRelevante(""))
        XCTAssertFalse(ActivityDetailRules.luzRelevante(nil))
        // La etiqueta de cada luz sigue existiendo.
        XCTAssertEqual(ActivityDetailRules.luz("rojo")?.etiqueta, "Atrasada")
        XCTAssertEqual(ActivityDetailRules.luz("verde")?.etiqueta, "En tiempo")
    }

    // MARK: Hora relativa y formatos

    func testRelative_conEspacioYEnMinusculas() throws {
        let ahora = try fecha("2026-12-02T22:00:00Z")
        XCTAssertEqual(ActivityDetailFormat.relative("2026-12-02T09:00:00.000Z", now: ahora), "hace 13 h")
        XCTAssertEqual(ActivityDetailFormat.relative("2026-12-02T21:30:00Z", now: ahora), "hace 30 min")
        XCTAssertEqual(ActivityDetailFormat.relative("2026-12-02T21:59:30Z", now: ahora), "ahora")
        XCTAssertEqual(ActivityDetailFormat.relative("2026-12-03T01:00:00Z", now: ahora), "en 3 h")
        XCTAssertEqual(ActivityDetailFormat.relative("2026-11-28T22:00:00Z", now: ahora), "hace 4 d")
        XCTAssertEqual(ActivityDetailFormat.relative(nil, now: ahora), "")
        XCTAssertEqual(ActivityDetailFormat.relative("no es fecha", now: ahora), "")
        // Nunca «13h» pegado.
        XCTAssertFalse(ActivityDetailFormat.relative("2026-12-02T09:00:00.000Z", now: ahora).contains("13h"))
    }

    func testFull_24HorasYAnioSoloSiNoEsElActual() throws {
        let enDiciembre = try fecha("2026-12-03T12:00:00Z")
        let completa = try XCTUnwrap(ActivityDetailFormat.full("2026-12-02T15:11:00.000Z", now: enDiciembre))
        // 15:11 UTC = 09:11 en México (sin horario de verano).
        XCTAssertTrue(completa.hasPrefix("2 "), completa)
        XCTAssertTrue(completa.hasSuffix(", 09:11"), completa)
        XCTAssertFalse(completa.contains("2026"), completa)
        XCTAssertFalse(completa.lowercased().contains("m."), completa)

        let alAnioSiguiente = try fecha("2027-01-05T12:00:00Z")
        let conAnio = try XCTUnwrap(ActivityDetailFormat.full("2026-12-02T15:11:00.000Z", now: alAnioSiguiente))
        XCTAssertTrue(conAnio.contains("2026"), conAnio)
        XCTAssertTrue(conAnio.hasSuffix(", 09:11"), conAnio)

        XCTAssertNil(ActivityDetailFormat.full(nil, now: enDiciembre))
        XCTAssertNil(ActivityDetailFormat.full("", now: enDiciembre))
    }

    func testWhen_conComaYSinPuntoMedio() throws {
        let ahora = try fecha("2026-12-03T12:00:00Z")
        let cuando = try XCTUnwrap(ActivityDetailFormat.when("2026-12-02T15:11:00.000Z", now: ahora))
        XCTAssertTrue(cuando.hasSuffix(", 09:11"), cuando)
        XCTAssertFalse(cuando.contains("·"), cuando)
        XCTAssertFalse(cuando.contains("2026"), cuando)
    }

    func testDateYDateTime_sinFechaDanRaya() throws {
        let ahora = try fecha("2026-12-03T12:00:00Z")
        XCTAssertEqual(ActivityDetailFormat.date(nil, now: ahora), "—")
        XCTAssertEqual(ActivityDetailFormat.date("  ", now: ahora), "—")
        XCTAssertEqual(ActivityDetailFormat.dateTime("null", now: ahora), "—")
        let conHora = ActivityDetailFormat.dateTime("2026-12-02T15:11:00.000Z", now: ahora)
        XCTAssertTrue(conHora.hasSuffix(", 09:11"), conHora)
        // Solo día: sin hora.
        let soloDia = ActivityDetailFormat.dateTime("2026-12-02", now: ahora)
        XCTAssertFalse(soloDia.contains(":"), soloDia)
    }

    func testMinutes() {
        XCTAssertEqual(ActivityDetailFormat.minutes(45), "45 min")
        XCTAssertEqual(ActivityDetailFormat.minutes(120), "2 h")
        XCTAssertEqual(ActivityDetailFormat.minutes(150), "2 h 30 min")
        XCTAssertEqual(ActivityDetailFormat.minutes(nil), "—")
        XCTAssertEqual(ActivityDetailFormat.minutes(0), "—")
    }

    // MARK: Documentos: «cuándo»

    func testAdjuntos_cuando() throws {
        // 20:00 UTC = 14:00 en México.
        let ahora = try fecha("2026-12-03T20:00:00Z")
        XCTAssertEqual(ActivityAdjuntosRules.cuando("2026-12-03T19:39:00Z", ahora: ahora), "hoy 13:39")
        // 00:05 UTC del 3 = 18:05 del 2 en México.
        XCTAssertEqual(ActivityAdjuntosRules.cuando("2026-12-03T00:05:00Z", ahora: ahora), "ayer 18:05")
        let viejo = try XCTUnwrap(ActivityAdjuntosRules.cuando("2026-11-20T18:00:00Z", ahora: ahora))
        XCTAssertFalse(viejo.hasPrefix("hoy"))
        XCTAssertFalse(viejo.hasPrefix("ayer"))
        XCTAssertFalse(viejo.contains("2026"), viejo)
        let deOtroAnio = try XCTUnwrap(ActivityAdjuntosRules.cuando("2025-11-20T18:00:00Z", ahora: ahora))
        XCTAssertTrue(deOtroAnio.contains("2025"), deOtroAnio)
        XCTAssertNil(ActivityAdjuntosRules.cuando("", ahora: ahora))
    }

    // MARK: Pasos de evidencia: indicador de estado

    func testPasos_deEscritorioSeLlamanIgualAntesDeIniciar() {
        let pasos = ActivityDockRules.pasos(flow: nil, coreKind: "tarea", fotosRequeridas: 4, deEscritorio: true)
        XCTAssertEqual(pasos[0].label, "Empezar")
        XCTAssertEqual(pasos[1].label, "Evidencia de lo que hiciste")
    }

    func testPasos_sinFlujoElPrimeroEsElActual() {
        let pasos = ActivityDockRules.pasos(flow: nil, coreKind: "servicio", fotosRequeridas: 4)
        XCTAssertEqual(pasos.count, 5)
        XCTAssertEqual(pasos.first?.indicador, ActivityStepIndicator.Estado.actual)
        XCTAssertTrue(pasos.dropFirst().allSatisfy { $0.indicador == .pendiente })
        XCTAssertTrue(pasos.allSatisfy { !$0.porCorregir })
        XCTAssertEqual(ActivityDockRules.hechos(pasos), 0)
    }

    /// Con el avance sin llegar, «En revisión» pedía otra vez la foto de entrada y decía «0 de 4».
    func testEnRevisionSinFlujo_noPideRehacer() {
        let dock = ActivityDockRules.principal(
            puedeIniciar: false, sesion: nil, despachador: false, estatus: "Por Validar",
            captura: true, flow: nil, coreKind: "tarea", fotosRequeridas: 4
        )
        XCTAssertEqual(dock?.label, "Ver evidencias")
        let pasos = ActivityDockRules.pasos(flow: nil, coreKind: "tarea", fotosRequeridas: 4, estatus: "Por Validar")
        XCTAssertEqual(ActivityDockRules.hechos(pasos), pasos.count)
        XCTAssertFalse(pasos.contains { $0.detalle.hasPrefix("0 ") })
    }

    /// De escritorio se empieza con un botón, sin foto: la entrada cuenta como hecha por su hora.
    func testEscritorioSinFoto_entradaHechaPorSuHora() throws {
        let json = #"{"status":"EVIDENCE_PHOTOS","entryPhotoUrl":null,"entryPhotoUploadedAt":"2026-12-21T18:14:00.000Z"}"#
        let flow = try JSONDecoder().decode(EvidenceFlowState.self, from: Data(json.utf8))
        XCTAssertTrue(flow.isDone(CoreEvidence.entryPhoto))
        XCTAssertFalse(flow.isDone(CoreEvidence.exitPhoto))
        let ev = try JSONDecoder().decode(TeamEvidenceData.self, from: Data(json.utf8))
        XCTAssertEqual(ev.stepTime(CoreEvidence.entryPhoto), "2026-12-21T18:14:00.000Z")
        XCTAssertNil(ev.stepTime(CoreEvidence.exitPhoto))
        XCTAssertFalse(ev.hasEntry)
    }

    /// De escritorio no se pide foto de entrada ni de salida, y un archivo cuenta como evidencia.
    func testEscritorio_noAnunciaFotosDeEntradaNiDeSalida() throws {
        func dock(_ status: String, archivos: Int = 0) throws -> ActivityDockRules.Dock? {
            let json = #"{"status":"\#(status)","deEscritorio":true,"archivos":\#(archivos)}"#
            let flow = try JSONDecoder().decode(EvidenceFlowState.self, from: Data(json.utf8))
            return ActivityDockRules.principal(
                puedeIniciar: false, sesion: nil, despachador: false, estatus: "En Proceso",
                captura: true, flow: flow, coreKind: "tarea", fotosRequeridas: 1
            )
        }
        // Ya está iniciada: «Empezar» otra vez confundía.
        XCTAssertEqual(try dock("ENTRY_PHOTO")?.label, "Continuar")
        XCTAssertEqual(try dock("ENTRY_PHOTO")?.systemImage, "play.fill")
        XCTAssertEqual(try dock("EVIDENCE_PHOTOS")?.label, "Adjuntar evidencia")
        XCTAssertEqual(try dock("EVIDENCE_PHOTOS", archivos: 1)?.label, "Continuar")
        XCTAssertEqual(try dock("EXIT_PHOTO")?.label, "Terminar")
    }

    func testPaso_indicadorPorEstado() {
        func paso(_ estado: ActivityDockRules.PasoEstado, corregir: Bool = false) -> ActivityDockRules.Paso {
            ActivityDockRules.Paso(step: "x", label: "X", estado: estado, detalle: "", porCorregir: corregir)
        }
        XCTAssertEqual(paso(.hecho).indicador, .hecho)
        XCTAssertEqual(paso(.actual).indicador, .actual)
        XCTAssertEqual(paso(.pendiente).indicador, .pendiente)
        // Por corregir manda sobre el estado.
        XCTAssertEqual(paso(.actual, corregir: true).indicador, .corregir)
        XCTAssertEqual(paso(.pendiente, corregir: true).indicador, .corregir)
    }

    func testElTipoViejoSeLeeComoPalabra() {
        XCTAssertEqual(ActivityDetailRules.tipoLegible(custom: "", ticketType: "INSTALACION"), "Instalación")
        XCTAssertEqual(ActivityDetailRules.tipoLegible(custom: "", ticketType: "garantia"), "Garantía")
        XCTAssertEqual(ActivityDetailRules.tipoLegible(custom: "", ticketType: "OTRO_TIPO"), "Otro tipo")
        XCTAssertEqual(ActivityDetailRules.tipoLegible(custom: "Diseño, CAD y memoria técnica", ticketType: "OTRO"), "Diseño, CAD y memoria técnica")
        XCTAssertNil(ActivityDetailRules.tipoLegible(custom: "", ticketType: " "))
    }
}
