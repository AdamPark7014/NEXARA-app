import XCTest
@testable import NexaraApp

/// Supervisión. Mismas expectativas que `SupervisionRulesTest.kt` de Android.
final class SupervisionTests: XCTestCase {
    private let jueves = "2026-12-24"

    private func renglon(
        _ id: String = "x", persona: Int? = 1, que: String? = "Instalar cámaras", creada: Int? = nil, interna: Bool? = true
    ) -> PlanRenglon {
        PlanRenglon(id: id, personaId: persona, personaNombre: "Ana", actividad: que, actividadCreadaId: creada, interna: interna)
    }

    private func con(_ choque: ChoqueDePlan) -> PlanRenglon {
        var r = renglon()
        r.choque = choque
        return r
    }

    private func choque(resuelto: Bool = false, negado: Bool = false, decidio: String? = nil) -> ChoqueDePlan {
        ChoqueDePlan(
            proyecto: "IPADE", deciden: [PersonaSupervision(id: 1, nombre: "David"), PersonaSupervision(id: 2, nombre: "Josué")],
            resuelto: resuelto, negado: negado, decidio: decidio, puedoDecidir: true
        )
    }

    func testElDiaYLaHoraSeDicenEnPalabras() {
        XCTAssertEqual(SupervisionReglas.siguienteHabil("2026-12-24"), "2026-12-25")
        XCTAssertEqual(SupervisionReglas.siguienteHabil("2026-12-25"), "2026-12-28")
        XCTAssertEqual(SupervisionReglas.tituloDia(jueves, hoy: jueves), "Hoy, jueves 24")
        XCTAssertEqual(SupervisionReglas.tituloDia("2026-12-25", hoy: jueves), "Mañana, viernes 25")
        XCTAssertEqual(SupervisionReglas.tituloDia("2026-12-28", hoy: jueves), "Lunes 28 de diciembre")
        XCTAssertEqual(SupervisionReglas.horario(PlanRenglon(id: "a", horarioEstimado: "08:30", horarioFin: "15:00")), "8:30 a 15:00")
        XCTAssertEqual(SupervisionReglas.horario(PlanRenglon(id: "a", horarioEstimado: "08:30")), "8:30")
        XCTAssertEqual(SupervisionReglas.horario(PlanRenglon(id: "a", horarioEstimado: "en la mañana")), "en la mañana")
        XCTAssertNil(SupervisionReglas.horario(PlanRenglon(id: "a", horarioEstimado: "")))
        XCTAssertEqual(SupervisionReglas.enHoras("17:00"), "17:00")
        XCTAssertEqual(SupervisionReglas.enHoras("00:15"), "00:15")
        XCTAssertEqual(SupervisionReglas.horaDelDia("2026-12-16T22:52:00Z"), "16:52")
        XCTAssertEqual(SupervisionReglas.horaDelDia("nada"), "")
    }

    func testCadaQuienVeLoSuyo() {
        let direccion = PlanesSupervision(rol: "supervisor", puedeEnviar: false, puedeCerrar: true, planes: [PlanDiario(id: 9)])
        XCTAssertTrue(SupervisionReglas.vePlan(direccion))
        XCTAssertTrue(SupervisionReglas.veCierre(direccion))
        XCTAssertFalse(SupervisionReglas.mandaElSuyo(direccion))
        XCTAssertEqual(SupervisionReglas.recibidos(direccion).map { $0.id }, [9])
        // Quien solo manda el suyo lo recibe también en `planes`: no se programa a sí mismo.
        let encargado = PlanesSupervision(
            rol: "autor", puedeEnviar: true, puedeCerrar: false, planes: [PlanDiario(id: 9)], propios: [PlanDiario(id: 9)]
        )
        XCTAssertTrue(SupervisionReglas.mandaElSuyo(encargado))
        XCTAssertFalse(SupervisionReglas.veCierre(encargado))
        XCTAssertTrue(SupervisionReglas.recibidos(encargado).isEmpty)
        XCTAssertEqual(SupervisionReglas.planPropio(encargado)?.id, 9)
        // El responsable de un proyecto entra a decidir aunque no tenga gente.
        XCTAssertFalse(SupervisionReglas.vePlan(PlanesSupervision(rol: "autor")))
        XCTAssertTrue(SupervisionReglas.vePlan(PlanesSupervision(rol: "autor", porDecidir: [PorDecidir(planId: 1, renglon: renglon())])))
    }

