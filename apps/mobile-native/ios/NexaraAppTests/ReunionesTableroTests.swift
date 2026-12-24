import XCTest
@testable import NexaraApp

/// Lo que se lee en Reuniones (24-12-2026): mismos casos que `ReunionesTableroTest.kt` y que la web.
final class ReunionesTableroTests: XCTestCase {
    private let hoy = "2026-12-16"

    private func fila(
        _ id: Int = 1, titulo: String = "Arranque", fecha: String = "2026-12-16", hora: String? = nil, estado: String = "REALIZADA",
        asistentes: Int = 6, medio: String? = "PERSONA", minuta: String? = nil, duracionMin: Int? = nil, enCurso: Bool = false,
        deQueEs: DeQueEsReunion? = nil, convoco: String? = nil, personas: [String] = []
    ) -> ReunionFila {
        var r = ReunionFila(id: id)
        r.titulo = titulo
        r.fecha = "\(fecha)T00:00:00.000Z"
        r.horaInicio = hora
        r.estado = estado
        r.asistentes = asistentes
        r.medio = medio
        r.minuta = minuta
        r.duracionMin = duracionMin
        r.enCurso = enCurso
        r.deQueEs = deQueEs
        r.facilitador = convoco.map { PersonaBreve(id: nil, nombre: $0) }
        r.personas = personas.map { PersonaBreve(id: nil, nombre: $0) }
        return r
    }

    private func llamada(
        _ id: Int = 1, origen: String = "INTERNA", estado: String = "TERMINADA", contestada: Bool = true, video: Bool = false,
        duracionSeg: Int? = 360, cliente: String? = nil, folio: String? = nil, reunion: String? = nil, minuta: String? = nil,
        personas: [PersonaHistorial] = [], yo: Bool? = true
    ) -> LlamadaHistorial {
        var f = LlamadaHistorial(id: id)
        f.origen = origen
        f.estado = estado
        f.video = video
        f.inicio = "2026-12-16T18:00:00.000Z"
        f.contestadaAt = contestada ? "2026-12-16T18:00:05.000Z" : nil
        f.duracionSeg = duracionSeg
        f.cliente = cliente
        f.ticketFolio = folio
        f.reunion = reunion
        f.minuta = minuta
        f.personas = personas
        f.yo = yo
        return f
    }

    private func persona(_ id: Int, _ nombre: String, rol: String = "PARTICIPANTE", estado: String = "SALIO") -> PersonaHistorial {
        PersonaHistorial(userId: id, nombre: nombre, rol: rol, estado: estado)
    }

