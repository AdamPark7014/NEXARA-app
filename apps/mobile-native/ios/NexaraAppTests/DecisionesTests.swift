import XCTest
@testable import NexaraApp

// MARK: - Pruebas de «Lo que me toca decidir» en la bandeja de Aprobaciones (20-12-2026)
//
// El JSON de `GET me/decisiones` (`apps/api/src/me/decisiones.service.ts`) se lee con los mismos DTO de la app; qué botones
// lleva cada elemento (Autorizar / Aprobar / Rechazar / Revisar o solo el motivo), la ruta y el cuerpo de cada decisión (las
// mismas de la web, `apps/web/lib/decisiones.ts`), el motivo mínimo del rechazo, los textos de la fila y del resumen, que un
// 403/404 sea «cero grupos», que estas decisiones NUNCA esperen en la cola sin conexión y el demo (los mismos ids que las
// pantallas de Gastos, Vehículos y Herramientas). Son reglas puras: no dependen de la pantalla ni de la red. Escritas sin
// Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class DecisionesTests: XCTestCase {

    // MARK: Datos

    /// Lo que contesta el API a un jefe: los cuatro grupos. Los importes llegan como número JSON (también uno como texto),
    /// un gasto no se puede aprobar aquí (`aprobable: false` con su `motivoNo`) y de las herramientas hay más de las que caben.
    private let jsonDelContrato = """
    {
      "grupos": [
        { "clave": "gastos", "titulo": "Gastos por autorizar", "cantidad": 3, "importe": 1670.5, "href": "/erp/gastos",
          "elementos": [
            { "id": 6410, "titulo": "Cable THW y conectores", "detalle": "Material", "persona": "Diego Ramírez Soto",
              "monto": 1284.5, "fecha": "2026-12-20T15:06:00.000Z", "href": "/erp/gastos?id=6410", "aprobable": true },
            { "id": 6409, "titulo": "Casetas", "detalle": "Servicios", "persona": "Javier Morales", "monto": "386.00",
              "fecha": null, "href": "/erp/gastos?id=6409", "aprobable": false,
              "motivoNo": "Lo pidió tu superior: lo autoriza Dirección." }
          ] },
        { "clave": "vehiculos", "titulo": "Préstamos de vehículo", "cantidad": 1, "importe": null, "href": "/erp/vehiculos",
          "elementos": [
            { "id": 9501, "titulo": "Nissan NP300 · DEM-456-B", "detalle": "Traslado de material", "persona": "Diego",
              "monto": null, "fecha": "2026-12-22T16:00:00.000Z", "href": "/erp/vehiculos", "aprobable": true }
          ] },
        { "clave": "herramientas", "titulo": "Herramienta por aprobar", "cantidad": 25, "importe": null, "href": "/erp/herramientas",
          "elementos": [
            { "id": 6301, "titulo": "Taladro Bosch", "detalle": "Revisión de tableros", "persona": "Diego",
              "monto": null, "fecha": null, "href": "/erp/herramientas", "aprobable": true }
          ] },
        { "clave": "cotizaciones", "titulo": "Cotizaciones por revisar", "cantidad": 1, "importe": null, "href": "/erp/cotizaciones",
          "elementos": [
            { "id": 7309, "titulo": "Alumbrado perimetral LED", "detalle": "Parque San José", "persona": "Mariana",
              "monto": 247312, "fecha": null, "href": "/erp/cotizaciones/7309", "aprobable": false }
          ] }
      ],
      "total": 30
    }
    """

    private func leer(_ json: String) throws -> DecisionesRespuesta {
        try JSONDecoder().decode(DecisionesRespuesta.self, from: Data(json.utf8))
    }

    private func grupo(_ clave: ClaveDecision) throws -> GrupoDecision {
        try XCTUnwrap(try leer(jsonDelContrato).grupos.first { $0.clave == clave })
    }

    // MARK: Leer el contrato

    func testLeeLosCuatroGruposConSusCifras() throws {
        let respuesta = try leer(jsonDelContrato)
        XCTAssertEqual(respuesta.grupos.map(\.clave), [.gastos, .vehiculos, .herramientas, .cotizaciones])
        XCTAssertEqual(respuesta.total, 30)

        let gastos = try grupo(.gastos)
        XCTAssertEqual(gastos.titulo, "Gastos por autorizar")
        XCTAssertEqual(gastos.cantidad, 3)
        XCTAssertEqual(gastos.importeCentavos, 167_050)
        XCTAssertEqual(gastos.elementos.map(\.id), [6410, 6409])

        let primero = gastos.elementos[0]
        XCTAssertEqual(primero.titulo, "Cable THW y conectores")
        XCTAssertEqual(primero.persona, "Diego Ramírez Soto")
        XCTAssertEqual(primero.montoCentavos, 128_450)
        XCTAssertTrue(primero.aprobable)
        XCTAssertNil(primero.motivoNo)
    }

    func testElMontoLlegaComoNumeroTextoONulo() throws {
        let gastos = try grupo(.gastos)
        XCTAssertEqual(gastos.elementos[0].montoCentavos, 128_450) // 1284.5 (número con decimales)
        XCTAssertEqual(gastos.elementos[1].montoCentavos, 38_600)  // "386.00" (texto)
        XCTAssertNil(try grupo(.vehiculos).elementos[0].montoCentavos) // null
        XCTAssertEqual(try grupo(.cotizaciones).elementos[0].montoCentavos, 24_731_200) // 247312 (entero)
        XCTAssertNil(try grupo(.vehiculos).importeCentavos)
    }

    func testUnElementoNoAprobableTraeSuMotivo() throws {
        let noAprobable = try grupo(.gastos).elementos[1]
        XCTAssertFalse(noAprobable.aprobable)
        XCTAssertEqual(noAprobable.motivoNo, "Lo pidió tu superior: lo autoriza Dirección.")
    }

    func testLoQueNoSeEntiendeSeDescartaSinTumbarLaBandeja() throws {
        let json = """
        { "grupos": [
            { "clave": "viaticos-nuevos", "titulo": "De una API más nueva", "cantidad": 1,
              "elementos": [ { "id": 1, "titulo": "x" } ] },
            { "clave": "gastos", "titulo": "  ", "cantidad": 2,
              "elementos": [ { "titulo": "Sin id" }, { "id": "6410", "titulo": "Con id en texto", "aprobable": true } ] },
            { "clave": "vehiculos", "titulo": "Vacío", "cantidad": 0, "elementos": [] },
            { "clave": "herramientas", "titulo": "Sin elementos", "cantidad": 3 }
        ] }
        """
        let respuesta = try leer(json)
        // La clave desconocida, el grupo vacío y el que no trae elementos no se pintan; el elemento sin id se salta.
        XCTAssertEqual(respuesta.grupos.map(\.clave), [.gastos])
        let gastos = respuesta.grupos[0]
        XCTAssertEqual(gastos.titulo, "Gastos por autorizar") // título en blanco → el de siempre
        XCTAssertEqual(gastos.elementos.map(\.id), [6410])
        XCTAssertEqual(gastos.cantidad, 2) // la cuenta del servidor se respeta (hay uno que no se entendió)
        XCTAssertEqual(respuesta.total, 2) // sin `total`: la suma de lo que se pinta
    }

    func testUnCuerpoVacioOSinGruposNoEsError() throws {
        XCTAssertEqual(try leer("{}").grupos.count, 0)
        XCTAssertEqual(try leer(#"{"grupos":[],"total":0}"#).total, 0)
    }

    // MARK: Qué botones lleva cada elemento

    func testGastoAprobableLlevaAutorizarYRechazar() throws {
        let gastos = try grupo(.gastos)
        let botones = DecisionesRules.botones(clave: .gastos, elemento: gastos.elementos[0])
        XCTAssertEqual(botones.principal, "Autorizar")
        XCTAssertTrue(botones.rechazar)
        XCTAssertFalse(botones.revisar)
        XCTAssertNil(botones.motivoNo)
        XCTAssertTrue(botones.hayAccion)
    }

    func testVehiculoYHerramientaLlevanAprobarYRechazar() throws {
        let vehiculo = DecisionesRules.botones(clave: .vehiculos, elemento: try grupo(.vehiculos).elementos[0])
        XCTAssertEqual(vehiculo.principal, "Aprobar")
        XCTAssertTrue(vehiculo.rechazar)

        let herramienta = DecisionesRules.botones(clave: .herramientas, elemento: try grupo(.herramientas).elementos[0])
        XCTAssertEqual(herramienta.principal, "Aprobar")
        XCTAssertTrue(herramienta.rechazar)
    }

    func testLoQueNoSeAprobaAquiNoLlevaBotonesYEnseñaPorQue() throws {
        let noAprobable = try grupo(.gastos).elementos[1]
        let botones = DecisionesRules.botones(clave: .gastos, elemento: noAprobable)
        XCTAssertNil(botones.principal)
        XCTAssertFalse(botones.rechazar)
        XCTAssertFalse(botones.revisar)
        XCTAssertFalse(botones.hayAccion)
        XCTAssertEqual(botones.motivoNo, "Lo pidió tu superior: lo autoriza Dirección.")
    }

    func testLaCotizacionSoloSeRevisa() throws {
        let cotizacion = try grupo(.cotizaciones).elementos[0]
        let botones = DecisionesRules.botones(clave: .cotizaciones, elemento: cotizacion)
        XCTAssertTrue(botones.revisar)
        XCTAssertNil(botones.principal)
        XCTAssertFalse(botones.rechazar)
        // Aunque el servidor dijera `aprobable`, una cotización no se aprueba aquí.
        var aunqueDigaQueSi = cotizacion
        aunqueDigaQueSi.aprobable = true
        let igual = DecisionesRules.botones(clave: .cotizaciones, elemento: aunqueDigaQueSi)
        XCTAssertNil(igual.principal)
        XCTAssertFalse(igual.rechazar)
        // Sin pantalla de cotización en la app no hay botón.
        XCTAssertFalse(DecisionesRules.botones(clave: .cotizaciones, elemento: cotizacion, abreCotizacion: false).hayAccion)
    }

    func testLosTextosDelBotonPrincipal() {
        XCTAssertEqual(DecisionesRules.textoAccion(.gastos), "Autorizar")
        XCTAssertEqual(DecisionesRules.textoAccion(.vehiculos), "Aprobar")
        XCTAssertEqual(DecisionesRules.textoAccion(.herramientas), "Aprobar")
        XCTAssertNil(DecisionesRules.textoAccion(.cotizaciones))
        XCTAssertEqual(DecisionesRules.textoRechazar, "Rechazar")
        XCTAssertEqual(DecisionesRules.textoRevisar, "Revisar")
    }

    // MARK: Ruta y cuerpo de cada decisión

    func testElGastoSeDecideConPatchExpensesApprove() {
        let aprobar = DecisionesRules.ruta(clave: .gastos, id: 6410, aprobar: true, motivo: nil)
        XCTAssertEqual(aprobar, DecisionesRules.RutaDecision(metodo: .patch, ruta: "expenses/6410/approve", cuerpo: ["action": "approve"]))

        let rechazar = DecisionesRules.ruta(clave: .gastos, id: 6410, aprobar: false, motivo: "  Falta el ticket  ")
        XCTAssertEqual(
            rechazar,
            DecisionesRules.RutaDecision(metodo: .patch, ruta: "expenses/6410/approve", cuerpo: ["action": "reject", "note": "Falta el ticket"])
        )
    }

    func testElVehiculoSeDecideConPatchVehiclesApprove() {
        let aprobar = DecisionesRules.ruta(clave: .vehiculos, id: 9501, aprobar: true, motivo: "no se manda")
        // Al aprobar el motivo no viaja.
        XCTAssertEqual(aprobar, DecisionesRules.RutaDecision(metodo: .patch, ruta: "vehicles/9501/approve", cuerpo: ["action": "approve"]))

        let rechazar = DecisionesRules.ruta(clave: .vehiculos, id: 9501, aprobar: false, motivo: "Ya está apartado")
        XCTAssertEqual(
            rechazar,
            DecisionesRules.RutaDecision(metodo: .patch, ruta: "vehicles/9501/approve", cuerpo: ["action": "reject", "note": "Ya está apartado"])
        )
    }

    func testLaHerramientaSeApruebaYSeRechazaPorRutasDistintas() {
        let aprobar = DecisionesRules.ruta(clave: .herramientas, id: 6301, aprobar: true, motivo: nil)
        XCTAssertEqual(aprobar, DecisionesRules.RutaDecision(metodo: .post, ruta: "tool-requests/6301/approve", cuerpo: [:]))

        let rechazar = DecisionesRules.ruta(clave: .herramientas, id: 6301, aprobar: false, motivo: "Está en mantenimiento")
        XCTAssertEqual(
            rechazar,
            DecisionesRules.RutaDecision(metodo: .post, ruta: "tool-requests/6301/reject", cuerpo: ["adminNotes": "Está en mantenimiento"])
        )
    }

    func testLaCotizacionNoTieneRutaDeDecision() {
        XCTAssertNil(DecisionesRules.ruta(clave: .cotizaciones, id: 7309, aprobar: true, motivo: nil))
        XCTAssertNil(DecisionesRules.ruta(clave: .cotizaciones, id: 7309, aprobar: false, motivo: "no"))
    }

    func testElCuerpoSeCodificaComoLoEsperaElServidor() throws {
        let ruta = try XCTUnwrap(DecisionesRules.ruta(clave: .gastos, id: 1, aprobar: false, motivo: "Falta el ticket"))
        let data = try JSONEncoder().encode(ruta.cuerpo)
        let objeto = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: String])
        XCTAssertEqual(objeto, ["action": "reject", "note": "Falta el ticket"])
        // Aprobar una herramienta manda `{}`.
        let vacio = try XCTUnwrap(DecisionesRules.ruta(clave: .herramientas, id: 1, aprobar: true, motivo: nil))
        XCTAssertEqual(String(data: try JSONEncoder().encode(vacio.cuerpo), encoding: .utf8), "{}")
    }

    func testElMetodoDeCadaDecision() {
        XCTAssertEqual(DecisionesRules.Metodo.patch.rawValue, "PATCH")
        XCTAssertEqual(DecisionesRules.Metodo.post.rawValue, "POST")
    }

    // MARK: El motivo del rechazo

    func testElMotivoPideAlMenosCincoLetrasSinContarLosEspacios() {
        XCTAssertEqual(DecisionesRules.motivoMinimo, 5)
        XCTAssertFalse(DecisionesRules.motivoValido(nil))
        XCTAssertFalse(DecisionesRules.motivoValido(""))
        XCTAssertFalse(DecisionesRules.motivoValido("    "))
        XCTAssertFalse(DecisionesRules.motivoValido("  no  "))
        XCTAssertFalse(DecisionesRules.motivoValido("abcd"))
        XCTAssertTrue(DecisionesRules.motivoValido("abcde"))
        XCTAssertTrue(DecisionesRules.motivoValido("   abcde   "))
        XCTAssertEqual(DecisionesRules.motivoLimpio("  hola mundo \n"), "hola mundo")
        XCTAssertEqual(DecisionesRules.motivoLimpio(nil), "")
    }

    func testSiFaltaElMotivoLaHojaDicePorQueNoSePuedeRechazar() {
        XCTAssertEqual(DecisionesRules.faltaMotivo("no"), "Escribe el motivo del rechazo (al menos 5 letras).")
        XCTAssertNil(DecisionesRules.faltaMotivo("Falta el comprobante"))
    }

    func testElAvisoDelMotivoDiceQuienLoVe() {
        XCTAssertEqual(DecisionesRules.avisoDelMotivo(persona: "Diego Ramírez"), "Diego Ramírez verá este motivo.")
        XCTAssertEqual(DecisionesRules.avisoDelMotivo(persona: nil), "Quien lo pidió verá este motivo.")
        XCTAssertEqual(DecisionesRules.avisoDelMotivo(persona: "   "), "Quien lo pidió verá este motivo.")
    }

    // MARK: Lo que se lee en la fila

    func testLaLineaSecundariaEsPersonaMontoYDetalle() throws {
        let gastos = try grupo(.gastos)
        XCTAssertEqual(DecisionesRules.lineaSecundaria(gastos.elementos[0]), "Diego Ramírez Soto · $1,284.50 · Material")
        // Sin monto no queda un « ·  · » suelto.
        XCTAssertEqual(
            DecisionesRules.lineaSecundaria(try grupo(.vehiculos).elementos[0]),
            "Diego · Traslado de material"
        )
        XCTAssertEqual(DecisionesRules.lineaSecundaria(ElementoDecision(id: 1)), "")
    }

    func testElMontoSiempreLlevaDosDecimales() {
        XCTAssertEqual(DecisionesRules.montoTexto(386_00), "$386.00")
        XCTAssertEqual(DecisionesRules.montoTexto(24_731_200), "$247,312.00")
        XCTAssertNil(DecisionesRules.montoTexto(nil))
    }

    func testElTituloNuncaQuedaEnBlanco() {
        XCTAssertEqual(DecisionesRules.tituloElemento(ElementoDecision(id: 6410, titulo: "  Cable  ")), "Cable")
        XCTAssertEqual(DecisionesRules.tituloElemento(ElementoDecision(id: 6410, titulo: " ")), "Solicitud 6410")
    }

    func testElResumenDelGrupoDiceCuantosEsperan() throws {
        // Gastos con importe: «N esperan tu autorización · suman $X MXN.»
        XCTAssertEqual(
            DecisionesRules.resumenGrupo(try grupo(.gastos)),
            "3 esperan tu autorización · suman $1,670.50 MXN."
        )
        var uno = try grupo(.gastos)
        uno.cantidad = 1
        XCTAssertEqual(DecisionesRules.resumenGrupo(uno), "Uno espera tu autorización · suman $1,670.50 MXN.")
        // Sin importe: solo «tu respuesta».
        uno.importeCentavos = nil
        XCTAssertEqual(DecisionesRules.resumenGrupo(uno), "Uno espera tu respuesta.")
        XCTAssertEqual(DecisionesRules.resumenGrupo(try grupo(.vehiculos)), "Uno espera tu respuesta.")
        XCTAssertEqual(DecisionesRules.resumenGrupo(try grupo(.herramientas)), "25 esperan tu respuesta.")
        // Cotizaciones.
        XCTAssertEqual(
            DecisionesRules.resumenGrupo(try grupo(.cotizaciones)),
            "Te pidieron revisar una cotización antes de enviarla."
        )
        var varias = try grupo(.cotizaciones)
        varias.cantidad = 3
        XCTAssertEqual(DecisionesRules.resumenGrupo(varias), "Te pidieron revisar 3 cotizaciones antes de enviarla.")
    }

    func testCuandoHayMasDeLosQueCabenSeDiceCuantosFaltan() throws {
        let herramientas = try grupo(.herramientas) // cantidad 25, 1 elemento
        XCTAssertEqual(DecisionesRules.masSinVer(herramientas), 24)
        XCTAssertEqual(DecisionesRules.textoMasSinVer(24), "Y 24 más. Salen aquí cuando decidas estas.")
        XCTAssertEqual(DecisionesRules.masSinVer(try grupo(.vehiculos)), 0)
        XCTAssertNil(DecisionesRules.textoMasSinVer(0))
        // Nunca negativo, aunque el servidor mande una cuenta menor.
        var raro = herramientas
        raro.cantidad = 0
        XCTAssertEqual(DecisionesRules.masSinVer(raro), 0)
    }

    func testVoiceOverLeeTituloLineaYMotivo() throws {
        let noAprobable = try grupo(.gastos).elementos[1]
        XCTAssertEqual(
            DecisionesRules.etiquetaVoz(noAprobable),
            "Casetas. Javier Morales · $386.00 · Servicios. Lo pidió tu superior: lo autoriza Dirección."
        )
    }

    // MARK: Después de decidir

    func testElMensajeDeListoDiceLoQuePaso() {
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .gastos, aprobar: true), "Gasto autorizado.")
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .gastos, aprobar: false), "Gasto rechazado.")
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .vehiculos, aprobar: true), "Préstamo de vehículo aprobado.")
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .vehiculos, aprobar: false), "Préstamo de vehículo rechazado.")
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .herramientas, aprobar: true), "Herramienta aprobada.")
        XCTAssertEqual(DecisionesRules.mensajeListo(clave: .herramientas, aprobar: false), "Herramienta rechazada.")
    }

    func testLoDecididoSaleDeLaListaYBajaLaCuentaYElImporte() throws {
        let grupos = try leer(jsonDelContrato).grupos

        let sinElGasto = DecisionesRules.sinElemento(grupos, clave: .gastos, id: 6410)
        let gastos = try XCTUnwrap(sinElGasto.first { $0.clave == .gastos })
        XCTAssertEqual(gastos.elementos.map(\.id), [6409])
        XCTAssertEqual(gastos.cantidad, 2)
        XCTAssertEqual(gastos.importeCentavos, 167_050 - 128_450)
        XCTAssertEqual(sinElGasto.count, grupos.count)

        // El mismo id en OTRO grupo no se toca.
        XCTAssertEqual(DecisionesRules.sinElemento(grupos, clave: .vehiculos, id: 6410), grupos)

        // El último de un grupo lo quita entero.
        let sinVehiculos = DecisionesRules.sinElemento(grupos, clave: .vehiculos, id: 9501)
        XCTAssertFalse(DecisionesRules.tieneGrupo(sinVehiculos, .vehiculos))
        XCTAssertTrue(DecisionesRules.tieneGrupo(sinVehiculos, .gastos))
        XCTAssertEqual(DecisionesRules.total(sinVehiculos), DecisionesRules.total(grupos) - 1)
    }

    func testLaLlaveDeUnaDecisionNoChocaEntreGrupos() {
        XCTAssertEqual(DecisionesRules.llave(.gastos, 6410), "gastos-6410")
        XCTAssertNotEqual(DecisionesRules.llave(.gastos, 5), DecisionesRules.llave(.vehiculos, 5))
    }

    // MARK: Sin permiso o sin la ruta

    func testUn403OUn404SonCeroGruposYLoDemasEsError() {
        XCTAssertTrue(DecisionesRules.sinGrupos(codigoHttp: 403))
        XCTAssertTrue(DecisionesRules.sinGrupos(codigoHttp: 404))
        XCTAssertFalse(DecisionesRules.sinGrupos(codigoHttp: 401))
        XCTAssertFalse(DecisionesRules.sinGrupos(codigoHttp: 500))
        XCTAssertFalse(DecisionesRules.sinGrupos(codigoHttp: 502))
    }

    func testLaBandejaSoloFallaSiNoSePudoLeerNada() {
        // El flujo de firmas contestó 403 pero hay decisiones o evidencias: la pantalla sigue.
        XCTAssertFalse(BandejaRules.fallaTodo(revisionesLeidas: false, firmasFallaron: true, decisionesLeidas: 2))
        XCTAssertFalse(BandejaRules.fallaTodo(revisionesLeidas: true, firmasFallaron: true, decisionesLeidas: 0))
        XCTAssertFalse(BandejaRules.fallaTodo(revisionesLeidas: false, firmasFallaron: false, decisionesLeidas: 0))
        XCTAssertTrue(BandejaRules.fallaTodo(revisionesLeidas: false, firmasFallaron: true, decisionesLeidas: 0))
    }

    func testLasDecisionesCuentanParaQueLaBandejaNoEsteVacia() {
        let sinEvidencias = BandejaRules.separar([])
        XCTAssertFalse(BandejaRules.hayAlgo(filas: 0, evidencias: sinEvidencias, viaticos: 0, gastos: 0))
        XCTAssertFalse(BandejaRules.hayAlgo(filas: 0, evidencias: sinEvidencias, viaticos: 0, gastos: 0, decisiones: 0))
        XCTAssertTrue(BandejaRules.hayAlgo(filas: 0, evidencias: sinEvidencias, viaticos: 0, gastos: 0, decisiones: 1))
    }

    // MARK: Solo en línea

    func testVehiculosYHerramientaNuncaVanALaColaSinConexion() {
        // Encoladas llegarían horas después sobre algo que otro ya decidió, y nadie vería el 400/409.
        XCTAssertTrue(ApiClient.isNeverQueued(path: "vehicles/9501/approve"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "tool-requests/6301/approve"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "tool-requests/6301/reject"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "/tool-requests/6301/Reject/"))
    }

    func testElGastoSigueEncolandoseDesdeSuPantallaPeroNoDesdeLaBandeja() {
        // Desde «Gastos» la ruta se encola (hay otra prueba que lo cuida): no cambia.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "expenses/6410/approve"))
        XCTAssertTrue(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: false, path: "expenses/6410/approve"))
        // Desde la bandeja se pide «solo en línea» por petición: ni con esa ruta espera en la cola.
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: true, path: "expenses/6410/approve"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "patch", soloEnLinea: true, path: "expenses/6410/approve"))
        // Las lecturas nunca se encolan y lo que ya era «solo en línea» lo sigue siendo.
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "GET", soloEnLinea: false, path: "me/decisiones"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: false, path: "vehicles/9501/approve"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "tool-requests/6301/reject"))
        // Lo demás de gastos sigue igual.
        XCTAssertTrue(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "expenses"))
    }

    func testLaMarcaDeSoloEnLineaSeLeeDeLaPeticion() throws {
        let url = try XCTUnwrap(URL(string: "https://api.nexara.test/api/expenses/6410/approve"))
        var normal = URLRequest(url: url)
        normal.httpMethod = "PATCH"
        XCTAssertFalse(ApiClient.esSoloEnLinea(normal))

        var marcada = normal
        ApiClient.marcarSoloEnLinea(&marcada)
        XCTAssertTrue(ApiClient.esSoloEnLinea(marcada))
        XCTAssertNotNil(marcada.value(forHTTPHeaderField: ApiClient.cabeceraSoloEnLinea))
        // Quitarla (lo que hace `performOnce` antes de enviar) la deja como una petición normal.
        marcada.setValue(nil, forHTTPHeaderField: ApiClient.cabeceraSoloEnLinea)
        XCTAssertFalse(ApiClient.esSoloEnLinea(marcada))
    }

    // MARK: El demo

    private func llamar(_ metodo: String, _ ruta: String, _ cuerpo: [String: Any]? = nil) throws -> DemoReply {
        var data: Data?
        if let cuerpo { data = try JSONSerialization.data(withJSONObject: cuerpo) }
        return DemoStore.shared.route(method: metodo, path: ruta, query: [:], body: data)
    }

    private func decisionesDelDemo() throws -> [GrupoDecision] {
        let respuesta = try llamar("GET", "me/decisiones")
        XCTAssertEqual(respuesta.status, 200)
        return try JSONDecoder().decode(DecisionesRespuesta.self, from: respuesta.data).grupos
    }

    func testElDemoTraeLosGruposYLoDecididoDejaDeSalir() throws {
        DemoStore.shared.reset()
        let grupos = try decisionesDelDemo()
        XCTAssertEqual(grupos.map(\.clave), [.gastos, .vehiculos, .herramientas, .cotizaciones])

        // Cada grupo trae lo que ya tienen las pantallas del demo; las cotizaciones solo se revisan.
        let gastos = try XCTUnwrap(grupos.first { $0.clave == .gastos })
        XCTAssertTrue(gastos.elementos.allSatisfy(\.aprobable))
        XCTAssertGreaterThan(gastos.importeCentavos ?? 0, 0)
        let cotizaciones = try XCTUnwrap(grupos.first { $0.clave == .cotizaciones })
        XCTAssertEqual(cotizaciones.elementos.map(\.id), [7309])
        XCTAssertEqual(cotizaciones.elementos.first?.aprobable, false)

        // Autorizar un gasto con la ruta y el cuerpo de la bandeja: la siguiente lectura ya no lo trae.
        let gasto = try XCTUnwrap(gastos.elementos.first)
        let ruta = try XCTUnwrap(DecisionesRules.ruta(clave: .gastos, id: gasto.id, aprobar: true, motivo: nil))
        XCTAssertEqual(try llamar(ruta.metodo.rawValue, ruta.ruta, ruta.cuerpo).status, 200)
        let despuesDelGasto = try decisionesDelDemo()
        let gastosDespues = despuesDelGasto.first { $0.clave == .gastos }
        XCTAssertFalse(gastosDespues?.elementos.contains { $0.id == gasto.id } ?? false)
        XCTAssertEqual(gastosDespues?.cantidad ?? 0, gastos.cantidad - 1)

        // Rechazar un préstamo de vehículo.
        let vehiculos = try XCTUnwrap(grupos.first { $0.clave == .vehiculos })
        let vehiculo = try XCTUnwrap(vehiculos.elementos.first)
        let rutaVehiculo = try XCTUnwrap(
            DecisionesRules.ruta(clave: .vehiculos, id: vehiculo.id, aprobar: false, motivo: "Ya está apartado")
        )
        XCTAssertEqual(try llamar(rutaVehiculo.metodo.rawValue, rutaVehiculo.ruta, rutaVehiculo.cuerpo).status, 200)
        let vehiculosDespues = try decisionesDelDemo().first { $0.clave == .vehiculos }
        XCTAssertFalse(vehiculosDespues?.elementos.contains { $0.id == vehiculo.id } ?? false)

        // Aprobar una herramienta (POST sin cuerpo).
        let herramientas = try XCTUnwrap(grupos.first { $0.clave == .herramientas })
        let herramienta = try XCTUnwrap(herramientas.elementos.first)
        let rutaHerramienta = try XCTUnwrap(
            DecisionesRules.ruta(clave: .herramientas, id: herramienta.id, aprobar: true, motivo: nil)
        )
        XCTAssertEqual(try llamar(rutaHerramienta.metodo.rawValue, rutaHerramienta.ruta, rutaHerramienta.cuerpo).status, 200)
        let herramientasDespues = try decisionesDelDemo().first { $0.clave == .herramientas }
        XCTAssertFalse(herramientasDespues?.elementos.contains { $0.id == herramienta.id } ?? false)
    }
}
