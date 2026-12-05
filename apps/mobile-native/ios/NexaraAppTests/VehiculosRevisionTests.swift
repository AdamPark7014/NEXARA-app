import XCTest
@testable import NexaraApp

// MARK: - Pruebas de la captura guiada de vehículos, la bandeja «Revisión» y los candados de dinero (04-12-2026)
//
// Reglas puras: quién ve «Marcar como pagado» en un viático, quién aprueba un gasto (nadie el suyo; lo de más de
// $5,000, dirección), los textos de la bandeja «Revisión» y del bloque «Vehículo» de la actividad, el flujo de
// 5 pasos de la captura guiada (qué falta y por qué), el avance guardado en el teléfono y las rutas del demo.
// Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI (la app arranca en modo demo).

@MainActor
final class VehiculosRevisionTests: XCTestCase {

    /// 4 dic 2026, 09:41 en México (UTC-6).
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-04T15:41:00Z")!

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    private let hallazgoJson = """
    {"id":8101,"controlId":7301,"zona":"puerta","etiquetaZona":"Puerta delantera derecha",
     "descripcion":"Rayón largo","severidad":"media","confianza":0.87,"fotoSalidaUrl":"a","fotoDevolucionUrl":"b",
     "estatus":"PROPUESTO","createdAt":"2026-12-03T23:40:00.000Z",
     "control":{"id":7301,"nombreVehiculo":"Hilux vieja","placasVehiculo":"OLD-000-X",
       "fechaFin":"2026-12-04T15:30:00.000Z",
       "vehiculo":{"id":14,"nombre":"Toyota Hilux","placas":"DEM-321-D"},
       "solicitante":{"id":102,"nombre":"Diego Ramírez"},
       "encargado":{"id":103,"nombre":"Fernanda Cruz"},
       "actividad":{"id":5145,"anNumber":"AN-0145","titulo":"Cableado"}}}
    """

    private let incidenciaJson = """
    {"id":8201,"tipo":"DANO","descripcion":"Parabrisas estrellado","estatus":"ABIERTA","quienPaga":"RESPONSABLE",
     "cobroEstatus":"PENDIENTE","costoEstimado":3500,"costoReal":null,"fotos":[],
     "createdAt":"2026-12-02T18:00:00.000Z",
     "vehiculo":{"id":11,"nombre":"Ford Ranger","placas":"DEM-123-A"},
     "responsable":{"id":104,"nombre":"Javier Morales"}}
    """

    // MARK: Viáticos: quién paga

    func testSoloContabilidadMarcaPagadoUnViatico() {
        XCTAssertTrue(ViaticoPagoRules.administraContabilidad(isSuperAdmin: true, permisos: []))
        XCTAssertTrue(ViaticoPagoRules.administraContabilidad(isSuperAdmin: false, permisos: ["contabilidad.manage"]))
        XCTAssertTrue(ViaticoPagoRules.administraContabilidad(isSuperAdmin: false, permisos: [" CONTABILIDAD.MANAGE "]))
        // Administrar viáticos alcanza para aprobar, no para pagar.
        XCTAssertFalse(ViaticoPagoRules.administraContabilidad(isSuperAdmin: false, permisos: ["viatics.manage"]))
        XCTAssertFalse(ViaticoPagoRules.administraContabilidad(isSuperAdmin: false, permisos: ["console.admin"]))
        XCTAssertFalse(ViaticoPagoRules.administraContabilidad(isSuperAdmin: false, permisos: []))
    }

    func testElBotonDePagarSoloSaleConViaticoAprobadoYPermiso() {
        XCTAssertTrue(ViaticoPagoRules.puedePagar(estaAprobado: true, administraContabilidad: true))
        XCTAssertFalse(ViaticoPagoRules.puedePagar(estaAprobado: false, administraContabilidad: true))
        XCTAssertFalse(ViaticoPagoRules.puedePagar(estaAprobado: true, administraContabilidad: false))
    }

    func testSinPermisoParaPagarSeDiceQuienLoHaceEnVezDeDejarUnHueco() {
        XCTAssertTrue(ViaticoPagoRules.avisaQuePagaContabilidad(estaAprobado: true, administraViaticos: true, administraContabilidad: false))
        XCTAssertFalse(ViaticoPagoRules.avisaQuePagaContabilidad(estaAprobado: true, administraViaticos: true, administraContabilidad: true))
        XCTAssertFalse(ViaticoPagoRules.avisaQuePagaContabilidad(estaAprobado: false, administraViaticos: true, administraContabilidad: false))
        XCTAssertFalse(ViaticoPagoRules.avisaQuePagaContabilidad(estaAprobado: true, administraViaticos: false, administraContabilidad: false))
    }

    // MARK: Gastos: quién aprueba

    private func gasto(monto: String, usuarioId: Int? = nil, creadoPor: Int? = nil) -> Gasto {
        var g = Gasto(
            idServidor: 1,
            concepto: "Papelería",
            montoSolicitado: monto,
            estatusPago: "Pendiente",
            usuario: usuarioId.map { GastoPersona(id: $0) },
            createdBy: creadoPor.map { GastoPersona(id: $0) }
        )
        g.usuarioId = usuarioId
        return g
    }

    func testNadieApruebaUnGastoSuyoNiLoQueRegistro() {
        let propio = gasto(monto: "100.00", usuarioId: 7)
        XCTAssertEqual(
            GastosRules.motivoParaNoAprobar(propio, miUsuarioId: 7, esDireccion: false),
            "Nadie aprueba un gasto suyo: pídele a otra persona que lo apruebe."
        )
        // Dirección tampoco aprueba el suyo.
        XCTAssertNotNil(GastosRules.motivoParaNoAprobar(propio, miUsuarioId: 7, esDireccion: true))
        // Lo que yo registré para otra persona también cuenta como mío.
        let registrado = gasto(monto: "100.00", usuarioId: 9, creadoPor: 7)
        XCTAssertNotNil(GastosRules.motivoParaNoAprobar(registrado, miUsuarioId: 7, esDireccion: false))
        // El de otra persona sí.
        XCTAssertNil(GastosRules.motivoParaNoAprobar(propio, miUsuarioId: 8, esDireccion: false))
        XCTAssertNil(GastosRules.motivoParaNoAprobar(propio, miUsuarioId: nil, esDireccion: false))
    }

    func testLoDeMasDeCincoMilPesosLoApruebaDireccion() {
        let justo = gasto(monto: "5000.00", usuarioId: 7)
        let pasado = gasto(monto: "5000.01", usuarioId: 7)
        XCTAssertNil(GastosRules.motivoParaNoAprobar(justo, miUsuarioId: 8, esDireccion: false))
        XCTAssertEqual(
            GastosRules.motivoParaNoAprobar(pasado, miUsuarioId: 8, esDireccion: false),
            "Los gastos de más de $5,000 los aprueba dirección."
        )
        XCTAssertNil(GastosRules.motivoParaNoAprobar(pasado, miUsuarioId: 8, esDireccion: true))
        // Un importe que no se entiende no inventa un motivo.
        XCTAssertNil(GastosRules.motivoParaNoAprobar(gasto(monto: "abc"), miUsuarioId: 8, esDireccion: false))
        XCTAssertEqual(GastosRules.topeSinDireccionCentavos, 500_000)
    }