    private func instante(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    // MARK: El día

    func testDiceHoyMananaAyerOElDiaCompleto() {
        XCTAssertEqual([hoy, "2026-12-17", "2026-12-15", "2026-12-21"].map { ReunionesTablero.rotuloDia($0, hoy: hoy) }, ["Hoy", "Mañana", "Ayer", "Lunes 21 dic"])
        XCTAssertEqual(ReunionesTablero.rotuloDia("2025-12-31", hoy: hoy), "Miércoles 31 dic 2025")
        XCTAssertEqual(ReunionesTablero.diaCorto("2026-12-18"), "vie 18 dic")
    }

    func testUnaFechaRaraNoTumbaLaPantalla() {
        XCTAssertEqual(ReunionesTablero.rotuloDia("", hoy: hoy), "Sin fecha")
        XCTAssertEqual(ReunionesTablero.diaCorto("x"), "")
    }

    func testJuntaPorDiaSinCambiarElOrden() {
        let g = ReunionesTablero.porDia([fila(1), fila(2), fila(3, fecha: "2026-12-17")], hoy: hoy) { ReunionesTablero.claveDia($0.fecha) }
        XCTAssertEqual(g.map(\.titulo), ["Hoy", "Mañana"])
        XCTAssertEqual(g.map { $0.filas.map(\.id) }, [[1, 2], [3]])
    }

    // MARK: La línea de cada renglón

    func testLaQueYaPasoDicePorDondeCuantoDuroYCuantos() {
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(duracionMin: 34), hoy: hoy), "En persona · 34 min · 6 personas")
        let biblioteca = DeQueEsReunion(destino: "PROYECTO", id: 2, nombre: "Biblioteca", etiqueta: "")
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(deQueEs: biblioteca), hoy: hoy), "En persona · 6 personas · Biblioteca")
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(asistentes: 1, deQueEs: DeQueEsReunion(destino: "INTERNA")), hoy: hoy), "En persona · 1 persona")
    }

    func testLaVideollamadaDeHoyAvisaAQuienLeVaASonar() {
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(hora: "09:00", estado: "PROGRAMADA", medio: "VIDEO"), hoy: hoy), "Timbra a 6 personas en su app a las 9:00")
        XCTAssertEqual(
            ReunionesTablero.lineaDeFila(fila(fecha: "2026-12-18", hora: "09:00", estado: "PROGRAMADA", medio: "VIDEO", convoco: "Christian Pozo"), hoy: hoy),
            "Videollamada · 6 personas · la convocó Christian"
        )
    }

    func testEnCursoCuentaALosQueEstanDentro() {
        let ahora = AhoraReunion(llamadaId: 7, dentro: [PersonaBreve(), PersonaBreve()])
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(medio: "VIDEO"), hoy: hoy, ahora: ahora), "Videollamada · 2 dentro")
        XCTAssertEqual(ReunionesTablero.lineaDeFila(fila(), hoy: hoy, ahora: AhoraReunion(grabando: true)), "En persona · 6 personas")
    }

    func testConUnServidorAnteriorNoInventaPorDondeFueNiQueNoTieneMinuta() {
        let vieja = fila(medio: nil)
        XCTAssertEqual(ReunionesTablero.lineaDeFila(vieja, hoy: hoy), "6 personas")
        XCTAssertEqual(ReunionesTablero.insigniaDeFila(vieja, hoy: hoy).texto, "Realizada")
    }

    // MARK: La insignia

    func testCanceladaGanaLuegoLoQueEstaPasandoLuegoLaMinuta() {
        func t(_ r: ReunionFila) -> String { ReunionesTablero.insigniaDeFila(r, hoy: hoy).texto }
        XCTAssertEqual(t(fila(estado: "CANCELADA", minuta: "POR_APROBAR")), "Cancelada")
        XCTAssertEqual(t(fila(minuta: "GRABANDO", enCurso: true)), "En curso")
        XCTAssertEqual(ReunionesTablero.insigniaDeFila(fila(minuta: "POR_APROBAR"), hoy: hoy), ReunionesTablero.Insignia(texto: "Minuta por aprobar", tono: .warning))
        XCTAssertEqual(t(fila(minuta: "A_MANO")), "Minuta lista")
        XCTAssertEqual(t(fila()), "Sin minuta")
    }

    func testUnaProgramadaQueYaPasoQuedaSinCerrar() {
        XCTAssertEqual(
            [hoy, "2026-12-17", "2026-12-20", "2026-12-10"].map { ReunionesTablero.insigniaDeFila(fila(fecha: $0, estado: "PROGRAMADA"), hoy: hoy).texto },
            ["Programada", "Mañana", "Programada", "Sin cerrar"]
        )
    }

    // MARK: Minutas

    func testCadaReunionCaeEnUnSoloFiltroAparteDeTodas() {
        let estados: [String?] = ["POR_APROBAR", "REPARTIENDO", "SIN_CONCLUIR", "ERROR", "ESCRIBIENDO", "GRABANDO", "APROBADA", "A_MANO", nil]
        for m in estados {
            let r = fila(minuta: m)
            XCTAssertEqual(ReunionesTablero.FiltroMinutas.allCases.filter { $0 != .todas && $0.pasa(r) }.count, 1, m ?? "sin minuta")
        }
    }

    func testBuscaSinAcentosEnElTituloDeQueFueYQuienEstuvo() {
        let filas = [fila(1, titulo: "Revisión de obra"), fila(2, personas: ["Mónica García"])]
        XCTAssertEqual(ReunionesTablero.buscar(filas, "revision").map(\.id), [1])
        XCTAssertEqual(ReunionesTablero.buscar(filas, " MONICA ").map(\.id), [2])
        XCTAssertEqual(ReunionesTablero.buscar(filas, "").count, 2)
    }

    func testEnMinutasVanLasQueYaPasaronNoLasQueFaltanDeHoy() {
        XCTAssertFalse(ReunionesTablero.yaPaso(fila(estado: "PROGRAMADA"), hoy: hoy))
        XCTAssertTrue(ReunionesTablero.yaPaso(fila(estado: "PROGRAMADA", minuta: "GRABANDO"), hoy: hoy))
        XCTAssertTrue(ReunionesTablero.yaPaso(fila(fecha: "2026-12-15", estado: "PROGRAMADA"), hoy: hoy))
        XCTAssertTrue(ReunionesTablero.yaPaso(fila(), hoy: hoy))
    }

    func testRefrescarNoTiraLasAntiguasQueYaSePidieronNiRepite() {
        let antes = [fila(5, fecha: "2026-12-14"), fila(4, fecha: "2026-12-10"), fila(3, fecha: "2026-12-01")]
        let nuevas = [fila(6, fecha: "2026-12-15"), fila(4, fecha: "2026-12-10", minuta: "APROBADA")]
        let r = ReunionesTablero.juntarMinutas(antes, nuevas)
        // La 5 ya no viene en el rango nuevo: se borró o cambió de día. La 3 es más vieja que lo que llegó.
        XCTAssertEqual(r.map(\.id), [6, 4, 3])
        XCTAssertEqual(r[1].minuta, "APROBADA")
    }

    func testUnFiltroSinNadaNoSeEnsenaSalvoTodasYElElegido() {
        let filas = [fila(minuta: "APROBADA"), fila(minuta: "POR_APROBAR"), fila(minuta: "APROBADA")]
        let f = ReunionesTablero.filtrosDeMinutas(filas, elegido: .todas)
        XCTAssertEqual(f.map(\.filtro), [.todas, .porAprobar, .listas])
        XCTAssertEqual(f.map(\.cuantas), [3, 1, 2])
        XCTAssertTrue(ReunionesTablero.filtrosDeMinutas(filas, elegido: .sinMinuta).contains { $0.filtro == .sinMinuta && $0.cuantas == 0 })
        var suelta = LlamadaHistorial(id: 1)
        suelta.origen = "INTERNA"
        suelta.estado = "TERMINADA"
        XCTAssertEqual(ReunionesTablero.filtrosDeLlamadas([suelta], elegido: .todas).map(\.filtro), [.todas, .sinContestar, .equipo])
    }

    // MARK: Ahora

    func testAhoraDiceSiSuenaSiSeGrabaOCuantoLleva() {
        let t = instante("2026-12-16T18:12:40Z")
        func texto(_ a: AhoraReunion) -> String { ReunionesTablero.insigniaAhora(a, ahora: t).texto }
        XCTAssertEqual(texto(AhoraReunion(desde: "2026-12-16T18:00:00Z", llamadaId: 7)), "En curso · 12 min")
        XCTAssertEqual(texto(AhoraReunion(llamadaId: 7, sonando: true)), "Sonando")
        XCTAssertEqual(texto(AhoraReunion(desde: "2026-12-16T18:00:00.000Z", grabando: true)), "Grabando · 12 min")
        // Con el reloj del teléfono atrasado, cero.
        XCTAssertEqual(texto(AhoraReunion(desde: "2026-12-16T19:00:00Z", llamadaId: 7)), "En curso · 0 min")
    }

    func testAhoraDiceQuienFaltaPorSuNombre() {
        func a(_ faltan: String...) -> AhoraReunion {
            AhoraReunion(llamadaId: 7, dentro: [PersonaBreve(), PersonaBreve()], faltan: faltan.enumerated().map { FaltanteReunion(id: $0.offset, nombre: $0.element) })
        }
        XCTAssertEqual(ReunionesTablero.quienesAhora(a()), "2 dentro")
        XCTAssertEqual(ReunionesTablero.quienesAhora(a("Karen Elizalde")), "2 dentro · Karen no ha entrado")
        XCTAssertEqual(ReunionesTablero.quienesAhora(a("Karen Elizalde", "David M")), "2 dentro · Karen y David no han entrado")
        XCTAssertEqual(ReunionesTablero.quienesAhora(a("Karen Elizalde", "David M", "Luis A")), "2 dentro · faltan 3")
        XCTAssertEqual(ReunionesTablero.quienesAhora(AhoraReunion(grabando: true, dentro: [PersonaBreve()])), "1 persona")
    }

    func testElBotonDeTimbrarCambiaSiYaEstaSonandoOSiFaltaUnoSolo() {
        let karen = FaltanteReunion(id: 1, nombre: "Karen Elizalde")
        XCTAssertEqual(ReunionesTablero.textoTimbrar(karen, faltan: 1), "Timbrarle otra vez")
        XCTAssertEqual(ReunionesTablero.textoTimbrar(karen, faltan: 2), "Timbrar a Karen")
        XCTAssertEqual(ReunionesTablero.textoTimbrar(FaltanteReunion(id: 1, nombre: "Karen Elizalde", sonando: true), faltan: 1), "Sonando a Karen")
    }

    func testLaLineaDeAhoraDiceHoraPorDondeYQuienConvoco() {
        XCTAssertEqual(ReunionesTablero.lineaAhora(AhoraReunion(horaInicio: "09:00", convoco: "Christian Pozo", medio: "VIDEO")), "9:00 · videollamada · la convocó Christian")
        XCTAssertEqual(ReunionesTablero.lineaAhora(AhoraReunion(medio: "PERSONA")), "en persona")
    }

    // MARK: Llamadas

    func testElDiaYLaHoraDeUnaLlamadaSonLosDeMexico() {
        XCTAssertEqual(ReunionesTablero.diaDeLlamada("2026-12-17T04:30:00.000Z"), hoy)
        XCTAssertEqual(ReunionesTablero.horaDeLlamada("2026-12-17T04:30:00.000Z"), "22:30")
        XCTAssertEqual(ReunionesTablero.horaDeLlamada("2026-12-17T06:05:00.000Z"), "0:05")
    }

    func testDiceCuantoDuro() {
        XCTAssertEqual([40, 360, 3600, 3900, nil].map { ReunionesTablero.duracionDe($0) }, ["40 s", "6 min", "1 h", "1 h 5 min", nil])
    }

    func testLlevaElNombreDelClienteDeLaReunionODeLosDemas() {
        XCTAssertEqual(ReunionesTablero.tituloDeLlamada(llamada(origen: "CLIENTE", cliente: "Biblioteca"), yo: 1), "Llamada de Biblioteca")
        XCTAssertEqual(ReunionesTablero.tituloDeLlamada(llamada(origen: "REUNION", reunion: "Cierre"), yo: 1), "Cierre")
        XCTAssertEqual(ReunionesTablero.tituloDeLlamada(llamada(personas: [persona(1, "Yo Mismo"), persona(2, "David Morales")]), yo: 1), "David Morales")
        XCTAssertEqual(
            ReunionesTablero.tituloDeLlamada(llamada(personas: [persona(2, "David Morales"), persona(3, "Karen Elizalde"), persona(4, "Joan S"), persona(5, "Iván C")]), yo: 1),
            "David, Karen y 2 más"
        )
        XCTAssertEqual(ReunionesTablero.tituloDeLlamada(llamada(), yo: 1), "Llamada")
    }

    func testLaDeUnClienteDiceQuienLaTomo() {
        XCTAssertEqual(
            ReunionesTablero.lineaDeLlamada(llamada(origen: "CLIENTE", folio: "TK-1", personas: [persona(3, "Carolina Juárez")])),
            "Contestó NEXARA · la tomó Carolina · 6 min · TK-1"
        )
        XCTAssertEqual(ReunionesTablero.lineaDeLlamada(llamada(video: true)), "Videollamada · 6 min")
    }

    func testSinContestarNoEsLoMismoQuePerderAUnCliente() {
        XCTAssertEqual(ReunionesTablero.insigniaDeLlamada(llamada(contestada: false)), ReunionesTablero.Insignia(texto: "Sin contestar", tono: .warning))
        XCTAssertEqual(ReunionesTablero.insigniaDeLlamada(llamada(origen: "CLIENTE", contestada: false)), ReunionesTablero.Insignia(texto: "Perdida", tono: .danger))
        XCTAssertEqual(ReunionesTablero.insigniaDeLlamada(llamada(minuta: "POR_APROBAR")).texto, "Minuta por aprobar")
        XCTAssertEqual(ReunionesTablero.insigniaDeLlamada(llamada(estado: "SONANDO", contestada: false)).texto, "Sonando")
        XCTAssertEqual(ReunionesTablero.insigniaDeLlamada(llamada(estado: "EN_CURSO")).texto, "En curso")
    }

    func testUnaQueEstaSonandoNoCuentaComoSinContestar() {
        XCTAssertTrue(ReunionesTablero.FiltroLlamadas.sinContestar.pasa(llamada(contestada: false)))
        XCTAssertFalse(ReunionesTablero.FiltroLlamadas.sinContestar.pasa(llamada(estado: "SONANDO", contestada: false)))
        XCTAssertTrue(ReunionesTablero.FiltroLlamadas.clientes.pasa(llamada(origen: "CLIENTE")))
        XCTAssertTrue(ReunionesTablero.FiltroLlamadas.equipo.pasa(llamada(origen: "REUNION")))
    }

    func testSoloSeRegresaUnaLlamadaEntreElEquipoEnLaQueEstuve() {
        let gente = [persona(1, "Yo"), persona(2, "David")]
        XCTAssertEqual(ReunionesTablero.aQuienRegresar(llamada(personas: gente), yo: 1), [2])
        XCTAssertEqual(ReunionesTablero.aQuienRegresar(llamada(personas: gente, yo: false), yo: 1), [])
        XCTAssertEqual(ReunionesTablero.aQuienRegresar(llamada(origen: "CLIENTE", personas: gente), yo: 1), [])
        XCTAssertEqual(ReunionesTablero.aQuienRegresar(llamada(estado: "EN_CURSO", personas: gente), yo: 1), [])
    }

    func testElEstadoDeCadaQuienEnUnaLlamada() {
        XCTAssertEqual(ReunionesTablero.estadoEnLlamada("NO_CONTESTO").texto, "No contestó")
        XCTAssertEqual(ReunionesTablero.estadoEnLlamada("SALIO").texto, "Estuvo")
        XCTAssertEqual(ReunionesTablero.estadoEnLlamada("ALGO_NUEVO").texto, "")
    }

    func testRefrescarLasLlamadasNoTiraLasAntiguasQueYaSePidieron() {
        let juntas = ReunionesTablero.juntarLlamadas([llamada(9, estado: "EN_CURSO"), llamada(8), llamada(5), llamada(4)], [llamada(10), llamada(9), llamada(8)])
        XCTAssertEqual(juntas.map(\.id), [10, 9, 8, 5, 4])
        XCTAssertEqual(juntas[1].estado, "TERMINADA")
        XCTAssertTrue(ReunionesTablero.juntarLlamadas([llamada(3)], []).isEmpty)
    }

    func testDeUnaLlamadaSeDiceDeQuienEsCuandoYSiFueConVideo() {
        var c = llamada(origen: "CLIENTE")
        c.carril = "SOPORTE"
        c.inicio = "2026-12-16T15:05:00Z"
        XCTAssertEqual(ReunionesTablero.deQueLlamada(c), "Cliente · Soporte")
        XCTAssertEqual(ReunionesTablero.lineaCompletaDeLlamada(c, hoy: hoy), "Hoy 9:05 · solo voz · 6 min")
        c.carril = nil
        XCTAssertEqual(ReunionesTablero.deQueLlamada(c), "Cliente")
        XCTAssertEqual(ReunionesTablero.deQueLlamada(llamada(origen: "REUNION")), "Videollamada de una reunión")
        XCTAssertEqual(ReunionesTablero.deQueLlamada(llamada()), "Entre el equipo")
        c.inicio = "2026-12-15T15:05:00Z"
        c.video = true
        c.duracionSeg = nil
        XCTAssertEqual(ReunionesTablero.lineaCompletaDeLlamada(c, hoy: hoy), "Ayer 9:05 · con video")
    }

    // MARK: Un servidor anterior al tablero

    func testSinTableroEnElServidorLaAgendaSaleDeLaListaDeReuniones() {
        let t = ReunionesTablero.deRespaldo(
            [
                fila(1, fecha: "2026-12-20", estado: "PROGRAMADA"),
                fila(2, hora: "16:00", estado: "PROGRAMADA"),
                fila(3, hora: "09:00", estado: "PROGRAMADA"),
                fila(4, fecha: "2026-12-10"),
                fila(5, estado: "CANCELADA"),
            ],
            acuerdosAbiertos: 3, hoy: hoy, convoca: true
        )
        XCTAssertEqual(t.agenda?.map(\.id), [3, 2, 5, 1])
        XCTAssertEqual(t.cifras?.reunionesHoy, 2)
        XCTAssertEqual(t.cifras?.acuerdosAbiertos, 3)
        XCTAssertEqual(t.acceso?.convocar, true)
        XCTAssertEqual(t.hoy, hoy)
        XCTAssertEqual(t.ahora, [])
    }

    func testLasMinutasPorAprobarDeOtrosDiasSeAvisanAparte() {
        let agenda = [fila(minuta: "POR_APROBAR"), fila(minuta: "APROBADA")]
        XCTAssertEqual(ReunionesTablero.avisoDeOtrosDias(3, agenda: agenda), "2 minutas de otros días están por aprobar.")
        XCTAssertEqual(ReunionesTablero.avisoDeOtrosDias(2, agenda: agenda), "1 minuta de otro día está por aprobar.")
        XCTAssertNil(ReunionesTablero.avisoDeOtrosDias(1, agenda: agenda))
        XCTAssertNil(ReunionesTablero.avisoDeOtrosDias(nil, agenda: agenda))
    }

    func testMientrasAlgoPasaSeMiraSeguido() {
        XCTAssertTrue(ReunionesTablero.seMueve(ahora: [AhoraReunion()], agenda: []))
        XCTAssertTrue(ReunionesTablero.seMueve(ahora: [], agenda: [fila(minuta: "ESCRIBIENDO")]))
        XCTAssertFalse(ReunionesTablero.seMueve(ahora: [], agenda: [fila(minuta: "APROBADA")]))
    }

    // MARK: Las cifras de arriba

    func testLasCifrasDicenLoDelDiaYCadaUnaLlevaASuLista() {
        let t = TableroReuniones(
            acceso: AccesoTablero(convocar: true),
            cifras: CifrasReuniones(reunionesHoy: 1, llamadasAtendidasHoy: 4, minutasPorAprobar: 2, acuerdosAbiertos: 1)
        )
        XCTAssertEqual(
            ReunionesTablero.cifras(t).map { "\($0.clave.rawValue): \($0.valor) \($0.etiqueta)" },
            ["agenda: 1 reunión hoy", "llamadas: 4 llamadas atendidas", "por-aprobar: 2 minutas por aprobar", "acuerdos: 1 acuerdo abierto"]
        )
    }

    func testQuienNoConvocaNoVeMinutasPorAprobar() {
        let t = TableroReuniones(acceso: AccesoTablero(convocar: false), cifras: CifrasReuniones(minutasPorAprobar: 3))
        XCTAssertFalse(ReunionesTablero.cifras(t).contains { $0.clave == .porAprobar })
        XCTAssertTrue(ReunionesTablero.cifras(nil).isEmpty)
    }

    // MARK: Lo que contesta el servidor

    func testElTableroSeLeeAunqueFaltenCampos() throws {
        let json = #"{"hoy":"2026-12-16","acceso":{"convocar":true},"cifras":{"reunionesHoy":2},"ahora":[{"id":9,"titulo":"Arranque","llamadaId":7,"dentro":[{"id":1,"nombre":"Ana","avatarUrl":null}],"faltan":[{"id":3,"nombre":"Karen","sonando":true}],"puede":{"entrar":true,"timbrar":true,"admitir":false}}],"agenda":[{"id":4,"minuta":"POR_APROBAR","medio":"VIDEO","personas":[{"nombre":"Ana"}],"deFuera":1}]}"#
        let t = try JSONDecoder().decode(TableroReuniones.self, from: Data(json.utf8))
        XCTAssertEqual(t.ahora?.first?.faltan?.first?.sonando, true)
        XCTAssertEqual(t.ahora?.first?.puede?.timbrar, true)
        XCTAssertEqual(t.agenda?.first?.minuta, "POR_APROBAR")
        XCTAssertEqual(try JSONDecoder().decode(TableroReuniones.self, from: Data("{}".utf8)).agenda, nil)
    }
}
