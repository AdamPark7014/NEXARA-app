import XCTest
@testable import NexaraApp

// MARK: - Pruebas de los textos de Asistencia y de la ventana de comida (24 h)
//
// SISTEMA-APPS: «Hora: 24 h en toda la app», cronómetros sin segundos y «Sin salida desde el 3 dic» pasadas 24 h.
// Escritas sin Mac (03-12-2026); las corre el trabajo «iOS · pruebas unitarias» del CI. Las horas se dan en UTC
// con «Z»: México (America/Mexico_City) va seis horas atrás en diciembre y la app siempre escribe en su zona.

final class AsistenciaFormatosTests: XCTestCase {

    // 14:05 en México (2 dic) y «ahora» = 18:10 en México (3 dic 00:10 UTC).
    private let entrada = "2026-12-02T20:05:00Z"
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-03T00:10:00Z")!

    // MARK: Horas de una fila

    func testJornadaAbiertaDiceEntradaYTiempoSinSegundos() {
        let texto = AttendanceUx.horas(estado: .presente, entrada: entrada, salida: nil, ahora: ahora)
        XCTAssertEqual(texto, "Entrada 14:05 · 4 h 5 min")
    }

    func testRecienEntradoNoDiceCeroMinutos() {
        let casiAhora = ISO8601DateFormatter().date(from: "2026-12-02T20:05:30Z")!
        XCTAssertEqual(AttendanceUx.horas(estado: .presente, entrada: entrada, salida: nil, ahora: casiAhora), "Entrada 14:05")
    }

    func testJornadaCompletaDiceEntradaSalidaYDuracion() {
        let texto = AttendanceUx.horas(estado: .completo, entrada: entrada, salida: "2026-12-03T00:30:00Z", ahora: ahora)
        XCTAssertEqual(texto, "Entrada 14:05 · Salida 18:30 · 4 h 25 min")
    }

    func testJornadaAbiertaDeMasDeVeinticuatroHorasEsUnOlvido() {
        let vieja = "2026-12-01T20:05:00Z"
        XCTAssertEqual(
            AttendanceUx.horas(estado: .presente, entrada: vieja, salida: nil, ahora: ahora),
            "Sin salida desde el 1 dic"
        )
        let chip = AttendanceUx.chip(estado: .presente, entrada: vieja, ahora: ahora)
        XCTAssertEqual(chip.texto, "Sin salida")
        XCTAssertEqual(chip.tono, .warning)
    }

    func testSinEntradaNoTieneHorasYSuNotaDiceQueFaltaPreguntar() {
        XCTAssertNil(AttendanceUx.horas(estado: .ausente, entrada: nil, salida: nil, ahora: ahora))
        XCTAssertNil(AttendanceUx.horas(estado: .justificada, entrada: nil, salida: nil, ahora: ahora))
        XCTAssertEqual(AttendanceUx.notaSinEntrada(trabajando: false), "Falta preguntar por qué")
        XCTAssertEqual(AttendanceUx.notaSinEntrada(trabajando: true), "Con actividad en curso · falta preguntar por qué")
    }

    // MARK: Estados con palabras

    func testLosEstadosSeDicenConPalabrasDeCampo() {
        XCTAssertEqual(AttendanceEstado.presente.label, "En jornada")
        XCTAssertEqual(AttendanceEstado.completo.label, "Completó")
        XCTAssertEqual(AttendanceEstado.ausente.label, "Sin entrada")
        let enJornada = AttendanceUx.chip(estado: .presente, entrada: entrada, ahora: ahora)
        XCTAssertEqual(enJornada.texto, "En jornada")
        XCTAssertEqual(enJornada.tono, .success)
        // «Sin entrada» es aviso (ámbar), no alarma.
        XCTAssertEqual(AttendanceUx.chip(estado: .ausente, entrada: nil, ahora: ahora).tono, .warning)
        // La falta justificada no lleva tono semántico: se pinta con el magenta de categoría.
        XCTAssertNil(AttendanceUx.chip(estado: .justificada, entrada: nil, ahora: ahora).tono)
    }

    // MARK: Cifras y título de la lista

    private func fila(_ estado: AttendanceEstado, id: Int) -> AttendanceDayRow {
        AttendanceDayRow(
            member: AttendanceTeamMember(raw: ["userId": id, "userName": "Persona \(id)"]),
            estado: estado,
            checkIn: nil,
            checkOut: nil,
            entryPunch: nil,
            exitPunch: nil,
            fotoEntrada: nil,
            fotoSalida: nil,
            justification: nil,
            avisos: [],
            correcciones: [],
            isMe: false
        )
    }