    func testElSupervisorAnotaPlanesYSeVeAbiertoElQueFalta() {
        let p = PlanesSupervision(
            rol: "supervisor", puedeEnviar: true, puedeCerrar: true,
            coordinadores: [
                Coordinador(id: 7, nombre: "Luis", estado: "FALTA"),
                Coordinador(id: 8, nombre: "David", estado: "FALTA", recordadoAt: "2026-12-16T22:52:00Z"),
            ]
        )
        let autores = SupervisionReglas.autores(p, yo: 7)
        XCTAssertEqual(autores.map { $0.id }, [7, 8])
        XCTAssertEqual(autores.map { $0.nombre }, ["Mi gente directa", "David"])
        let faltan = SupervisionReglas.faltanPorMandar(p, yo: 7)
        XCTAssertEqual(faltan.map { SupervisionReglas.detalle(deQuienFalta: $0) }, ["Aún no manda su plan. Se le avisó a las 16:52"])
        XCTAssertEqual(faltan.map { SupervisionReglas.detalle(deQuienFalta: $0, venceA: "17:00") }, ["Debía mandarlo antes de las 17:00. Se le avisó a las 16:52"])
        let planes = [PlanDiario(id: 1, estado: "PROGRAMADO"), PlanDiario(id: 2, estado: "ENVIADO")]
        XCTAssertEqual(SupervisionReglas.abierto(planes, elegido: nil)?.id, 2)
        XCTAssertEqual(SupervisionReglas.abierto(planes, elegido: 1)?.id, 1)
        XCTAssertNil(SupervisionReglas.abierto([], elegido: 1))
    }

