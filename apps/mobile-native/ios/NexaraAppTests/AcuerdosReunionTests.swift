import XCTest
@testable import NexaraApp

/// Cómo va un acuerdo y qué se le puede hacer: mismos casos que `AcuerdosRulesTest.kt`.
final class AcuerdosReunionTests: XCTestCase {
    private func acuerdo(
        _ estado: String = "PENDIENTE", tipo: String = "ACUERDO", vencido: Bool = false, dias: Int = 0, actividad: ActividadDeAcuerdo? = nil,
        cumplidoPorActividad: Bool? = nil, responsable: Int? = 9, mio: Bool? = nil
    ) -> AcuerdoReunion {
        AcuerdoReunion(
            id: 1, meetingId: 5, tipo: tipo, descripcion: "Mandar el plano", estado: estado, responsableId: responsable,
            responsable: responsable.map { PersonaBreve(id: $0, nombre: "David Morales") }, fechaCompromiso: "2026-12-18T00:00:00.000Z",
            vencido: vencido, diasVencido: dias, meeting: ReunionBreve(id: 5, titulo: "Avance Biblioteca", tipo: "REVISION_AVANCES", fecha: "2026-12-16T00:00:00.000Z"),
            activity: actividad, cumplidoPorActividad: cumplidoPorActividad, mio: mio
        )
    }

    private let actividad = ActividadDeAcuerdo(id: 3, anNumber: "AN-3")

    func testDiceComoVa() {
        func t(_ a: AcuerdoReunion) -> String { AcuerdosReunionRules.estado(a).texto }
        XCTAssertEqual(t(acuerdo()), "Pendiente")
        XCTAssertEqual(t(acuerdo(actividad: actividad)), "Actividad creada")
        XCTAssertEqual(t(acuerdo("EN_PROCESO", actividad: actividad)), "En proceso")
        XCTAssertEqual(t(acuerdo(vencido: true, dias: 1)), "1 día tarde")
        XCTAssertEqual(t(acuerdo("EN_PROCESO", vencido: true, dias: 4)), "4 días tarde")
        XCTAssertEqual(t(acuerdo("CUMPLIDO", vencido: true, dias: 4)), "Cumplido")
        XCTAssertEqual(t(acuerdo("CANCELADO")), "Cancelado")
        XCTAssertEqual(t(acuerdo(tipo: "LECCION")), "Lección aprendida")
        XCTAssertEqual(AcuerdosReunionRules.estado(acuerdo(tipo: "RIESGO")).tono, .warning)
    }

    func testSiSuActividadYaSeTerminoCuentaComoCumplido() {
        let a = acuerdo(actividad: ActividadDeAcuerdo(id: 3, anNumber: "AN-3", estatus: "FINALIZADA"), cumplidoPorActividad: true)
        XCTAssertEqual(AcuerdosReunionRules.estado(a).texto, "Cumplido")
        XCTAssertFalse(AcuerdosReunionRules.abierto(a))
        XCTAssertEqual(AcuerdosReunionRules.opciones(a, mueve: true, conduce: false, corrige: false), [])
    }

    func testQuienConduceLoMueveLoCorrigeYLoCancela() {
        func o(_ a: AcuerdoReunion) -> [AcuerdosReunionRules.Opcion] { AcuerdosReunionRules.opciones(a, mueve: true, conduce: true, corrige: true) }
        XCTAssertEqual(o(acuerdo()), [.cumplido, .enProceso, .corregir, .cancelar])
        XCTAssertEqual(o(acuerdo("EN_PROCESO")), [.cumplido, .corregir, .cancelar])
        // Uno cerrado solo se corrige (se regresa a pendiente desde ahí).
        XCTAssertEqual(o(acuerdo("CUMPLIDO")), [.corregir])
    }

    func testElResponsableSoloDiceComoVaYLosDemasNada() {
        XCTAssertEqual(AcuerdosReunionRules.opciones(acuerdo(), mueve: true, conduce: false, corrige: false), [.cumplido, .enProceso])
        XCTAssertEqual(AcuerdosReunionRules.opciones(acuerdo(), mueve: false, conduce: false, corrige: false), [])
    }

    func testSeVuelveActividadSoloSiSigueAbiertoTieneResponsableYNoLaTieneYa() {
        XCTAssertTrue(AcuerdosReunionRules.puedeSerActividad(acuerdo(), permitido: true))
        XCTAssertFalse(AcuerdosReunionRules.puedeSerActividad(acuerdo(), permitido: false))
        XCTAssertFalse(AcuerdosReunionRules.puedeSerActividad(acuerdo(responsable: nil), permitido: true))
        XCTAssertFalse(AcuerdosReunionRules.puedeSerActividad(acuerdo(actividad: actividad), permitido: true))
        XCTAssertFalse(AcuerdosReunionRules.puedeSerActividad(acuerdo("CUMPLIDO"), permitido: true))
        XCTAssertFalse(AcuerdosReunionRules.puedeSerActividad(acuerdo(tipo: "RIESGO"), permitido: true))
    }

    func testLaLineaDiceAQuienLeTocaParaCuandoYSuActividad() {
        XCTAssertEqual(AcuerdosReunionRules.linea(acuerdo(actividad: actividad)), "David · vie 18 dic · AN-3")
        XCTAssertEqual(AcuerdosReunionRules.linea(acuerdo(responsable: nil)), "vie 18 dic")
        XCTAssertEqual(AcuerdosReunionRules.reunion(acuerdo()), "Avance Biblioteca, mié 16 dic")
    }

    func testLosFiltrosDeLosAbiertos() {
        let lista = [acuerdo(mio: true), acuerdo(vencido: true, dias: 2, mio: false), acuerdo(mio: false)]
        XCTAssertEqual(AcuerdosReunionRules.Filtro.allCases.map { f in lista.filter(f.pasa).count }, [3, 1, 1])
    }

    func testConUnServidorAnteriorLosAbiertosSonSoloLosMios() {
        let r = AcuerdosReunionRules.deRespaldo(MisAcuerdos(acuerdos: [acuerdo(), acuerdo("CUMPLIDO"), acuerdo(vencido: true, dias: 1)]))
        XCTAssertEqual(r.acuerdos?.count, 2)
        XCTAssertEqual(r.total, 2)
        XCTAssertEqual(r.vencidos, 1)
        XCTAssertTrue((r.acuerdos ?? []).allSatisfy { $0.mio == true && $0.puede?.mover == true && $0.puede?.crearActividad == false })
    }
}
