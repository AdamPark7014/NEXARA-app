import XCTest
@testable import NexaraApp

/// «Escribe el atajo» y la lista de atajos (Adam, 20-12-2026): lo que se manda a interpretar, lo que falta antes de
/// poder hacerlo, el «Entendí: …», qué se crea con un toque y qué no, y que el renglón de un formato conserve su tipo y
/// su sistema al aplicarse. Espejo de `atajo-ia.ts` de la web.
final class AtajoEscritoRulesTests: XCTestCase {

    private let diego = AsistentePersona(id: 102, nombre: "Diego Ramírez Soto", email: nil, horaEntrada: "10:00")

    private static let jsonRespuesta = """
    {
      "propuestas": [
        {
          "tipo": "servicio",
          "titulo": "Revisión de cámaras · Clínica Santa Elena",
          "textoResponsable": "Chava",
          "responsable": { "id": 999, "nombre": "Alguien más" },
          "cliente": { "id": 4106, "nombre": "Clínica Santa Elena" },
          "agenda": { "dia": "2026-12-21", "hora": "10:00", "horaDicha": true, "diaDicho": true },
          "duracionMin": 120,
          "prioridad": "Media",
          "encargo": "ejecucion",
          "indicaciones": "Revisar las cámaras.",
          "faltantes": [],
          "avisos": [],
          "payload": {
            "titulo": "Revisión de cámaras · Clínica Santa Elena",
            "coreKind": "servicio",
            "ticketType": "PREVENTIVO",
            "responsableId": 999,
            "clientId": 4106,
            "tiempoEstimadoMin": 120,
            "sistema": "Cámaras (CCTV)",
            "tipoClave": "servicios.preventivo"
          }
        }
      ],
      "aclaracion": null
    }
    """