    func testLasCifrasCuadranConLaLista() {
        var filas = (1...8).map { fila(.presente, id: $0) }
        filas.append(fila(.completo, id: 9))
        filas.append(fila(.ausente, id: 10))
        let metricas = AttendanceUx.metricas(filas)
        XCTAssertEqual(metricas.map(\.etiqueta), ["En jornada", "Completaron", "Sin entrada"])
        XCTAssertEqual(metricas.map(\.valor), ["8", "1", "1"])
        XCTAssertEqual(metricas[2].pista, "falta preguntar por qué")
        // Y los filtros dan los mismos conteos que las cifras.
        let filtros = AttendanceUx.filtros(filas)
        XCTAssertEqual(filtros.map(\.etiqueta), ["Todos", "En jornada", "Completó", "Sin entrada"])
        XCTAssertEqual(filtros.map(\.conteo), [10, 8, 1, 1])
        XCTAssertTrue(AttendanceUx.metricas([]).isEmpty)
    }

    func testElTituloDeLaListaNoRepiteLaCuentaDelFiltro() {
        // La cuenta ya está en el chip («Todos 10»): el encabezado solo dice de qué lista se trata.
        XCTAssertEqual(AttendanceUx.tituloLista(nil, visibles: 10), "Equipo")
        XCTAssertEqual(AttendanceUx.tituloLista(.ausente, visibles: 1), "Sin entrada")
    }

    func testLosFiltrosSinNadieSeCallanSalvoElElegido() {
        // 9 en jornada y 1 sin entrada: «Completó» y «Falta justificada» no informan.
        var filas = (1...9).map { fila(.presente, id: $0) }
        filas.append(fila(.ausente, id: 10))
        XCTAssertEqual(AttendanceUx.filtros(filas).map(\.etiqueta), ["Todos", "En jornada", "Sin entrada"])
        XCTAssertEqual(AttendanceUx.filtros(filas).map(\.conteo), [10, 9, 1])
        // El que está elegido se queda aunque ya no tenga a nadie.
        let conElegido = AttendanceUx.filtros(filas, seleccion: .completo)
        XCTAssertEqual(conElegido.map(\.etiqueta), ["Todos", "En jornada", "Completó", "Sin entrada"])
    }

    func testUnaJornadaAbiertaDeMasDeUnDiaEsSinSalidaNoEnJornada() {
        XCTAssertEqual(AttendanceEstado.sinSalida.label, "Sin salida")
        XCTAssertEqual(AttendanceEstado.sinSalida.tone, .warning)
        XCTAssertTrue(AttendanceUx.esSinSalida(entrada: "2026-12-01T20:05:00Z", ahora: ahora))
        XCTAssertFalse(AttendanceUx.esSinSalida(entrada: entrada, ahora: ahora))
        XCTAssertEqual(
            AttendanceUx.horas(estado: .sinSalida, entrada: "2026-12-01T20:05:00Z", salida: nil, ahora: ahora),
            "Sin salida desde el 1 dic"
        )
    }

    // MARK: «hace cuánto» corto

    func testHaceCuantoEsCortoYSinMinutosCompletos() {
        let base = ISO8601DateFormatter().date(from: "2026-12-03T00:10:00Z")!
        XCTAssertEqual(AttendanceClock.haceCuanto(base.addingTimeInterval(-20), ahora: base), "hace un momento")
        XCTAssertEqual(AttendanceClock.haceCuanto(base.addingTimeInterval(-5 * 60), ahora: base), "hace 5 min")
        XCTAssertEqual(AttendanceClock.haceCuanto(base.addingTimeInterval(-3 * 3600), ahora: base), "hace 3 h")
        XCTAssertEqual(AttendanceClock.haceCuanto(base.addingTimeInterval(-2 * 86_400), ahora: base), "hace 2 días")
    }

    // MARK: Selector de día

    func testElSelectorDiceElDiaEnCorto() {
        // Un 5 de marzo del año en curso (siempre es otro día que hoy: el año va sin escribirse).
        let anio = AttendanceClock.today().prefix(4)
        let texto = AttendanceClock.etiquetaCorta("\(anio)-03-05", esHoy: false)
        XCTAssertTrue(texto.contains("5 mar"), texto)
        XCTAssertFalse(texto.contains(","), texto)
        XCTAssertTrue(AttendanceClock.etiquetaCorta(AttendanceClock.today(), esHoy: true).hasPrefix("Hoy · "))
    }

