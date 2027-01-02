import XCTest
@testable import NexaraApp

// MARK: - Pruebas de las reglas de Asistencia «Obra» (precisión, anillo de horas, línea del día, equipo, historial)
//
// Escritas sin Mac (20-12-2026); las corre el trabajo «iOS · pruebas unitarias» del CI. Las horas se dan en UTC con «Z»:
// México (America/Mexico_City) va seis horas atrás en diciembre y la app siempre escribe en su zona. El viernes 18 de
// diciembre de 2026 a las 09:41 en México es 15:41 UTC; el lunes de esa semana es el 14.

final class AsistenciaPremiumTests: XCTestCase {

    private typealias Reglas = AsistenciaPremiumReglas

    private func fecha(_ iso: String) -> Date {
        ISO8601DateFormatter().date(from: iso)!
    }

    // 08:52 en México y «ahora» = 09:41 (viernes 18 dic).
    private var entrada: Date { fecha("2026-12-18T14:52:00Z") }
    private var ahora: Date { fecha("2026-12-18T15:41:00Z") }

    // MARK: Precisión

    func testLaPrecisionSeDiceEnMetrosYDesdeUnKilometroEnKm() {
        XCTAssertEqual(Reglas.precisionTexto(12), "±12 m")
        XCTAssertEqual(Reglas.precisionTexto(11.6), "±12 m")
        XCTAssertEqual(Reglas.precisionTexto(0), "±0 m")
        XCTAssertEqual(Reglas.precisionTexto(1000), "±1,0 km")
        XCTAssertEqual(Reglas.precisionTexto(2400), "±2,4 km")
    }

    func testSinMedidaValidaLaPrecisionNoSeDice() {
        XCTAssertNil(Reglas.precisionTexto(nil))
        XCTAssertNil(Reglas.precisionTexto(-3))
        XCTAssertNil(Reglas.precisionTexto(.nan))
        XCTAssertNil(Reglas.precision(nil))
        XCTAssertNil(Reglas.precision(.infinity))
    }

    func testLaPrecisionUsaLosMismosCortesQueLaNotaAlRegistrar() {
        XCTAssertEqual(Reglas.precision(12), .buena)
        XCTAssertEqual(Reglas.precision(AttendanceCheckInNota.precisionBaja), .buena)
        XCTAssertEqual(Reglas.precision(AttendanceCheckInNota.precisionBaja + 1), .aproximada)
        XCTAssertEqual(Reglas.precision(AttendanceCheckInNota.precisionARevisar), .aproximada)
        XCTAssertEqual(Reglas.precision(AttendanceCheckInNota.precisionARevisar + 1), .baja)
    }