    private func propuesta(_ json: String = AtajoEscritoRulesTests.jsonRespuesta) throws -> AsistentePropuesta {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(json.utf8))
        return try XCTUnwrap(AtajoEscritoRules.propuestas(respuesta, persona: diego).first)
    }

    // MARK: Lo que se manda

    func testElTextoVaDichoParaLaPersonaElegida() {
        XCTAssertEqual(
            AtajoEscritoRules.textoParaPersona(nombre: "Diego Ramírez Soto", texto: "  instalación   de 6 cámaras\nen Toks el lunes "),
            "Que Diego Ramírez Soto: instalación de 6 cámaras en Toks el lunes"
        )
        XCTAssertEqual(AtajoEscritoRules.textoParaPersona(nombre: " ", texto: "revisar cámaras"), "revisar cámaras")
        let largo = String(repeating: "a", count: 5000)
        XCTAssertEqual(AtajoEscritoRules.textoParaPersona(nombre: "Diego", texto: largo).count, AsistenteIaRules.maxTexto)
    }

    func testFaltaPersonaOTextoCorto() {
        XCTAssertEqual(
            AtajoEscritoRules.faltaParaInterpretar(texto: "instalación de 6 cámaras", personaNombre: nil),
            "Elige primero a quién se la asignas"
        )
        XCTAssertEqual(
            AtajoEscritoRules.faltaParaInterpretar(texto: "instalación de 6 cámaras", personaNombre: "  "),
            AtajoEscritoRules.mensajeSinPersona
        )
        XCTAssertEqual(
            AtajoEscritoRules.faltaParaInterpretar(texto: "cámar", personaNombre: "Diego"),
            "Escribe qué quieres asignar, por ejemplo: instalación de 6 cámaras en Toks el lunes"
        )
        XCTAssertEqual(
            AtajoEscritoRules.faltaParaInterpretar(texto: String(repeating: "a", count: 601), personaNombre: "Diego"),
            "Máximo 600 caracteres"
        )
        XCTAssertNil(AtajoEscritoRules.faltaParaInterpretar(texto: "cámaras", personaNombre: "Diego"))
        XCTAssertNil(AtajoEscritoRules.faltaParaInterpretar(texto: String(repeating: "a", count: 600), personaNombre: "Diego"))
    }

    // MARK: Lo que entendió

    func testLaPersonaElegidaManda_NoLaQueAdivinoLaIa() throws {
        let p = try propuesta()
        XCTAssertEqual(p.responsableId, 102)
        XCTAssertEqual(p.responsableNombre, "Diego Ramírez Soto")
        XCTAssertNil(p.textoResponsable)
        // El cuerpo final lleva a Diego, y el sistema y el tipo que puso la IA siguen ahí.
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["responsableId"]?.intValue, 102)
        XCTAssertEqual(cuerpo["sistema"]?.stringValue, "Cámaras (CCTV)")
        XCTAssertEqual(cuerpo["tipoClave"]?.stringValue, "servicios.preventivo")
    }

    func testLaLineaDiceLoQueSeEntendio() throws {
        let p = try propuesta()
        XCTAssertEqual(AtajoEscritoRules.sistemaDe(p), "Cámaras (CCTV)")
        let linea = AtajoEscritoRules.lineaEntendida(p, hoy: "2026-12-20")
        XCTAssertEqual(linea.titulo, "Revisión de cámaras · Clínica Santa Elena")
        XCTAssertTrue(linea.detalle.hasPrefix("Servicio · Cámaras (CCTV) · Clínica Santa Elena"), linea.detalle)
        XCTAssertTrue(linea.detalle.contains("Mañana, 10:00"), linea.detalle)
        XCTAssertTrue(linea.detalle.contains("2 h"), linea.detalle)
    }

    func testElSistemaOtroSeLeeSinElPrefijo() throws {
        var p = try propuesta()
        p.payload["sistema"] = .string("Otro: Cercas eléctricas")
        XCTAssertEqual(AtajoEscritoRules.sistemaDe(p), "Cercas eléctricas")
        p.payload.removeValue(forKey: "sistema")
        XCTAssertEqual(AtajoEscritoRules.sistemaDe(p), "")
        XCTAssertFalse(AtajoEscritoRules.lineaEntendida(p, hoy: "2026-12-20").detalle.contains("Cámaras"))
    }

    // MARK: Qué se crea con un toque

    func testLaPropuestaCompletaNoTieneMotivos() throws {
        let p = try propuesta()
        XCTAssertEqual(AtajoEscritoRules.motivos(p, persona: diego, permitidos: nil), [])
    }

    func testSinClienteRegistradoNoSeCreaYSeDiceCual() throws {
        var p = try propuesta()
        p.clienteId = nil
        p.clienteNombre = nil
        p.clienteNuevo = "Toks Reforma"
        let motivos = AtajoEscritoRules.motivos(p, persona: diego, permitidos: nil)
        XCTAssertEqual(motivos.count, 1)
        XCTAssertTrue(motivos[0].contains("Toks Reforma"), motivos[0])
    }

    func testUnaTareaSinTipoOConClienteNuevoPideRevisarse() throws {
        var p = try propuesta()
        p.tipo = .tarea
        p.subtipo = nil
        p.clienteId = nil
        p.clienteNuevo = "Toks Reforma"
        let motivos = AtajoEscritoRules.motivos(p, persona: diego, permitidos: nil)
        XCTAssertTrue(motivos.contains("Elige qué tarea es."), "\(motivos)")
        XCTAssertTrue(motivos.contains("Falta dar de alta al cliente «Toks Reforma»."), "\(motivos)")
    }

    func testLoQueLaPersonaNoPuedeRecibirNoSeCrea() throws {
        let p = try propuesta()
        let motivos = AtajoEscritoRules.motivos(p, persona: diego, permitidos: [.tarea])
        XCTAssertEqual(motivos, ["A esta persona no se le puede asignar servicio."])
    }

    // MARK: Textos

    func testLosTextosDelBotonYDelResultado() {
        XCTAssertEqual(AtajoEscritoRules.textoAplicar(listas: 1), "Aplicar")
        XCTAssertEqual(AtajoEscritoRules.textoAplicar(listas: 3), "Aplicar 3 actividades")
        XCTAssertEqual(AtajoEscritoRules.textoListo(creadas: 1, persona: "Diego"), "Listo: 1 actividad para Diego.")
        XCTAssertEqual(AtajoEscritoRules.textoListo(creadas: 2, persona: "Diego"), "Listo: 2 actividades para Diego.")
        XCTAssertEqual(AtajoEscritoRules.textoListo(creadas: 2, persona: ""), "Listo: 2 actividades.")
        XCTAssertEqual(
            AtajoEscritoRules.textoPendientes(1, persona: "Diego"),
            "Falta revisar 1 actividad: termínala en el formulario de Diego."
        )
        XCTAssertEqual(
            AtajoEscritoRules.textoPendientes(2, persona: "Diego"),
            "Faltan por revisar 2 actividades: termínalas en el formulario de Diego."
        )
    }

    // MARK: Atajos (formatos)

    private func formato() throws -> FormatoActividad {
        let json = """
        {"id":1,"nombre":"Instalación de cámaras completa","descripcion":"Del levantamiento a la entrega.","usos":3,
         "receta":{"unidad":"Cámaras","cantidadPorOmision":4,"renglones":[
           {"titulo":"Canalización y cableado","coreKind":"tarea","tipo":"Cableado y canalización","tipoClave":"proyectos.cableado","sistema":"Cámaras (CCTV)","minutosBase":0,"minutosPorUnidad":45,"fotos":4,"indicaciones":null,"puntos":[],"herramientas":[]},
           {"titulo":"Entrega","coreKind":"tarea","minutosBase":15,"minutosPorUnidad":0,"fotos":2,"puntos":[],"herramientas":[]}
         ]}}
        """
        return try JSONDecoder().decode(FormatoActividad.self, from: Data(json.utf8))
    }

    func testCadaAtajoSeLeeConSuCantidadDeActividades() throws {
        XCTAssertEqual(FormatosRules.textoOpcion(try formato()), "Instalación de cámaras completa · 2 actividades")
    }

    func testElRenglonTraeSuTipoYSuSistemaYUnaApiViejaNo() throws {
        let renglones = try formato().receta.renglones
        XCTAssertEqual(renglones[0].tipoClave, "proyectos.cableado")
        XCTAssertEqual(renglones[0].sistema, "Cámaras (CCTV)")
        XCTAssertNil(renglones[1].tipoClave)
        XCTAssertNil(renglones[1].sistema)
    }

    func testAlAplicarElRenglonMandaSuTipoYSuSistema() throws {
        let base = try formato().receta.renglones[0]
        let envio = RenglonAplicar(
            titulo: base.titulo,
            coreKind: base.coreKind,
            tipo: base.tipo,
            minutos: 180,
            minutosBase: base.minutosBase,
            minutosPorUnidad: base.minutosPorUnidad,
            fotos: base.fotos,
            indicaciones: base.indicaciones,
            puntos: base.puntos,
            herramientas: base.herramientas,
            tipoClave: base.tipoClave,
            sistema: base.sistema
        )
        let datos = try JSONSerialization.jsonObject(with: JSONEncoder().encode(envio)) as? [String: Any]
        XCTAssertEqual(datos?["tipoClave"] as? String, "proyectos.cableado")
        XCTAssertEqual(datos?["sistema"] as? String, "Cámaras (CCTV)")
        XCTAssertEqual(datos?["minutos"] as? Int, 180)

        let sin = RenglonAplicar(
            titulo: "Entrega", coreKind: "tarea", tipo: nil, minutos: 15, minutosBase: 15, minutosPorUnidad: 0, fotos: 2,
            indicaciones: nil, puntos: [], herramientas: []
        )
        let datosSin = try JSONSerialization.jsonObject(with: JSONEncoder().encode(sin)) as? [String: Any]
        XCTAssertNil(datosSin?["tipoClave"])
        XCTAssertNil(datosSin?["sistema"])
    }
}