    func testNoSeMandaUnPlanConHuecos() {
        XCTAssertEqual(SupervisionReglas.falta(en: PlanRenglon(id: "a")), "Falta la persona, qué va a hacer y de qué es")
        XCTAssertEqual(SupervisionReglas.falta(en: renglon(interna: nil)), "Falta de qué es")
        XCTAssertNil(SupervisionReglas.falta(en: renglon()))
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([]), "Agrega al menos una actividad")
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([renglon(), renglon(persona: nil)])?.hasPrefix("A una actividad"), true)
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar([renglon(que: "ab"), renglon(persona: nil)])?.hasPrefix("A 2"), true)
        XCTAssertNil(SupervisionReglas.faltaParaEnviar([renglon()]))
        XCTAssertEqual(SupervisionReglas.faltaParaEnviar(Array(repeating: renglon(), count: 201))?.contains("200"), true)
        XCTAssertNil(SupervisionReglas.horaMal(PlanRenglon(id: "a", horarioEstimado: "9:00", horarioFin: "10:00")))
        XCTAssertEqual(SupervisionReglas.horaMal(PlanRenglon(id: "a", horarioFin: "10:00")), "Pon también la hora de inicio.")
        XCTAssertEqual(
            SupervisionReglas.horaMal(PlanRenglon(id: "a", horarioEstimado: "10:00", horarioFin: "09:00")),
            "La hora de fin va después de la de inicio."
        )
    }

    func testLoGuardadoSinProyectoEsInternoYLoDeLaIASePregunta() {
        var r = con(choque())
        r.interna = nil
        r.horarioEstimado = "8:30"
        r.actividadCreadaId = 4
        XCTAssertEqual(SupervisionReglas.deQueEs(SupervisionReglas.borrador(de: r, revisado: true)), .interno)
        XCTAssertNil(SupervisionReglas.deQueEs(SupervisionReglas.borrador(de: r, revisado: false)))
        // Un nombre escrito a mano en un plan de antes no es un proyecto elegido.
        var escrito = r
        escrito.proyectoNombre = "IPADE"
        XCTAssertNil(SupervisionReglas.deQueEs(SupervisionReglas.borrador(de: escrito, revisado: true)))
        let b = SupervisionReglas.borrador(de: r, revisado: true)
        XCTAssertEqual(b.horarioEstimado, "08:30")
        XCTAssertNil(b.choque)
        XCTAssertNil(b.actividadCreadaId)
        XCTAssertNil(SupervisionReglas.paraMandar(b).interna)
    }

    func testLosAvisosDicenPorQueNoSePuedeProgramar() {
        XCTAssertEqual(SupervisionReglas.marca(renglon(persona: nil))?.texto, "Sin persona")
        XCTAssertEqual(SupervisionReglas.marca(renglon(creada: 5))?.texto, "Programada")
        XCTAssertNil(SupervisionReglas.marca(renglon()))
        let pendiente = con(choque())
        XCTAssertEqual(SupervisionReglas.marca(pendiente)?.texto, "Por decidir")
        XCTAssertEqual(
            SupervisionReglas.avisos(pendiente, dia: jueves),
            ["Ya está planeado el jueves 24 en «IPADE». Solo lo pueden mover David y Josué."]
        )
        XCTAssertTrue(SupervisionReglas.puedeDecirSi(pendiente) && SupervisionReglas.puedeDecirNo(pendiente))
        let negado = con(choque(negado: true, decidio: "David"))
        XCTAssertEqual(SupervisionReglas.avisos(negado, dia: jueves), ["David dijo que se queda en «IPADE». Elige a otra persona."])
        XCTAssertTrue(SupervisionReglas.puedeDecirSi(negado) && !SupervisionReglas.puedeDecirNo(negado))
        let aceptado = con(choque(resuelto: true, decidio: "David"))
        XCTAssertTrue(!SupervisionReglas.puedeDecirSi(aceptado) && SupervisionReglas.puedeDecirNo(aceptado))
        // Nadie a quién preguntarle: no hay nada que decidir.
        let libre = con(choque(resuelto: true))
        XCTAssertTrue(!SupervisionReglas.puedeDecirSi(libre) && !SupervisionReglas.puedeDecirNo(libre))
        var ausente = renglon()
        ausente.ausente = true
        XCTAssertEqual(SupervisionReglas.avisos(ausente, dia: jueves), ["Ana tiene permiso, vacaciones o falta justificada ese día."])
    }

    func testTuGenteEmpiezaPorQuienNoTieneNada() {
        let equipo = EquipoSupervision(
            equipo: [PersonaSupervision(id: 1, nombre: "Ana"), PersonaSupervision(id: 2, nombre: "Beto"), PersonaSupervision(id: 3, nombre: "Caro")],
            yaTienen: [YaTiene(personaId: 2, id: 50, titulo: "Revisar NVR"), YaTiene(personaId: 1, id: 5, titulo: "Instalar cámaras")]
        )
        // Lo que ya salió de este mismo plan no se cuenta dos veces.
        let gente = SupervisionReglas.gente(equipo, [renglon(creada: 5)])
        XCTAssertEqual(gente.map { $0.persona.nombre }, ["Caro", "Ana", "Beto"])
        XCTAssertEqual(gente.map { $0.tiene }, [[], ["Instalar cámaras"], ["Ya tiene: Revisar NVR"]])
        XCTAssertEqual(SupervisionReglas.resumen(deGente: gente), "1 de 3 sin nada para ese día")
        XCTAssertEqual(SupervisionReglas.titulo(deGente: gente, yo: 1), "Tu gente")
        XCTAssertEqual(SupervisionReglas.pie(deGente: gente, yo: 1), "1 de 3 sin nada para ese día")
        let sola = SupervisionReglas.gente(EquipoSupervision(equipo: [PersonaSupervision(id: 1, nombre: "Ana")]), [])
        XCTAssertTrue(SupervisionReglas.sobraLaLista(sola, yo: 1))
        XCTAssertFalse(SupervisionReglas.sobraLaLista(gente, yo: 1))
        XCTAssertEqual(SupervisionReglas.titulo(deGente: sola, yo: 1), "Lo que ya tienes ese día")
        XCTAssertEqual(SupervisionReglas.pie(deGente: sola, yo: 1), "")
        XCTAssertEqual(SupervisionReglas.yaTiene(2, equipo), "Ese día ya tiene: Revisar NVR.")
        XCTAssertNil(SupervisionReglas.yaTiene(nil, equipo))
    }

    func testElPlanRecibidoDiceCuantoLeFalta() {
        let parte = PlanDiario(id: 1, estado: "ENVIADO", renglones: [renglon("a", creada: 5), renglon("b")])
        XCTAssertEqual(SupervisionReglas.estado(parte).texto, "Por programar")
        XCTAssertEqual(SupervisionReglas.porProgramar(parte).count, 1)
        XCTAssertEqual(SupervisionReglas.detalle(del: parte, mio: false), "2 actividades · 1 ya programada")
        let nuevo = PlanDiario(id: 2, estado: "ENVIADO", renglones: [renglon()], createdAt: "2026-12-16T22:52:00Z")
        XCTAssertEqual(SupervisionReglas.detalle(del: nuevo, mio: false), "1 actividad · llegó a las 16:52")
        XCTAssertEqual(SupervisionReglas.detalle(del: nuevo, mio: true), "1 actividad · anotado a las 16:52")
    }

    func testProgramarTodoCuentaLoQueSalioYLoQueNo() {
        let rs = [renglon("a", que: "Instalar"), renglon("b", que: "Revisar")]
        let bien = SupervisionReglas.resultado(
            [ResultadoProgramar(renglonId: "a", actividadId: 1), ResultadoProgramar(renglonId: "b", actividadId: 2)], renglones: rs
        )
        XCTAssertTrue(bien.bien)
        XCTAssertEqual(bien.texto, "2 actividades programadas. Ya les avisamos.")
        let mal = SupervisionReglas.resultado(
            [ResultadoProgramar(renglonId: "a", actividadId: 1), ResultadoProgramar(renglonId: "b", error: "Sin horario.")], renglones: rs
        )
        XCTAssertFalse(mal.bien)
        XCTAssertEqual(mal.texto, "Quedó 1 actividad. No se pudo una.\n«Revisar»: Sin horario.")
    }

    func testElCierreSeparaLoPlaneadoDeLoQueSalioEseDia() {
        let totales = ["programadas": 31, "terminadas": 20, "en_revision": 7, "fuera_de_plan": 3, "checadas": 5, "retardos": 1]
        let cifras = SupervisionReglas.cifras(totales)
        XCTAssertEqual(cifras.map { $0.etiqueta }, ["Planeado", "Hecho", "Fuera de plan"])
        XCTAssertEqual(cifras.map { $0.valor }, [28, 27, 3])
        XCTAssertEqual(
            SupervisionReglas.linea(delDia: totales, plan: PlanVsReal(sinProgramar: 1)),
            "7 por revisar · 5 checaron · 1 retardo · 1 actividad del plan sin programar"
        )
        // No se inventa una falta a quien tiene permiso.
        XCTAssertEqual(
            SupervisionReglas.nota(PersonaCierre(userId: 1, noCumplidas: 1, sinEmpezar: 2, falta: true, justificado: true)),
            "Permiso o falta justificada · 1 no cumplida · 2 sin empezar"
        )
        XCTAssertEqual(SupervisionReglas.nota(PersonaCierre(userId: 1, retardo: true, minutosTarde: 12)), "Llegó 12 min tarde")
    }

    func testEnElCierreVaArribaLoQueNoSalio() {
        func p(_ nombre: String, _ programadas: Int = 0, _ terminadas: Int = 0, no: Int = 0, falta: Bool = false) -> PersonaCierre {
            PersonaCierre(userId: 1, nombre: nombre, programadas: programadas, terminadas: terminadas, noCumplidas: no, falta: falta)
        }
        let orden = SupervisionReglas.enOrden([
            p("Ana", 2, 2), p("Beto", 2, 1), p("Caro", 1, no: 1), p("Dora", 1, falta: true), p("Eva"), p("Fer", falta: true),
        ])
        XCTAssertEqual(orden.con.map { $0.nombre }, ["Caro", "Dora", "Beto", "Ana"])
        XCTAssertEqual(orden.sin.map { $0.nombre }, ["Fer", "Eva"])
    }

    func testElAvisoAbreSupervision() {
        XCTAssertEqual(DeepLinkParser.parseWebPath("/erp/supervision"), .core(CoreLink(module: .actividades, extra: .supervision)))
    }
}
