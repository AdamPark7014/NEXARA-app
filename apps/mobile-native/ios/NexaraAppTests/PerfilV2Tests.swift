import XCTest
import SwiftUI
@testable import NexaraApp

// MARK: - Pruebas del Perfil v2 (dirección v2, punto 6)
//
// La semana L–V, la frase de impacto de dirección, el tamaño de letra propio y los textos de los estados. Son
// reglas puras (`PerfilV2Rules`, `TamanoDeLetra`): no dependen de la pantalla ni de la zona del simulador, las
// fechas se arman con el calendario de México. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias».

final class PerfilV2Tests: XCTestCase {

    /// Instante en la zona de México.
    private func fecha(_ anio: Int, _ mes: Int, _ dia: Int, _ hora: Int = 9, _ minuto: Int = 41) -> Date {
        var c = DateComponents()
        c.year = anio
        c.month = mes
        c.day = dia
        c.hour = hora
        c.minute = minuto
        return NxFormat.calendar.date(from: c)!
    }

    /// Viernes 4 de diciembre de 2026, 09:41: el reloj fijo del demo.
    private var viernes: Date { fecha(2026, 12, 4) }

    // MARK: La semana L–V

    func testLaSemanaVaDeLunesAViernesConHoyMarcado() {
        let dias = [
            PerfilV2Rules.DiaAsistencia(fecha: "2026-11-30", minutos: 480),
            PerfilV2Rules.DiaAsistencia(fecha: "2026-12-01", minutos: 450),
            PerfilV2Rules.DiaAsistencia(fecha: "2026-12-04T00:00:00.000Z", minutos: 60),
        ]
        let semana = PerfilV2Rules.semana(dias: dias, hoy: viernes)
        XCTAssertEqual(semana.map { $0.letra }, ["L", "M", "M", "J", "V"])
        XCTAssertEqual(semana.map { $0.nombre }, ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"])
        XCTAssertEqual(semana.map { $0.clave }, ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"])
        XCTAssertEqual(semana.map { $0.minutos }, [480, 450, 0, 0, 60])
        XCTAssertEqual(semana.map { $0.esHoy }, [false, false, false, false, true])
        XCTAssertTrue(semana.allSatisfy { !$0.futuro })
    }

    func testElMartesLosDiasQueVienenSonFuturo() {
        let semana = PerfilV2Rules.semana(dias: [], hoy: fecha(2026, 12, 1))
        XCTAssertEqual(semana.map { $0.futuro }, [false, false, true, true, true])
        XCTAssertEqual(semana.map { $0.esHoy }, [false, true, false, false, false])
    }

    func testElFinDeSemanaLaSemanaEsLaQueTermina() {
        // Sábado 5 y domingo 6: la semana sigue siendo la del lunes 30 de noviembre, y ningún día es «hoy».
        for dia in [5, 6] {
            let semana = PerfilV2Rules.semana(dias: [], hoy: fecha(2026, 12, dia))
            XCTAssertEqual(semana.first?.clave, "2026-11-30")
            XCTAssertEqual(semana.last?.clave, "2026-12-04")
            XCTAssertTrue(semana.allSatisfy { !$0.esHoy && !$0.futuro })
        }
    }

    func testElLunesDeLaSemanaCaeEnLunes() {
        let calendario = NxFormat.calendar
        // Un lunes es su propio lunes.
        XCTAssertEqual(PerfilV2Rules.claveDeDia(PerfilV2Rules.lunesDe(fecha(2026, 11, 30))), "2026-11-30")
        // Del martes 1 al domingo 6 de diciembre, el lunes es el 30 de noviembre.
        for dia in 1...6 {
            let lunes = PerfilV2Rules.lunesDe(fecha(2026, 12, dia))
            XCTAssertEqual(calendario.component(.weekday, from: lunes), 2)
            XCTAssertEqual(PerfilV2Rules.claveDeDia(lunes), "2026-11-30")
        }
        XCTAssertEqual(PerfilV2Rules.claveDeDia(PerfilV2Rules.lunesDe(fecha(2026, 12, 7))), "2026-12-07")
    }

    func testElTotalSeDiceEnHorasYMinutos() {
        XCTAssertEqual(PerfilV2Rules.textoTotal(0), "Aún sin horas esta semana")
        XCTAssertEqual(PerfilV2Rules.textoTotal(1920), "32 h esta semana")
        XCTAssertEqual(PerfilV2Rules.textoTotal(330), "5 h 30 min esta semana")
        XCTAssertEqual(PerfilV2Rules.textoTotal(40), "40 min esta semana")
    }

    func testLasHorasDeCadaDiaSeDicenCortas() {
        XCTAssertEqual(PerfilV2Rules.horasCorto(0), "—")
        XCTAssertEqual(PerfilV2Rules.horasCorto(45), "45 min")
        XCTAssertEqual(PerfilV2Rules.horasCorto(480), "8 h")
        XCTAssertEqual(PerfilV2Rules.horasCorto(465), "7 h 45")
    }

    func testLasBarrasNuncaDejanInvisibleUnDiaConHoras() {
        XCTAssertEqual(PerfilV2Rules.alturaBarra(0, maximo: 480), 0)
        XCTAssertEqual(PerfilV2Rules.alturaBarra(480, maximo: 480), 1)
        XCTAssertEqual(PerfilV2Rules.alturaBarra(240, maximo: 480), 0.5, accuracy: 0.0001)
        XCTAssertGreaterThanOrEqual(PerfilV2Rules.alturaBarra(5, maximo: 480), 0.08)
        XCTAssertEqual(PerfilV2Rules.alturaBarra(60, maximo: 0), 0)
    }

    func testVoiceOverLeeLaSemanaConDiasCompletosYSinLosQueNoHanLlegado() {
        let semana = PerfilV2Rules.semana(
            dias: [
                PerfilV2Rules.DiaAsistencia(fecha: "2026-11-30", minutos: 480),
                PerfilV2Rules.DiaAsistencia(fecha: "2026-12-01", minutos: 450),
            ],
            hoy: fecha(2026, 12, 2)
        )
        XCTAssertEqual(
            PerfilV2Rules.descripcionSemana(semana),
            "15 h 30 min esta semana. Lunes 8 h, Martes 7 h 30 min, Miércoles sin horas."
        )
    }

    // MARK: Lo que manda la API

    func testLosDiasSeLeenDeLaRaizOSiNoDeLaPrimeraPersona() {
        let filas: [[String: Any]] = [
            ["date": "2026-12-01", "totalMinutes": 480, "isOpen": false],
            ["date": "2026-12-02T00:00:00.000Z", "totalMinutes": "60"],
            ["date": "mal", "totalMinutes": 10],
        ]
        let plano: [String: Any] = ["totalMinutes": 540, "days": filas]
        XCTAssertEqual(
            PerfilV2Rules.diasDeRango(plano),
            [
                PerfilV2Rules.DiaAsistencia(fecha: "2026-12-01", minutos: 480),
                PerfilV2Rules.DiaAsistencia(fecha: "2026-12-02", minutos: 60),
            ]
        )

        let diasDeSiete: [[String: Any]] = [["date": "2026-12-03", "totalMinutes": 300]]
        let diasDeOcho: [[String: Any]] = [["date": "2026-12-03", "totalMinutes": 100]]
        let personas: [[String: Any]] = [
            ["userId": 7, "days": diasDeSiete],
            ["userId": 8, "days": diasDeOcho],
        ]
        let jerarquia: [String: Any] = ["users": personas]
        XCTAssertEqual(
            PerfilV2Rules.diasDeRango(jerarquia),
            [PerfilV2Rules.DiaAsistencia(fecha: "2026-12-03", minutos: 300)]
        )
        XCTAssertTrue(PerfilV2Rules.diasDeRango([:]).isEmpty)
    }

    // MARK: Quién ve qué y la cabecera

    func testLaSemanaEsDeQuienChecaYElImpactoEsDeDireccion() {
        XCTAssertTrue(PerfilV2Rules.muestraSemana(cuentaDireccion: false, esCliente: false, esSucursal: false))
        XCTAssertFalse(PerfilV2Rules.muestraSemana(cuentaDireccion: true, esCliente: false, esSucursal: false))
        XCTAssertFalse(PerfilV2Rules.muestraSemana(cuentaDireccion: false, esCliente: true, esSucursal: false))
        XCTAssertFalse(PerfilV2Rules.muestraSemana(cuentaDireccion: false, esCliente: false, esSucursal: true))

        XCTAssertTrue(PerfilV2Rules.muestraImpacto(esDireccion: true, esCliente: false, esSucursal: false))
        XCTAssertFalse(PerfilV2Rules.muestraImpacto(esDireccion: false, esCliente: false, esSucursal: false))
        XCTAssertFalse(PerfilV2Rules.muestraImpacto(esDireccion: true, esCliente: true, esSucursal: false))
    }

    func testElEquipoNoRepiteElPuestoNiRellena() {
        XCTAssertEqual(PerfilV2Rules.equipo(departamento: "Operaciones", puesto: "Directora de operaciones"), "Operaciones")
        XCTAssertNil(PerfilV2Rules.equipo(departamento: "  ", puesto: "Colaborador"))
        XCTAssertNil(PerfilV2Rules.equipo(departamento: nil, puesto: "Colaborador"))
        XCTAssertNil(PerfilV2Rules.equipo(departamento: "colaborador", puesto: "Colaborador"))
    }

    func testVoiceOverLeeLaCabeceraUnaSolaVez() {
        XCTAssertEqual(
            PerfilV2Rules.descripcionHero(nombre: "Valeria Montes Rivera", puesto: "Directora de operaciones", equipo: "Operaciones"),
            "Valeria Montes Rivera, Directora de operaciones, Operaciones"
        )
        XCTAssertEqual(PerfilV2Rules.descripcionHero(nombre: " ", puesto: "Colaborador", equipo: nil), "Usuario, Colaborador")
    }

    // MARK: Impacto de dirección

    private var impactoDeLaMaqueta: PerfilV2Rules.ImpactoSemana {
        PerfilV2Rules.ImpactoSemana(
            destrabo: 11,
            maxEsperaHoras: 2,
            aprobaciones: 24,
            importe: 412_000,
            minutosPromedio: 18,
            metaMinutos: 60
        )
    }

    func testLaFraseDeImpactoHablaDeLoQueSeDestrabo() {
        XCTAssertEqual(
            PerfilV2Rules.fraseImpacto(impactoDeLaMaqueta),
            "Esta semana destrabaste a 11 personas. Nadie esperó más de 2 h."
        )
        let una = PerfilV2Rules.ImpactoSemana(destrabo: 1, aprobaciones: 1)
        XCTAssertEqual(PerfilV2Rules.fraseImpacto(una), "Esta semana destrabaste a 1 persona.")
        let ninguna = PerfilV2Rules.ImpactoSemana(destrabo: 0, aprobaciones: 0)
        XCTAssertEqual(PerfilV2Rules.fraseImpacto(ninguna), "Esta semana nadie esperó tu aprobación.")
    }

    func testElImpactoNuncaDiceFirmaNiAutorizadosNiMil() {
        let textos = [
            PerfilV2Rules.fraseImpacto(impactoDeLaMaqueta),
            PerfilV2Rules.lineaAprobaciones(impactoDeLaMaqueta) ?? "",
            PerfilV2Rules.lineaRespuesta(impactoDeLaMaqueta) ?? "",
        ].joined(separator: " ").lowercased()
        XCTAssertFalse(textos.contains("firma"))
        XCTAssertFalse(textos.contains("autoriz"))
        XCTAssertFalse(textos.contains(" mil"))
    }

    func testLasAprobacionesLlevanElDineroConComaYSinMil() {
        XCTAssertEqual(PerfilV2Rules.lineaAprobaciones(impactoDeLaMaqueta), "24 aprobaciones · $412,000")
        let sinImporte = PerfilV2Rules.ImpactoSemana(destrabo: 3, aprobaciones: 1)
        XCTAssertEqual(PerfilV2Rules.lineaAprobaciones(sinImporte), "1 aprobación")
        XCTAssertNil(PerfilV2Rules.lineaAprobaciones(PerfilV2Rules.ImpactoSemana(destrabo: 0, aprobaciones: 0)))
    }

    func testElTiempoDeRespuestaLlevaLaMetaSoloSiLaHay() {
        XCTAssertEqual(PerfilV2Rules.lineaRespuesta(impactoDeLaMaqueta), "18 min promedio, meta 1 h")
        let sinMeta = PerfilV2Rules.ImpactoSemana(destrabo: 2, aprobaciones: 2, minutosPromedio: 45)
        XCTAssertEqual(PerfilV2Rules.lineaRespuesta(sinMeta), "45 min promedio")
        XCTAssertNil(PerfilV2Rules.lineaRespuesta(PerfilV2Rules.ImpactoSemana(destrabo: 2, aprobaciones: 2)))
    }

    // MARK: Tamaño de letra

    func testElDeslizadorTieneCincoPasosYNormalEsElSegundo() {
        XCTAssertEqual(PerfilV2Rules.etiquetasEscala, ["Pequeña", "Normal", "Grande", "Muy grande", "Enorme"])
        XCTAssertEqual(PerfilV2Rules.desplazamientos.count, PerfilV2Rules.etiquetasEscala.count)
        XCTAssertEqual(PerfilV2Rules.pasoNormal, 1)
        XCTAssertEqual(PerfilV2Rules.desplazamientos[PerfilV2Rules.pasoNormal], 0)
        XCTAssertEqual(PerfilV2Rules.etiquetaDeEscala(3), "Muy grande")
    }

    func testUnPasoRaroVuelveANormal() {
        XCTAssertEqual(PerfilV2Rules.pasoValido(-1), 1)
        XCTAssertEqual(PerfilV2Rules.pasoValido(9), 1)
        XCTAssertEqual(PerfilV2Rules.pasoValido(0), 0)
        XCTAssertEqual(PerfilV2Rules.pasoValido(4), 4)
        XCTAssertEqual(PerfilV2Rules.etiquetaDeEscala(99), "Normal")
    }

    func testLaLetraSeSumaALaDelTelefonoConTopes() {
        // Escalón 3 = `large`, el tamaño por omisión.
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 3, paso: 1), 3)
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 3, paso: 0), 2)
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 3, paso: 2), 4)
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 3, paso: 4), 6)
        // Tope de abajo: no pasa de `xSmall`.
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 0, paso: 0), 0)
        // Tope de arriba: `accessibility2` (8).
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 7, paso: 4), 8)
        // Si el teléfono ya está por encima del tope, subir no cambia nada (pero tampoco se baja a la fuerza).
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 10, paso: 4), 10)
        XCTAssertEqual(PerfilV2Rules.indiceFinal(sistema: 10, paso: 1), 10)
    }

    func testElTamanoDeDynamicTypeSigueAlDelSistema() {
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .large, paso: 1), .large)
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .large, paso: 0), .medium)
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .large, paso: 3), .xxLarge)
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .large, paso: 4), .xxxLarge)
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .xSmall, paso: 0), .xSmall)
        XCTAssertEqual(TamanoDeLetra.tamano(sistema: .accessibility1, paso: 4), .accessibility2)
    }

    // MARK: Textos de los ajustes y de los estados

    func testCambiosPorEnviarDiceCuantosHay() {
        XCTAssertEqual(PerfilV2Rules.textoCola(pendientes: 0), "Lo que hiciste sin señal y aún no se manda")
        XCTAssertEqual(PerfilV2Rules.textoCola(pendientes: 1), "1 cambio por enviar")
        XCTAssertEqual(PerfilV2Rules.textoCola(pendientes: 3), "3 cambios por enviar")
    }

    func testSinConexionSeDistingueDeCualquierOtroError() {
        XCTAssertTrue(NxEstadoDeRed.esSinConexion(ApiError.noConnectionMessage))
        XCTAssertTrue(NxEstadoDeRed.esSinConexion("Sin conexión a internet. Revisa tus datos o Wi‑Fi."))
        XCTAssertFalse(NxEstadoDeRed.esSinConexion("Error del servidor, intenta más tarde."))
        XCTAssertFalse(NxEstadoDeRed.esSinConexion(nil))
        XCTAssertFalse(NxEstadoDeRed.esSinConexion(""))
    }
}