    // MARK: «Revisión»: quién la ve y cómo se dice

    func testLaBandejaEsDeQuienTieneVehiclesReview() {
        XCTAssertTrue(RevisionVehiculosRules.puedeRevisar(isSuperAdmin: true, permisos: []))
        XCTAssertTrue(RevisionVehiculosRules.puedeRevisar(isSuperAdmin: false, permisos: ["vehicles.review"]))
        XCTAssertTrue(RevisionVehiculosRules.puedeRevisar(isSuperAdmin: false, permisos: ["VEHICLES.REVIEW"]))
        XCTAssertFalse(RevisionVehiculosRules.puedeRevisar(isSuperAdmin: false, permisos: ["vehicles.view", "vehicles.request"]))
        XCTAssertFalse(RevisionVehiculosRules.puedeRevisar(nil))
        XCTAssertTrue(RevisionVehiculosRules.puedeDecidirCobro(isSuperAdmin: true))
        XCTAssertFalse(RevisionVehiculosRules.puedeDecidirCobro(isSuperAdmin: false))
    }

    func testSeveridadYRecuentos() {
        XCTAssertEqual(RevisionVehiculosRules.severidad(" GRAVE "), .grave)
        XCTAssertEqual(RevisionVehiculosRules.severidad("media"), .media)
        XCTAssertEqual(RevisionVehiculosRules.severidad("lo que sea"), .leve)
        XCTAssertEqual(RevisionVehiculosRules.severidad(nil), .leve)
        XCTAssertEqual(RevisionVehiculosRules.Severidad.media.etiquetaCorta, "Media")
        XCTAssertEqual(RevisionVehiculosRules.Severidad.grave.etiqueta, "Grave (seguridad o uso)")
        XCTAssertEqual(RevisionVehiculosRules.Severidad.grave.tono, .danger)
        XCTAssertEqual(RevisionVehiculosRules.encabezadoDanos(0), "Nada por revisar")
        XCTAssertEqual(RevisionVehiculosRules.encabezadoDanos(1), "1 daño por revisar")
        XCTAssertEqual(RevisionVehiculosRules.encabezadoDanos(3), "3 daños por revisar")
        XCTAssertNil(RevisionVehiculosRules.cobrosPorAprobarTexto(0))
        XCTAssertEqual(RevisionVehiculosRules.cobrosPorAprobarTexto(1), "1 cobro por aprobar")
        XCTAssertEqual(RevisionVehiculosRules.cobrosPorAprobarTexto(2), "2 cobros por aprobar")
        XCTAssertEqual(RevisionVehiculosRules.subtituloAcceso(porRevisar: nil), "Daños que vio la IA e incidencias abiertas")
        XCTAssertEqual(RevisionVehiculosRules.subtituloAcceso(porRevisar: 2), "2 daños por revisar")
    }

    func testUnDanoSeDiceConSuUnidadSuContextoYSuResponsable() throws {
        let h = try decodificar(HallazgoDanoVehiculo.self, hallazgoJson)
        // La ficha viva manda sobre el nombre que quedó en el control.
        XCTAssertEqual(RevisionVehiculosRules.unidadTexto(h), "Toyota Hilux")
        // Placas de la ficha · quien la llevó (el encargado manda sobre quien la pidió) · fecha en México, 24 h.
        XCTAssertEqual(RevisionVehiculosRules.contextoHallazgo(h, ahora: ahora), "DEM-321-D · Fernanda Cruz · 4 dic, 09:30")
        XCTAssertEqual(RevisionVehiculosRules.descripcionHallazgo(h), "Puerta delantera derecha: Rayón largo")
        XCTAssertEqual(RevisionVehiculosRules.actividadTexto(h), "AN-0145 · Cableado")
        XCTAssertEqual(RevisionVehiculosRules.responsableTexto(h), "Fernanda Cruz")
        XCTAssertEqual(RevisionVehiculosRules.responsableId(h), 103)
        XCTAssertEqual(RevisionVehiculosRules.confianzaTexto(h.confianza), "Confianza 87\u{00A0}%")
        XCTAssertEqual(
            RevisionVehiculosRules.resumenAccesible(h),
            "Toyota Hilux, Media (requiere taller). Puerta delantera derecha: Rayón largo"
        )
    }

    func testUnDanoSinControlNoTumbaNada() throws {
        let h = try decodificar(
            HallazgoDanoVehiculo.self,
            #"{"id":1,"severidad":"leve","createdAt":"2026-12-03T23:40:00.000Z"}"#
        )
        XCTAssertEqual(RevisionVehiculosRules.unidadTexto(h), "Unidad")
        XCTAssertEqual(RevisionVehiculosRules.contextoHallazgo(h, ahora: ahora), "3 dic, 17:40")
        XCTAssertEqual(RevisionVehiculosRules.responsableTexto(h), "quien llevó la unidad")
        XCTAssertNil(RevisionVehiculosRules.responsableId(h))
        XCTAssertNil(RevisionVehiculosRules.actividadTexto(h))
        XCTAssertNil(RevisionVehiculosRules.confianzaTexto(nil))
        XCTAssertNil(RevisionVehiculosRules.confianzaTexto(1.5))
        XCTAssertEqual(RevisionVehiculosRules.descripcionHallazgo(h), "")
    }

    func testElCostoEscritoSeEntiendeComoLoEscribeLaGente() {
        XCTAssertEqual(RevisionVehiculosRules.costoOpcional("1,250.50"), 1250.5)
        XCTAssertEqual(RevisionVehiculosRules.costoOpcional("$1250"), 1250)
        XCTAssertNil(RevisionVehiculosRules.costoOpcional(""))
        XCTAssertNil(RevisionVehiculosRules.costoOpcional("abc"))
        XCTAssertNil(RevisionVehiculosRules.costoOpcional("-5"))
        // Vacío vale (es opcional); basura y de más decimales, no.
        XCTAssertTrue(RevisionVehiculosRules.costoValido(""))
        XCTAssertTrue(RevisionVehiculosRules.costoValido("   "))
        XCTAssertTrue(RevisionVehiculosRules.costoValido("3500"))
        XCTAssertFalse(RevisionVehiculosRules.costoValido("abc"))
        XCTAssertFalse(RevisionVehiculosRules.costoValido("12.555"))
    }

    func testNadaEstaApagadoSinDecirPorQue() {
        XCTAssertNil(RevisionVehiculosRules.faltaParaConfirmar(costo: ""))
        XCTAssertNil(RevisionVehiculosRules.faltaParaConfirmar(costo: "1,250.50"))
        XCTAssertEqual(
            RevisionVehiculosRules.faltaParaConfirmar(costo: "abc"),
            "Escribe el costo como un importe, por ejemplo 1,250.50"
        )
        XCTAssertEqual(RevisionVehiculosRules.faltaParaDescartar(motivo: nil), "Elige por qué se descarta.")
        XCTAssertEqual(RevisionVehiculosRules.faltaParaDescartar(motivo: "  "), "Elige por qué se descarta.")
        XCTAssertNil(RevisionVehiculosRules.faltaParaDescartar(motivo: "YA_ESTABA"))
    }

