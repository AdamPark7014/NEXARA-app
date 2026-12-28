import XCTest
@testable import NexaraApp

/// Adam, 27-12-2026: «sigue dejándote elegir». El área va fija y lo que no se puede crear se solicita. Espejo de
/// `UnSoloTipoTest` de Android y `AsistenteIA.unTipo.spec.tsx` de la web.
final class AsistenteUnSoloTipoTests: XCTestCase {

    private static let json = #"""
    {
      "propuestas": [
        {
          "tipo": "obra",
          "titulo": "Instalar cámaras en guardería",
          "responsable": { "id": 9, "nombre": "Héctor Zamudio" },
          "clienteNuevo": "Guardería Arcoíris",
          "proyectoNuevo": "Instalación de cámaras Guardería Arcoíris",
          "tipoClave": "proyectos.instalacion",
          "tipoNombre": "Proyectos · Instalación",
          "tipoUnico": { "clave": "proyectos.instalacion", "nombre": "Instalación", "area": "proyectos", "areaNombre": "Proyectos", "grupo": null },
          "agenda": { "dia": "2026-12-29", "hora": "10:00" },
          "duracionMin": 300,
          "payload": { "titulo": "Instalar cámaras en guardería", "coreKind": "obra", "activityType": "CLIENT", "ticketType": "INSTALACION", "tipoClave": "proyectos.instalacion", "responsableId": 9 }
        }
      ],
      "altas": { "cliente": false, "proyecto": false, "a": { "proyectos": { "id": 8, "nombre": "David Mora" } } }
    }
    """#

    private static let catalogo = #"""
    {
      "areas": [],
      "grupos": [ { "clave": "administrativo", "nombre": "Administrativo" }, { "clave": "campo", "nombre": "De campo" } ],
      "tipos": [
        { "clave": "operativo.almacen", "area": "operativo", "nombre": "Almacén", "ayuda": "", "coreKind": "tarea", "ticketType": "OTRO", "pide": [], "cierre": "", "grupo": "campo" },
        { "clave": "operativo.oficina", "area": "operativo", "nombre": "Oficina", "ayuda": "", "coreKind": "administrativa", "ticketType": "OTRO", "pide": [], "cierre": "", "grupo": "administrativo" },
        { "clave": "proyectos.junta", "area": "proyectos", "nombre": "Junta con el cliente", "ayuda": "", "coreKind": "tarea", "ticketType": "OTRO", "ticketTypeCustom": "Junta", "pide": [], "cierre": "" }
      ]
    }
    """#

    private func respuesta() throws -> AsistenteRespuestaDto {
        try AsistenteIaRules.decodificarRespuesta(Data(Self.json.utf8))
    }

    private func guarderia() throws -> AsistentePropuesta {
        AsistenteIaRules.aPropuesta(try XCTUnwrap(try respuesta().propuestas?.first), indice: 0)
    }

    private func tipos() throws -> CatalogoTipos {
        try JSONDecoder().decode(CatalogoTipos.self, from: Data(Self.catalogo.utf8))
    }

    func testConPermisoSeAsignaYLaApiAbreElClienteYElProyecto() throws {
        let p = try guarderia()
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, altas: AsistenteAltas()), [])
        XCTAssertNil(AsistenteIaRules.solicitud(p, AsistenteAltas()))
        let salida = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(salida["clienteNuevo"], .string("Guardería Arcoíris"))
        XCTAssertEqual(salida["proyectoNuevo"], .string("Instalación de cámaras Guardería Arcoíris"))
        XCTAssertEqual(salida["tipoClave"], .string("proyectos.instalacion"))
        XCTAssertNil(salida["clientId"])
        XCTAssertEqual(AsistenteIaRules.nombreDelTipo(p), "Proyectos · Instalación")
    }

    func testSinPermisoSeSolicitaAQuienLeToca() throws {
        let p = try guarderia()
        let altas = try XCTUnwrap(AsistenteIaRules.altas(try respuesta().altas))
        let pedido = try XCTUnwrap(AsistenteIaRules.solicitud(p, altas))
        XCTAssertEqual(AsistenteIaRules.textoSolicitar(pedido), "Solicitar a David Mora")
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, altas: altas), [])
        let extras = AsistenteIaRules.extras(p, payload: AsistenteIaRules.payloadFinal(p), destinoEmail: nil)
        XCTAssertEqual(extras.equipo, [AsistenteExtras.Miembro(userId: 9, rol: "LEAD", horasPlan: 5, indicaciones: nil)])
        let nadie = AsistenteAltas(cliente: false, proyecto: false)
        XCTAssertEqual(AsistenteIaRules.bloqueos(p, altas: nadie).count, 1)
    }

    func testConUnoQueYaExisteNoSePideNada() throws {
        let altas = try XCTUnwrap(AsistenteIaRules.altas(try respuesta().altas))
        let conCliente = AsistenteIaRules.conCliente(try guarderia(), AsistenteReferencia(id: 1, nombre: "Alameda"))
        let p = AsistenteIaRules.conProyectoElegido(conCliente, AsistenteProyecto(id: 30, nombre: "CCTV Alameda", clienteId: 1, clienteNombre: "Alameda"))
        XCTAssertNil(AsistenteIaRules.solicitud(p, altas))
        let salida = AsistenteIaRules.payloadFinal(p)
        XCTAssertNil(salida["clienteNuevo"])
        XCTAssertNil(salida["proyectoNuevo"])
        XCTAssertEqual(salida["projectId"], .int(30))
    }

    func testElTipoSoloCambiaDentroDeSuArea() throws {
        let catalogo = try tipos()
        let base = try guarderia()
        let p = AsistenteIaRules.conTipoDelArea(base, catalogo.tipos[2])
        XCTAssertEqual(AsistenteIaRules.nombreDelTipo(p), "Proyectos · Junta con el cliente")
        let salida = AsistenteIaRules.payloadFinal(p)
        XCTAssertEqual(salida["tipoClave"], .string("proyectos.junta"))
        XCTAssertEqual(salida["coreKind"], .string("tarea"))
        XCTAssertEqual(salida["ticketTypeCustom"], .string("Junta"))
        XCTAssertTrue(AsistenteIaRules.llevaProyecto(p))
        XCTAssertEqual(AsistenteIaRules.conTipoDelArea(base, catalogo.tipos[0]), base)
        // La respuesta siguiente de la IA conserva lo elegido a mano.
        let despues = AsistenteIaRules.conservarAjustes(base, anterior: p, original: base)
        XCTAssertEqual(despues.unico?.clave, "proyectos.junta")
    }

    func testLaListaDelAreaSaleAgrupada() throws {
        let lista = TiposActividadRules.delArea(try tipos(), area: "operativo", kinds: nil, actual: "operativo.almacen")
        XCTAssertEqual(lista.map { $0.nombre }, ["Administrativo · Oficina", "De campo · Almacén"])
        let recibe = TiposActividadRules.delArea(try tipos(), area: "operativo", kinds: [.servicio], actual: "operativo.almacen")
        XCTAssertEqual(recibe.map { $0.nombre }, ["De campo · Almacén"])
    }

    func testUnClienteNuevoSePuedeEscribirYQuitaElQueHabia() throws {
        let conCliente = AsistenteIaRules.conCliente(try guarderia(), AsistenteReferencia(id: 1, nombre: "Alameda"))
        let p = AsistenteIaRules.conClienteNuevo(conCliente, "  Kínder   Sol ")
        XCTAssertEqual(p.clienteNuevo, "Kínder Sol")
        XCTAssertNil(p.clienteId)
        XCTAssertEqual(AsistenteIaRules.payloadFinal(p)["clienteNuevo"], .string("Kínder Sol"))
    }
}