    func testElChipDeUbicacionDiceLoQueFalta() {
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: false, hayPunto: false, metros: nil).texto, "Ubicación apagada")
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: false, hayPunto: true, metros: 10).tono, .warning)
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: true, hayPunto: false, metros: nil).texto, "Buscando ubicación…")
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: true, hayPunto: false, metros: nil).tono, .neutral)
        let lista = Reglas.estadoUbicacion(permiso: true, hayPunto: true, metros: 12)
        XCTAssertEqual(lista.texto, "Ubicación lista")
        XCTAssertEqual(lista.tono, .success)
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: true, hayPunto: true, metros: 150).texto, "Ubicación aproximada")
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: true, hayPunto: true, metros: 450).texto, "Precisión baja")
        // Con punto pero sin medida de precisión se da por buena (no se inventa un aviso).
        XCTAssertEqual(Reglas.estadoUbicacion(permiso: true, hayPunto: true, metros: nil).texto, "Ubicación lista")
    }

    func testSoloLaPrecisionBajaAvisaQueLaChecadaQuedaParaRevisar() {
        XCTAssertEqual(Reglas.avisoPrecision(450), "Con ±450 m tu checada quedará para revisar.")
        XCTAssertNil(Reglas.avisoPrecision(150))
        XCTAssertNil(Reglas.avisoPrecision(12))
        XCTAssertNil(Reglas.avisoPrecision(nil))
    }

    // MARK: Horas trabajadas

    func testLasHorasTrabajadasCorrenContraAhoraOContraLaSalida() {
        XCTAssertEqual(Reglas.trabajadosSegundos(entrada: entrada, salida: nil, ahora: ahora), 49 * 60, accuracy: 0.001)
        let salida = fecha("2026-12-18T23:00:00Z")
        XCTAssertEqual(Reglas.trabajadosSegundos(entrada: entrada, salida: salida, ahora: ahora), 8 * 3600 + 8 * 60, accuracy: 0.001)
        XCTAssertEqual(Reglas.trabajadosSegundos(entrada: nil, salida: nil, ahora: ahora), 0)
        // Una entrada «del futuro» (reloj desfasado) no da horas negativas.
        XCTAssertEqual(Reglas.trabajadosSegundos(entrada: ahora, salida: nil, ahora: entrada), 0)
    }

    func testElAnilloSeLlenaConUnaJornadaDeOchoHorasYNoPasaDeUno() {
        XCTAssertEqual(Reglas.avanceHoras(49 * 60), 49.0 / 480.0, accuracy: 0.0001)
        XCTAssertEqual(Reglas.avanceHoras(4 * 3600), 0.5, accuracy: 0.0001)
        XCTAssertEqual(Reglas.avanceHoras(12 * 3600), 1)
        XCTAssertEqual(Reglas.avanceHoras(0), 0)
        XCTAssertEqual(Reglas.avanceHoras(-60), 0)
        XCTAssertEqual(Reglas.avanceHoras(.nan), 0)
        XCTAssertEqual(Reglas.avanceHoras(3600, baseMinutos: 0), 0)
    }

    func testLasHorasTrabajadasSeEscribenSinSegundos() {
        XCTAssertEqual(Reglas.horasTexto(49 * 60), "0:49")
        XCTAssertEqual(Reglas.horasTexto(8 * 3600 + 5 * 60 + 40), "8:05")
        XCTAssertEqual(Reglas.horasTexto(0), "0:00")
        XCTAssertEqual(Reglas.horasTexto(.nan), "0:00")
        XCTAssertEqual(Reglas.horasTexto(-30), "0:00")
    }

    // MARK: Línea del día

    func testLaLineaDelDiaEsDeOchoADieciochoConLaJornadaYLaMarcaDeAhora() {
        let linea = Reglas.lineaDelDia(entrada: entrada, salida: nil, comida: nil, actividades: [], ahora: ahora)
        XCTAssertEqual(linea.ejeDesde, 8)
        XCTAssertEqual(linea.ejeHasta, 18)
        XCTAssertEqual(linea.marcas, [8, 12, 16, 18])
        XCTAssertEqual(linea.jornada?.desde ?? -1, 8 + 52.0 / 60, accuracy: 0.001)
        XCTAssertEqual(linea.jornada?.hasta ?? -1, 9 + 41.0 / 60, accuracy: 0.001)
        XCTAssertEqual(linea.ahora ?? -1, 9 + 41.0 / 60, accuracy: 0.001)
        XCTAssertNil(linea.comida)
        XCTAssertTrue(linea.actividades.isEmpty)
    }

    func testSinEntradaNoHayJornadaYAntesDeLasOchoNoHayMarcaDeAhora() {
        let temprano = fecha("2026-12-18T13:00:00Z") // 07:00 en México
        let linea = Reglas.lineaDelDia(entrada: nil, salida: nil, comida: nil, actividades: [], ahora: temprano)
        XCTAssertNil(linea.jornada)
        XCTAssertNil(linea.ahora)
        XCTAssertEqual(linea.ejeDesde, 8)
        XCTAssertEqual(linea.ejeHasta, 18)
    }

    func testLaComidaYLasActividadesSePintanEnSuHora() {
        let medioDia = fecha("2026-12-18T19:00:00Z") // 13:00 en México
        let comida = Reglas.Comida(desde: fecha("2026-12-18T18:00:00Z"), hasta: fecha("2026-12-18T18:40:00Z"))
        let actividades = [
            // Sin plan: queda una marca corta de un cuarto de hora (15:00 en México).
            Reglas.ActividadPlan(inicio: fecha("2026-12-18T21:00:00Z"), minutos: nil),
            // 11:15 en México, una hora de plan.
            Reglas.ActividadPlan(inicio: fecha("2026-12-18T17:15:00Z"), minutos: 60),
        ]
        let linea = Reglas.lineaDelDia(entrada: entrada, salida: nil, comida: comida, actividades: actividades, ahora: medioDia)
        XCTAssertEqual(linea.comida?.desde ?? -1, 12, accuracy: 0.001)
        XCTAssertEqual(linea.comida?.hasta ?? -1, 12 + 40.0 / 60, accuracy: 0.001)
        XCTAssertEqual(linea.actividades.count, 2)
        // Salen en orden de hora aunque lleguen desordenadas.
        XCTAssertEqual(linea.actividades[0].desde, 11.25, accuracy: 0.001)
        XCTAssertEqual(linea.actividades[0].hasta, 12.25, accuracy: 0.001)
        XCTAssertEqual(linea.actividades[1].desde, 15, accuracy: 0.001)
        XCTAssertEqual(linea.actividades[1].hasta, 15.25, accuracy: 0.001)
    }

    func testUnaComidaSinRegresoCorreHastaAhora() {
        let medioDia = fecha("2026-12-18T19:00:00Z") // 13:00
        let comida = Reglas.Comida(desde: fecha("2026-12-18T18:00:00Z"), hasta: nil)
        let linea = Reglas.lineaDelDia(entrada: entrada, salida: nil, comida: comida, actividades: [], ahora: medioDia)
        XCTAssertEqual(linea.comida?.desde ?? -1, 12, accuracy: 0.001)
        XCTAssertEqual(linea.comida?.hasta ?? -1, 13, accuracy: 0.001)
    }

    func testElEjeSeAbreParaUnTurnoQueEmpiezaAntesOTerminaDespues() {
        // Entrada 06:30 en México.
        let madrugada = Reglas.lineaDelDia(
            entrada: fecha("2026-12-18T12:30:00Z"), salida: nil, comida: nil, actividades: [],
            ahora: fecha("2026-12-18T15:41:00Z")
        )
        XCTAssertEqual(madrugada.ejeDesde, 6)
        XCTAssertEqual(madrugada.marcas, [6, 10, 14, 18])
        // Entrada 08:00 y ahora 20:30 en México.
        let tarde = Reglas.lineaDelDia(
            entrada: fecha("2026-12-18T14:00:00Z"), salida: nil, comida: nil, actividades: [],
            ahora: fecha("2026-12-19T02:30:00Z")
        )
        XCTAssertEqual(tarde.ejeDesde, 8)
        XCTAssertEqual(tarde.ejeHasta, 21)
        XCTAssertEqual(tarde.marcas, [8, 12, 16, 20, 21])
    }

    func testUnaJornadaCerradaTerminaEnSuSalida() {
        let salida = fecha("2026-12-18T23:00:00Z") // 17:00
        let linea = Reglas.lineaDelDia(
            entrada: entrada, salida: salida, comida: nil, actividades: [],
            ahora: fecha("2026-12-19T01:00:00Z") // 19:00
        )
        XCTAssertEqual(linea.jornada?.hasta ?? -1, 17, accuracy: 0.001)
        // El eje sigue en 18 h: la jornada terminó antes y «ahora» (19:00) ya no cae dentro de la línea.
        XCTAssertEqual(linea.ejeHasta, 18)
        XCTAssertNil(linea.ahora)
    }

    func testLaFraccionDeUnaHoraEnLaLineaQuedaEntreCeroYUno() {
        XCTAssertEqual(Reglas.fraccion(13, ejeDesde: 8, ejeHasta: 18), 0.5, accuracy: 0.0001)
        XCTAssertEqual(Reglas.fraccion(5, ejeDesde: 8, ejeHasta: 18), 0)
        XCTAssertEqual(Reglas.fraccion(20, ejeDesde: 8, ejeHasta: 18), 1)
        XCTAssertEqual(Reglas.fraccion(10, ejeDesde: 8, ejeHasta: 8), 0)
    }

    // MARK: Las actividades de hoy

    func testElResumenDeActividadesDiceCuantasYCuandoEmpiezaLaPrimera() {
        let cuatro = Reglas.resumenActividades(total: 4, primeraHora: "09:00")
        XCTAssertEqual(cuatro.titulo, "4 actividades")
        XCTAssertEqual(cuatro.pie, "La primera, a las 09:00")
        XCTAssertEqual(Reglas.resumenActividades(total: 1, primeraHora: nil).titulo, "1 actividad")
        XCTAssertNil(Reglas.resumenActividades(total: 1, primeraHora: nil).pie)
        let ninguna = Reglas.resumenActividades(total: 0, primeraHora: "09:00")
        XCTAssertEqual(ninguna.titulo, "Sin actividades")
        XCTAssertNil(ninguna.pie)
    }

    func testLaPrimeraHoraSoloContaLasDeHoy() {
        let hoy = "2026-12-18"
        let inicios = [
            fecha("2026-12-18T17:15:00Z"), // 11:15 hoy
            fecha("2026-12-18T15:00:00Z"), // 09:00 hoy
            fecha("2026-12-17T14:00:00Z"), // ayer 08:00: no cuenta
        ]
        XCTAssertEqual(Reglas.primeraHora(inicios, hoy: hoy), "09:00")
        XCTAssertNil(Reglas.primeraHora([fecha("2026-12-17T14:00:00Z")], hoy: hoy))
        XCTAssertNil(Reglas.primeraHora([], hoy: hoy))
    }

    func testElAnilloDeActividadesYSuTexto() {
        XCTAssertEqual(Reglas.avanceActividades(hechas: 1, total: 4) ?? -1, 0.25, accuracy: 0.0001)
        XCTAssertEqual(Reglas.avanceActividades(hechas: 9, total: 4), 1)
        XCTAssertNil(Reglas.avanceActividades(hechas: 0, total: 0))
        XCTAssertEqual(Reglas.hechasTexto(hechas: 1, total: 4), "1 de 4 hechas")
        XCTAssertEqual(Reglas.hechasTexto(hechas: 9, total: 4), "4 de 4 hechas")
    }

    func testLasActividadesDeHoyDicenCuantasSonYCualSigue() {
        let abiertas = [
            Reglas.ActividadDeHoy(titulo: "Visita AN-0156", inicio: fecha("2026-12-18T17:15:00Z"), minutos: 60),
            Reglas.ActividadDeHoy(titulo: "Cotizar", inicio: fecha("2026-12-18T15:00:00Z"), minutos: 30),
            Reglas.ActividadDeHoy(titulo: "Sin hora", inicio: nil, minutos: nil),
            Reglas.ActividadDeHoy(titulo: "De ayer", inicio: fecha("2026-12-17T17:00:00Z"), minutos: nil),
        ]
        let hoy = Reglas.actividadesHoy(abiertas: abiertas, hechas: 1, hoy: "2026-12-18")
        // Abiertas + hechas hoy.
        XCTAssertEqual(hoy.total, 5)
        XCTAssertEqual(hoy.hechas, 1)
        XCTAssertEqual(hoy.primeraHora, "09:00")
        // Solo las de hoy con hora entran al plan de la línea, en orden.
        XCTAssertEqual(hoy.plan.count, 2)
        XCTAssertEqual(hoy.plan.first?.minutos, 30)
        XCTAssertEqual(hoy.sigue, "Sigue: Cotizar a las 09:00")
    }

    func testSinTituloLaQueSigueSeDiceIgual() {
        let abiertas = [Reglas.ActividadDeHoy(titulo: "", inicio: fecha("2026-12-18T15:00:00Z"), minutos: nil)]
        XCTAssertEqual(
            Reglas.actividadesHoy(abiertas: abiertas, hechas: 0, hoy: "2026-12-18").sigue,
            "Sigue: una actividad a las 09:00"
        )
        let sinHora = [Reglas.ActividadDeHoy(titulo: "Algo", inicio: nil, minutos: nil)]
        let resultado = Reglas.actividadesHoy(abiertas: sinHora, hechas: -2, hoy: "2026-12-18")
        XCTAssertNil(resultado.sigue)
        XCTAssertEqual(resultado.hechas, 0)
        XCTAssertEqual(resultado.total, 1)
    }

    // MARK: Equipo

    func testElResumenDelEquipoCuentaConEntradaEnJornadaYSinEntrada() {
        let estados: [AttendanceEstado] = [.presente, .presente, .completo, .sinSalida, .ausente, .justificada]
        let resumen = Reglas.resumenEquipo(estados)
        XCTAssertEqual(resumen.total, 6)
        XCTAssertEqual(resumen.conEntrada, 4)
        XCTAssertEqual(resumen.enJornada, 2)
        XCTAssertEqual(resumen.completaron, 1)
        XCTAssertEqual(resumen.sinEntrada, 1)
        XCTAssertEqual(resumen.cifra, "4/6")
        XCTAssertEqual(resumen.avance, 4.0 / 6.0, accuracy: 0.0001)
    }

    func testUnEquipoVacioNoDivideEntreCero() {
        let resumen = Reglas.resumenEquipo([])
        XCTAssertEqual(resumen.avance, 0)
        XCTAssertEqual(resumen.cifra, "0/0")
    }

    func testLaSenalDeGpsSoloMiraAQuienEstaEnJornada() {
        // 1, 2 y 3 en jornada (el 3 repetido no cuenta doble); 1 y 3 tienen punto; el 9 no está en jornada.
        let senal = Reglas.senalGps(enJornada: [1, 2, 3, 3], conPunto: [1, 3, 9])
        XCTAssertEqual(senal.conGps, 2)
        XCTAssertEqual(senal.sinSenal, 1)
        XCTAssertEqual(Reglas.senalTexto(Reglas.SenalGps(conGps: 7, sinSenal: 1)), "7 con GPS · 1 sin señal")
        XCTAssertEqual(Reglas.senalTexto(Reglas.SenalGps(conGps: 7, sinSenal: 0)), "7 con GPS")
    }

    func testLaSenalDeGpsSeLeeDeLasFilasDeGpsTeam() {
        let filas = [
            GpsTeamLocation(raw: ["id": 1, "usuarioId": 101, "latitud": 19.04, "longitud": -98.2, "estaActivo": true]),
            GpsTeamLocation(raw: ["id": 2, "usuarioId": 102]),
        ]
        let conPunto = Set(MapaEquipoRules.personas(filas).map { $0.id })
        let senal = Reglas.senalGps(enJornada: [101, 102], conPunto: conPunto)
        XCTAssertEqual(senal.conGps, 1)
        XCTAssertEqual(senal.sinSenal, 1)
    }

    func testLosNombresDeQuienNoHaEntradoSeAcortan() {
        XCTAssertNil(Reglas.nombresTexto([]))
        XCTAssertNil(Reglas.nombresTexto(["  "]))
        XCTAssertEqual(Reglas.nombresTexto(["Ana"]), "Ana")
        XCTAssertEqual(Reglas.nombresTexto(["Ana", "Luis"]), "Ana y Luis")
        XCTAssertEqual(Reglas.nombresTexto(["Ana", "Luis", "Rosa", "Pedro"]), "Ana, Luis y 2 más")
        XCTAssertEqual(Reglas.personasTexto(1), "1 persona")
        XCTAssertEqual(Reglas.personasTexto(3), "3 personas")
    }

    func testLaFilaDeGpsDiceHaceCuantoYSiSeMueve() {
        let base = fecha("2026-12-18T16:00:00Z")
        let cuando = base.addingTimeInterval(-5 * 60)
        XCTAssertEqual(
            Reglas.gpsDetalle(cuando: cuando, velocidadKmh: 28.4, ahora: base),
            "Hace 5 min · en movimiento (28 km/h)"
        )
        XCTAssertEqual(Reglas.gpsDetalle(cuando: cuando, velocidadKmh: 1.2, ahora: base), "Hace 5 min · sin moverse")
        XCTAssertEqual(Reglas.gpsDetalle(cuando: cuando, velocidadKmh: nil, ahora: base), "Hace 5 min")
        XCTAssertEqual(Reglas.gpsDetalle(cuando: nil, velocidadKmh: 0, ahora: base), "sin moverse")
        XCTAssertNil(Reglas.gpsDetalle(cuando: nil, velocidadKmh: nil, ahora: base))
        XCTAssertEqual(Reglas.gpsDetalle(cuando: cuando, velocidadKmh: .nan, ahora: base), "Hace 5 min")
    }

    // MARK: Guardias

    func testEsteFinDeSemanaEsElProximoQueCaeEnLosSiguientesSieteDias() {
        // Viernes 18 dic: el sábado 19 es «este fin de semana»; el 26 ya es de los próximos.
        XCTAssertTrue(Reglas.esEsteFinDeSemana(sabado: "2026-12-19", pasado: false, hoy: "2026-12-18"))
        XCTAssertFalse(Reglas.esEsteFinDeSemana(sabado: "2026-12-26", pasado: false, hoy: "2026-12-18"))
        // Domingo 20: el fin de semana ya empezó y sigue siendo «este».
        XCTAssertTrue(Reglas.esEsteFinDeSemana(sabado: "2026-12-19", pasado: false, hoy: "2026-12-20"))
        // Uno pasado nunca lo es.
        XCTAssertFalse(Reglas.esEsteFinDeSemana(sabado: "2026-12-12", pasado: true, hoy: "2026-12-18"))
        // Lunes 14: el sábado 19 queda a cinco días.
        XCTAssertTrue(Reglas.esEsteFinDeSemana(sabado: "2026-12-19", pasado: false, hoy: "2026-12-14"))
    }

    // MARK: Historial de la semana

    /// Un día de `days` y una checada de `attendances`, con el tipo escrito para que el compilador no infiera de más.
    private func dia(_ fecha: String, _ minutos: Int, abierto: Bool) -> [String: Any] {
        ["date": fecha, "totalMinutes": minutos, "isOpen": abierto]
    }

    private func checada(_ tipo: String, _ iso: String) -> [String: Any] {
        ["type": tipo, "timestamp": iso]
    }

    /// Una semana real de `attendance/range` (lo propio, plano): lunes y martes completos, miércoles justificado,
    /// jueves con entrada y sin salida, viernes (hoy) en jornada.
    private var rangoDeLaSemana: [String: Any] {
        let falta: [String: Any] = [
            "fecha": "2026-12-16",
            "motivo": "Incapacidad del IMSS por un día",
            "etiqueta": "Falta justificada · Incapacidad",
        ]
        let dias: [[String: Any]] = [
            dia("2026-12-14", 488, abierto: false),
            dia("2026-12-15", 495, abierto: false),
            dia("2026-12-18", 49, abierto: true),
        ]
        let checadas: [[String: Any]] = [
            checada("entrada", "2026-12-14T14:52:00Z"), // 08:52
            checada("salida", "2026-12-14T23:00:00Z"), // 17:00
            checada("entrada", "2026-12-15T14:30:00Z"), // 08:30
            checada("salida", "2026-12-15T22:45:00Z"), // 16:45
            checada("entrada", "2026-12-17T15:10:00Z"), // 09:10, sin salida
            checada("entrada", "2026-12-18T14:52:00Z"), // 08:52, hoy
        ]
        return ["days": dias, "attendances": checadas, "justificaciones": [falta]]
    }

    private var lunes: Date { AttendanceClock.date(fromDay: "2026-12-14")! }
    private var hoyViernes: Date { fecha("2026-12-18T16:00:00Z") } // 10:00 en México

    func testElRangoSeLeeDiaPorDiaConSusChecadasYSusFaltasJustificadas() {
        let registros = Reglas.registros(desde: rangoDeLaSemana)
        XCTAssertEqual(registros["2026-12-14"]?.minutos, 488)
        XCTAssertEqual(registros["2026-12-14"]?.abierta, false)
        XCTAssertNotNil(registros["2026-12-14"]?.entrada)
        XCTAssertNotNil(registros["2026-12-14"]?.salida)
        XCTAssertEqual(registros["2026-12-18"]?.abierta, true)
        XCTAssertNil(registros["2026-12-18"]?.salida)
        XCTAssertEqual(registros["2026-12-16"]?.justificada, true)
        XCTAssertEqual(registros["2026-12-16"]?.minutos, 0)
        // Un día sin nada no aparece.
        XCTAssertNil(registros["2026-12-19"])
    }

    func testSiHayVariasEntradasDelMismoDiaVaLaPrimeraYDeLasSalidasLaUltima() {
        let checadas: [[String: Any]] = [
            checada("entrada", "2026-12-14T16:00:00Z"),
            checada("entrada", "2026-12-14T14:00:00Z"),
            checada("salida", "2026-12-14T20:00:00Z"),
            checada("salida", "2026-12-14T23:00:00Z"),
        ]
        let raw: [String: Any] = ["attendances": checadas]
        let registro = Reglas.registros(desde: raw)["2026-12-14"]
        XCTAssertEqual(registro?.entrada, fecha("2026-12-14T14:00:00Z"))
        XCTAssertEqual(registro?.salida, fecha("2026-12-14T23:00:00Z"))
    }

    func testLaVersionDeJerarquiaSeLeeConLaPrimeraPersona() {
        let persona: [String: Any] = [
            "days": [dia("2026-12-14", 300, abierto: false)],
            "attendances": [checada("entrada", "2026-12-14T14:52:00Z")],
        ]
        let raw: [String: Any] = ["users": [persona]]
        let registros = Reglas.registros(desde: raw)
        XCTAssertEqual(registros["2026-12-14"]?.minutos, 300)
        XCTAssertNotNil(registros["2026-12-14"]?.entrada)
    }

    func testCadaDiaDeLaSemanaQuedaConSuEstado() {
        let registros = Reglas.registros(desde: rangoDeLaSemana)
        let dias = Reglas.semana(lunes: lunes, hoy: hoyViernes, registros: registros)
        XCTAssertEqual(dias.map { $0.clave }, ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"])
        XCTAssertEqual(dias.map { $0.nombre }, ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"])
        XCTAssertEqual(dias.map { $0.corto }, ["Lun 14", "Mar 15", "Mié 16", "Jue 17", "Vie 18"])
        XCTAssertEqual(dias.map { $0.estado }, [.completa, .completa, .justificada, .sinSalida, .enJornada])
        XCTAssertEqual(dias.map { $0.esHoy }, [false, false, false, false, true])
    }

    func testLosDiasQueNoHanLlegadoSonPorVenirYLosVaciosSinRegistro() {
        let miercoles = fecha("2026-12-16T16:00:00Z")
        let dias = Reglas.semana(lunes: lunes, hoy: miercoles, registros: [:])
        XCTAssertEqual(dias.map { $0.estado }, [.sinRegistro, .sinRegistro, .sinRegistro, .porVenir, .porVenir])
        XCTAssertEqual(Reglas.estadoDelDia(clave: "2026-12-18", hoy: "2026-12-18", registro: nil), .sinRegistro)
    }

    func testUnDiaAbiertoDeAyerEsSinSalidaYElDeHoyEnJornada() {
        let abierto = Reglas.Registro(minutos: 0, abierta: true, entrada: nil, salida: nil, justificada: false)
        XCTAssertEqual(Reglas.estadoDelDia(clave: "2026-12-18", hoy: "2026-12-18", registro: abierto), .enJornada)
        XCTAssertEqual(Reglas.estadoDelDia(clave: "2026-12-17", hoy: "2026-12-18", registro: abierto), .sinSalida)
    }

    func testElResumenDeLaSemanaSumaHorasDiasYEntradaMedia() {
        let registros = Reglas.registros(desde: rangoDeLaSemana)
        let dias = Reglas.semana(lunes: lunes, hoy: hoyViernes, registros: registros)
        let resumen = Reglas.resumenSemana(dias)
        XCTAssertEqual(resumen.minutos, 488 + 495 + 49)
        XCTAssertEqual(resumen.metaMinutos, 2400)
        // Con jornada: lunes, martes, jueves (sin salida) y viernes; el miércoles fue justificado.
        XCTAssertEqual(resumen.diasConJornada, 4)
        XCTAssertEqual(resumen.diasTranscurridos, 5)
        XCTAssertEqual(resumen.avance, Double(488 + 495 + 49) / 2400.0, accuracy: 0.0001)
        // Entradas: 08:52, 08:30, 09:10, 08:52 → media 08:51 (531 min).
        XCTAssertEqual(resumen.entradaMedia, "08:51")
    }

    func testLaMetaNoSePasaDeUnoNiRompeSinMeta() {
        let dias = Reglas.semana(lunes: lunes, hoy: hoyViernes, registros: Reglas.registros(desde: rangoDeLaSemana))
        XCTAssertEqual(Reglas.resumenSemana(dias, metaMinutos: 100).avance, 1)
        XCTAssertEqual(Reglas.resumenSemana(dias, metaMinutos: 0).avance, 0)
        XCTAssertNil(Reglas.resumenSemana([]).entradaMedia)
    }

    func testLasHorasDeLaSemanaSeEscribenConUnDecimalYComa() {
        XCTAssertEqual(Reglas.horasDecimalesTexto(0), "0 h")
        XCTAssertEqual(Reglas.horasDecimalesTexto(1932), "32,2 h")
        XCTAssertEqual(Reglas.horasDecimalesTexto(2400), "40 h")
        XCTAssertEqual(Reglas.horasDecimalesTexto(-5), "0 h")
    }

    func testLaEtiquetaDeLaSemanaDiceElRangoYSiCruzaDeMes() {
        XCTAssertEqual(Reglas.etiquetaSemana(lunes: lunes), "14 – 18 de diciembre")
        let cruce = AttendanceClock.date(fromDay: "2026-12-28")!
        XCTAssertEqual(Reglas.etiquetaSemana(lunes: cruce), "28 dic – 1 ene")
    }

    func testCadaDiaDelHistorialDiceSuEntradaSalidaYHoras() {
        let registros = Reglas.registros(desde: rangoDeLaSemana)
        let dias = Reglas.semana(lunes: lunes, hoy: hoyViernes, registros: registros)
        XCTAssertEqual(Reglas.lineaDelDiaHistorial(dias[0]), "08:52 → 17:00 · \(NxFormat.duracion(minutos: 488))")
        XCTAssertEqual(Reglas.lineaDelDiaHistorial(dias[3]), "09:10")
        XCTAssertEqual(Reglas.lineaDelDiaHistorial(dias[4]), "08:52 → en curso · \(NxFormat.duracion(minutos: 49))")
        XCTAssertEqual(Reglas.lineaDelDiaHistorial(dias[2]), "")
        XCTAssertEqual(Reglas.detalleVacio(.sinRegistro), "Sin checadas")
        XCTAssertEqual(Reglas.detalleVacio(.justificada), "Día justificado")
        XCTAssertEqual(Reglas.detalleVacio(.completa), "")
    }

    func testElTextoParaExportarTrayendoLaSemanaCompleta() {
        let registros = Reglas.registros(desde: rangoDeLaSemana)
        let dias = Reglas.semana(lunes: lunes, hoy: hoyViernes, registros: registros)
        let texto = Reglas.textoExportable(etiqueta: "14 – 18 de diciembre", dias: dias, resumen: Reglas.resumenSemana(dias))
        let lineas = texto.components(separatedBy: "\n")
        XCTAssertEqual(lineas.first, "Mi historial de asistencia · 14 – 18 de diciembre")
        XCTAssertEqual(lineas.count, 7)
        XCTAssertTrue(lineas[1].hasPrefix("Lun 14 · 08:52 → 17:00"))
        XCTAssertTrue(lineas[3].hasSuffix(FaltasJustificadas.etiqueta))
        XCTAssertTrue(lineas.last?.hasPrefix("Total: ") == true)
    }

    func testLasEtiquetasDeEstadoDelDia() {
        XCTAssertEqual(Reglas.EstadoDia.enJornada.etiqueta, "En jornada")
        XCTAssertEqual(Reglas.EstadoDia.completa.etiqueta, "Completa")
        XCTAssertEqual(Reglas.EstadoDia.sinSalida.etiqueta, "Sin salida")
        XCTAssertEqual(Reglas.EstadoDia.justificada.etiqueta, FaltasJustificadas.etiqueta)
        XCTAssertEqual(Reglas.EstadoDia.sinRegistro.etiqueta, "Sin registro")
        XCTAssertEqual(Reglas.EstadoDia.porVenir.etiqueta, "Por venir")
    }

    // MARK: Listas «Hoy» y «Esta semana» (maqueta v4)

    func testFilasHoySinNadaDicenQueFaltaSinInventarHoras() {
        let filas = Reglas.filasHoy(entrada: nil, comida: nil, salida: nil, ahora: Date())
        XCTAssertEqual(filas.map(\.id), ["entrada", "comida", "salida"])
        XCTAssertEqual(filas.map(\.valor), ["—", "—", "—"])
        XCTAssertTrue(filas.allSatisfy { $0.tono == .apagado })
    }

    func testFilasHoyConComidaTerminadaDanSusMinutos() {
        let entrada = Date(timeIntervalSince1970: 1_000_000)
        let comida = Reglas.Comida(desde: entrada.addingTimeInterval(4 * 3600), hasta: entrada.addingTimeInterval(4 * 3600 + 30 * 60))
        let filas = Reglas.filasHoy(entrada: entrada, comida: comida, salida: nil, ahora: entrada.addingTimeInterval(6 * 3600))
        XCTAssertEqual(filas[0].tono, .marca)
        XCTAssertEqual(filas[1].valor, "30 min")
        XCTAssertEqual(filas[2].subtitulo, "Al terminar tu jornada")
        XCTAssertEqual(
            Reglas.filasHoy(entrada: entrada, comida: nil, salida: nil, ahora: entrada, ventanaComida: "15:00 a 16:00")[1].subtitulo,
            "Te toca de 15:00 a 16:00"
        )
        XCTAssertEqual(
            Reglas.filasHoy(
                entrada: entrada, comida: nil, salida: nil, ahora: entrada.addingTimeInterval(9 * 3600),
                ventanaComida: "15:00 a 16:00", finComida: entrada.addingTimeInterval(7 * 3600)
            )[1].subtitulo,
            "Era de 15:00 a 16:00 · sin registrar"
        )
    }

    func testFilasSemana() {
        let r = Reglas.ResumenSemana(minutos: 2232, metaMinutos: 2400, diasConJornada: 4, diasTranscurridos: 4, entradaMedia: "08:54")
        let filas = Reglas.filasSemana(r)
        XCTAssertEqual(filas.map(\.valor), ["37 h 12 min", "4 de 4", "08:54"])
        XCTAssertEqual(filas[1].tono, .marca)
        XCTAssertEqual(Reglas.horasYMinutos(2400), "40 h")
        XCTAssertEqual(Reglas.horasYMinutos(45), "45 min")
    }

    // MARK: Equipo en listas (maqueta v4, 24-12-2026)

    func testEnInicioVanLasCifrasDeHoyYQuienFalta() {
        let estados: [AttendanceEstado] = [.presente, .sinSalida, .completo, .ausente, .ausente, .justificada]
        // Las mismas cifras del módulo, sin «ya salieron»; la de retardos solo si hubo.
        let cifras = AsistenciaEquipoListas.cifrasDeHoy(estados, tarde: 1)
        XCTAssertEqual(cifras.map(\.etiqueta), ["Con entrada", "Sin entrada", "Tarde"])
        XCTAssertEqual(cifras.map(\.valor), ["3", "2", "1"])
        XCTAssertEqual(cifras.map(\.clave), [AsistenciaEquipoListas.conEntrada, AsistenciaEquipoListas.sinEntrada, AsistenciaEquipoListas.conRetardo])
        XCTAssertEqual(AsistenciaEquipoListas.cifrasDeHoy(estados).map(\.etiqueta), ["Con entrada", "Sin entrada"])
        XCTAssertTrue(AsistenciaEquipoListas.cifrasDeHoy([]).isEmpty)
        // Quién falta: nombre corto, en orden y con «e» antes de «Irene».
        XCTAssertEqual(
            AsistenciaEquipoListas.quienFalta(sinEntrada: ["Irene Cano Ruiz", "Ana Solís"], conEntrada: 3),
            "Aún sin entrada: Ana Solís e Irene Cano"
        )
        XCTAssertEqual(AsistenciaEquipoListas.quienFalta(sinEntrada: ["Ana Solís"], conEntrada: 3), "Aún sin entrada: Ana Solís")
        // Nadie falta, faltan demasiados para nombrarlos o todavía no llega nadie: no se nombra a nadie.
        XCTAssertNil(AsistenciaEquipoListas.quienFalta(sinEntrada: [], conEntrada: 3))
        XCTAssertNil(AsistenciaEquipoListas.quienFalta(sinEntrada: ["Ana Solís", "Irene Cano", "Uno Más", "Otro Más"], conEntrada: 3))
        XCTAssertNil(AsistenciaEquipoListas.quienFalta(sinEntrada: ["Ana Solís", "Irene Cano"], conEntrada: 0))
    }

    @MainActor
    func testLaCifraTocadaEnInicioSeTomaUnaVez() {
        let pedida = AsistenciasPestanaPedida.shared
        pedida.pedir(.equipo, filtro: AsistenciaEquipoListas.sinEntrada)
        let pestana: AsistenciasTab? = pedida.consumir()
        let cifra: String? = pedida.consumirFiltro()
        let otraVez: String? = pedida.consumirFiltro()
        XCTAssertEqual(pestana, .equipo)
        XCTAssertEqual(cifra, AsistenciaEquipoListas.sinEntrada)
        XCTAssertNil(otraVez)
        // Pedir solo la pestaña no arrastra una cifra vieja.
        pedida.pedir(.equipo, filtro: AsistenciaEquipoListas.conRetardo)
        pedida.pedir(.comidas)
        let sinCifra: String? = pedida.consumirFiltro()
        let comidas: AsistenciasTab? = pedida.consumir()
        XCTAssertNil(sinCifra)
        XCTAssertEqual(comidas, .comidas)
    }

    func testCifrasDelEquipoYFiltro() {
        let estados: [AttendanceEstado] = [.presente, .presente, .completo, .sinSalida, .ausente, .justificada]
        let conComida = AsistenciaEquipoListas.cifras(estados, enComida: 1)
        XCTAssertEqual(conComida.map(\.valor), ["4", "1", "1"])
        XCTAssertEqual(conComida.last?.etiqueta, "En comida")
        XCTAssertEqual(AsistenciaEquipoListas.cifras(estados, enComida: nil).last?.etiqueta, "Ya salieron")
        XCTAssertTrue(AsistenciaEquipoListas.cifras([], enComida: 3).isEmpty)
        let conTarde = AsistenciaEquipoListas.cifras(estados, tarde: 2, enComida: 1)
        XCTAssertEqual(conTarde.map(\.etiqueta), ["Con entrada", "Sin entrada", "Tarde", "En comida"])
        XCTAssertNil(AsistenciaEquipoListas.pieDeCifras(fueraDeSitio: 0))
        XCTAssertEqual(AsistenciaEquipoListas.pieDeCifras(fueraDeSitio: 1), "1 persona checó fuera de sitio")
        XCTAssertEqual(AsistenciaEquipoListas.pieDeCifras(fueraDeSitio: 9), "9 personas checaron fuera de sitio")
        XCTAssertEqual(AsistenciaEquipoListas.secciones(filtro: AsistenciaEquipoListas.sinEntrada).map(\.estado), [.ausente])
        XCTAssertEqual(AsistenciaEquipoListas.secciones(filtro: nil).first?.estado, .ausente)
    }

    func testLineaDeCadaPersona() {
        func linea(_ estado: AttendanceEstado, trabajando: Bool = false, hoy: Bool = true) -> String {
            AttendanceUx.lineaDeFila(
                estado: estado, entrada: nil, salida: nil, departamento: "Operaciones",
                trabajandoSinEntrada: trabajando, esHoy: hoy
            )
        }
        XCTAssertEqual(linea(.ausente), "Aún sin entrada hoy")
        XCTAssertEqual(linea(.ausente, hoy: false), "No registró entrada")
        XCTAssertEqual(linea(.ausente, trabajando: true), "Con actividad en curso, sin entrada")
        XCTAssertEqual(linea(.presente), "Jornada abierta · Operaciones")
        let tarde = AttendanceUx.lineaDeFila(
            estado: .presente, entrada: nil, salida: nil, departamento: "Operaciones", fueraDeSitio: "Fuera de sitio",
            trabajandoSinEntrada: false, esHoy: true, minutosTarde: 80
        )
        XCTAssertEqual(tarde, "Jornada abierta · 1 h 20 min tarde · Fuera de sitio")
        XCTAssertEqual(AttendanceUx.tarde(47), "47 min tarde")
        XCTAssertNil(AttendanceUx.tarde(0))
        XCTAssertEqual(AttendanceUx.fueraDeSitioDeFila(["Corregida", "Fuera de sitio · 8.4 km de Oficina"]), "Fuera de sitio · 8.4 km")
        XCTAssertEqual(AttendanceUx.fueraDeSitioDeFila(["Fuera de sitio"]), "Fuera de sitio")
        XCTAssertNil(AttendanceUx.fueraDeSitioDeFila(["Corregida"]))
    }
}