    // MARK: Horarios

    func testLasHorasExtraDicenMinutos() {
        XCTAssertEqual(HorariosReglas.horas(90), "1 h 30 min")
        XCTAssertEqual(HorariosReglas.horas(120), "2 h")
        XCTAssertEqual(HorariosReglas.horas(45), "45 min")
        XCTAssertEqual(HorariosReglas.horas(nil), "0 min")
    }

    // MARK: Ventana de comida en 24 h

    func testLaVentanaSeEscribeEn24Horas() throws {
        let json = """
        {"debeRegistrar": true, "siguiente": "salida",
         "ventana": {"inicio": "15:00", "fin": "16:00", "regresoLimite": "16:05", "texto": "3:00 a 4:00 p.m."}}
        """
        let dia = try JSONDecoder().decode(LunchMyDay.self, from: Data(json.utf8))
        XCTAssertEqual(dia.windowText, "15:00 a 16:00")
        XCTAssertEqual(dia.lateReturnText, "Ya pasó la hora de regreso (16:05)")
    }

    func testLaVentanaDeLaApiConInstantesSaleEnHoraDeMexico() throws {
        // 21:00 y 22:00 UTC = 15:00 y 16:00 en México.
        let json = """
        {"debeRegistrar": true, "siguiente": "salida",
         "ventana": {"inicio": "2026-12-02T21:00:00.000Z", "fin": "2026-12-02T22:00:00.000Z", "regresoLimite": "2026-12-02T22:05:00.000Z"}}
        """
        let dia = try JSONDecoder().decode(LunchMyDay.self, from: Data(json.utf8))
        XCTAssertEqual(dia.windowText, "15:00 a 16:00")
        XCTAssertEqual(dia.lateReturnText, "Ya pasó la hora de regreso (16:05)")
    }

    func testSinHorasPasaElTextoDeLaApiA24Horas() throws {
        let json = #"{"debeRegistrar": true, "siguiente": "salida", "ventana": {"texto": "3:00 a 4:00 p.m."}}"#
        let dia = try JSONDecoder().decode(LunchMyDay.self, from: Data(json.utf8))
        XCTAssertEqual(dia.windowText, "15:00 a 16:00")
    }

    func testPasarTextosA24Horas() {
        XCTAssertEqual(LunchMyDay.a24Horas("3:00 a 4:00 p.m."), "15:00 a 16:00")
        XCTAssertEqual(
            LunchMyDay.a24Horas("Oficina de 3:00 a 4:00 p.m.; cuadrilla, una hora libre entre 1:00 y 5:00 p.m."),
            "Oficina de 15:00 a 16:00; cuadrilla, una hora libre entre 13:00 y 17:00"
        )
        // La hora de arriba no puede ser de la tarde si la siguiente es menor: «11:00 a 1:00 p.m.».
        XCTAssertEqual(LunchMyDay.a24Horas("11:00 a 1:00 p.m."), "11:00 a 13:00")
        XCTAssertEqual(LunchMyDay.a24Horas("9:00 a. m. a 1:00 p. m."), "09:00 a 13:00")
        XCTAssertEqual(LunchMyDay.a24Horas("12:00 a.m."), "00:00")
        // Lo que ya viene en 24 h se queda igual.
        XCTAssertEqual(LunchMyDay.a24Horas("15:00 a 16:00"), "15:00 a 16:00")
    }

    func testHora24DeUnInstanteOUnaHora() {
        XCTAssertEqual(LunchMyDay.hora24("2026-12-02T22:05:00Z"), "16:05")
        XCTAssertEqual(LunchMyDay.hora24("15:00"), "15:00")
        XCTAssertEqual(LunchMyDay.hora24("9:05"), "09:05")
        XCTAssertNil(LunchMyDay.hora24(""))
        XCTAssertNil(LunchMyDay.hora24(nil))
        XCTAssertNil(LunchMyDay.hora24("pronto"))
    }

    func testLasVentanasDelEquipoNoDicenPM() {
        XCTAssertFalse(LunchVentanas.delEquipo.contains("p.m."))
        XCTAssertTrue(LunchVentanas.delEquipo.contains("15:00 a 16:00"))
    }
}
