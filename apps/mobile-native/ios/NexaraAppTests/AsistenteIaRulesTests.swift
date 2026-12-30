import XCTest
@testable import NexaraApp

/// «Asignar con IA y por voz» (dirección v2, punto 4): lectura de lo que manda la API, validación de cada propuesta,
/// el cuerpo de `POST activities`, el equipo que se suma al crear, los textos y los mensajes por estado. Espejo de
/// `AsistenteIaRulesTest` de Android y de `asistente-ia-api.spec.ts` de la web.
///
/// Calendario de las pruebas: el 4 de diciembre de 2026 es viernes (el demo vive ahí). México no tiene horario de
/// verano desde 2022: 10:00 de México son las 16:00 UTC.
final class AsistenteIaRulesTests: XCTestCase {

    /// Una respuesta con la forma de `RespuestaAsistente` de la API (con los campos que la app no usa).
    private static let jsonReal = #"""
    {
      "propuestas": [
        {
          "tipo": "servicio",
          "tipoEtiqueta": "Servicio",
          "razonTipo": "Es una revisión en el sitio de un cliente.",
          "resumen": "Servicio para Diego Ramírez Soto en Clínica Santa Elena mañana, 10:00",
          "titulo": "Revisión de cámaras · Clínica Santa Elena",
          "textoResponsable": "Diego",
          "responsable": { "id": 102, "nombre": "Diego Ramírez Soto" },
          "responsableCandidatos": [],
          "textoCliente": "Clínica Santa Elena",
          "cliente": { "id": 4106, "nombre": "Clínica Santa Elena" },
          "clienteCandidatos": [],
          "sucursal": null,
          "proyecto": null,
          "proyectoCandidatos": [],
          "fechaInicio": "2026-12-05T16:00:00.000Z",
          "agenda": { "dia": "2026-12-05", "hora": "10:00", "hasta": null, "horaDicha": true, "diaDicho": true, "compromiso": null },
          "duracionMin": 120,
          "prioridad": "Media",
          "encargo": "ejecucion",
          "indicaciones": "Revisar las cámaras de la clínica.",
          "responsableOrigen": "dicho",
          "clienteNuevo": null,
          "proyectoNuevo": null,
          "camposEvidencia": [],
          "complejidad": "ESTANDAR",
          "ayudantes": [ { "id": 104, "nombre": "Javier Morales Ortega" } ],
          "herramientas": [ { "descripcion": "Escalera", "cantidad": 2 } ],
          "cupo": null,
          "notaResponsable": null,
          "notaCliente": null,
          "duracionOrigen": "dicha",
          "duracionDetalle": null,
          "faltantes": [],
          "avisos": [ "Van también: Javier Morales Ortega." ],
          "correcciones": [ { "campo": "cliente", "de": "santa elena", "a": "Clínica Santa Elena", "como": "parecido" } ],
          "payload": {
            "titulo": "Revisión de cámaras · Clínica Santa Elena",
            "indicaciones": "Revisar las cámaras de la clínica.",
            "prioridad": "Media",
            "estatus": "Pendiente",
            "coreKind": "servicio",
            "activityType": "INTERNAL",
            "ticketType": "PREVENTIVO",
            "workType": "ISSUE",
            "creadoPorId": 1,
            "evidencePhotoRequired": 4,
            "tiempoEstimadoMin": 120,
            "fechaInicio": "2026-12-05T16:00:00.000Z",
            "fechaEntregaEsperada": "2026-12-05T16:00:00.000Z",
            "fechaMaxima": "2026-12-05T16:00:00.000Z",
            "assignmentCharge": "ejecucion",
            "clientId": 4106,
            "responsableId": 102,
            "complejidad": "ESTANDAR",
            "complejidadSugerida": "ESTANDAR"
          }
        }
      ],
      "aclaracion": null,
      "uso": { "modelo": "claude-haiku-5-5", "tokensEntrada": 1800, "tokensSalida": 240, "usdAprox": 0.003 },
      "opciones": {
        "clientes": [ { "id": 4105, "nombre": "Parque Industrial San José" }, { "id": 4106, "nombre": "Clínica Santa Elena" } ],
        "proyectos": [ { "id": 7001, "nombre": "Modernización eléctrica · Torre A", "clientId": 4101 } ],
        "sucursales": []
      }
    }
    """#

    /// Una propuesta con equipo, herramientas, puntos de foto y hora «a más tardar» (la forma que manda la API).
    private static let jsonConEquipo = #"""
    {
      "propuestas": [
        {
          "tipo": "servicio",
          "titulo": "Correctivo · Plaza Norte",
          "agenda": { "dia": "2026-12-21", "hora": "09:00", "hasta": null, "horaDicha": true, "diaDicho": true, "compromiso": "14:00" },
          "duracionMin": 90,
          "cupo": 3,
          "ayudantes": [ { "id": 9, "nombre": "Ana Ruiz" }, { "id": 7, "nombre": "Diego Ramírez" } ],
          "herramientas": [
            { "descripcion": "Escalera", "cantidad": 2 },
            { "descripcion": "  ", "cantidad": 1 },
            { "descripcion": "Multímetro", "cantidad": 0 }
          ],
          "camposEvidencia": [
            { "nombre": "Cámara 1", "momentos": ["DESPUES", "antes", "ANTES"], "notas": "Foto del ángulo completo" },
            { "nombre": " camara  1 ", "momentos": ["ANTES"] },
            { "nombre": "Rack", "momentos": [] },
            { "nombre": "", "momentos": ["ANTES"] },
            { "nombre": "NVR", "momentos": ["despues", "nada"] }
          ],
          "payload": { "responsableId": 7, "tiempoEstimadoMin": 90, "coreKind": "servicio", "clientId": 4106 }
        }
      ]
    }
    """#

    /// La propuesta de `jsonConEquipo`; `cambios` reemplaza trozos del texto (para probar otras agendas).
    private func propuestaConEquipo(_ cambios: [String: String] = [:]) throws -> AsistentePropuesta {
        var texto = Self.jsonConEquipo
        for (de, a) in cambios { texto = texto.replacingOccurrences(of: de, with: a) }
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(texto.utf8))
        return AsistenteIaRules.aPropuesta(try XCTUnwrap(respuesta.propuestas?.first), indice: 0)
    }

    private func propuestaBase() throws -> AsistentePropuesta {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(Self.jsonReal.utf8))
        let dto = try XCTUnwrap(respuesta.propuestas?.first)
        return AsistenteIaRules.aPropuesta(dto, indice: 0)
    }

    // MARK: Lo que manda la API

    func testDecodificaLaRespuestaRealDeLaApi() throws {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(Self.jsonReal.utf8))
        XCTAssertEqual(respuesta.propuestas?.count, 1)
        XCTAssertNil(respuesta.aclaracion)
        XCTAssertEqual(respuesta.opciones?.clientes?.count, 2)
        XCTAssertEqual(respuesta.opciones?.clientes?.first?.nombre, "Parque Industrial San José")
        XCTAssertEqual(respuesta.opciones?.proyectos?.first?.clientId, 4101)

        let dto = try XCTUnwrap(respuesta.propuestas?.first)
        XCTAssertEqual(dto.tipo, "servicio")
        XCTAssertEqual(dto.responsable?.id, 102)
        XCTAssertEqual(dto.cliente?.nombre, "Clínica Santa Elena")
        XCTAssertEqual(dto.agenda?.dia, "2026-12-05")
        XCTAssertEqual(dto.agenda?.horaDicha, true)
        XCTAssertNil(dto.agenda?.compromiso)
        XCTAssertEqual(dto.duracionMin, 120)
        XCTAssertEqual(dto.herramientas?.first?.cantidad, 2)
        XCTAssertEqual(dto.ayudantes?.first?.id, 104)
        XCTAssertEqual(dto.payload?["clientId"]?.intValue, 4106)
        XCTAssertEqual(dto.payload?["coreKind"]?.stringValue, "servicio")
    }

    func testUnaRespuestaSinPropuestasTraeLaAclaracion() throws {
        let json = #"{"propuestas":[],"aclaracion":"No encontré ninguna actividad en el texto: ¿qué hay que hacer y quién?"}"#
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(json.utf8))
        XCTAssertEqual(respuesta.propuestas?.count, 0)
        XCTAssertEqual(respuesta.aclaracion, "No encontré ninguna actividad en el texto: ¿qué hay que hacer y quién?")
    }

    func testUnCampoQueFaltaNoTumbaLaLectura() throws {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(#"{"propuestas":[{"titulo":"Algo"}]}"#.utf8))
        let dto = try XCTUnwrap(respuesta.propuestas?.first)
        let propuesta = AsistenteIaRules.aPropuesta(dto, indice: 3)
        XCTAssertEqual(propuesta.indice, 3)
        XCTAssertEqual(propuesta.tipo, .tarea)
        XCTAssertEqual(propuesta.titulo, "Algo")
        XCTAssertEqual(propuesta.prioridad, "Media")
        XCTAssertNil(propuesta.responsableId)
        XCTAssertNil(propuesta.dia)
        XCTAssertNil(propuesta.duracionMin)
        XCTAssertNil(propuesta.complejidad)
    }

    func testUnaRespuestaQueNoEsJsonSeDiceComoErrorDeLectura() {
        XCTAssertThrowsError(try AsistenteIaRules.decodificarRespuesta(Data("no es json".utf8))) { error in
            guard let api = error as? ApiError, case .decoding = api else {
                return XCTFail("Se esperaba ApiError.decoding y llegó \(error)")
            }
        }
    }

    func testElPayloadSeReenviaSinPerderNiCambiarNingunCampo() throws {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(Self.jsonReal.utf8))
        let dto = try XCTUnwrap(respuesta.propuestas?.first)
        let payload = try XCTUnwrap(dto.payload)
        let enviado = try JSONEncoder().encode(payload)
        let vuelta = try JSONDecoder().decode([String: AsistenteJson].self, from: enviado)
        XCTAssertEqual(vuelta, payload)
        let crudo = try XCTUnwrap(JSONSerialization.jsonObject(with: enviado) as? [String: Any])
        XCTAssertEqual(crudo["tiempoEstimadoMin"] as? Int, 120)
        XCTAssertEqual(crudo["clientId"] as? Int, 4106)
        XCTAssertEqual(crudo["workType"] as? String, "ISSUE")
    }

    func testElJsonFlexibleLeeNumerosYTextos() {
        XCTAssertEqual(AsistenteJson.int(7).intValue, 7)
        XCTAssertEqual(AsistenteJson.double(3).intValue, 3)
        XCTAssertNil(AsistenteJson.double(3.5).intValue)
        XCTAssertEqual(AsistenteJson.string(" 12 ").intValue, 12)
        XCTAssertNil(AsistenteJson.string("doce").intValue)
        XCTAssertNil(AsistenteJson.bool(true).intValue)
        XCTAssertEqual(AsistenteJson.int(90).doubleValue, 90)
        XCTAssertEqual(AsistenteJson.string("1.5").doubleValue, 1.5)
        XCTAssertNil(AsistenteJson.null.doubleValue)
    }

    // MARK: De la API a la tarjeta

    func testLaTarjetaSeArmaConLoQueEntendioLaIa() throws {
        let p = try propuestaBase()
        XCTAssertEqual(p.tipo, .servicio)
        XCTAssertEqual(p.tipoOriginal, .servicio)
        XCTAssertEqual(p.titulo, "Revisión de cámaras · Clínica Santa Elena")
        XCTAssertEqual(p.responsableId, 102)
        XCTAssertEqual(p.responsableNombre, "Diego Ramírez Soto")
        XCTAssertEqual(p.textoResponsable, "Diego")
        XCTAssertEqual(p.clienteId, 4106)
        XCTAssertEqual(p.clienteNombre, "Clínica Santa Elena")
        XCTAssertNil(p.clienteNuevo)
        XCTAssertNil(p.proyectoId)
        XCTAssertEqual(p.dia, "2026-12-05")
        XCTAssertEqual(p.hora, "10:00")
        XCTAssertTrue(p.horaDicha)
        XCTAssertFalse(p.horaPorEntrada)
        XCTAssertEqual(p.duracionMin, 120)
        XCTAssertFalse(p.duracionEstimada)
        XCTAssertEqual(p.duracionOriginalMin, 120)
        XCTAssertEqual(p.prioridad, "Media")
        XCTAssertEqual(p.complejidad, .estandar)
        XCTAssertEqual(p.encargo, .ejecucion)
        XCTAssertEqual(p.subtipo, "PREVENTIVO")
        XCTAssertEqual(p.herramientas, ["2 × Escalera"])
        XCTAssertEqual(p.ayudantes, [AsistenteReferencia(id: 104, nombre: "Javier Morales Ortega")])
        XCTAssertEqual(p.avisos, ["Van también: Javier Morales Ortega."])
        XCTAssertEqual(p.creacion, .pendiente)
        XCTAssertFalse(p.yaCreada)
    }

    func testLoQueNoSeEntiendeSeDescartaEnVezDeTumbarLaTarjeta() {
        var dto = AsistentePropuestaDto()
        dto.tipo = "otra cosa"
        dto.prioridad = "alta"
        dto.agenda = AsistenteAgendaDto(dia: "2026-12-05T10:00", hora: "9:00")
        dto.duracionMin = 0
        dto.complejidad = "alta"
        dto.payload = ["ticketTypeCustom": .string("Otro: lo que sea")]
        let p = AsistenteIaRules.aPropuesta(dto, indice: 0)
        XCTAssertEqual(p.tipo, .tarea)
        XCTAssertEqual(p.prioridad, "Media")
        XCTAssertNil(p.dia)
        XCTAssertNil(p.hora)
        XCTAssertNil(p.duracionMin)
        XCTAssertNil(p.complejidad)
        XCTAssertNil(p.subtipo)
    }

    func testLaDuracionSeRedondeaALosMinutosYLaComplejidadAceptaMinusculas() {
        var dto = AsistentePropuestaDto()
        dto.tipo = "tarea"
        dto.duracionMin = 119.6
        dto.complejidad = "estandar"
        dto.duracionOrigen = "estimada"
        dto.payload = ["ticketTypeCustom": .string("Levantamiento")]
        let p = AsistenteIaRules.aPropuesta(dto, indice: 0)
        XCTAssertEqual(p.duracionMin, 120)
        XCTAssertEqual(p.complejidad, .estandar)
        XCTAssertTrue(p.duracionEstimada)
        XCTAssertEqual(p.subtipo, "Levantamiento")
    }

    func testCambiarElTipoReiniciaElSubtipo() throws {
        let servicio = try propuestaBase()
        let tarea = AsistenteIaRules.conTipo(servicio, .tarea)
        XCTAssertEqual(tarea.tipo, .tarea)
        XCTAssertNil(tarea.subtipo)
        XCTAssertEqual(tarea.tipoOriginal, .servicio)
        let denuevo = AsistenteIaRules.conTipo(tarea, .servicio)
        XCTAssertEqual(denuevo.subtipo, "PREVENTIVO")
        XCTAssertEqual(AsistenteIaRules.conTipo(servicio, .servicio), servicio)
    }

    // MARK: Qué impide crearla

    // MARK: Asignarme con IA (reestructura 3.17)

    func testQuienSoloSeAutoasignaVeElBotonEnModoParaMi() throws {
        let estado = try JSONDecoder().decode(
            AsistenteEstadoDto.self,
            from: Data(#"{"disponible": false, "paraMi": true, "modelo": "claude-haiku-5-5"}"#.utf8)
        )
        XCTAssertEqual(AsistenteIaRules.acceso(estado), .paraMi)
        XCTAssertTrue(AsistenteIaRules.acceso(estado).muestraBoton)
        XCTAssertEqual(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: true, paraMi: true)), .disponible)
        XCTAssertEqual(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: false, paraMi: false)), .sinAcceso)
    }

    func testAlAutoasignarseElTiempoYElEncargoNoSePiden() throws {
        var p = try propuestaBase()
        p.duracionMin = nil
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, paraMi: true), [])
        XCTAssertTrue(AsistenteIaRules.bloqueos(p).contains("Indica cuánto tiempo toma."))
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(
            #"{"propuestas": [], "yo": {"id": 7, "nombre": "Ana Ruiz", "email": "ana@aurora.example", "horaEntrada": "08:00"}}"#.utf8
        ))
        XCTAssertEqual(respuesta.yo?.id, 7)
        XCTAssertEqual(respuesta.yo?.horaEntrada, "08:00")
    }

    func testUnaPropuestaCompletaNoTieneBloqueos() throws {
        let p = try propuestaBase()
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), [])
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p, permitidos: [.tarea, .servicio], destinoEmail: "diego.ramirez@aurora.example"),
            []
        )
    }

    func testSinResponsableSinTituloSinTiempoNoSeCrea() throws {
        var p = try propuestaBase()
        p.responsableId = nil
        p.titulo = "   "
        p.duracionMin = nil
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p),
            ["Elige a quién se le asigna.", "Indica cuánto tiempo toma.", "Escribe el título."]
        )
    }

    func testUnServicioPideClienteRegistradoYDiaDelServicio() throws {
        var p = try propuestaBase()
        p.clienteId = nil
        p.dia = nil
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p),
            ["Un servicio necesita un cliente registrado.", "Indica el día del servicio."]
        )
        p.clienteNuevo = "Toks"
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p).first,
            "«Toks» no está registrado: dalo de alta en Clientes o elige otro."
        )
    }

    func testUnaObraOUnProyectoPidenProyectoYLaObraTambienElDia() throws {
        var p = try propuestaBase()
        p = AsistenteIaRules.conTipo(p, .obra)
        p.dia = nil
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p),
            ["Elige el proyecto.", "Indica el día de la obra."]
        )
        p.proyectoId = 7001
        p.dia = "2026-12-07"
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), [])
        p = AsistenteIaRules.conTipo(p, .proyecto)
        p.proyectoId = nil
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), ["Elige el proyecto."])
    }

    func testUnaTareaPideQueTareaEs() throws {
        var p = try propuestaBase()
        p = AsistenteIaRules.conTipo(p, .tarea)
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), ["Elige qué tarea es."])
        p.subtipo = "Levantamiento"
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), [])
    }

    func testCambiarElTiempoEstimadoPorLaTablaPideUnMotivoConSustancia() throws {
        var p = try propuestaBase()
        p.duracionEstimada = true
        p.duracionOriginalMin = 90
        p.duracionMin = 120
        XCTAssertTrue(AsistenteIaRules.pideMotivoDeTiempo(p))
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), ["Indica por qué cambias el tiempo estimado."])
        p.motivoCambioTiempo = "ok"
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), ["Indica por qué cambias el tiempo estimado."])
        p.motivoCambioTiempo = "Son más cámaras de las que dijo"
        XCTAssertEqual(AsistenteIaRules.bloqueos(p), [])
        // Sin cambio, o con una duración que sí dijeron, no se pide nada.
        p.duracionMin = 90
        XCTAssertFalse(AsistenteIaRules.pideMotivoDeTiempo(p))
        p.duracionMin = 150
        p.duracionEstimada = false
        XCTAssertFalse(AsistenteIaRules.pideMotivoDeTiempo(p))
    }

    func testLosTiposQueEsaPersonaNoRecibeSeDicen() throws {
        let p = try propuestaBase()
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p, permitidos: [.tarea, .administrativa]),
            ["A esta persona no se le puede asignar servicio."]
        )
        // Sin responsable no hay a quién compararlo todavía: solo dice que falta.
        var sin = p
        sin.responsableId = nil
        XCTAssertEqual(AsistenteIaRules.bloqueos(sin, permitidos: [.tarea]), ["Elige a quién se le asigna."])
    }

    // MARK: Encargo

    func testElEncargoSigueLasReglasDeAsignar() {
        // Luis: un servicio es despacho; una tarea, ejecución directa.
        let luisServicio = AsistenteIaRules.reglaEncargo(tipo: .servicio, destinoEmail: CoreOrg.luisEmail, elegido: nil)
        XCTAssertEqual(luisServicio.valor, .despacho)
        XCTAssertTrue(luisServicio.fijo)
        XCTAssertFalse(luisServicio.ofrecer)
        let luisTarea = AsistenteIaRules.reglaEncargo(tipo: .tarea, destinoEmail: CoreOrg.luisEmail, elegido: .despacho)
        XCTAssertEqual(luisTarea.valor, .ejecucion)
        XCTAssertTrue(luisTarea.fijo)
        // David elige.
        let david = AsistenteIaRules.reglaEncargo(tipo: .servicio, destinoEmail: CoreOrg.davidEmail, elegido: .despacho)
        XCTAssertEqual(david.valor, .despacho)
        XCTAssertFalse(david.fijo)
        XCTAssertTrue(david.ofrecer)
        // Quien no reparte: no lleva encargo.
        let tecnico = AsistenteIaRules.reglaEncargo(tipo: .tarea, destinoEmail: CoreOrg.joanEmail, elegido: .ejecucion)
        XCTAssertNil(tecnico.valor)
        XCTAssertFalse(tecnico.ofrecer)
        // Todavía no se sabe quién es: se respeta lo que traía la propuesta.
        let sinCorreo = AsistenteIaRules.reglaEncargo(tipo: .tarea, destinoEmail: nil, elegido: .ejecucion)
        XCTAssertEqual(sinCorreo.valor, .ejecucion)
        XCTAssertFalse(sinCorreo.ofrecer)
    }

    func testQuienPuedeElegirElEncargoDebeElegirlo() throws {
        var p = try propuestaBase()
        p.encargo = nil
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p, destinoEmail: CoreOrg.davidEmail),
            ["Elige si la hace en persona o la reparte a su equipo."]
        )
        p.encargo = .despacho
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, destinoEmail: CoreOrg.davidEmail), [])
        // A quien no reparte no se le pregunta.
        p.encargo = nil
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, destinoEmail: CoreOrg.joanEmail), [])
    }

    // MARK: El cuerpo de POST /activities

    func testElCuerpoMapeaTipoYSubtipoComoAsignarActividad() throws {
        var p = try propuestaBase()
        var cuerpo = AsistenteIaRules.payloadFinal(p, destinoEmail: "diego.ramirez@aurora.example")
        XCTAssertEqual(cuerpo["coreKind"]?.stringValue, "servicio")
        XCTAssertEqual(cuerpo["activityType"]?.stringValue, "INTERNAL")
        XCTAssertEqual(cuerpo["ticketType"]?.stringValue, "PREVENTIVO")
        XCTAssertNil(cuerpo["ticketTypeCustom"])
        // Correctivo.
        p.subtipo = "CORRECTIVO"
        cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["ticketType"]?.stringValue, "CORRECTIVO")
        // Tarea: ticketType OTRO y el catálogo en ticketTypeCustom; conserva el proyecto (Adam, 21-12-2026).
        p = AsistenteIaRules.conTipo(p, .tarea)
        p.subtipo = "Levantamiento"
        p.proyectoId = 7001
        cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["coreKind"]?.stringValue, "tarea")
        XCTAssertEqual(cuerpo["ticketType"]?.stringValue, "OTRO")
        XCTAssertEqual(cuerpo["ticketTypeCustom"]?.stringValue, "Levantamiento")
        XCTAssertEqual(cuerpo["projectId"]?.intValue, 7001)
        // Obra: es CLIENT, instalación y lleva proyecto.
        p = AsistenteIaRules.conTipo(p, .obra)
        p.proyectoId = 7001
        cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["activityType"]?.stringValue, "CLIENT")
        XCTAssertEqual(cuerpo["ticketType"]?.stringValue, "INSTALACION")
        XCTAssertEqual(cuerpo["projectId"]?.intValue, 7001)
        XCTAssertNil(cuerpo["ticketTypeCustom"])
        // Comercial y administrativa: su etiqueta fija.
        cuerpo = AsistenteIaRules.payloadFinal(AsistenteIaRules.conTipo(p, .comercial))
        XCTAssertEqual(cuerpo["ticketTypeCustom"]?.stringValue, "COMERCIAL")
        cuerpo = AsistenteIaRules.payloadFinal(AsistenteIaRules.conTipo(p, .administrativa))
        XCTAssertEqual(cuerpo["ticketTypeCustom"]?.stringValue, "ADMINISTRATIVA")
        XCTAssertEqual(cuerpo["ticketType"]?.stringValue, "OTRO")
    }

    func testElTicketTypeDeUnProyectoSoloSeConservaSiLaIaLoPropusoProyecto() throws {
        var dto = AsistentePropuestaDto()
        dto.tipo = "proyecto"
        dto.payload = ["ticketType": .string("CORRECTIVO")]
        let proyecto = AsistenteIaRules.aPropuesta(dto, indice: 0)
        XCTAssertEqual(AsistenteIaRules.payloadFinal(proyecto)["ticketType"]?.stringValue, "CORRECTIVO")
        let base = try propuestaBase()
        let desdeServicio = AsistenteIaRules.conTipo(base, .proyecto)
        XCTAssertEqual(AsistenteIaRules.payloadFinal(desdeServicio)["ticketType"]?.stringValue, "PREVENTIVO")
    }

    func testLoQueLaPersonaCorrigioGanaSobreLoQueMandoLaIa() throws {
        var p = try propuestaBase()
        p.titulo = "  Revisión de cámaras del piso 2  "
        p.responsableId = 104
        p.clienteId = nil
        p.prioridad = "Alta"
        p.indicaciones = "   "
        p.duracionMin = 90
        p.complejidad = .compleja
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["titulo"]?.stringValue, "Revisión de cámaras del piso 2")
        XCTAssertEqual(cuerpo["responsableId"]?.intValue, 104)
        XCTAssertNil(cuerpo["clientId"])
        XCTAssertEqual(cuerpo["prioridad"]?.stringValue, "Alta")
        XCTAssertNil(cuerpo["indicaciones"])
        XCTAssertEqual(cuerpo["tiempoEstimadoMin"]?.intValue, 90)
        XCTAssertEqual(cuerpo["complejidad"]?.stringValue, "COMPLEJA")
        // La complejidad que SUGIRIÓ la IA queda guardada junto a la que eligió la persona.
        XCTAssertEqual(cuerpo["complejidadSugerida"]?.stringValue, "ESTANDAR")
        // Lo que la app no conoce viaja tal cual.
        XCTAssertEqual(cuerpo["workType"]?.stringValue, "ISSUE")
        XCTAssertEqual(cuerpo["evidencePhotoRequired"]?.intValue, 4)
        XCTAssertEqual(cuerpo["creadoPorId"]?.intValue, 1)
    }

    func testElTiempoTieneTopeDeDoceHorasYSinTiempoNoSeManda() throws {
        var p = try propuestaBase()
        p.duracionMin = 900
        XCTAssertEqual(AsistenteIaRules.payloadFinal(p)["tiempoEstimadoMin"]?.intValue, 720)
        p.duracionMin = nil
        XCTAssertNil(AsistenteIaRules.payloadFinal(p)["tiempoEstimadoMin"])
    }

    func testElMotivoDelCambioDeTiempoSoloViajaSiAplica() throws {
        var p = try propuestaBase()
        p.duracionEstimada = true
        p.duracionOriginalMin = 90
        p.duracionMin = 120
        p.motivoCambioTiempo = "  Son más cámaras de las que dijo  "
        XCTAssertEqual(
            AsistenteIaRules.payloadFinal(p)["estandarCambiadoMotivo"]?.stringValue,
            "Son más cámaras de las que dijo"
        )
        p.duracionMin = 90
        XCTAssertNil(AsistenteIaRules.payloadFinal(p)["estandarCambiadoMotivo"])
    }

    func testLasFechasSeCalculanEnHoraDeMexico() throws {
        var p = try propuestaBase()
        p.dia = "2026-12-05"
        p.hora = "10:00"
        var cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["fechaInicio"]?.stringValue, "2026-12-05T16:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaEntregaEsperada"]?.stringValue, "2026-12-05T16:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaMaxima"]?.stringValue, "2026-12-05T16:00:00.000Z")
        // Sin hora: la entrada de quien ejecuta (08:00 la cuadrilla = 14:00 UTC).
        p.dia = "2026-12-07"
        p.hora = nil
        cuerpo = AsistenteIaRules.payloadFinal(p, entradaDelResponsable: "08:00")
        XCTAssertEqual(cuerpo["fechaInicio"]?.stringValue, "2026-12-07T14:00:00.000Z")
        // Sin hora y sin saber la entrada: la de la oficina (10:00 = 16:00 UTC).
        cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["fechaInicio"]?.stringValue, "2026-12-07T16:00:00.000Z")
    }

    func testElAMasTardarSoloValeDespuesDeLaHoraDeInicio() throws {
        var p = try propuestaBase()
        p.dia = "2026-12-05"
        p.hora = "10:00"
        p.compromiso = "17:00"
        var cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["fechaInicio"]?.stringValue, "2026-12-05T16:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaEntregaEsperada"]?.stringValue, "2026-12-05T23:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaMaxima"]?.stringValue, "2026-12-05T23:00:00.000Z")
        p.compromiso = "09:00"
        cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["fechaMaxima"]?.stringValue, "2026-12-05T16:00:00.000Z")
    }

    func testElPeriodoDeVariosDiasSeLimpiaAlFijarUnSoloDia() throws {
        var p = try propuestaBase()
        p.payload["periodoInicio"] = .string("2026-12-05T16:00:00.000Z")
        p.payload["periodoFin"] = .string("2026-12-09T16:00:00.000Z")
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertNil(cuerpo["periodoInicio"])
        XCTAssertNil(cuerpo["periodoFin"])
    }

    func testElEncargoDelCuerpoSigueLaReglaDeQuienRecibe() throws {
        let p = try propuestaBase()
        // Quien no reparte: se quita lo que mandó la IA.
        XCTAssertNil(AsistenteIaRules.payloadFinal(p, destinoEmail: CoreOrg.joanEmail)["assignmentCharge"])
        // Luis con un servicio: despacho, aunque la IA dijera ejecución.
        XCTAssertEqual(
            AsistenteIaRules.payloadFinal(p, destinoEmail: CoreOrg.luisEmail)["assignmentCharge"]?.stringValue,
            "despacho"
        )
        // Todavía no se sabe quién es: se respeta lo que mandó la IA.
        XCTAssertEqual(AsistenteIaRules.payloadFinal(p)["assignmentCharge"]?.stringValue, "ejecucion")
    }

    // MARK: El equipo al crear

    func testElResponsableQuedaDeLeadConSuTiempoYLosAyudantesDeTecnico() throws {
        var p = try propuestaBase()
        p.duracionMin = 90
        let cuerpo = AsistenteIaRules.payloadFinal(p, destinoEmail: "diego.ramirez@aurora.example")
        let pasos = AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: "diego.ramirez@aurora.example")
        XCTAssertEqual(pasos, [
            AsistentePasoEquipo(userId: 102, rol: "LEAD", horasPlan: 1.5, indicaciones: nil),
            AsistentePasoEquipo(userId: 104, rol: "TECNICO", horasPlan: 1.5, indicaciones: nil),
        ])
    }

    func testLasHorasDelPlanSeRedondeanADosDecimalesYUnAyudanteNoSeRepite() throws {
        var p = try propuestaBase()
        p.duracionMin = 100
        p.ayudantes = [
            AsistenteReferencia(id: 102, nombre: "Diego Ramírez Soto"),
            AsistenteReferencia(id: 104, nombre: "Javier Morales Ortega"),
            AsistenteReferencia(id: 104, nombre: "Javier Morales Ortega"),
        ]
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        let pasos = AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: nil)
        XCTAssertEqual(pasos.map { $0.userId }, [102, 104])
        XCTAssertEqual(pasos.map { $0.horasPlan }, [1.67, 1.67])
    }

    func testElDespachoDeUnServicioAUnCoordinadorLlevaElCupo() throws {
        var p = try propuestaBase()
        p.responsableId = 5
        p.cupo = 3
        let cuerpo = AsistenteIaRules.payloadFinal(p, destinoEmail: CoreOrg.luisEmail)
        let pasos = AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: CoreOrg.luisEmail)
        XCTAssertEqual(pasos.first?.userId, 5)
        XCTAssertEqual(pasos.first?.indicaciones, "Cupo: 3 personas.")
        p.cupo = nil
        XCTAssertEqual(
            AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: CoreOrg.luisEmail).first?.indicaciones,
            "Cupo: 1 persona."
        )
        // A quien no es de despacho no se le pone nota.
        XCTAssertNil(AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: CoreOrg.joanEmail).first?.indicaciones)
    }

    func testSinResponsableOSinTiempoNoHayEquipoQueSumar() throws {
        let p = try propuestaBase()
        XCTAssertEqual(AsistenteIaRules.pasosEquipo(p, payload: [:], destinoEmail: nil), [])
        XCTAssertEqual(AsistenteIaRules.pasosEquipo(p, payload: ["responsableId": .int(102)], destinoEmail: nil), [])
        XCTAssertEqual(AsistenteIaRules.pasosEquipo(p, payload: ["tiempoEstimadoMin": .int(60)], destinoEmail: nil), [])
    }

    // MARK: Lo que la IA deja en la OT: herramientas, puntos de foto, hora «a más tardar»

    func testLaIaArmaElEquipoGuardaHerramientasYRespetaElCompromiso() throws {
        let p = try propuestaConEquipo()
        // Herramientas con cantidad: sin renglones vacíos ni cantidad en cero.
        XCTAssertEqual(p.herramientasRef, [AsistenteHerramienta(descripcion: "Escalera", cantidad: 2)])
        // Puntos de foto: momentos en el orden del trabajo y sin repetir, un nombre repetido (sin acentos) una sola vez,
        // y sin los que no traen nombre ni momentos válidos.
        XCTAssertEqual(p.camposEvidencia, [
            AsistenteCampoEvidencia(nombre: "Cámara 1", momentos: ["ANTES", "DESPUES"], notas: "Foto del ángulo completo"),
            AsistenteCampoEvidencia(nombre: "NVR", momentos: ["DESPUES"], notas: nil),
        ])
        XCTAssertEqual(p.cupo, 3)
        XCTAssertEqual(p.compromiso, "14:00")

        // Equipo: el responsable de LEAD con su tiempo y cada ayudante de TECNICO (el responsable no se repite).
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        let pasos = AsistenteIaRules.pasosEquipo(p, payload: cuerpo, destinoEmail: nil)
        XCTAssertEqual(pasos, [
            AsistentePasoEquipo(userId: 7, rol: "LEAD", horasPlan: 1.5, indicaciones: nil),
            AsistentePasoEquipo(userId: 9, rol: "TECNICO", horasPlan: 1.5, indicaciones: nil),
        ])
        // El kit de herramientas vale para el responsable y su equipo, sin repetir.
        XCTAssertEqual(AsistenteIaRules.usuariosDelKit(p, payload: cuerpo), [7, 9])

        // La entrega es la hora compromiso (14:00 de México = 20:00 UTC), no el inicio (09:00 = 15:00 UTC).
        XCTAssertEqual(cuerpo["fechaInicio"]?.stringValue, "2026-12-21T15:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaEntregaEsperada"]?.stringValue, "2026-12-21T20:00:00.000Z")
        XCTAssertEqual(cuerpo["fechaMaxima"]?.stringValue, "2026-12-21T20:00:00.000Z")
    }

    func testConVariosDiasNoHayHoraCompromiso() throws {
        let p = try propuestaConEquipo([#""hasta": null"#: #""hasta": "2026-12-23""#])
        XCTAssertNil(p.compromiso)
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(cuerpo["fechaEntregaEsperada"]?.stringValue, cuerpo["fechaInicio"]?.stringValue)
        // Un solo día (hasta = el mismo día) sí la conserva.
        XCTAssertEqual(try propuestaConEquipo([#""hasta": null"#: #""hasta": "2026-12-21""#]).compromiso, "14:00")
    }

    func testElKitSeArmaConElResponsableQueQuedoEnLaTarjeta() throws {
        var p = try propuestaConEquipo()
        p.responsableId = 12
        p.ayudantes = [AsistenteReferencia(id: 9, nombre: "Ana Ruiz")]
        let cuerpo = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(AsistenteIaRules.usuariosDelKit(p, payload: cuerpo), [12, 9])
        // Sin responsable en el cuerpo se usa el de la tarjeta; sin nadie queda vacío.
        XCTAssertEqual(AsistenteIaRules.usuariosDelKit(p, payload: [:]), [12, 9])
        p.responsableId = nil
        p.ayudantes = []
        XCTAssertEqual(AsistenteIaRules.usuariosDelKit(p, payload: [:]), [])
    }

    func testLosPuntosDeFotoRespetanLosLimitesDeLaApi() {
        var dtos: [AsistenteCampoEvidenciaDto] = []
        for n in 1...45 {
            dtos.append(AsistenteCampoEvidenciaDto(nombre: "Cámara \(n)", momentos: ["ANTES"], notas: nil))
        }
        dtos[0] = AsistenteCampoEvidenciaDto(
            nombre: String(repeating: "x", count: 130),
            momentos: ["EN_PROGRESO"],
            notas: String(repeating: "n", count: 600)
        )
        let campos = AsistenteIaRules.camposDeEvidencia(dtos)
        XCTAssertEqual(campos.count, 40)
        XCTAssertEqual(campos[0].nombre.count, 120)
        XCTAssertEqual(campos[0].notas?.count, 500)
        XCTAssertEqual(AsistenteIaRules.camposDeEvidencia(nil), [])
        XCTAssertEqual(AsistenteIaRules.herramientasPedidas(nil), [])
        // Una herramienta sin cantidad cuenta una.
        XCTAssertEqual(
            AsistenteIaRules.herramientasPedidas([AsistenteHerramientaDto(descripcion: " Taladro ", cantidad: nil)]),
            [AsistenteHerramienta(descripcion: "Taladro", cantidad: 1)]
        )
    }

    func testLoQueNoSeGuardoDespuesDeCrearSeDiceConSuMotivo() {
        XCTAssertNil(AsistenteIaRules.avisoPosterior(sinPuntos: false, sinHerramientas: false, equipo: nil))
        XCTAssertEqual(
            AsistenteIaRules.avisoPosterior(sinPuntos: true, sinHerramientas: false, equipo: nil),
            "La actividad se creó, pero no se guardaron los puntos de foto. Agrégalos desde la actividad."
        )
        XCTAssertEqual(
            AsistenteIaRules.avisoPosterior(sinPuntos: false, sinHerramientas: true, equipo: nil),
            "La actividad se creó, pero no se guardaron las herramientas. Agrégalas desde la actividad."
        )
        XCTAssertEqual(
            AsistenteIaRules.avisoPosterior(sinPuntos: true, sinHerramientas: true, equipo: nil),
            "La actividad se creó, pero no se guardaron los puntos de foto ni las herramientas. Agrégalos desde la actividad."
        )
        XCTAssertEqual(
            AsistenteIaRules.avisoPosterior(sinPuntos: false, sinHerramientas: false, equipo: "Sin conexión."),
            "La actividad se creó, pero no se guardó el equipo: Sin conexión. Ponlo desde la actividad."
        )
        XCTAssertEqual(
            AsistenteIaRules.avisoPosterior(sinPuntos: false, sinHerramientas: true, equipo: "Sin conexión"),
            "La actividad se creó, pero no se guardaron las herramientas. Agrégalas desde la actividad. "
                + "Tampoco se guardó el equipo: Sin conexión. Ponlo desde la actividad."
        )
    }

    // MARK: Fechas, horas y duraciones

    func testElDiaSeDiceComoTodaLaApp() {
        // 4 de diciembre de 2026 = viernes.
        let hoy = "2026-12-04"
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-12-04", hora: "09:00", hoy: hoy), "Hoy, 09:00")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-12-05", hora: "10:00", hoy: hoy), "Mañana, 10:00")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-12-07", hora: "16:30", hoy: hoy), "lun 7 dic, 16:30")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-12-11", hora: nil, hoy: hoy), "vie 11 dic")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-09-18", hora: "08:00", hoy: hoy), "vie 18 sep, 08:00")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-12-25", hora: " ", hoy: hoy), "vie 25 dic")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: nil, hora: "10:00", hoy: hoy), "Sin día")
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2026-02-31", hora: "10:00", hoy: hoy), "Sin día")
        // «Mañana» cruza el fin de año.
        XCTAssertEqual(AsistenteIaRules.textoCuando(dia: "2027-01-01", hora: "10:00", hoy: "2026-12-31"), "Mañana, 10:00")
    }

    func testElDiaSiguienteRespetaMesesYAniosBisiestos() {
        XCTAssertEqual(AsistenteIaRules.diaSiguiente("2026-12-04"), "2026-12-05")
        XCTAssertEqual(AsistenteIaRules.diaSiguiente("2026-12-31"), "2027-01-01")
        XCTAssertEqual(AsistenteIaRules.diaSiguiente("2026-02-28"), "2026-03-01")
        XCTAssertEqual(AsistenteIaRules.diaSiguiente("2028-02-28"), "2028-02-29")
        XCTAssertNil(AsistenteIaRules.diaSiguiente("2026-02-30"))
        XCTAssertNil(AsistenteIaRules.fechaDeDia("2026-02-29"))
        XCTAssertNotNil(AsistenteIaRules.fechaDeDia("2028-02-29"))
        XCTAssertNil(AsistenteIaRules.fechaDeDia("5 dic"))
    }

    func testLaHoraEfectivaEsLaElegidaOLaEntradaDeQuienEjecuta() throws {
        var p = try propuestaBase()
        p.hora = "09:30"
        XCTAssertEqual(AsistenteIaRules.horaEfectiva(p, entrada: "08:00"), "09:30")
        p.hora = nil
        XCTAssertEqual(AsistenteIaRules.horaEfectiva(p, entrada: "08:00"), "08:00")
        XCTAssertEqual(AsistenteIaRules.horaEfectiva(p, entrada: nil), "10:00")
        p.dia = nil
        XCTAssertNil(AsistenteIaRules.horaEfectiva(p, entrada: "08:00"))
    }

    func testElInstanteIsoSeValidaAntesDeEnviarse() {
        XCTAssertEqual(AsistenteIaRules.aIso(dia: "2026-12-04", hora: "09:30"), "2026-12-04T15:30:00.000Z")
        XCTAssertEqual(AsistenteIaRules.aIso(dia: "2026-12-04", hora: nil), "2026-12-04T16:00:00.000Z")
        XCTAssertNil(AsistenteIaRules.aIso(dia: "2026-12-04", hora: "25:00"))
        XCTAssertNil(AsistenteIaRules.aIso(dia: "2026-13-01", hora: "10:00"))
        XCTAssertNil(AsistenteIaRules.aIso(dia: "mañana", hora: "10:00"))
    }

    func testLaDuracionSeDiceSinSegundosNiCeros() {
        XCTAssertEqual(AsistenteIaRules.textoDuracion(nil), "Sin tiempo")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(0), "Sin tiempo")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(30), "30 min")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(60), "1 h")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(90), "1 h 30 min")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(120), "2 h")
        XCTAssertEqual(AsistenteIaRules.textoDuracion(135), "2 h 15 min")
        XCTAssertEqual(AsistenteIaRules.duracionesMin.last, AsistenteIaRules.topeMin)
    }

    // MARK: Voz

    func testElMicrofonoDistingueMantenerBloquearYCancelar() {
        XCTAssertEqual(AsistenteIaRules.gesto(dx: 0, dy: 0), .mantener)
        XCTAssertEqual(AsistenteIaRules.gesto(dx: 0, dy: -80), .bloquear)
        XCTAssertEqual(AsistenteIaRules.gesto(dx: -80, dy: 0), .cancelar)
        // En diagonal gana lo que más se movió.
        XCTAssertEqual(AsistenteIaRules.gesto(dx: -100, dy: -80), .cancelar)
        XCTAssertEqual(AsistenteIaRules.gesto(dx: -80, dy: -100), .bloquear)
        // Justo en el umbral todavía no cuenta; hacia abajo o a la derecha, nunca.
        XCTAssertEqual(AsistenteIaRules.gesto(dx: -72, dy: 0), .mantener)
        XCTAssertEqual(AsistenteIaRules.gesto(dx: 0, dy: -72), .mantener)
        XCTAssertEqual(AsistenteIaRules.gesto(dx: 50, dy: 90), .mantener)
    }

    func testLaOndaSigueLaVozYElSilencioNoDesapareceDelTodo() {
        XCTAssertEqual(AsistenteIaRules.nivelDeOnda(decibeles: -160), 0.06, accuracy: 0.0001)
        XCTAssertEqual(AsistenteIaRules.nivelDeOnda(decibeles: -50), 0.06, accuracy: 0.0001)
        XCTAssertEqual(AsistenteIaRules.nivelDeOnda(decibeles: -25), 0.53, accuracy: 0.0001)
        XCTAssertEqual(AsistenteIaRules.nivelDeOnda(decibeles: 0), 1, accuracy: 0.0001)
        XCTAssertEqual(AsistenteIaRules.nivelDeOnda(decibeles: 12), 1, accuracy: 0.0001)
        let muestra = AsistenteIaRules.ondaDeMuestra(barras: AsistenteIaRules.barrasOnda)
        XCTAssertEqual(muestra.count, 28)
        XCTAssertTrue(muestra.allSatisfy { $0 >= 0.06 && $0 <= 1 })
    }

    func testElTemporizadorYElTopeDeLaGrabacion() {
        XCTAssertEqual(AsistenteIaRules.temporizador(ms: 0), "0:00")
        XCTAssertEqual(AsistenteIaRules.temporizador(ms: 7_000), "0:07")
        XCTAssertEqual(AsistenteIaRules.temporizador(ms: 92_000), "1:32")
        XCTAssertEqual(AsistenteIaRules.temporizador(ms: AsistenteIaRules.maxGrabacionMs), "2:00")
        XCTAssertEqual(AsistenteIaRules.temporizador(ms: -5), "0:00")
        XCTAssertFalse(AsistenteIaRules.grabacionUtil(ms: 699))
        XCTAssertTrue(AsistenteIaRules.grabacionUtil(ms: 700))
    }

    func testElAudioSoloSeGuardaSiMandarloOtraVezPuedeServir() {
        for codigo in [500, 502, 503, 504, 408, 429] { XCTAssertTrue(AsistenteIaRules.sirveOtroIntento(codigo), "\(codigo)") }
        for codigo in [400, 401, 403, 413, 415] { XCTAssertFalse(AsistenteIaRules.sirveOtroIntento(codigo), "\(codigo)") }
    }

    func testElTextoSeCompactaYElDictadoSeSumaAlEscrito() {
        XCTAssertEqual(AsistenteIaRules.textoParaInterpretar("  Pon   a\nDiego  "), "Pon a Diego")
        XCTAssertNil(AsistenteIaRules.textoParaInterpretar("ab"))
        XCTAssertNil(AsistenteIaRules.textoParaInterpretar("   "))
        XCTAssertNil(AsistenteIaRules.textoParaInterpretar(""))
        XCTAssertEqual(AsistenteIaRules.unirDictado(actual: "", dictado: " hola "), "hola")
        XCTAssertEqual(
            AsistenteIaRules.unirDictado(actual: "Pon a Diego", dictado: "mañana a las 9"),
            "Pon a Diego mañana a las 9"
        )
        XCTAssertEqual(AsistenteIaRules.unirDictado(actual: " x ", dictado: "  "), "x")
        // Al contestar, cada cosa en su renglón y lo dictado al final.
        XCTAssertEqual(AsistenteIaRules.unirRespuesta(actual: "Es Textiles Loza ", dictado: " mañana a las 9"), "Es Textiles Loza\nmañana a las 9")
        XCTAssertEqual(AsistenteIaRules.unirRespuesta(actual: "", dictado: "mañana"), "mañana")
        XCTAssertEqual(AsistenteIaRules.unirRespuesta(actual: "Es Textiles Loza", dictado: " "), "Es Textiles Loza")
    }

    func testLaBusquedaIgnoraAcentosYMayusculas() {
        XCTAssertEqual(AsistenteIaRules.normalizar("  Ramírez SOTO "), "ramirez soto")
        XCTAssertTrue(AsistenteIaRules.normalizar("Clínica Santa Elena").contains(AsistenteIaRules.normalizar("clinica")))
    }

    // MARK: Quién puede usarlo y qué se dice por estado

    func testElBotonSoloSePintaCuandoLaApiDiceQueSi() {
        XCTAssertEqual(AsistenteIaRules.acceso(nil), .desconocido)
        XCTAssertFalse(AsistenteIaRules.acceso(nil).muestraBoton)
        XCTAssertEqual(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: true, modelo: "claude-haiku-5-5")), .disponible)
        XCTAssertTrue(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: true)).muestraBoton)
        // 403 o `{ disponible: false }` sin más: esta cuenta no puede usarlo.
        XCTAssertEqual(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: false)), .sinAcceso)
        XCTAssertFalse(AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: false)).muestraBoton)
        // Puede usarlo pero la IA no está: la API trae la frase.
        let sinIa = AsistenteEstadoDto(
            disponible: false,
            modelo: "claude-haiku-5-5",
            motivo: "ia_no_disponible",
            mensaje: "«Asignar con IA» no está disponible por ahora."
        )
        XCTAssertEqual(AsistenteIaRules.acceso(sinIa), .sinIa(mensaje: "«Asignar con IA» no está disponible por ahora."))
        XCTAssertFalse(AsistenteIaRules.acceso(sinIa).muestraBoton)
        XCTAssertEqual(
            AsistenteIaRules.acceso(AsistenteEstadoDto(disponible: false, motivo: "ia_no_disponible")),
            .sinIa(mensaje: nil)
        )
    }

    func testLaFraseDeLaApiSeEnseniaTalCualSalvoQueHableDelServidor() {
        XCTAssertEqual(
            AsistenteIaRules.mensajeSinIa(delServidor: "«Asignar con IA» no está disponible para tu cuenta."),
            "«Asignar con IA» no está disponible para tu cuenta."
        )
        XCTAssertEqual(AsistenteIaRules.mensajeSinIa(delServidor: nil), AsistenteIaRules.mensajeSinIaPorOmision)
        XCTAssertEqual(AsistenteIaRules.mensajeSinIa(delServidor: "  "), AsistenteIaRules.mensajeSinIaPorOmision)
        XCTAssertEqual(
            AsistenteIaRules.mensajeSinIa(delServidor: "La IA no está configurada: falta ANTHROPIC_API_KEY en el entorno del servidor."),
            AsistenteIaRules.mensajeSinIaPorOmision
        )
        XCTAssertEqual(
            AsistenteIaRules.tituloSinIa(mensaje: AsistenteIaRules.mensajeSinIaPorOmision),
            "Sin IA por ahora"
        )
        XCTAssertEqual(
            AsistenteIaRules.tituloSinIa(mensaje: "Se alcanzó el tope diario de consultas."),
            "La IA no está disponible"
        )
    }

    func testCadaFallaTieneSuFraseEnEspanol() {
        XCTAssertEqual(
            AsistenteIaRules.mensaje(.sinConexion),
            "Sin conexión. Tu texto se conserva: reintenta cuando tengas señal."
        )
        XCTAssertEqual(AsistenteIaRules.mensaje(.tardo), "La IA tardó demasiado en contestar. Inténtalo de nuevo.")
        XCTAssertEqual(
            AsistenteIaRules.mensaje(.sinMicrofono),
            "Sin permiso del micrófono. Puedes escribir el encargo o dar el permiso en Ajustes."
        )
        XCTAssertEqual(AsistenteIaRules.mensaje(.grabacion), "No se pudo grabar. Escribe el encargo o inténtalo otra vez.")
        XCTAssertEqual(AsistenteIaRules.mensaje(.otra), "No se pudo interpretar. Inténtalo de nuevo.")
        XCTAssertEqual(AsistenteIaRules.mensaje(.otra, delServidor: " Escribe qué necesitas. "), "Escribe qué necesitas.")
        XCTAssertEqual(AsistenteIaRules.mensaje(.sinIa), AsistenteIaRules.mensajeSinIaPorOmision)
    }

    func testUnErrorDeLaApiSeClasificaSegunElEstado() {
        // 403: esta cuenta no puede usarlo; su frase va tal cual.
        let prohibido = AsistenteIaRules.clasificar(
            ApiError.http(403, #"{"statusCode":403,"message":"«Asignar con IA» no está disponible para tu cuenta."}"#)
        )
        XCTAssertEqual(prohibido.falla, .sinIa)
        XCTAssertEqual(prohibido.mensaje, "«Asignar con IA» no está disponible para tu cuenta.")
        // 503 con el código de IA caída: «IA no disponible».
        let caida = AsistenteIaRules.clasificar(
            ApiError.http(503, #"{"statusCode":503,"message":"La IA no respondió.","code":"IA_NO_DISPONIBLE"}"#)
        )
        XCTAssertEqual(caida.falla, .sinIa)
        XCTAssertEqual(caida.mensaje, "La IA no respondió.")
        // El mensaje de despliegue no es para quien asigna.
        let sinConfigurar = AsistenteIaRules.clasificar(
            ApiError.http(503, #"{"message":"La IA no está configurada: falta ANTHROPIC_API_KEY en el entorno del servidor."}"#)
        )
        XCTAssertEqual(sinConfigurar.falla, .sinIa)
        XCTAssertEqual(sinConfigurar.mensaje, AsistenteIaRules.mensajeSinIaPorOmision)
        // 400: texto demasiado largo.
        let largo = AsistenteIaRules.clasificar(
            ApiError.http(400, #"{"message":"La instrucción no puede pasar de 2000 caracteres."}"#)
        )
        XCTAssertEqual(largo.falla, .otra)
        XCTAssertEqual(largo.mensaje, "La instrucción no puede pasar de 2000 caracteres.")
        // 7301: sesión vencida.
        let vencida = AsistenteIaRules.clasificar(ApiError.http(401, nil))
        XCTAssertEqual(vencida.falla, .otra)
        XCTAssertEqual(vencida.mensaje, "Sesión expirada, inicia sesión de nuevo.")
        // La respuesta no se entendió.
        let ilegible = AsistenteIaRules.clasificar(ApiError.decoding(URLError(.cannotParseResponse)))
        XCTAssertEqual(ilegible.falla, .otra)
        XCTAssertEqual(ilegible.mensaje, "La respuesta del servidor no se entendió. Inténtalo de nuevo.")
    }

    func testUnFalloDeRedEsSinConexionOTardoSegunElMotivo() {
        let sinRed = AsistenteIaRules.clasificar(ApiError.transport(URLError(.notConnectedToInternet)))
        XCTAssertEqual(sinRed.falla, .sinConexion)
        XCTAssertEqual(sinRed.mensaje, AsistenteIaRules.mensaje(.sinConexion))
        let tardo = AsistenteIaRules.clasificar(ApiError.transport(URLError(.timedOut)))
        XCTAssertEqual(tardo.falla, .tardo)
        XCTAssertEqual(tardo.mensaje, AsistenteIaRules.mensaje(.tardo))
        // Un error de red que llega sin envolver.
        XCTAssertEqual(AsistenteIaRules.clasificar(URLError(.timedOut)).falla, .tardo)
        XCTAssertEqual(AsistenteIaRules.clasificar(URLError(.networkConnectionLost)).falla, .sinConexion)
        // La revisión de red de antes de mandar.
        let local = AsistenteIaRules.clasificar(AsistenteIaError.sinConexion)
        XCTAssertEqual(local.falla, .sinConexion)
        XCTAssertEqual(local.mensaje, AsistenteIaRules.mensaje(.sinConexion))
    }

    func testElDictadoQueFallaNoEsIaNoDisponibleYSeSigueEscribiendo() {
        let sinTranscriptor = AsistenteIaRules.clasificar(
            ApiError.http(503, #"{"message":"El transcriptor no respondió: intenta de nuevo."}"#),
            transcribiendo: true
        )
        XCTAssertEqual(sinTranscriptor.falla, .otra)
        XCTAssertEqual(sinTranscriptor.mensaje, "El transcriptor no respondió: intenta de nuevo.")
        let sinConfigurar = AsistenteIaRules.clasificar(
            ApiError.http(503, #"{"message":"El transcriptor no está configurado: falta TRANSCRIPTOR_URL en el servidor."}"#),
            transcribiendo: true
        )
        XCTAssertEqual(sinConfigurar.falla, .otra)
        XCTAssertEqual(sinConfigurar.mensaje, "El dictado no está disponible ahora: escribe el encargo.")
        let audioMalo = AsistenteIaRules.clasificar(
            ApiError.http(400, #"{"message":"Ese archivo no es de audio."}"#),
            transcribiendo: true
        )
        XCTAssertEqual(audioMalo.falla, .otra)
        XCTAssertEqual(audioMalo.mensaje, "Ese archivo no es de audio.")
    }

    // MARK: Estado de la creación

    func testUnaPropuestaYaCreadaOEnColaNoSeEditaNiSeRepite() throws {
        var p = try propuestaBase()
        XCTAssertFalse(p.yaCreada)
        XCTAssertFalse(p.creandose)
        p.creacion = .creando
        XCTAssertTrue(p.creandose)
        XCTAssertFalse(p.yaCreada)
        p.creacion = .creada(9001)
        XCTAssertTrue(p.yaCreada)
        p.creacion = .enCola
        XCTAssertTrue(p.yaCreada)
        p.creacion = .fallo("Sin permisos para esta acción.")
        XCTAssertFalse(p.yaCreada)
    }

    // MARK: Actividades ambiguas (Adam, 18-12-2026)

    func testUnaActividadAmbiguaNoSeCreaHastaAclararla() {
        var dto = AsistentePropuestaDto()
        dto.tipo = "tarea"
        dto.titulo = "Tomar curso"
        dto.duda = "¿De qué es el curso y para qué?"
        let p = AsistenteIaRules.aPropuesta(dto, indice: 0)
        XCTAssertEqual(AsistenteIaRules.dudaPendiente(p), "¿De qué es el curso y para qué?")
        XCTAssertTrue(AsistenteIaRules.bloqueos(p, paraMi: true).first?.hasPrefix("Antes de crearla") == true)
        var corto = p
        corto.titulo = "Curso"
        XCTAssertNotNil(AsistenteIaRules.dudaPendiente(corto))
        var claro = p
        claro.titulo = "Tomar curso de Hik-Connect para soporte"
        XCTAssertNil(AsistenteIaRules.dudaPendiente(claro))
        // Sin duda (API anterior o actividad clara) no cambia nada.
        XCTAssertNil(AsistenteIaRules.dudaPendiente(AsistenteIaRules.aPropuesta(AsistentePropuestaDto(), indice: 1)))
    }

    func testLaRespuestaALaDudaSeVuelveAInterpretarConElEncargo() {
        var p = AsistentePropuesta(indice: 0)
        p.titulo = "Tomar curso"
        p.responsableNombre = "Diana"
        p.clienteNombre = "IPADE"
        p.duda = "¿De qué es el curso?"
        XCTAssertEqual(AsistenteIaRules.textoAclarado(p, respuesta: " de Hik-Connect para soporte "),
                       "Que Diana: Tomar curso de IPADE — de Hik-Connect para soporte")
        var propio = p
        propio.titulo = "Curso IPADE"
        XCTAssertEqual(AsistenteIaRules.textoAclarado(propio, respuesta: "de cámaras", paraMi: true), "Curso IPADE — de cámaras")
        var pensando = p
        pensando.aclarando = true
        XCTAssertTrue(AsistenteIaRules.bloqueos(pensando, paraMi: true).contains("Entendiendo tu respuesta…"))
    }

    func testDiceEnCualDeLasCuatroAreasQueda() {
        var dto = AsistentePropuestaDto()
        dto.tipo = "tarea"
        dto.titulo = "Levantamiento en Catastro de Cholula"
        dto.clienteComercial = AsistenteReferenciaDto(id: 40, nombre: "Catastro Municipal")
        dto.avisos = ["Falta claridad: ¿de qué?", "Revisa la fecha."]
        let p = AsistenteIaRules.aPropuesta(dto, indice: 0)
        XCTAssertEqual(AsistenteIaRules.quedaEn(p), "Comercial · «Catastro Municipal»")
        XCTAssertEqual(AsistenteIaRules.ligaComercial(p), 40)
        XCTAssertEqual(AsistenteIaRules.avisosVisibles(p), ["Revisa la fecha."])
        var servicio = p
        servicio.clienteId = 9
        servicio.clienteNombre = "IPADE"
        XCTAssertEqual(AsistenteIaRules.quedaEn(servicio), "Servicios · «IPADE»")
        XCTAssertNil(AsistenteIaRules.ligaComercial(servicio))
        var proyecto = servicio
        proyecto.proyectoId = 3
        proyecto.proyectoNombre = "CCTV IPADE"
        XCTAssertEqual(AsistenteIaRules.quedaEn(proyecto), "Proyectos · «CCTV IPADE»")
        var interna = p
        interna.clienteComercial = nil
        XCTAssertEqual(AsistenteIaRules.quedaEn(interna), "Operativo")
        interna.clienteNuevo = "Hotel Miranda"
        XCTAssertEqual(AsistenteIaRules.quedaEn(interna), "Servicios · «Hotel Miranda» (se da de alta al confirmar)")
        XCTAssertEqual(AsistenteIaRules.quedaEn(interna, porAutorizar: true), "Servicios · «Hotel Miranda» (por autorizar)")
    }

    // MARK: Chat, preguntas y tarjetas que se reemplazan (Adam, 21-12-2026)

    /// Dos personas con la misma instalación, una pregunta que impide crear y otra que no (API del 21-12-2026).
    private static let jsonDosPersonas = #"""
    {
      "propuestas": [
        {
          "tipo": "proyecto", "tipoEtiqueta": "Proyecto", "tipoClave": "proyectos.instalacion",
          "tipoNombre": "Proyectos · Instalación", "sistema": "Cámaras (CCTV)",
          "titulo": "Instalación de cámaras · Instituto Alameda",
          "responsable": { "id": 21, "nombre": "Héctor Zamudio" },
          "cliente": { "id": 50, "nombre": "Instituto Alameda" },
          "sucursal": { "id": 81, "nombre": "Campus Norte" },
          "traslado": { "lugar": "Campus Norte", "direccion": "Av. Las Torres 100", "lat": 19.1, "lng": -98.2, "minutos": 35 },
          "agenda": { "dia": "2026-12-22", "hora": "10:00", "hasta": null, "horaDicha": true, "diaDicho": true, "compromiso": null },
          "duracionMin": 420, "duracionOrigen": "estimada", "prioridad": "Media", "encargo": "ejecucion",
          "indicaciones": "Instalar 24 cámaras.",
          "preguntas": [ { "clave": "proyecto", "texto": "¿De qué proyecto es?", "opciones": ["CCTV Norte", "CCTV Sur"], "obligatoria": true } ],
          "payload": {
            "coreKind": "proyecto", "activityType": "CLIENT", "ticketType": "INSTALACION", "responsableId": 21, "clientId": 50,
            "tiempoEstimadoMin": 420, "tipoClave": "proyectos.instalacion", "sistema": "Cámaras (CCTV)",
            "branchName": "Campus Norte", "branchAddress": "Av. Las Torres 100", "trasladoMin": 35, "trasladoModo": "AUTO",
            "destino": { "direccion": "Av. Las Torres 100", "lat": 19.1, "lng": -98.2 }
          }
        },
        {
          "tipo": "proyecto", "tipoClave": "proyectos.instalacion", "tipoNombre": "Proyectos · Instalación",
          "titulo": "Instalación de cámaras · Instituto Alameda",
          "responsable": { "id": 22, "nombre": "Bruno Alcázar" },
          "cliente": { "id": 50, "nombre": "Instituto Alameda" },
          "agenda": { "dia": "2026-12-22", "hora": "10:00", "horaDicha": true },
          "duracionMin": 420, "prioridad": "Media",
          "payload": { "coreKind": "proyecto", "responsableId": 22, "clientId": 50, "tiempoEstimadoMin": 420 }
        }
      ],
      "aclaracion": null,
      "preguntas": [
        { "clave": "proyecto", "texto": "¿De qué proyecto es?", "opciones": ["CCTV Norte", "CCTV Sur"], "obligatoria": true, "indices": [0, 1] },
        { "clave": "dias", "texto": "¿Lo reparto en 2 días o lo dejo en uno solo?", "opciones": ["2 días", "Un solo día"], "obligatoria": false, "indices": [0] }
      ],
      "mensaje": "Me falta esto para dejarlas completas:\n1. ¿De qué proyecto es?\n2. ¿Lo reparto en 2 días o lo dejo en uno solo?",
      "opciones": {
        "recibe": { "21": ["tarea", "proyecto", "obra"], "22": ["tarea"] },
        "clientes": [ { "id": 50, "nombre": "Instituto Alameda", "sectores": ["PROYECTO", "CORPORATIVO"] }, { "id": 51, "nombre": "Cafés Mirador" } ],
        "proyectos": [
          { "id": 71, "nombre": "CCTV Norte", "clientId": 50, "clienteNombre": "Instituto Alameda" },
          { "id": 72, "nombre": "CCTV Sur", "clientId": 50, "clienteNombre": null },
          { "id": 73, "nombre": "Barra nueva", "clientId": 51 }
        ],
        "sucursales": [
          { "id": 81, "nombre": "Campus Norte", "clientId": 50, "branchNumber": null, "city": "Puebla", "state": null, "address": "Av. Las Torres 100" },
          { "id": 82, "nombre": "Campus Sur", "clientId": 50, "branchNumber": "2", "city": "Puebla", "state": "Puebla", "address": null }
        ]
      }
    }
    """#

    private func respuestaDeDos() throws -> AsistenteRespuestaDto {
        try AsistenteIaRules.decodificarRespuesta(Data(Self.jsonDosPersonas.utf8))
    }

    private func dosTarjetas(desde: Int = 0) throws -> [AsistentePropuesta] {
        AsistenteIaRules.tarjetas(try respuestaDeDos(), desde: desde)
    }

    private func porIndice(_ tarjetas: [AsistentePropuesta]) -> [Int: AsistentePropuesta] {
        var salida: [Int: AsistentePropuesta] = [:]
        for tarjeta in tarjetas { salida[tarjeta.indice] = tarjeta }
        return salida
    }

    func testCadaTarjetaLlevaSuTipoSuTrasladoYSoloSusPreguntas() throws {
        let tarjetas = try dosTarjetas(desde: 5)
        XCTAssertEqual(tarjetas.map { $0.indice }, [5, 6])
        XCTAssertEqual(tarjetas.map { $0.tipoNombre }, ["Proyectos · Instalación", "Proyectos · Instalación"])
        XCTAssertEqual(tarjetas[0].preguntas.map { $0.clave }, ["proyecto", "dias"])
        XCTAssertEqual(tarjetas[1].preguntas.map { $0.clave }, ["proyecto"])
        XCTAssertEqual(tarjetas[0].sistema, "Cámaras (CCTV)")
        XCTAssertEqual(tarjetas[0].lugar, "Campus Norte")
        let traslado = try XCTUnwrap(tarjetas[0].traslado)
        XCTAssertEqual(AsistenteIaRules.textoTraslado(traslado), "Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta")
        // Sin minutos ni dirección, solo el lugar.
        XCTAssertEqual(AsistenteIaRules.textoTraslado(AsistenteTraslado(lugar: "Campus Sur", direccion: nil, minutos: nil)), "Campus Sur")
        // Trabajo de proyecto sin proyecto elegido: no dice «Servicios».
        XCTAssertEqual(AsistenteIaRules.quedaEn(tarjetas[0]), "Proyectos · «Instituto Alameda»")
    }

    func testUnaApiAnteriorSigueIgual() throws {
        let respuesta = try AsistenteIaRules.decodificarRespuesta(Data(Self.jsonReal.utf8))
        XCTAssertNil(respuesta.preguntas)
        let base = try propuestaBase()
        XCTAssertEqual(AsistenteIaRules.tarjetas(respuesta), [base])
        XCTAssertNil(AsistenteIaRules.opciones(respuesta.opciones).recibe)
        XCTAssertNil(base.tipoNombre)
        XCTAssertNil(base.traslado)
        XCTAssertEqual(base.preguntas, [])
    }

    func testLaPreguntaObligatoriaBloqueaConSuTextoHastaElegirElProyecto() throws {
        let tarjeta = try dosTarjetas()[0]
        XCTAssertEqual(AsistenteIaRules.bloqueos(tarjeta, proyectos: 2), ["¿De qué proyecto es?"])
        // El renglón vacío no manda a elegir lo que ya se pregunta arriba.
        XCTAssertEqual(AsistenteIaRules.porElegir(tarjeta, "proyecto"), "Contéstalo arriba")
        XCTAssertEqual(AsistenteIaRules.porElegir(tarjeta, "lugar"), "Elegir…")
        // El cliente que no se pregunta se enseña tal cual.
        XCTAssertEqual(AsistenteIaRules.clientePorConfirmar(tarjeta, "Guardería"), "Guardería")
        let proyectos = AsistenteIaRules.opciones(try respuestaDeDos().opciones).proyectos
        let elegida = AsistenteIaRules.conProyectoElegido(tarjeta, proyectos[0])
        XCTAssertEqual(AsistenteIaRules.bloqueos(elegida, proyectos: 2), [])
        XCTAssertEqual(AsistenteIaRules.payloadFinal(elegida)["projectId"]?.intValue, 71)
        // Quitarlo vuelve a pedirlo.
        let sin = AsistenteIaRules.conProyectoElegido(elegida, nil)
        XCTAssertEqual(AsistenteIaRules.bloqueos(sin, proyectos: 2), ["¿De qué proyecto es?"])
        XCTAssertNil(AsistenteIaRules.payloadFinal(sin)["projectId"])
    }

    func testSinProyectosQueElegirSeDiceQueHacer() throws {
        var p = AsistenteIaRules.conTipo(try propuestaBase(), .proyecto)
        XCTAssertEqual(
            AsistenteIaRules.bloqueos(p, proyectos: 0),
            ["Este cliente no tiene un proyecto activo: cambia el cliente o el tipo, o usa el formulario normal."]
        )
        p.proyectoId = 7001
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, proyectos: 0), [])
    }

    func testCadaPreguntaSeResuelveAManoEnLaTarjeta() {
        func bloqueo(_ clave: String, _ cambio: (inout AsistentePropuesta) -> Void) -> Bool {
            let pregunta = AsistentePregunta(clave: clave, texto: "¿?", opciones: [], obligatoria: true, indices: [0])
            var p = AsistentePropuesta(indice: 0)
            p.preguntas = [pregunta]
            XCTAssertTrue(AsistenteIaRules.bloqueos(p).contains("¿?"), clave)
            cambio(&p)
            return AsistenteIaRules.bloqueos(p).contains("¿?")
        }
        XCTAssertFalse(bloqueo("quien") { $0.responsableId = 21 })
        XCTAssertFalse(bloqueo("cliente") { $0.clienteId = 50 })
        XCTAssertFalse(bloqueo("proyecto") { $0.proyectoId = 71 })
        XCTAssertFalse(bloqueo("lugar") { $0.lugar = "Campus Norte" })
        XCTAssertFalse(bloqueo("cuando") { $0.dia = "2026-12-24" })
        XCTAssertFalse(bloqueo("falla") { $0.indicaciones = "No graba de noche" })
        XCTAssertFalse(bloqueo("dias") { $0.duracionMin = 480 })
        XCTAssertFalse(bloqueo("que") { $0.titulo = "Curso de cámaras para soporte" })
        XCTAssertTrue(bloqueo("quien") { $0.titulo = "Otra cosa que hacer" })
        // «¿Quién?» no se dice dos veces.
        var p = AsistentePropuesta(indice: 0)
        p.preguntas = [AsistentePregunta(clave: "quien", texto: "¿Quién lo hace?", opciones: [], obligatoria: true, indices: [0])]
        XCTAssertFalse(AsistenteIaRules.bloqueos(p).contains("Elige a quién se le asigna."))
    }

    func testCambiarElClienteQuitaLoQueSeDedujoDelAnterior() throws {
        var tarjeta = try dosTarjetas()[0]
        tarjeta.proyectoId = 71
        tarjeta.payload["projectId"] = .int(71)
        tarjeta.payload["proyectoPropuestoId"] = .int(71)
        let otra = AsistenteIaRules.conCliente(tarjeta, AsistenteReferencia(id: 51, nombre: "Cafés Mirador"))
        let cuerpo = AsistenteIaRules.payloadFinal(otra)
        XCTAssertEqual(cuerpo["clientId"]?.intValue, 51)
        for clave in ["projectId", "proyectoPropuestoId", "tipoClave", "destino", "trasladoMin", "trasladoModo", "branchName", "branchAddress"] {
            XCTAssertNil(cuerpo[clave], clave)
        }
        XCTAssertNil(otra.tipoNombre)
        XCTAssertNil(otra.traslado)
        XCTAssertEqual(otra.preguntas.map { $0.clave }, ["dias"])
        // Elegir el mismo no quita nada.
        XCTAssertEqual(AsistenteIaRules.conCliente(tarjeta, AsistenteReferencia(id: 50, nombre: "Instituto Alameda")), tarjeta)
    }

    func testElCuerpoConservaLasClavesNuevasYSoloQuitaLoQueSeCambio() throws {
        var tarjeta = try dosTarjetas()[0]
        tarjeta.proyectoId = 71
        tarjeta.payload["proyectoPropuestoId"] = .int(71)
        var cuerpo = AsistenteIaRules.payloadFinal(tarjeta)
        XCTAssertEqual(cuerpo["tipoClave"]?.stringValue, "proyectos.instalacion")
        XCTAssertEqual(cuerpo["sistema"]?.stringValue, "Cámaras (CCTV)")
        XCTAssertEqual(cuerpo["trasladoMin"]?.intValue, 35)
        XCTAssertNotNil(cuerpo["destino"])
        XCTAssertEqual(cuerpo["proyectoPropuestoId"]?.intValue, 71)
        // Otro tipo a mano: sin tipo del catálogo, con el proyecto.
        let tarea = AsistenteIaRules.conTipo(tarjeta, .tarea)
        cuerpo = AsistenteIaRules.payloadFinal(tarea)
        XCTAssertNil(cuerpo["tipoClave"])
        XCTAssertNil(tarea.tipoNombre)
        XCTAssertEqual(cuerpo["projectId"]?.intValue, 71)
        // Otra sucursal: sin el traslado de la anterior.
        let sucursales = AsistenteIaRules.opciones(try respuestaDeDos().opciones).sucursales
        cuerpo = AsistenteIaRules.payloadFinal(AsistenteIaRules.conSucursal(tarjeta, sucursales[1]))
        XCTAssertEqual(cuerpo["branchName"]?.stringValue, "Campus Sur")
        XCTAssertEqual(cuerpo["branchNumber"]?.stringValue, "2")
        XCTAssertNil(cuerpo["branchAddress"])
        XCTAssertNil(cuerpo["destino"])
        XCTAssertNil(cuerpo["trasladoMin"])
        XCTAssertNil(cuerpo["trasladoModo"])
        XCTAssertEqual(cuerpo["tipoClave"]?.stringValue, "proyectos.instalacion")
        XCTAssertEqual(AsistenteIaRules.lugarConNumero(AsistenteIaRules.conSucursal(tarjeta, sucursales[1])), "Campus Sur · 2")
        // Un lugar escrito a mano.
        cuerpo = AsistenteIaRules.payloadFinal(AsistenteIaRules.conLugar(tarjeta, " Bodega 3 "))
        XCTAssertEqual(cuerpo["branchName"]?.stringValue, "Bodega 3")
        XCTAssertEqual(AsistenteIaRules.lugarConNumero(AsistenteIaRules.conLugar(tarjeta, " Bodega 3 ")), "Bodega 3")
        XCTAssertNil(cuerpo["destino"])
        // Quitar el proyecto a mano quita también el propuesto.
        cuerpo = AsistenteIaRules.payloadFinal(AsistenteIaRules.conProyectoElegido(tarjeta, nil))
        XCTAssertNil(cuerpo["projectId"])
        XCTAssertNil(cuerpo["proyectoPropuestoId"])
    }

    func testLasListasParaElegirSonLasDelCliente() throws {
        let opciones = AsistenteIaRules.opciones(try respuestaDeDos().opciones)
        var tarjeta = try dosTarjetas()[0]
        XCTAssertEqual(AsistenteIaRules.proyectosDisponibles(tarjeta, opciones.proyectos).map { $0.id }, [71, 72])
        XCTAssertEqual(AsistenteIaRules.sucursalesDisponibles(tarjeta, opciones.sucursales).map { $0.id }, [81, 82])
        XCTAssertEqual(AsistenteIaRules.detalleDeCliente(opciones.sectores[50]), "De proyecto · De servicio")
        // Con el número no se confunden dos sucursales parecidas.
        let tienda = AsistenteSucursal(id: 1, nombre: "Lago Azul", clienteId: 50, numero: "611", ciudad: nil, estado: nil, direccion: nil)
        XCTAssertEqual(AsistenteIaRules.nombreConNumero(tienda), "Lago Azul · 611")
        XCTAssertNil(AsistenteIaRules.detalleDeCliente(opciones.sectores[51]))
        // Sin cliente se ofrecen todos, y elegir uno pone su cliente.
        tarjeta.clienteId = nil
        tarjeta.clienteNombre = nil
        XCTAssertEqual(AsistenteIaRules.proyectosDisponibles(tarjeta, opciones.proyectos).count, 3)
        let elegida = AsistenteIaRules.conProyectoElegido(tarjeta, opciones.proyectos[2])
        XCTAssertEqual(elegida.clienteId, 51)
        XCTAssertEqual(elegida.clienteNombre, "Cafés Mirador")
        XCTAssertEqual(elegida.proyectoId, 73)
    }

    func testLaApiDiceQueRecibeCadaQuien() throws {
        let recibe = AsistenteIaRules.opciones(try respuestaDeDos().opciones).recibe
        XCTAssertEqual(AsistenteIaRules.tiposQueRecibe(recibe?["21"], locales: [.tarea], esUnoMismo: false), [.tarea, .proyecto, .obra])
        // Al autoasignarse también vale lo que uno puede crear.
        XCTAssertEqual(AsistenteIaRules.tiposQueRecibe(recibe?["22"], locales: [.tarea, .obra], esUnoMismo: true), [.tarea, .obra])
        XCTAssertEqual(AsistenteIaRules.tiposQueRecibe(recibe?["22"], locales: [.tarea, .obra], esUnoMismo: false), [.tarea])
        // API anterior o alguien que no viene: la lista local.
        XCTAssertEqual(AsistenteIaRules.tiposQueRecibe(recibe?["99"], locales: [.servicio], esUnoMismo: false), [.servicio])
    }

    func testUnaPreguntaSeCierraCuandoTodasSusTarjetasLaResuelven() throws {
        let preguntas = AsistenteIaRules.preguntasDe(try respuestaDeDos().preguntas)
        var tarjetas = try dosTarjetas()
        XCTAssertEqual(AsistenteIaRules.preguntasAbiertas(preguntas, en: tarjetas).map { $0.clave }, ["proyecto", "dias"])
        tarjetas[0].proyectoId = 71
        XCTAssertEqual(AsistenteIaRules.preguntasAbiertas(preguntas, en: tarjetas).map { $0.clave }, ["proyecto", "dias"])
        tarjetas[1].proyectoId = 71
        XCTAssertEqual(AsistenteIaRules.preguntasAbiertas(preguntas, en: tarjetas).map { $0.clave }, ["dias"])
        // Ya creada, no hay nada que preguntar de ella.
        tarjetas[0].creacion = .creada(900)
        XCTAssertEqual(AsistenteIaRules.preguntasAbiertas(preguntas, en: tarjetas), [])
    }

    func testCadaRenglonEsUnaFraseAlContestar() {
        XCTAssertEqual(AsistenteIaRules.respuestaParaMandar("CCTV Norte\nUn solo día"), "CCTV Norte. Un solo día")
        XCTAssertEqual(AsistenteIaRules.respuestaParaMandar(" sí "), "sí")
        XCTAssertNil(AsistenteIaRules.respuestaParaMandar(" \n "))
    }

    func testLoElegidoAManoViajaConLaRespuesta() throws {
        let preguntas = AsistenteIaRules.preguntasDe(try respuestaDeDos().preguntas)
        var tarjetas = try dosTarjetas()
        tarjetas[0].proyectoId = 71
        tarjetas[0].proyectoNombre = "CCTV Norte"
        // A la otra todavía le falta: no se contesta por ella.
        XCTAssertEqual(AsistenteIaRules.resueltoAMano(preguntas, en: tarjetas), [])
        tarjetas[1].proyectoId = 71
        tarjetas[1].proyectoNombre = "CCTV Norte"
        XCTAssertEqual(AsistenteIaRules.resueltoAMano(preguntas, en: tarjetas), ["Proyecto: CCTV Norte"])
        // Cada una con un proyecto distinto: una sola frase diría algo falso.
        tarjetas[1].proyectoId = 72
        tarjetas[1].proyectoNombre = "CCTV Sur"
        XCTAssertEqual(AsistenteIaRules.resueltoAMano(preguntas, en: tarjetas), [])
    }

    func testLaConversacionGuardaLoDichoYLoPreguntado() throws {
        let respuesta = try respuestaDeDos()
        let hilo = AsistenteIaRules.conTurno([], dicho: "Héctor y Bruno instalan 24 cámaras", respuesta: respuesta)
        XCTAssertEqual(hilo.map { $0.de }, [.persona, .ia])
        XCTAssertEqual(hilo[1].texto, respuesta.mensaje)
        // Sin preguntas solo queda lo que dijo la persona.
        let cerrado = AsistenteIaRules.conTurno(hilo, dicho: "CCTV Norte", respuesta: AsistenteRespuestaDto(preguntas: []))
        XCTAssertEqual(cerrado.count, 3)
        XCTAssertEqual(AsistenteIaRules.pedidoCompleto(cerrado), "Héctor y Bruno instalan 24 cámaras. CCTV Norte")
        // El tope de la API: el pedido original y lo más reciente.
        let largo = (0..<40).map { AsistenteMensaje(de: .persona, texto: "m\($0)") }
        let mandada = AsistenteIaRules.conversacionParaMandar(largo)
        XCTAssertEqual(mandada.count, 24)
        XCTAssertEqual(mandada.first?.texto, "m0")
        XCTAssertEqual(mandada.last?.texto, "m39")
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(hilo[0])) as? [String: String]
        XCTAssertEqual(json, ["de": "persona", "texto": "Héctor y Bruno instalan 24 cámaras"])
    }

    func testLoYaCreadoNoSeVuelveAProponer() throws {
        var actuales = try dosTarjetas()
        let originales = porIndice(actuales)
        actuales[0].creacion = .creada(900)
        // La ajustó antes de crearla: se reconoce por como llegó.
        actuales[0].titulo = "Cámaras del campus"
        let nuevas = try dosTarjetas(desde: 2)
        let lista = AsistenteIaRules.reemplazar(actuales: actuales, originales: originales, nuevas: nuevas)
        XCTAssertEqual(lista.map { $0.indice }, [0, 3])
        XCTAssertEqual(lista[0].creacion, .creada(900))
        // Aunque la respuesta ya no la traiga, lo creado se queda.
        let soloOtra = AsistenteIaRules.reemplazar(actuales: actuales, originales: originales, nuevas: [nuevas[1]])
        XCTAssertEqual(soloOtra.map { $0.indice }, [0, 3])
    }

    func testLosAjustesAManoSeConservanEnLaMismaTarjeta() throws {
        var actuales = try dosTarjetas()
        let originales = porIndice(actuales)
        actuales[0].prioridad = "Alta"
        actuales[0].indicaciones = "Llevar escalera de 6 m."
        actuales[0].hora = "11:00"
        actuales[0].duracionMin = 300
        actuales[0].motivoCambioTiempo = "Ya está el cableado"
        actuales[0].proyectoId = 71
        actuales[0].proyectoNombre = "CCTV Norte"
        var nuevas = try dosTarjetas(desde: 2)
        // En el chat cambiaron la hora: vale lo último que se dijo.
        nuevas[0].hora = "12:00"
        let lista = AsistenteIaRules.reemplazar(actuales: actuales, originales: originales, nuevas: nuevas)
        XCTAssertEqual(lista[0].indice, 2)
        XCTAssertEqual(lista[0].prioridad, "Alta")
        XCTAssertEqual(lista[0].indicaciones, "Llevar escalera de 6 m.")
        XCTAssertEqual(lista[0].hora, "12:00")
        XCTAssertEqual(lista[0].duracionMin, 300)
        XCTAssertEqual(lista[0].motivoCambioTiempo, "Ya está el cableado")
        XCTAssertEqual(lista[0].proyectoId, 71)
        XCTAssertEqual(lista[1], nuevas[1])
        // Otro día es otra actividad: entra limpia.
        nuevas[0].dia = "2026-12-23"
        XCTAssertEqual(AsistenteIaRules.reemplazar(actuales: actuales, originales: originales, nuevas: nuevas)[0], nuevas[0])
    }

    func testElClienteElegidoAManoSeConservaConSuProyectoYSuLugar() throws {
        var actuales = try dosTarjetas()
        let originales = porIndice(actuales)
        var movida = AsistenteIaRules.conCliente(actuales[0], AsistenteReferencia(id: 51, nombre: "Cafés Mirador"))
        movida.proyectoId = 73
        movida.proyectoNombre = "Barra nueva"
        movida = AsistenteIaRules.conLugar(movida, "Local 4")
        actuales[0] = movida
        let lista = AsistenteIaRules.reemplazar(actuales: actuales, originales: originales, nuevas: try dosTarjetas(desde: 2))
        XCTAssertEqual(lista[0].clienteNombre, "Cafés Mirador")
        XCTAssertEqual(lista[0].proyectoId, 73)
        XCTAssertEqual(lista[0].lugar, "Local 4")
        let cuerpo = AsistenteIaRules.payloadFinal(lista[0])
        XCTAssertEqual(cuerpo["clientId"]?.intValue, 51)
        XCTAssertEqual(cuerpo["branchName"]?.stringValue, "Local 4")
        XCTAssertNil(cuerpo["branchAddress"])
        XCTAssertNil(cuerpo["trasladoMin"])
        XCTAssertNil(cuerpo["tipoClave"])
    }

    func testElBotonCuentaLasListasYDiceQueLeFaltaACadaUna() throws {
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 2, total: 2, fallo: false), "Asignar 2")
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 1, total: 2, fallo: true), "Asignar 1 de 2")
        // Con todas por autorizar no se crea nada: el botón lo dice, y a quién.
        let david = AsistenteSolicitud(esCliente: true, nombre: "Guardería Arcoíris", a: AsistenteReferencia(id: 8, nombre: "David Mora"))
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 2, total: 2, fallo: false, pedidos: [david, david]), "Solicitar 2 a David Mora")
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 1, total: 2, fallo: false, pedidos: [david]), "Solicitar 1 de 2")
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 2, total: 2, fallo: false, pedidos: [david]), "Asignar 2")
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 0, total: 1, fallo: false), "Asignar")
        XCTAssertEqual(AsistenteIaRules.textoAsignar(listas: 1, total: 1, fallo: true), "Reintentar")
        let tarjetas = try dosTarjetas()
        let mismo = "¿De qué proyecto es?"
        // Lo que ya se pregunta arriba no se repite junto al botón; lo que no está arriba sí se dice.
        XCTAssertEqual(AsistenteIaRules.soloFaltaArriba(motivos: [mismo, mismo], arriba: [mismo]), "Falta 1 dato: contéstalo arriba.")
        XCTAssertNil(AsistenteIaRules.soloFaltaArriba(motivos: [mismo, "Elige el proyecto."], arriba: [mismo]))
        XCTAssertNil(AsistenteIaRules.soloFaltaArriba(motivos: [], arriba: [mismo]))
        XCTAssertEqual(
            AsistenteIaRules.faltaPorPersona([(propuesta: tarjetas[0], motivos: [mismo]), (propuesta: tarjetas[1], motivos: [mismo])]),
            ["Héctor Zamudio y Bruno Alcázar: ¿De qué proyecto es?"]
        )
        XCTAssertEqual(
            AsistenteIaRules.faltaPorPersona([
                (propuesta: tarjetas[0], motivos: []),
                (propuesta: AsistentePropuesta(indice: 9), motivos: ["Elige a quién se le asigna.", "Escribe el título."]),
            ]),
            ["Sin persona: Elige a quién se le asigna. Escribe el título."]
        )
    }

    func testUnaApiSinChatSeReconocePorSuRechazo() {
        let cuerpo = #"{"statusCode":400,"message":["El campo «version» no se admite aquí"]}"#
        XCTAssertTrue(AsistenteIaRules.esApiSinChat(ApiError.http(400, cuerpo)))
        XCTAssertTrue(AsistenteIaRules.esApiSinChat(ApiError.http(400, "property conversacion should not exist")))
        XCTAssertFalse(AsistenteIaRules.esApiSinChat(ApiError.http(400, "Escribe qué necesitas.")))
        XCTAssertFalse(AsistenteIaRules.esApiSinChat(ApiError.http(503, cuerpo)))
        XCTAssertFalse(AsistenteIaRules.esApiSinChat(AsistenteIaError.sinConexion))
    }

    /// El demo enseña el caso completo: dos personas, la misma actividad, y lo que se contesta en el chat las completa.
    func testElDemoPreguntaYSeCompletaAlContestar() throws {
        func leer(_ json: DemoJSON) throws -> AsistenteRespuestaDto {
            try AsistenteIaRules.decodificarRespuesta(JSONSerialization.data(withJSONObject: json))
        }
        let demo = DemoStore.shared
        let pedido = DemoStore.asistenteTranscripcion
        let primera = try leer(demo.fxAsistenteInterpretar(pedido))
        let tarjetas = AsistenteIaRules.tarjetas(primera)
        XCTAssertEqual(tarjetas.map { $0.tipoNombre }, ["Proyectos · Instalación", "Proyectos · Instalación"])
        XCTAssertEqual(Set(tarjetas.map { $0.titulo }).count, 1)
        XCTAssertEqual(AsistenteIaRules.preguntasDe(primera.preguntas).map { $0.clave }, ["proyecto", "dias"])
        let previa: [DemoJSON] = [["de": "persona", "texto": pedido], ["de": "ia", "texto": primera.mensaje ?? ""]]
        let segunda = try leer(demo.fxAsistenteInterpretar("Biblioteca y laboratorios. 2 días", conversacion: previa))
        let completas = AsistenteIaRules.tarjetas(segunda)
        XCTAssertEqual(completas.count, 4)
        XCTAssertEqual(AsistenteIaRules.preguntasDe(segunda.preguntas), [])
        for tarjeta in completas {
            XCTAssertEqual(tarjeta.proyectoId, 7011)
            XCTAssertEqual(AsistenteIaRules.bloqueos(tarjeta, proyectos: 2), [])
        }
    }

    /// El demo de quien no puede dar de alta: un solo tipo, sin proyecto que elegir y con su encargado.
    func testElDemoDeSolicitarDiceAQuien() throws {
        let json = DemoStore.shared.fxAsistenteSolicitar()
        let respuesta = try AsistenteIaRules.decodificarRespuesta(JSONSerialization.data(withJSONObject: json))
        let tarjeta = try XCTUnwrap(AsistenteIaRules.tarjetas(respuesta).first)
        XCTAssertEqual(tarjeta.unico?.area, "proyectos")
        XCTAssertEqual(tarjeta.clienteNuevo, "Guardería Los Pinos")
        XCTAssertEqual(respuesta.altas?.cliente, false)
        XCTAssertEqual(respuesta.altas?.a?["proyectos"]?.nombre, DemoData.person(106).nombre)
    }

    /// Quien reparte también se asigna lo suyo: `users/assignable` no lo trae y la API dice quién es.
    func testQuienEscribeSeSumaALaListaUnaSolaVez() {
        let bruno = AsistentePersona(id: 5, nombre: "Bruno Lara", email: nil, horaEntrada: nil)
        let yo = AsistentePersona(id: 61, nombre: "Marcela Tovar", email: "marcela.tovar@ejemplo.mx", horaEntrada: "10:00")
        XCTAssertEqual(AsistenteIaRules.conQuienEscribe([bruno], yo: yo).map { $0.id }, [5, 61])
        XCTAssertEqual(AsistenteIaRules.conQuienEscribe([yo, bruno], yo: yo).map { $0.id }, [5, 61])
        XCTAssertEqual(AsistenteIaRules.conQuienEscribe([bruno], yo: nil), [bruno])
    }
}