    func testLasOpcionesSonLasQueAceptaLaApi() {
        XCTAssertEqual(
            RevisionVehiculosRules.motivosDescarte.map { $0.valor },
            ["YA_ESTABA", "REFLEJO_O_SUCIEDAD", "NO_ES_DANO", "OTRO"]
        )
        XCTAssertEqual(RevisionVehiculosRules.quienPaga.map { $0.valor }, ["EMPRESA", "RESPONSABLE", "SEGURO"])
        XCTAssertEqual(RevisionVehiculosRules.quienPagaPorOmision, "EMPRESA")
        // «Responsable (lo aprueba dirección)» sobra en una fila.
        XCTAssertEqual(RevisionVehiculosRules.etiquetaQuienPaga("RESPONSABLE"), "Responsable")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaQuienPaga("SEGURO"), "Seguro")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaQuienPaga("OTRO_RARO"), "OTRO_RARO")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaQuienPaga(nil), "—")
    }

    // MARK: Incidencias

    func testUnaIncidenciaSeDiceConCostoResponsableYCobro() throws {
        let i = try decodificar(IncidenciaVehiculo.self, incidenciaJson)
        XCTAssertEqual(RevisionVehiculosRules.unidadDeIncidencia(i), "Ford Ranger · DEM-123-A")
        XCTAssertEqual(RevisionVehiculosRules.detalleIncidencia(i), "Parabrisas estrellado · Responsable: Javier Morales")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaTipo(i.tipo), "Daño")
        XCTAssertEqual(RevisionVehiculosRules.costoTexto(i), "$3,500.00")
        XCTAssertEqual(RevisionVehiculosRules.cobroTexto(i), "Cobro por aprobar")
        XCTAssertEqual(RevisionVehiculosRules.pagaTexto(i), "Paga: Responsable · Cobro por aprobar")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaEstatus(i.estatus), "Abierta")
        XCTAssertEqual(RevisionVehiculosRules.accionSiguiente(i.estatus), "A reparación")
        XCTAssertEqual(RevisionVehiculosRules.cobrosPendientes([i]), 1)
    }

    func testElCostoRealManda_ySinCifraNoSeInventaCero() throws {
        let real = try decodificar(
            IncidenciaVehiculo.self,
            #"{"id":2,"tipo":"FALLA","estatus":"CERRADA","costoEstimado":2600,"costoReal":2890}"#
        )
        XCTAssertEqual(RevisionVehiculosRules.costoTexto(real), "$2,890.00")
        let sin = try decodificar(IncidenciaVehiculo.self, #"{"id":3,"tipo":"MULTA","estatus":"ABIERTA"}"#)
        XCTAssertNil(RevisionVehiculosRules.costoTexto(sin))
        XCTAssertNil(RevisionVehiculosRules.cobroTexto(sin))
        XCTAssertEqual(RevisionVehiculosRules.unidadDeIncidencia(sin), "Sin unidad")
        XCTAssertEqual(RevisionVehiculosRules.pagaTexto(sin), "Paga: —")
    }

    func testLasIncidenciasAvanzanHastaCerrarYLasCerradasSeEsconden() throws {
        XCTAssertEqual(RevisionVehiculosRules.siguienteEstatus("ABIERTA"), "EN_REPARACION")
        XCTAssertEqual(RevisionVehiculosRules.siguienteEstatus("EN_REPARACION"), "CERRADA")
        XCTAssertNil(RevisionVehiculosRules.siguienteEstatus("CERRADA"))
        XCTAssertEqual(RevisionVehiculosRules.accionSiguiente("EN_REPARACION"), "Cerrar")
        XCTAssertNil(RevisionVehiculosRules.accionSiguiente("CERRADA"))
        XCTAssertEqual(RevisionVehiculosRules.etiquetaEstatus("EN_REPARACION"), "En reparación")
        XCTAssertEqual(RevisionVehiculosRules.tonoEstatus("CERRADA"), .neutral)
        XCTAssertEqual(RevisionVehiculosRules.tonoEstatus("EN_REPARACION"), .info)
        XCTAssertEqual(RevisionVehiculosRules.tonoEstatus("ABIERTA"), .warning)
        XCTAssertEqual(RevisionVehiculosRules.avisoAvance("EN_REPARACION"), "Incidencia en reparación")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaTipo("XYZ"), "XYZ")
        XCTAssertEqual(RevisionVehiculosRules.etiquetaTipo(nil), "Incidencia")

        let abierta = try decodificar(IncidenciaVehiculo.self, #"{"id":1,"estatus":"ABIERTA"}"#)
        let cerrada = try decodificar(IncidenciaVehiculo.self, #"{"id":2,"estatus":"CERRADA"}"#)
        XCTAssertEqual(RevisionVehiculosRules.visibles([abierta, cerrada], verCerradas: false).map { $0.id }, [1])
        XCTAssertEqual(RevisionVehiculosRules.visibles([abierta, cerrada], verCerradas: true).map { $0.id }, [1, 2])
    }

    // MARK: Bloque «Vehículo» de la actividad

    private let usoDevueltoJson = """
    {"id":7301,"estatus":"Devuelto","aprobacion":"Aprobado","capturaVersion":2,
     "unidad":{"id":14,"nombre":"Toyota Hilux","placas":"DEM-321-D"},
     "solicitante":{"id":102,"nombre":"Diego Ramírez"},"encargado":null,
     "regresoPrevisto":"2026-12-04T00:00:00.000Z",
     "salida":{"en":"2026-12-03T14:30:00.000Z","km":88120,"combustiblePct":75,"fotos":[],"videoUrl":null},
     "devolucion":{"en":"2026-12-04T00:05:00.000Z","km":88240,"combustiblePct":50,"fotos":[],"videoUrl":null},
     "kmRecorridos":120,"kmEsperados":110,
     "alertasKm":[{"tipo":"KM_DE_MAS","km":10,"mensaje":"Recorrió 10 km más de lo esperado.","en":"2026-12-04T00:05:00.000Z"}],
     "danos":{"estatus":"PROPUESTO","propuestos":2,"confirmados":1},
     "incidencias":[{"id":1,"tipo":"FALLA","estatus":"CERRADA","descripcion":"x","quienPaga":"EMPRESA","costo":100}],
     "costoIncidencias":2890,"costoViaje":1180.5}
    """

    private let usoFueraJson = """
    {"id":7310,"estatus":"En uso","unidad":{"id":12,"nombre":"Nissan NP300","placas":"DEM-456-B"},
     "solicitante":{"id":104,"nombre":"Javier Morales"},"encargado":{"id":104,"nombre":"Javier Morales"},
     "regresoPrevisto":"2026-12-04T00:00:00.000Z",
     "salida":{"en":"2026-12-04T14:50:00.000Z","km":63120,"combustiblePct":50},"devolucion":null,
     "kmRecorridos":null,"kmEsperados":80,"alertasKm":[],"danos":{"estatus":null,"propuestos":0,"confirmados":0},
     "incidencias":[],"costoIncidencias":null,"costoViaje":null}
    """

    func testElBloqueDeUnaUnidadDevueltaDiceTodoLoDeLaSalidaAlRegreso() throws {
        let uso = try decodificar(UsoVehiculoActividad.self, usoDevueltoJson)
        XCTAssertEqual(VehiculoDeActividadRules.estadoTexto(uso), "Devuelto")
        XCTAssertEqual(VehiculoDeActividadRules.estadoTono(uso), .success)
        XCTAssertEqual(VehiculoDeActividadRules.unidadTexto(uso), "Toyota Hilux")
        XCTAssertEqual(VehiculoDeActividadRules.placasTexto(uso), "DEM-321-D")
        // Sin encargado, responde quien la pidió.
        XCTAssertEqual(VehiculoDeActividadRules.respondeTexto(uso), "Diego Ramírez")
        XCTAssertEqual(VehiculoDeActividadRules.salidaTexto(uso, ahora: ahora), "3 dic, 08:30 · 88,120 km")
        XCTAssertEqual(VehiculoDeActividadRules.regresoTexto(uso, ahora: ahora), "3 dic, 18:05 · 88,240 km")
        XCTAssertEqual(VehiculoDeActividadRules.recorridoTexto(uso), "120 km de 110 km esperados")
        XCTAssertEqual(VehiculoDeActividadRules.costoViajeTexto(uso), "$1,180.50")
        XCTAssertEqual(VehiculoDeActividadRules.avisosKm(uso), ["Recorrió 10 km más de lo esperado."])
        XCTAssertEqual(VehiculoDeActividadRules.danosPorRevisarTexto(VehiculoDeActividadRules.danosPorRevisar(uso)), "2 daños por revisar")
        XCTAssertEqual(VehiculoDeActividadRules.danosConfirmadosTexto(VehiculoDeActividadRules.danosConfirmados(uso)), "1 confirmado")
        XCTAssertEqual(VehiculoDeActividadRules.incidenciasTexto(uso), "1 incidencia · $2,890.00")
        XCTAssertTrue(VehiculoDeActividadRules.tieneDanosOIncidencias(uso))
        XCTAssertFalse(VehiculoDeActividadRules.sigueFuera(uso))
    }

    func testLaUnidadQueSigueFueraLoDiceYRecuerdaElRegreso() throws {
        let uso = try decodificar(UsoVehiculoActividad.self, usoFueraJson)
        XCTAssertTrue(VehiculoDeActividadRules.sigueFuera(uso))
        XCTAssertEqual(VehiculoDeActividadRules.estadoTexto(uso), "En uso")
        XCTAssertEqual(VehiculoDeActividadRules.estadoTono(uso), .brand)
        XCTAssertEqual(VehiculoDeActividadRules.respondeTexto(uso), "Javier Morales")
        XCTAssertEqual(VehiculoDeActividadRules.salidaTexto(uso, ahora: ahora), "4 dic, 08:50 · 63,120 km")
        // Sin regreso todavía: el previsto.
        XCTAssertEqual(VehiculoDeActividadRules.regresoTexto(uso, ahora: ahora), "Previsto 3 dic, 18:00")
        // Sin km recorridos no se inventa una cifra.
        XCTAssertEqual(VehiculoDeActividadRules.recorridoTexto(uso), "—")
        XCTAssertNil(VehiculoDeActividadRules.costoViajeTexto(uso))
        XCTAssertNil(VehiculoDeActividadRules.incidenciasTexto(uso))
        XCTAssertFalse(VehiculoDeActividadRules.tieneDanosOIncidencias(uso))
        XCTAssertTrue(VehiculoDeActividadRules.recordatorioFuera.contains("sigue en uso"))
        XCTAssertTrue(VehiculoDeActividadRules.recordatorioFuera.contains("Registrar regreso"))
        XCTAssertFalse(VehiculoDeActividadRules.recordatorioFuera.localizedCaseInsensitiveContains("fuera"))
    }

    func testSinUnidadElBloqueNoPintaNada() throws {
        XCTAssertFalse(VehiculoDeActividadRules.hayQueMostrar(nil))
        XCTAssertFalse(VehiculoDeActividadRules.hayQueMostrar([]))
        let uso = try decodificar(UsoVehiculoActividad.self, usoFueraJson)
        XCTAssertTrue(VehiculoDeActividadRules.hayQueMostrar([uso]))
        // La API puede mandar `usos` vacío o la actividad sin ellos.
        let vacio = try decodificar(VehiculosDeActividad.self, #"{"actividad":{"id":1},"usos":[]}"#)
        XCTAssertFalse(VehiculoDeActividadRules.hayQueMostrar(vacio.usos))
        let sinUsos = try decodificar(VehiculosDeActividad.self, #"{"actividad":{"id":1}}"#)
        XCTAssertFalse(VehiculoDeActividadRules.hayQueMostrar(sinUsos.usos))
    }

    // MARK: Captura guiada: los 5 pasos

    func testLosCincoPasosSonLosDeSiempreYElServidorSoloPoneSusTextos() {
        let pasos = CapturaGuiadaFlujoRules.pasos(servidor: [])
        XCTAssertEqual(pasos.map { $0.id }, ["vuelta", "asientos-traseros", "asientos-delanteros", "tablero", "km-gasolina"])
        XCTAssertEqual(pasos.map { $0.numero }, [1, 2, 3, 4, 5])
        XCTAssertTrue(pasos[0].esVideo)
        XCTAssertNil(pasos[0].slot)
        XCTAssertEqual(pasos[0].icono, "video")
        XCTAssertEqual(pasos[1].slot, "asientos-traseros")
        XCTAssertFalse(pasos[3].esLecturaKm)
        XCTAssertTrue(pasos[4].esLecturaKm)
        XCTAssertEqual(pasos[4].slot, CapturaGuiadaRules.slotKmGasolina)

        let remoto = CapturaGuiadaRules.Paso(paso: 2, id: "asientos-traseros", etiqueta: "Asiento de atrás", instruccion: "  ")
        let conTextos = CapturaGuiadaFlujoRules.pasos(servidor: [remoto])
        XCTAssertEqual(conTextos[1].etiqueta, "Asiento de atrás")
        // Una instrucción en blanco no pisa la de siempre.
        XCTAssertEqual(conTextos[1].instruccion, CapturaGuiadaRules.pasos[1].instruccion)
        XCTAssertEqual(conTextos[2].etiqueta, "Asientos delanteros")
    }

    func testElProgresoDiceEnQuePasoVa() {
        XCTAssertEqual(CapturaGuiadaFlujoRules.progresoTexto(indice: 0, total: 5), "Paso 1 de 5")
        XCTAssertEqual(CapturaGuiadaFlujoRules.progresoTexto(indice: 1, total: 5), "Paso 2 de 5")
        XCTAssertEqual(CapturaGuiadaFlujoRules.progresoTexto(indice: 9, total: 5), "Paso 5 de 5")
        XCTAssertEqual(CapturaGuiadaFlujoRules.progresoTexto(indice: -2, total: 5), "Paso 1 de 5")
    }

    func testCadaPasoDiceQueLeFaltaParaContinuar() {
        let pasos = CapturaGuiadaFlujoRules.pasos(servidor: [])
        var avance = CapturaGuiadaFlujoRules.Avance()
        XCTAssertFalse(CapturaGuiadaFlujoRules.completo(pasos[0], avance))
        XCTAssertEqual(CapturaGuiadaFlujoRules.motivoApagado(pasos[0], avance), "Graba la vuelta completa para continuar.")

        avance.videoListo = true
        XCTAssertTrue(CapturaGuiadaFlujoRules.completo(pasos[0], avance))
        XCTAssertNil(CapturaGuiadaFlujoRules.motivoApagado(pasos[0], avance))
        // Salida de inventario: con la vuelta grabada falta elegir la actividad.
        avance.actividadLista = false
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.motivoApagado(pasos[0], avance),
            "Elige la actividad a la que va la unidad."
        )
        avance.actividadLista = true

        XCTAssertEqual(
            CapturaGuiadaFlujoRules.motivoApagado(pasos[1], avance),
            "Toma la foto «Asientos traseros» para continuar."
        )
        avance.fotos.insert("asientos-traseros")
        XCTAssertNil(CapturaGuiadaFlujoRules.motivoApagado(pasos[1], avance))

        // Paso 5: la foto, los kilómetros y la gasolina.
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.motivoApagado(pasos[4], avance),
            "Toma la foto del kilometraje y la gasolina para continuar."
        )
        avance.fotos.insert("km-gasolina")
        XCTAssertEqual(CapturaGuiadaFlujoRules.motivoApagado(pasos[4], avance), "Confirma los kilómetros del tablero.")
        avance.odometro = "48,215"
        XCTAssertEqual(CapturaGuiadaFlujoRules.motivoApagado(pasos[4], avance), "Elige el nivel de gasolina.")
        avance.combustible = .medio
        XCTAssertNil(CapturaGuiadaFlujoRules.motivoApagado(pasos[4], avance))
        XCTAssertTrue(CapturaGuiadaFlujoRules.completo(pasos[4], avance))
    }

    func testRetomarEmpiezaDondeFaltaAlgo() {
        let pasos = CapturaGuiadaFlujoRules.pasos(servidor: [])
        var avance = CapturaGuiadaFlujoRules.Avance()
        XCTAssertEqual(CapturaGuiadaFlujoRules.primerPasoIncompleto(pasos, avance), 0)
        avance.videoListo = true
        avance.fotos = ["asientos-traseros"]
        XCTAssertEqual(CapturaGuiadaFlujoRules.primerPasoIncompleto(pasos, avance), 2)
        avance.fotos = ["asientos-traseros", "asientos-delanteros", "tablero", "km-gasolina"]
        avance.odometro = "48215"
        avance.combustible = .lleno
        // Todo completo: el último, listo para enviar.
        XCTAssertEqual(CapturaGuiadaFlujoRules.primerPasoIncompleto(pasos, avance), 4)
    }

    func testSoloHayAvanceCuandoSeCapturoAlgo() {
        XCTAssertFalse(CapturaGuiadaFlujoRules.tieneAvance(CapturaGuiadaFlujoRules.Avance()))
        XCTAssertFalse(CapturaGuiadaFlujoRules.tieneAvance(CapturaGuiadaFlujoRules.Avance(odometro: "  ")))
        XCTAssertTrue(CapturaGuiadaFlujoRules.tieneAvance(CapturaGuiadaFlujoRules.Avance(videoListo: true)))
        XCTAssertTrue(CapturaGuiadaFlujoRules.tieneAvance(CapturaGuiadaFlujoRules.Avance(fotos: ["tablero"])))
        XCTAssertTrue(CapturaGuiadaFlujoRules.tieneAvance(CapturaGuiadaFlujoRules.Avance(combustible: .vacio)))
    }

    func testSacarUnaUnidadDeInventarioPideLaActividad() {
        XCTAssertTrue(CapturaGuiadaFlujoRules.pideActividad(.salida(asignacion: 12, inventario: true)))
        XCTAssertFalse(CapturaGuiadaFlujoRules.pideActividad(.salida(asignacion: 61, inventario: false)))
        XCTAssertFalse(CapturaGuiadaFlujoRules.pideActividad(.devolucion(asignacion: 12, inventario: true)))
    }

    func testElKilometrajeSeComparaConLoQueTocaYDiceLoMismoQueLaApi() {
        XCTAssertEqual(CapturaGuiadaFlujoRules.kmAnterior(esSalida: true, odometroInicio: 100, ultimoRegistroKm: 90), 90)
        XCTAssertEqual(CapturaGuiadaFlujoRules.kmAnterior(esSalida: false, odometroInicio: 100, ultimoRegistroKm: 90), 100)
        XCTAssertEqual(CapturaGuiadaFlujoRules.kmAnterior(esSalida: false, odometroInicio: nil, ultimoRegistroKm: 90), 90)
        XCTAssertNil(CapturaGuiadaFlujoRules.kmAnterior(esSalida: true, odometroInicio: 100, ultimoRegistroKm: nil))

        let aviso = CapturaGuiadaFlujoRules.avisoKmMenor(km: 80, kmAnterior: 90)
        XCTAssertEqual(aviso, "El kilometraje (80) es menor al último registro de la unidad (90)")
        XCTAssertNil(CapturaGuiadaFlujoRules.avisoKmMenor(km: 90, kmAnterior: 90))
        XCTAssertNil(CapturaGuiadaFlujoRules.avisoKmMenor(km: nil, kmAnterior: 90))
        XCTAssertNil(CapturaGuiadaFlujoRules.avisoKmMenor(km: 80, kmAnterior: nil))
        // El aviso es el mismo texto de la validación que corre antes de mandar.
        let errores = CapturaGuiadaRules.validar(tomas: [:], video: nil, odometroKm: 80, combustible: nil, kmAnterior: 90)
        XCTAssertTrue(errores.contains(aviso ?? "?"))

        XCTAssertEqual(CapturaGuiadaFlujoRules.odometroKm("48,215"), 48215)
        XCTAssertNil(CapturaGuiadaFlujoRules.odometroKm(""))
        XCTAssertNil(CapturaGuiadaFlujoRules.odometroKm("km"))
    }

    func testLaReferenciaDelKmDiceDeDondeSaleLaComparacion() {
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.referenciaKm(esSalida: true, odometroInicio: nil, ultimoRegistroKm: 48210, km: nil),
            "Último registro de la unidad: 48,210 km"
        )
        XCTAssertNil(CapturaGuiadaFlujoRules.referenciaKm(esSalida: true, odometroInicio: nil, ultimoRegistroKm: nil, km: nil))
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.referenciaKm(esSalida: false, odometroInicio: 48210, ultimoRegistroKm: nil, km: 48332),
            "Salió con 48,210 km · recorriste 122 km"
        )
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.referenciaKm(esSalida: false, odometroInicio: 48210, ultimoRegistroKm: nil, km: nil),
            "Salió con 48,210 km"
        )
        XCTAssertNil(CapturaGuiadaFlujoRules.referenciaKm(esSalida: false, odometroInicio: nil, ultimoRegistroKm: 5, km: 6))
    }

    func testLosTextosDelFlujo() {
        XCTAssertEqual(CapturaGuiadaFlujoRules.rotuloLectura(.leyendo), "Leyendo la foto…")
        XCTAssertEqual(CapturaGuiadaFlujoRules.rotuloLectura(.leida), "Esto leímos en la foto: confírmalo")
        XCTAssertEqual(CapturaGuiadaFlujoRules.rotuloLectura(.noSePudo), "No se pudo leer la foto: escríbelo aquí")
        XCTAssertEqual(CapturaGuiadaFlujoRules.rotuloLectura(.sinFoto), "Confirma lo que dice el tablero")
        XCTAssertEqual(CapturaGuiadaFlujoRules.etiquetaActividad(id: 7, anNumber: "AN-0107", titulo: "Instalación"), "AN-0107 · Instalación")
        XCTAssertEqual(CapturaGuiadaFlujoRules.etiquetaActividad(id: 7, anNumber: "AN-0107", titulo: nil), "AN-0107")
        XCTAssertEqual(CapturaGuiadaFlujoRules.etiquetaActividad(id: 7, anNumber: nil, titulo: "  "), "Actividad 7")
        // Sin señal no se pierde nada: se dice que el avance sigue en el teléfono.
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.errorDeEnvio("Sin conexión con el servidor, revisa tu internet e inténtalo de nuevo."),
            "Sin conexión con el servidor, revisa tu internet e inténtalo de nuevo. Tu avance queda guardado en este teléfono."
        )
        XCTAssertEqual(CapturaGuiadaFlujoRules.errorDeEnvio("Falta la foto: Tablero completo"), "Falta la foto: Tablero completo")
        let guardadoEn = NxFormat.calendar.date(bySettingHour: 8, minute: 50, second: 0, of: ahora)!
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.textoRetomado(guardadoEn: guardadoEn, indice: 2, total: 5),
            "Guardado a las 08:50 · sigues en el paso 3 de 5."
        )
    }

    // MARK: Captura guiada: el video de la vuelta

    func testLaVueltaNoSePuedeDetenerAntesDelMinimoYSeDetieneSolaEnElMaximo() {
        XCTAssertFalse(CapturaGuiadaFlujoRules.puedeDetener(transcurridoSeg: 9.9))
        XCTAssertTrue(CapturaGuiadaFlujoRules.puedeDetener(transcurridoSeg: 10))
        XCTAssertFalse(CapturaGuiadaFlujoRules.debeDetenerse(transcurridoSeg: 19.9))
        XCTAssertTrue(CapturaGuiadaFlujoRules.debeDetenerse(transcurridoSeg: 20))
        XCTAssertEqual(CapturaGuiadaFlujoRules.faltanSegundos(transcurridoSeg: 0), 10)
        XCTAssertEqual(CapturaGuiadaFlujoRules.faltanSegundos(transcurridoSeg: -3), 10)
        XCTAssertEqual(CapturaGuiadaFlujoRules.faltanSegundos(transcurridoSeg: 3.2), 7)
        XCTAssertEqual(CapturaGuiadaFlujoRules.faltanSegundos(transcurridoSeg: 9.1), 1)
        XCTAssertEqual(CapturaGuiadaFlujoRules.faltanSegundos(transcurridoSeg: 10), 0)
        XCTAssertEqual(CapturaGuiadaFlujoRules.pistaGrabando(transcurridoSeg: 3.2), "Sigue caminando: faltan 7 s.")
        XCTAssertEqual(CapturaGuiadaFlujoRules.pistaGrabando(transcurridoSeg: 12), "Cuando termines la vuelta, toca detener.")
        XCTAssertEqual(CapturaGuiadaFlujoRules.pistaGrabando(transcurridoSeg: 20), "Listo, ya diste la vuelta.")
        XCTAssertEqual(CapturaGuiadaFlujoRules.relojTexto(transcurridoSeg: 7), "0:07 / 0:20")
    }

    // MARK: Avance guardado en el teléfono

    func testUnAvanceViejoYaNoSirveAntesDeQueLaApiRechaceLasFotos() {
        // La API acepta fotos de hasta 12 horas; el avance se descarta a las 11.
        XCTAssertTrue(CapturaGuiadaFlujoRules.borradorVigente(primeraCaptura: nil, ahora: ahora))
        XCTAssertTrue(CapturaGuiadaFlujoRules.borradorVigente(primeraCaptura: ahora.addingTimeInterval(-10 * 3600), ahora: ahora))
        XCTAssertFalse(CapturaGuiadaFlujoRules.borradorVigente(primeraCaptura: ahora.addingTimeInterval(-11 * 3600), ahora: ahora))
        XCTAssertFalse(CapturaGuiadaFlujoRules.borradorVigente(primeraCaptura: ahora.addingTimeInterval(-13 * 3600), ahora: ahora))
    }

    func testLaClaveDelAvanceEsUnaCarpetaSegura() {
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.clave(usuario: "42", path: "vehicles/61/start-use"),
            "42-vehicles_61_start-use"
        )
        XCTAssertEqual(
            CapturaGuiadaFlujoRules.clave(usuario: nil, path: "vehicles/inventory/3/checkout"),
            "sin-sesion-vehicles_inventory_3_checkout"
        )
        // Salida y regreso de la misma unidad no comparten carpeta.
        XCTAssertNotEqual(
            CapturaGuiadaFlujoRules.clave(usuario: "42", path: "vehicles/61/start-use"),
            CapturaGuiadaFlujoRules.clave(usuario: "42", path: "vehicles/61/end-use")
        )
    }

    private func tiendaTemporal() -> (CapturaGuiadaBorradorStore, URL) {
        let carpeta = FileManager.default.temporaryDirectory
            .appendingPathComponent("captura-\(UUID().uuidString)", isDirectory: true)
        return (CapturaGuiadaBorradorStore(base: carpeta), carpeta)
    }

    private func borrador(clave: String, capturadaEn: Date, video: VideoGuardado? = nil) -> BorradorCapturaGuiada {
        BorradorCapturaGuiada(
            clave: clave,
            guardadoEn: capturadaEn,
            indice: 2,
            odometro: "48215",
            combustible: "1/2",
            odometroEscrito: true,
            nivelEscrito: false,
            lecturaKm: 48210,
            lecturaPct: 50,
            actividadId: 5145,
            video: video,
            tomas: [
                "tablero": TomaGuardada(capturedAt: capturadaEn, lat: 19.04, lng: -98.19),
                "asientos-traseros": TomaGuardada(capturedAt: capturadaEn, lat: nil, lng: nil),
            ]
        )
    }

    func testElAvanceSeGuardaYSeRecuperaConSusArchivos() throws {
        let (tienda, carpeta) = tiendaTemporal()
        defer { try? FileManager.default.removeItem(at: carpeta) }
        let clave = "42-vehicles_61_start-use"
        let hora = Date()
        let original = borrador(clave: clave, capturadaEn: hora)
        XCTAssertFalse(tienda.existe(clave: clave))
        XCTAssertTrue(tienda.guardarImagen(Data([1, 2, 3]), slot: "tablero", clave: clave))
        XCTAssertTrue(tienda.guardar(original))
        XCTAssertTrue(tienda.existe(clave: clave))

        let cargado = try XCTUnwrap(tienda.cargar(clave: clave, ahora: hora))
        XCTAssertEqual(cargado.imagenes["tablero"], Data([1, 2, 3]))
        XCTAssertEqual(cargado.borrador.indice, 2)
        XCTAssertEqual(cargado.borrador.odometro, "48215")
        XCTAssertEqual(cargado.borrador.combustible, "1/2")
        XCTAssertEqual(cargado.borrador.actividadId, 5145)
        XCTAssertEqual(cargado.borrador.lecturaKm, 48210)
        XCTAssertEqual(cargado.borrador.tomas["tablero"]?.lat, 19.04)
        // La foto que ya no está en el disco no se promete.
        XCTAssertNil(cargado.borrador.tomas["asientos-traseros"])
        XCTAssertNil(cargado.video)

        tienda.borrar(clave: clave)
        XCTAssertFalse(tienda.existe(clave: clave))
        XCTAssertNil(tienda.cargar(clave: clave, ahora: hora))
    }

    func testElVideoSeMueveALaCarpetaDelAvance() throws {
        let (tienda, carpeta) = tiendaTemporal()
        defer { try? FileManager.default.removeItem(at: carpeta) }
        let clave = "42-vehicles_61_end-use"
        let hora = Date()
        let origen = FileManager.default.temporaryDirectory.appendingPathComponent("vuelta-\(UUID().uuidString).mp4")
        try Data(repeating: 7, count: 64).write(to: origen)

        let guardado = try XCTUnwrap(tienda.guardarVideo(desde: origen, clave: clave))
        XCTAssertEqual(guardado, tienda.urlVideo(clave))
        XCTAssertFalse(FileManager.default.fileExists(atPath: origen.path))

        let video = VideoGuardado(capturedAt: hora, duracionSeg: 14.2, bytes: 64)
        XCTAssertTrue(tienda.guardar(borrador(clave: clave, capturadaEn: hora, video: video)))
        let cargado = try XCTUnwrap(tienda.cargar(clave: clave, ahora: hora))
        XCTAssertEqual(cargado.video, guardado)
        XCTAssertEqual(cargado.borrador.video?.duracionSeg, 14.2)

        // Si el archivo del video ya no está, el avance no promete la vuelta.
        try FileManager.default.removeItem(at: guardado)
        let sinVideo = try XCTUnwrap(tienda.cargar(clave: clave, ahora: hora))
        XCTAssertNil(sinVideo.video)
        XCTAssertNil(sinVideo.borrador.video)
    }

    func testUnAvanceVencidoSeBorraSolo() throws {
        let (tienda, carpeta) = tiendaTemporal()
        defer { try? FileManager.default.removeItem(at: carpeta) }
        let clave = "42-vehicles_61_start-use"
        let hora = Date()
        let viejo = borrador(clave: clave, capturadaEn: hora.addingTimeInterval(-12 * 3600))
        XCTAssertTrue(tienda.guardar(viejo))
        XCTAssertNil(tienda.cargar(clave: clave, ahora: hora))
        XCTAssertFalse(tienda.existe(clave: clave))

        let otro = borrador(clave: "otro", capturadaEn: hora.addingTimeInterval(-13 * 3600))
        let reciente = borrador(clave: "reciente", capturadaEn: hora)
        XCTAssertTrue(tienda.guardar(otro))
        XCTAssertTrue(tienda.guardar(reciente))
        tienda.limpiarVencidos(ahora: hora)
        XCTAssertFalse(tienda.existe(clave: "otro"))
        XCTAssertTrue(tienda.existe(clave: "reciente"))
    }

    func testElAvanceSobreviveAUnCicloDeJson() throws {
        let hora = Date(timeIntervalSinceReferenceDate: 786_000_000)
        let original = borrador(clave: "k", capturadaEn: hora, video: VideoGuardado(capturedAt: hora, duracionSeg: 12, bytes: 5))
        let datos = try JSONEncoder().encode(original)
        let leido = try JSONDecoder().decode(BorradorCapturaGuiada.self, from: datos)
        XCTAssertEqual(leido, original)
        XCTAssertEqual(leido.primeraCaptura, hora)
    }

    // MARK: El interruptor

    func testLaLecturaDelInterruptorVale60Segundos() {
        let lectura = Date()
        XCTAssertFalse(CapturaGuiadaInterruptor.vigente(leidoEn: nil, ahora: lectura))
        XCTAssertTrue(CapturaGuiadaInterruptor.vigente(leidoEn: lectura, ahora: lectura.addingTimeInterval(30)))
        XCTAssertFalse(CapturaGuiadaInterruptor.vigente(leidoEn: lectura, ahora: lectura.addingTimeInterval(60)))
        // Un reloj que fue hacia atrás no da por buena una lectura de «el futuro».
        XCTAssertFalse(CapturaGuiadaInterruptor.vigente(leidoEn: lectura, ahora: lectura.addingTimeInterval(-5)))
    }

    // MARK: El estado del flujo (el demo no toca el disco)

    func testElFlujoArrancaEnElPasoUnoSinNadaCapturado() throws {
        try XCTSkipUnless(DemoMode.isActive, "El estado del flujo se prueba en modo demo: no toca el disco.")
        let modelo = CapturaGuiadaModelo(
            accion: .devolucion(asignacion: 61, inventario: false),
            vehiculo: "Ford Ranger",
            vehiculoId: 11,
            odometroInicio: 48210
        )
        XCTAssertEqual(modelo.pasos.count, 5)
        XCTAssertEqual(modelo.indice, 0)
        XCTAssertFalse(modelo.esUltimo)
        XCTAssertFalse(modelo.tieneAvance)
        XCTAssertFalse(modelo.puedeContinuar)
        XCTAssertEqual(modelo.motivoApagado, "Graba la vuelta completa para continuar.")
        // En el regreso se compara con el km con que salió.
        XCTAssertEqual(modelo.kmAnterior, 48210)
        XCTAssertEqual(modelo.referenciaKm, "Salió con 48,210 km")
    }

    func testLosCincoPasosEnElDemoDeLaVueltaAlKmYElAvisoDeKmMenor() throws {
        try XCTSkipUnless(DemoMode.isActive, "El estado del flujo se prueba en modo demo: no toca el disco.")
        let modelo = CapturaGuiadaModelo(
            accion: .devolucion(asignacion: 61, inventario: false),
            vehiculo: "Ford Ranger",
            vehiculoId: 11,
            odometroInicio: 48210
        )
        // Paso 1: la vuelta de muestra trae sus 8 cuadros.
        modelo.grabarDemo()
        XCTAssertTrue(modelo.videoListo)
        XCTAssertEqual(modelo.imagenes.count, 8)
        XCTAssertEqual(modelo.cuadros.count, 8)
        XCTAssertTrue(modelo.puedeContinuar)
        modelo.avanzar()
        XCTAssertEqual(modelo.indice, 1)
        XCTAssertEqual(CapturaGuiadaFlujoRules.progresoTexto(indice: modelo.indice, total: modelo.pasos.count), "Paso 2 de 5")

        // Pasos 2 a 4: usar la foto lleva al siguiente paso sin otro toque.
        modelo.registrarFoto(slot: "asientos-traseros", foto: DemoImages.capturedPhoto(title: "Asientos traseros"))
        XCTAssertEqual(modelo.indice, 2)
        modelo.registrarFoto(slot: "asientos-delanteros", foto: DemoImages.capturedPhoto(title: "Asientos delanteros"))
        XCTAssertEqual(modelo.indice, 3)
        modelo.registrarFoto(slot: "tablero", foto: DemoImages.capturedPhoto(title: "Tablero completo"))
        XCTAssertEqual(modelo.indice, 4)
        XCTAssertTrue(modelo.esUltimo)

        // Paso 5: la foto no avanza (falta confirmar km y gasolina).
        modelo.registrarFoto(slot: CapturaGuiadaRules.slotKmGasolina, foto: DemoImages.capturedPhoto(title: "Kilometraje"))
        XCTAssertEqual(modelo.indice, 4)
        XCTAssertEqual(modelo.motivoApagado, "Confirma los kilómetros del tablero.")
        modelo.escribirOdometro("48,332")
        XCTAssertEqual(modelo.odometro, "48332")
        XCTAssertEqual(modelo.motivoApagado, "Elige el nivel de gasolina.")
        modelo.elegirNivel(.medio)
        XCTAssertNil(modelo.motivoApagado)
        XCTAssertTrue(modelo.puedeContinuar)
        XCTAssertEqual(modelo.referenciaKm, "Salió con 48,210 km · recorriste 122 km")

        // Un km menor al de salida avisa y no deja enviar.
        modelo.escribirOdometro("48000")
        XCTAssertEqual(modelo.avisoKm, "El kilometraje (48000) es menor al último registro de la unidad (48210)")
        XCTAssertFalse(modelo.puedeContinuar)
        XCTAssertTrue(modelo.motivoApagado?.hasPrefix("El kilometraje (48000)") ?? false)

        // Atrás regresa un paso sin perder lo capturado.
        modelo.retroceder()
        XCTAssertEqual(modelo.indice, 3)
        XCTAssertNotNil(modelo.fotos["tablero"])
    }

    // MARK: El demo

    private func json(_ respuesta: DemoReply) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: respuesta.data) as? [String: Any])
    }

    func testElDemoNoPrendeElInterruptorSalvoQueSeLePida() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "vehicles/captura-guiada", query: [:], body: nil)
        XCTAssertEqual(respuesta.status, 200)
        let cuerpo = try json(respuesta)
        XCTAssertEqual(cuerpo["exigida"] as? Bool, DemoStore.demoCapturaGuiadaPrendida)
        XCTAssertEqual((cuerpo["pasos"] as? [Any])?.count, 5)
        XCTAssertEqual(cuerpo["campoVideo"] as? String, "video-vuelta")
        // Lo que manda se lee con el mismo DTO de la app.
        let info = try JSONDecoder().decode(CapturaGuiadaInfo.self, from: respuesta.data)
        XCTAssertEqual(info.esExigida, DemoStore.demoCapturaGuiadaPrendida)
        XCTAssertEqual(info.pasosParaMostrar.count, 5)
        XCTAssertEqual(info.ultimoRegistro?.km, 48210)
    }

    func testElDemoConfirmaYDescartaDanosYLaBandejaSeActualiza() throws {
        let store = DemoStore.shared
        func danos() throws -> [[String: Any]] {
            let lista = try json(store.route(method: "GET", path: "vehicles/danos", query: ["estatus": "PROPUESTO"], body: nil))
            return lista["hallazgos"] as? [[String: Any]] ?? []
        }
        func incidencias() throws -> [[String: Any]] {
            let lista = try json(store.route(method: "GET", path: "vehicles/incidencias", query: [:], body: nil))
            return lista["incidencias"] as? [[String: Any]] ?? []
        }
        let antes = try danos()
        try XCTSkipIf(antes.count < 2, "El demo ya no trae dos daños por revisar.")
        let primero = try XCTUnwrap(antes[0]["id"] as? Int)
        let segundo = try XCTUnwrap(antes[1]["id"] as? Int)

        // Descartar sin motivo es un 400 y no quita nada.
        let sinMotivo = store.route(method: "PATCH", path: "vehicles/danos/\(primero)", query: [:], body: Data(#"{"accion":"descartar"}"#.utf8))
        XCTAssertEqual(sinMotivo.status, 400)
        XCTAssertEqual(try danos().count, antes.count)

        // Descartar con motivo lo quita de la bandeja.
        let descartado = store.route(
            method: "PATCH",
            path: "vehicles/danos/\(primero)",
            query: [:],
            body: Data(#"{"accion":"descartar","motivo":"REFLEJO_O_SUCIEDAD"}"#.utf8)
        )
        XCTAssertEqual(descartado.status, 200)
        XCTAssertEqual(try danos().count, antes.count - 1)

        // Confirmar abre una incidencia con su costo y, si paga el responsable, un cobro por aprobar.
        let incidenciasAntes = try incidencias().count
        let confirmado = store.route(
            method: "PATCH",
            path: "vehicles/danos/\(segundo)",
            query: [:],
            body: Data(#"{"accion":"confirmar","quienPaga":"RESPONSABLE","costoEstimado":1250.5}"#.utf8)
        )
        XCTAssertEqual(confirmado.status, 200)
        XCTAssertEqual(try danos().count, antes.count - 2)
        let ahoraIncidencias = try incidencias()
        XCTAssertEqual(ahoraIncidencias.count, incidenciasAntes + 1)
        let nueva = try XCTUnwrap(ahoraIncidencias.first)
        XCTAssertEqual(nueva["tipo"] as? String, "DANO")
        XCTAssertEqual(nueva["cobroEstatus"] as? String, "PENDIENTE")
        XCTAssertEqual(nueva["costoEstimado"] as? Double, 1250.5)

        // La incidencia nueva se lee con el mismo DTO de la app y avanza de estatus.
        let id = try XCTUnwrap(nueva["id"] as? Int)
        let avance = store.route(method: "PATCH", path: "vehicles/incidencias/\(id)", query: [:], body: Data(#"{"estatus":"EN_REPARACION"}"#.utf8))
        XCTAssertEqual(avance.status, 200)
        let leida = try JSONDecoder().decode(IncidenciaVehiculo.self, from: avance.data)
        XCTAssertEqual(leida.estatus, "EN_REPARACION")
        let cobro = store.route(method: "PATCH", path: "vehicles/incidencias/\(id)/cobro", query: [:], body: Data(#"{"decision":"APROBADO"}"#.utf8))
        XCTAssertEqual(cobro.status, 200)
        XCTAssertEqual(try JSONDecoder().decode(IncidenciaVehiculo.self, from: cobro.data).cobroEstatus, "APROBADO")

        // Un daño que no existe es un 404.
        XCTAssertEqual(store.route(method: "PATCH", path: "vehicles/danos/1", query: [:], body: Data(#"{"accion":"descartar","motivo":"OTRO"}"#.utf8)).status, 404)
    }

    func testElDemoDaElBloqueVehiculoSoloDondeHuboUnidad() throws {
        let store = DemoStore.shared
        let fuera = try JSONDecoder().decode(
            VehiculosDeActividad.self,
            from: store.route(method: "GET", path: "vehicles/por-actividad/5154", query: [:], body: nil).data
        )
        let uso = try XCTUnwrap(fuera.usos?.first)
        XCTAssertEqual(fuera.usos?.count, 1)
        XCTAssertTrue(uso.sigueFuera)
        XCTAssertEqual(VehiculoDeActividadRules.estadoTexto(uso), "En uso")

        let sinUnidad = try JSONDecoder().decode(
            VehiculosDeActividad.self,
            from: store.route(method: "GET", path: "vehicles/por-actividad/5146", query: [:], body: nil).data
        )
        XCTAssertFalse(VehiculoDeActividadRules.hayQueMostrar(sinUnidad.usos))
    }
}
