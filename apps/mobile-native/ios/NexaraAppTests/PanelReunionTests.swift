import XCTest
@testable import NexaraApp

/// Lo que se ve al abrir una reunión: su minuta, qué se puede hacer con ella y cómo salió el reparto. Mismos casos que
/// `PanelReunionTest.kt`.
final class PanelReunionTests: XCTestCase {
    private typealias Panel = PanelReunionRules
    private let hoy = "2026-12-16"

    private var minuta: MinutaIA {
        MinutaIA(mapa: [
            "resumenEjecutivo": "Va al 80 %",
            "loMasImportante": ["El rack llega el lunes."],
            "temas": [["titulo": "Rack", "asunto": "Bodega", "conclusion": "Se instala el martes"], ["titulo": "Fibra", "asunto": "bodega"]],
            "acuerdos": [["descripcion": "Pedir la fibra", "asunto": "Biblioteca"]],
        ])
    }

    private func lista(_ cambiar: (inout Panel.Contexto) -> Void = { _ in }) -> Panel.Contexto {
        var c = Panel.Contexto(conduce: true, estado: "REALIZADA", dia: hoy, hoy: hoy, minuta: true, existe: true, partes: 3)
        cambiar(&c)
        return c
    }

    private func instante(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    // MARK: Asuntos y puntos

    func testUnaMinutaViejaSacaLosAsuntosDeSusTemasSinRepetir() {
        XCTAssertEqual(MinutaReglas.asuntos(minuta).map(\.nombre), ["Bodega", "Biblioteca"])
        var nueva = minuta
        nueva.asuntos = [MinutaAsunto(nombre: "Biblioteca", resumen: "Va bien", minutos: 12)]
        XCTAssertEqual(MinutaReglas.asuntos(nueva).first, MinutaAsunto(nombre: "Biblioteca", resumen: "Va bien", minutos: 12))
        XCTAssertEqual(MinutaReglas.asuntos(nueva).count, 2)
    }

    func testConUnAsuntoElegidoSoloSeLeeLoDeEse() {
        var con = minuta
        con.asuntos = [MinutaAsunto(nombre: "Bodega", resumen: "Falta el rack", minutos: 8), MinutaAsunto(nombre: "Biblioteca", resumen: "")]
        XCTAssertEqual(Panel.puntos(con, asunto: "bodega"), ["Falta el rack", "Rack: Se instala el martes", "Fibra"])
        XCTAssertEqual(Panel.puntos(con, asunto: nil), ["El rack llega el lunes."])
        // El asunto que se veía ya no existe: se lee todo.
        XCTAssertEqual(Panel.puntos(con, asunto: "Otra"), ["El rack llega el lunes."])
        con.loMasImportante = []
        XCTAssertEqual(Panel.puntos(con, asunto: nil), ["Va al 80 %"])
    }

    // MARK: Escuchar

    func testLeeElResumenLoImportanteYLosAcuerdosConSuDueno() {
        XCTAssertEqual(
            Panel.guionDeVoz(titulo: "Avance", minuta, acuerdos: [("Mandar el plano", "David Morales"), ("Pedir la fibra", nil)]),
            "Avance. Va al 80 %. Lo más importante. El rack llega el lunes. Acuerdos. David: Mandar el plano. Pedir la fibra."
        )
        XCTAssertEqual(Panel.guionDeVoz(titulo: "Avance", MinutaIA(mapa: [:]), acuerdos: []), "Avance.")
    }

    // MARK: Encabezado

    func testLaLineaDiceCuandoCuantoPorDondeYDeDondeSalioLaMinuta() {
        XCTAssertEqual(
            Panel.linea(dia: "2026-12-15", hora: "09:00", hoy: hoy, duracionMin: 34, medio: "VIDEO", fuente: "transcripcion"),
            "Ayer 9:00 · 34 min · videollamada · transcrita en nuestro servidor"
        )
        XCTAssertEqual(Panel.linea(dia: hoy, hora: nil, hoy: hoy, duracionMin: nil, medio: "PERSONA", fuente: "notas"), "Hoy · en persona · escrita con las notas")
        XCTAssertEqual(Panel.linea(dia: hoy, hora: "16:00", hoy: hoy, duracionMin: nil, medio: nil, fuente: nil), "Hoy 16:00")
    }

    func testLaInsigniaDeLaMinutaGanaALaDeLaFila() {
        XCTAssertEqual(Panel.insignia(lista { $0.enVivo = true }).texto, "Grabando")
        XCTAssertEqual(Panel.insignia(lista { $0.repartiendo = true }).texto, "Repartiéndose")
        XCTAssertEqual(Panel.insignia(lista()).texto, "Por aprobar")
        XCTAssertEqual(Panel.insignia(lista { $0.aprobada = true; $0.estadoMinuta = "APROBADA" }).texto, "Minuta lista")
        XCTAssertEqual(Panel.insignia(lista { $0.estado = "CANCELADA" }).texto, "Cancelada")
        XCTAssertEqual(Panel.insignia(lista { $0.estado = "PROGRAMADA"; $0.minuta = false }).texto, "Programada")
    }

    // MARK: Qué se le puede hacer

    func testConElBorradorSePuedeReescribirYTodaviaNoSeMandaPorCorreo() {
        XCTAssertEqual(Panel.acciones(lista()), [.pdf, .editar, .transcripcion, .reescribir])
        XCTAssertEqual(Panel.acciones(lista { $0.aprobada = true; $0.tramos = 2 }), [.pdf, .editar, .correo, .transcripcion, .notas])
    }

    func testBorrarLaGrabacionEsSoloDeQuienPuedeBorrarParaSiempre() {
        XCTAssertTrue(Panel.acciones(lista { $0.puedeBorrar = true }).contains(.borrar))
        XCTAssertFalse(Panel.acciones(lista { $0.puedeBorrar = true; $0.repartiendo = true }).contains(.borrar))
        XCTAssertFalse(Panel.acciones(lista { $0.puedeBorrar = true; $0.existe = false }).contains(.borrar))
    }

    func testUnaProgramadaSeCancelaYSiYaEsElDiaSeMarcaComoRealizada() {
        let p = lista { $0.estado = "PROGRAMADA"; $0.minuta = false; $0.existe = false; $0.partes = 0 }
        XCTAssertEqual(Panel.acciones(p), [.pdf, .editar, .realizada, .cancelar])
        var despues = p
        despues.dia = "2026-12-18"
        XCTAssertEqual(Panel.acciones(despues), [.pdf, .editar, .cancelar])
        var enCurso = p
        enCurso.enCurso = true
        XCTAssertEqual(Panel.acciones(enCurso), [.pdf, .editar])
    }

    func testQuienNoConduceSoloBajaElPdfYMientrasSeReparteNadieCambiaNada() {
        XCTAssertEqual(Panel.acciones(lista { $0.conduce = false; $0.existe = false }), [.pdf])
        XCTAssertEqual(Panel.acciones(lista { $0.repartiendo = true }), [.pdf, .transcripcion])
        XCTAssertEqual(Panel.acciones(lista { $0.estado = "CANCELADA" }), [.pdf, .transcripcion])
    }

    func testElNombreDelPdfCambiaSiTodaviaNoHayMinuta() {
        XCTAssertEqual(Panel.etiqueta(.pdf, conMinuta: true), "Descargar PDF")
        XCTAssertEqual(Panel.etiqueta(.pdf, conMinuta: false), "Descargar la hoja en PDF")
    }

    // MARK: Aprobar y repartir

    func testLaCuentaParaDeshacerDiceCuantoQueda() {
        XCTAssertEqual(Panel.textoReparto(quedan: 10, tardada: false), "Se reparte en 10 segundos.")
        XCTAssertEqual(Panel.textoReparto(quedan: 1, tardada: false), "Se reparte en 1 segundo.")
        XCTAssertEqual(Panel.textoReparto(quedan: 0, tardada: false), "Repartiendo los acuerdos, las actividades y el correo.")
        XCTAssertEqual(Panel.textoReparto(quedan: 0, tardada: true), "Sigue repartiéndose. Puedes ver otra cosa: aquí queda cómo salió.")
    }

    func testDiceComoSalioRecienRepartida() {
        let at = "2026-12-16T18:00:00.000Z"
        let luego = instante("2026-12-16T18:03:00Z")
        let r = RepartoMinuta(correo: true, resultado: .init(guardados: 3, actividades: 2, enviados: 5, errores: []))
        XCTAssertEqual(
            Panel.comoSalio(r, aprobadaAt: at, ahora: luego),
            Panel.Aviso(titulo: "Minuta repartida", texto: "3 acuerdos guardados, 2 actividades creadas, correo a 5 personas.", tono: .success)
        )
        XCTAssertEqual(
            Panel.comoSalio(RepartoMinuta(correo: false, resultado: .init(guardados: 1, actividades: 1, enviados: 0, errores: [])), aprobadaAt: at, ahora: luego)?.texto,
            "1 acuerdo guardado, 1 actividad creada."
        )
        // Ya es noticia vieja.
        XCTAssertNil(Panel.comoSalio(r, aprobadaAt: at, ahora: instante("2026-12-16T18:30:00Z")))
        XCTAssertNil(Panel.comoSalio(nil, aprobadaAt: at, ahora: luego))
    }

    func testLoQueNoSePudoRepartirSeQuedaDichoAunquePaseElTiempo() {
        let r = RepartoMinuta(correo: false, resultado: .init(guardados: 2, actividades: 0, enviados: 0, errores: ["La actividad de David"]))
        let a = Panel.comoSalio(r, aprobadaAt: "2026-12-16T18:00:00Z", ahora: instante("2026-12-20T18:00:00Z"))
        XCTAssertEqual(a?.titulo, "Se repartió, con pendientes")
        XCTAssertEqual(a?.texto, "2 acuerdos guardados, 0 actividades creadas. No se pudo: La actividad de David.")
        XCTAssertEqual(a?.tono, .warning)
    }

    func testSiElServidorSeCortoALaMitadLoDice() {
        let a = Panel.comoSalio(RepartoMinuta(correo: true, resultado: nil, incompleto: true), aprobadaAt: nil, ahora: Date())
        XCTAssertEqual(a?.titulo, "El reparto se cortó a la mitad")
        XCTAssertEqual(a?.tono, .warning)
    }

    func testQuienLaAproboYCuandoEnHoraDeMexico() {
        XCTAssertEqual(Panel.quienAprobo("Christian Pozo", at: "2026-12-16T18:30:00.000Z"), "La aprobó Christian Pozo el 16 dic, 12:30")
        XCTAssertEqual(Panel.quienAprobo(nil, at: "2026-12-16T18:30:00.000Z"), "Aprobada el 16 dic, 12:30")
        XCTAssertNil(Panel.quienAprobo("X", at: nil))
    }

    // MARK: De lo que contesta el servidor a lo que se ve

    private func reunion(_ cambiar: (inout ReunionDetalle) -> Void = { _ in }) -> ReunionDetalle {
        var r = ReunionDetalle(id: 5)
        r.estado = "REALIZADA"
        r.fecha = "2026-12-16T00:00:00.000Z"
        r.duracionMin = 40
        r.minuta = "POR_APROBAR"
        r.acceso = AccesoReunion(conducir: true)
        cambiar(&r)
        return r
    }

    private func grabada(_ cambiar: (inout GrabacionEstado) -> Void = { _ in }) -> GrabacionEstado {
        var g = GrabacionEstado(mapa: ["existe": true, "estado": "LISTA", "total": 4, "listas": 4, "totalNotas": 2, "duracionMs": 34 * 60_000 + 20_000])
        g.minuta = minuta
        cambiar(&g)
        return g
    }

    private func contexto(_ g: GrabacionEstado?, _ r: ReunionDetalle? = nil, leer: MinutaParaLeer? = nil, conduce: Bool = true) -> Panel.Contexto {
        Panel.contexto(r ?? reunion(), g, leer: leer, hoy: hoy, conduce: conduce, enVivo: false, puedeBorrar: false)
    }

    func testQuienConduceVeSuBorradorYLoAprueba() {
        let c = contexto(grabada())
        XCTAssertTrue(c.porAprobar && c.existe && c.puedeTocar)
        XCTAssertEqual(c.partes, 4)
        XCTAssertEqual(c.tramos, 2)
        XCTAssertTrue(contexto(grabada { $0.repartirAt = "2026-12-16T18:00:00Z" }).repartiendo)
        XCTAssertTrue(contexto(grabada { $0.acuerdosConfirmadosAt = "2026-12-16T18:00:00Z" }).aprobada)
    }

    func testMientrasSeEscribeOSiFalloTodaviaNoHayMinuta() {
        XCTAssertNil(Panel.minutaDe(grabada { $0.estado = "CONCLUYENDO" }, nil))
        XCTAssertNil(Panel.minutaDe(grabada { $0.existe = false }, nil))
        XCTAssertEqual(Panel.minutaDe(grabada(), nil), minuta)
    }

    func testAlConcluirLaInsigniaDiceEnQueVaLaGrabacionYNoLoQueTraiaLaReunionAlAbrirla() {
        func vieja(_ medio: String) -> ReunionDetalle { reunion { $0.minuta = "GRABANDO"; $0.enCurso = true; $0.medio = medio } }
        func texto(_ g: GrabacionEstado?, _ r: ReunionDetalle, leer: MinutaParaLeer? = nil) -> String { Panel.insignia(contexto(g, r, leer: leer)).texto }
        func va(_ estado: String) -> GrabacionEstado { grabada { $0.estado = estado; $0.minuta = nil } }
        XCTAssertEqual(texto(va("CONCLUYENDO"), vieja("PERSONA")), "Escribiendo la minuta")
        XCTAssertEqual(texto(va("ERROR"), vieja("PERSONA")), "Minuta con error")
        XCTAssertEqual(texto(nil, vieja("PERSONA"), leer: leer("CONCLUYENDO")), "Escribiendo la minuta")
        XCTAssertEqual(texto(va("GRABANDO"), vieja("PERSONA")), "En curso")
        // La videollamada puede seguir abierta aunque ya no se grabe.
        XCTAssertEqual(texto(va("CONCLUYENDO"), vieja("VIDEO")), "En curso")
        XCTAssertEqual(texto(nil, reunion { $0.minuta = "SIN_CONCLUIR" }), "Sin concluir")
    }

    private func leer(_ estado: String, existe: Bool = true) -> MinutaParaLeer { MinutaParaLeer(mapa: ["existe": existe, "estado": estado]) }

    func testQuienNoConduceLaLeeDeSuPropiaRuta() {
        var l = leer("LISTA")
        l.minuta = minuta
        l.acuerdosConfirmadosAt = "2026-12-16T18:00:00Z"
        let c = contexto(nil, leer: l, conduce: false)
        XCTAssertTrue(c.minuta && c.aprobada && !c.porAprobar && !c.puedeTocar && !c.existe)
    }

    func testUnaRespuestaSinAccesoEsDeUnServidorAnterior() {
        XCTAssertFalse(contexto(grabada(), reunion { $0.acceso = nil }).conMinuta)
        XCTAssertTrue(contexto(grabada()).conMinuta)
    }

    func testLaDuracionEsLaDeLaGrabacionYSinEllaLaDeLaReunion() {
        XCTAssertEqual(Panel.duracionMin(reunion(), grabada()), 34)
        XCTAssertEqual(Panel.duracionMin(reunion(), nil), 40)
    }

    func testAQuienSoloLeeSeLeDiceEnQueVa() {
        XCTAssertEqual(Panel.textoParaLector(leer("GRABANDO")), "La minuta se escribe al concluir la reunión.")
        XCTAssertEqual(Panel.textoParaLector(leer("CONCLUYENDO")), "NEXARA está escribiendo la minuta.")
        XCTAssertEqual(Panel.textoParaLector(leer("ERROR")), "La minuta no se pudo escribir. Quien conduce la reunión puede volver a intentarlo.")
        XCTAssertNil(Panel.textoParaLector(leer("LISTA")))
        XCTAssertNil(Panel.textoParaLector(leer("GRABANDO", existe: false)))
        XCTAssertNil(Panel.textoParaLector(nil))
    }

    func testLaBarraDeEscribirLaMinutaCuentaLasPartesQueYaEstanEnTexto() {
        XCTAssertEqual(Panel.avance(grabada { $0.total = 4; $0.listas = 2 }), 0.5)
        XCTAssertEqual(Panel.avance(grabada { $0.total = 0; $0.listas = 0 }), 1)
        XCTAssertEqual(Panel.textoEscribiendo(grabada { $0.pendientes = 1 }), "Pasando a texto lo último de la grabación.")
        XCTAssertEqual(
            Panel.textoEscribiendo(grabada { $0.pendientes = 0 }),
            "NEXARA está ordenando los temas y los acuerdos. Suele tardar uno o dos minutos; puedes ver otra cosa y volver."
        )
    }

    // MARK: Grabar y escribir

    func testQueSeEnsenaDeLaGrabacionSegunElServidorYLoQueQuedoEnElTelefono() {
        func momento(_ g: GrabacionEstado?, enTelefono: Int = 0, _ r: ReunionDetalle? = nil) -> Panel.Momento { Panel.momento(r ?? reunion(), g, partesEnTelefono: enTelefono) }
        let nadie = GrabacionEstado(mapa: ["existe": false, "disponible": true])
        let presencial = reunion { $0.medio = "PRESENCIAL"; $0.enCurso = false }
        XCTAssertEqual(momento(nadie, presencial), .sinMinuta)
        // Sin saber aún, en una llamada o si ya hay gente dentro, no se ofrece grabar.
        XCTAssertEqual(momento(nil, presencial), .nada)
        XCTAssertEqual(momento(nadie, reunion { $0.medio = "LLAMADA" }), .nada)
        XCTAssertEqual(momento(nadie, reunion { $0.enCurso = true }), .nada)
        XCTAssertEqual(momento(nadie, reunion { $0.estado = "CANCELADA" }), .nada)
        // Lo que quedó en este teléfono manda: hay que subirlo o seguir.
        XCTAssertEqual(momento(nadie, enTelefono: 2, presencial), .retomar)
        let abierta = grabada { $0.estado = "GRABANDO"; $0.minuta = nil }
        XCTAssertEqual(momento(abierta, presencial), .retomar)
        XCTAssertEqual(momento(abierta, reunion { $0.enCurso = true }), .enOtroLado)
        XCTAssertEqual(momento(abierta, enTelefono: 1, reunion { $0.enCurso = true }), .retomar)
        XCTAssertEqual(momento(grabada { $0.estado = "CONCLUYENDO"; $0.minuta = nil }), .escribiendo)
        XCTAssertEqual(momento(grabada()), .nada)
        XCTAssertEqual(momento(grabada(), enTelefono: 1), .faltaSubir)
        // Falló, o dice que está lista y no trae nada: se vuelve a intentar.
        XCTAssertEqual(momento(grabada { $0.estado = "ERROR"; $0.minuta = nil }), .falla)
        XCTAssertEqual(momento(grabada { $0.minuta = nil }), .falla)
    }

    // MARK: Lo que contesta el servidor

    func testElRepartoSeLeeDeLaRespuestaDelServidor() {
        let g = GrabacionEstado(mapa: [
            "existe": true, "estado": "LISTA", "repartirAt": "2026-12-16T18:00:10.000Z", "aprobadaPor": ["id": 3, "nombre": "Christian Pozo"],
            "reparto": ["correo": true, "incompleto": false, "resultado": ["guardados": 3, "actividades": 2, "enviados": 5, "errores": ["Uno", ""]]],
        ])
        XCTAssertEqual(g.repartirAt, "2026-12-16T18:00:10.000Z")
        XCTAssertEqual(g.aprobadaPor, "Christian Pozo")
        XCTAssertEqual(g.reparto, RepartoMinuta(correo: true, resultado: .init(guardados: 3, actividades: 2, enviados: 5, errores: ["Uno"])))
        XCTAssertNil(GrabacionEstado(mapa: ["existe": true, "reparto": NSNull()]).reparto)
    }
}
