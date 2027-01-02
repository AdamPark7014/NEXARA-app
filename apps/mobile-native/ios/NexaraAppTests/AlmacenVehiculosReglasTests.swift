import XCTest
@testable import NexaraApp

// MARK: - Pruebas de Almacén, Herramientas y Vehículos (ronda 1 del capataz, 03-12-2026)
//
// Cubren las reglas puras que cambiaron al corregir las pantallas: lo que dice cada fila de Almacén,
// las fechas sin año cuando es el actual, el estado real de un vehículo (nunca «Solicitud» sobre uno
// en uso ni «pendiente» y «disponible» a la vez) y los formatos de kilometraje y gasolina.
// Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class AlmacenVehiculosReglasTests: XCTestCase {

    // MARK: Almacén

    private func nivel(_ json: String) throws -> StockNivel {
        try JSONDecoder().decode(StockNivel.self, from: Data(json.utf8))
    }

    func testCantidad_milesConComaYSinDecimalesDeMas() {
        XCTAssertEqual(AlmacenReglas.cantidad(1200), "1,200")
        XCTAssertEqual(AlmacenReglas.cantidad(48210), "48,210")
        XCTAssertEqual(AlmacenReglas.cantidad(12.5), "12.5")
        XCTAssertEqual(AlmacenReglas.cantidad(12), "12")
        XCTAssertEqual(AlmacenReglas.cantidad(nil), "—")
        XCTAssertEqual(AlmacenReglas.cantidad(Double.infinity), "—")
    }

    func testLaCantidadDiceSuUnidad() throws {
        let casos: [(String?, Double, String)] = [("M", 610, "m"), ("Bobina", 2, "bobinas"), ("Bobina", 1, "bobina"), ("rollo", 0.5, "rollos"), (nil, 2, ""), ("Cajas", 2, "cajas")]
        for (nombre, n, texto) in casos { XCTAssertEqual(AlmacenReglas.unidad(nombre, n), texto) }
        let n = try nivel("""
        {"id":7,"quantity":610,"product":{"id":7,"name":"UTP","sku":"UTP","unitName":"m"},"warehouse":{"id":1,"name":"Bodega Norte"}}
        """)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(n), "Hay 610 m · Bodega Norte")
    }

    func testDetalleExistencia_bajoMinimoDiceQuedanYElMinimoYLaBodega() throws {
        let n = try nivel("""
        {"id":1,"quantity":"2","reservedQty":0,"reorderPoint":"5",
         "product":{"id":1,"name":"Tablero","sku":"TAB-12"},
         "warehouse":{"id":1,"code":"ALM-01","name":"Bodega Norte"}}
        """)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(n), "Quedan 2 · mínimo 5 · Bodega Norte")
    }

    func testDetalleExistencia_conExistenciaSuficienteYApartado() throws {
        let n = try nivel("""
        {"id":2,"quantity":1200,"reservedQty":40,"reorderPoint":100,
         "product":{"id":2,"name":"Caja","sku":"CAJ"},
         "warehouse":{"id":1,"code":"ALM-01","name":"Bodega central"}}
        """)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(n), "Hay 1,200 · mínimo 100 · 1,160 libres · Bodega central")
    }

    func testDetalleExistencia_unoReservadoVaEnSingular() throws {
        let n = try nivel("""
        {"id":6,"quantity":9,"reservedQty":1,"reorderPoint":4,
         "product":{"id":6,"name":"Caja","sku":"CAJ"},
         "warehouse":{"id":1,"code":"ALM-01","name":"Bodega central"}}
        """)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(n), "Hay 9 · mínimo 4 · 8 libres · Bodega central")
    }

    func testTituloDeLaLista_diceLaCuentaUnaSolaVez() {
        XCTAssertEqual(AlmacenReglas.tituloLista(.bajoMinimo, total: 3), "3 productos bajo mínimo")
        XCTAssertEqual(AlmacenReglas.tituloLista(.bajoMinimo, total: 1), "1 producto bajo mínimo")
        XCTAssertEqual(AlmacenReglas.tituloLista(.todo, total: 10), "10 productos")
        XCTAssertEqual(AlmacenReglas.tituloLista(.movimientos, total: 7), "7 movimientos")
    }

    func testDetalleExistencia_agotadoYSinMinimoNiAlmacen() throws {
        let agotado = try nivel("""
        {"id":3,"quantity":0,"reorderPoint":10,"product":{"id":3,"name":"Cinta","sku":"CIN"},
         "warehouse":{"id":1,"code":"ALM-01","name":"Bodega central"}}
        """)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(agotado), "Sin existencia · mínimo 10 · Bodega central")
        let suelto = try nivel(#"{"id":4,"quantity":36,"product":{"id":4,"name":"Luminaria","sku":"LUM"}}"#)
        XCTAssertEqual(AlmacenReglas.detalleExistencia(suelto), "Hay 36 · Sin almacén asignado")
    }

    func testDetalleExistencia_noRepiteBajoMinimoEnLaFila() throws {
        let n = try nivel("""
        {"id":5,"quantity":3,"reorderPoint":4,"product":{"id":5,"name":"Tablero","sku":"TAB"},
         "warehouse":{"id":1,"code":"A","name":"Bodega central"}}
        """)
        XCTAssertFalse(AlmacenReglas.detalleExistencia(n).localizedCaseInsensitiveContains("bajo mínimo"))
    }

    func testSubtituloDeLaLista() {
        XCTAssertEqual(AlmacenReglas.subtituloLista(.bajoMinimo, agotados: 0), "")
        XCTAssertEqual(AlmacenReglas.subtituloLista(.bajoMinimo, agotados: 2), "2 sin existencia")
        XCTAssertEqual(AlmacenReglas.subtituloLista(.todo, agotados: 3), "")
    }

    func testFiltrosDeAlmacenTienenNombresCortos() {
        XCTAssertEqual(AlmacenReglas.Vista.allCases.map(\.etiqueta), ["Bajo mínimo", "Inventario", "Movimientos"])
    }

    func testTonoDeMovimiento() {
        XCTAssertEqual(AlmacenReglas.tonoMovimiento("RECEIPT"), .exito)
        XCTAssertEqual(AlmacenReglas.tonoMovimiento("dispatch"), .info)
        XCTAssertEqual(AlmacenReglas.tonoMovimiento("SCRAP"), .aviso)
        XCTAssertEqual(AlmacenReglas.tonoMovimiento(nil), .neutro)
    }

    // MARK: Herramientas

    func testFechaCorta_sinAnioCuandoEsElActual() {
        let hoy = HerramientasReglas.Dia(anio: 2026, mes: 12, dia: 3)
        XCTAssertEqual(HerramientasReglas.fechaCorta(HerramientasReglas.Dia(anio: 2026, mes: 12, dia: 2), hoy: hoy), "2 dic")
        XCTAssertEqual(HerramientasReglas.fechaCorta(HerramientasReglas.Dia(anio: 2025, mes: 10, dia: 28), hoy: hoy), "28 oct 2025")
        XCTAssertEqual(HerramientasReglas.fechaCorta("2026-07-05T12:00:00.000Z", hoy: hoy), "5 jul")
        XCTAssertEqual(HerramientasReglas.fechaCorta(nil, hoy: hoy), "")
    }

    func testHerramientas_sinNombresPropiosEnLosTextosDeInterfaz() {
        XCTAssertFalse(HerramientasReglas.vacioBusquedaTexto(consulta: "taladro").contains("Iván"))
    }

    func testHerramientas_nombresDeLasVistas() {
        XCTAssertEqual(HerramientasReglas.Vista.kit.etiqueta, "Mi kit")
        XCTAssertEqual(HerramientasReglas.Vista.prestamos.etiqueta, "Mis préstamos")
        XCTAssertEqual(HerramientasReglas.Vista.inventario.etiqueta, "Inventario")
    }

    func testAlmacen_abreEnElInventarioCuandoNoHayNadaBajoMinimo() {
        XCTAssertEqual(AlmacenReglas.vistaInicial(bajoMinimo: 0, existencias: 12), .todo)
        XCTAssertEqual(AlmacenReglas.vistaInicial(bajoMinimo: 3, existencias: 12), .bajoMinimo)
        XCTAssertEqual(AlmacenReglas.vistaInicial(bajoMinimo: 0, existencias: 0), .bajoMinimo)
    }

    func testAlmacen_sinMinimosPuestosNoSeDiceQueNadaFalta() throws {
        let sinMinimo = try nivel("""
        {"id":1,"quantity":6,"product":{"id":1,"name":"Cámara","sku":"CAM"},"warehouse":{"id":1,"name":"Bodega central"}}
        """)
        let conMinimo = try nivel("""
        {"id":2,"quantity":10,"reorderPoint":5,"product":{"id":2,"name":"Cable","sku":"CBL"},"warehouse":{"id":1,"name":"Bodega central"}}
        """)
        XCTAssertFalse(AlmacenReglas.hayMinimos([sinMinimo]))
        XCTAssertTrue(AlmacenReglas.hayMinimos([sinMinimo, conMinimo]))
        XCTAssertEqual(AlmacenReglas.nadaBajoMinimo(.opera, hayMinimos: true).titulo, "Nada bajo mínimo")
        let sinNinguno = AlmacenReglas.nadaBajoMinimo(.opera, hayMinimos: false)
        XCTAssertEqual(sinNinguno.titulo, "Ningún producto tiene mínimo")
        XCTAssertTrue(sinNinguno.explicacion.hasPrefix("Ponle mínimo"))
        XCTAssertTrue(AlmacenReglas.nadaBajoMinimo(.consulta, hayMinimos: false).explicacion.hasPrefix("Almacén todavía no fija mínimos"))
        // Solo a quien puede ponerlo se le dice en el renglón.
        XCTAssertEqual(AlmacenReglas.detalleExistencia(sinMinimo, avisaSinMinimo: true), "Hay 6 · sin mínimo · Bodega central")
        XCTAssertEqual(AlmacenReglas.detalleExistencia(sinMinimo), "Hay 6 · Bodega central")
        XCTAssertEqual(AlmacenReglas.detalleExistencia(conMinimo, avisaSinMinimo: true), "Hay 10 · mínimo 5 · Bodega central")
    }

    func testHerramientas_laCuentaDePrestamosEsUnaSolaParaDireccionYQuienAdministra() {
        // El «Por aprobar» de quien administra vive arriba de «Préstamos»; «Kits» es solo suyo.
        XCTAssertEqual(
            HerramientasReglas.vistas(.administra),
            [.prestamosEmpresa, .inventario, .kits, .kit, .prestamos, .material]
        )
        XCTAssertEqual(HerramientasReglas.vistas(.direccion), [.prestamosEmpresa, .inventario, .material])
        XCTAssertEqual(HerramientasReglas.vistas(.personal), [.kit, .prestamos, .material])
    }

    func testHerramientas_composicionDePorAprobar() {
        XCTAssertEqual(HerramientasReglas.composicionPorAprobar(prestamos: 2, prorrogas: 1), "2 préstamos y 1 prórroga")
        XCTAssertEqual(HerramientasReglas.composicionPorAprobar(prestamos: 1, prorrogas: 0), "1 préstamo")
        XCTAssertEqual(HerramientasReglas.composicionPorAprobar(prestamos: 0, prorrogas: 3), "3 prórrogas")
    }

    func testEnMiKitNoSeRepiteAsignada() {
        XCTAssertFalse(HerramientasReglas.estadoPiezaMerecePalabra("ASSIGNED"))
        XCTAssertTrue(HerramientasReglas.estadoPiezaMerecePalabra("IN_REPAIR"))
        XCTAssertTrue(HerramientasReglas.estadoPiezaMerecePalabra(nil))
    }

    // MARK: Vehículos

    private func vehiculo(_ json: String) throws -> VehiculoFlota {
        try JSONDecoder().decode(VehiculoFlota.self, from: Data(json.utf8))
    }

    private func solicitud(_ json: String) throws -> SolicitudResumen {
        try JSONDecoder().decode(SolicitudResumen.self, from: Data(json.utf8))
    }

    func testEstadoDeAsignacion_dicEnUsoNoSolicitud() {
        XCTAssertEqual(
            FlotillaRules.estadoDeAsignacion(requiereSalida: false, requiereDevolucion: true),
            FlotillaRules.EstadoMostrado(texto: "En uso", tono: .marca)
        )
        XCTAssertEqual(
            FlotillaRules.estadoDeAsignacion(requiereSalida: true, requiereDevolucion: false).texto,
            "Por recoger"
        )
    }

    func testEstadoDeAsignacion_pasadaLaHoraDiceSinRecoger() {
        let nueve = Date(timeIntervalSince1970: 1_798_556_400)
        XCTAssertFalse(FlotillaRules.sinRecoger(inicio: nueve, ahora: nueve.addingTimeInterval(600)))
        XCTAssertTrue(FlotillaRules.sinRecoger(inicio: nueve, ahora: nueve.addingTimeInterval(960)))
        XCTAssertFalse(FlotillaRules.sinRecoger(inicio: nil, ahora: nueve))
        XCTAssertEqual(
            FlotillaRules.estadoDeAsignacion(requiereSalida: true, requiereDevolucion: false, sinRecoger: true),
            FlotillaRules.EstadoMostrado(texto: "Sin recoger", tono: .aviso)
        )
    }

    func testEstadoDeUnidad_unaLibreDiceDisponible() throws {
        let libre = try vehiculo(#"{"id":12,"nombre":"Nissan NP300","placas":"DEM-456-B","estatus":"Disponible","disponible":true}"#)
        let estado = FlotillaRules.estadoDeUnidad(libre, solicitudes: [])
        XCTAssertEqual(estado.texto, "Disponible")
        // El verde de marca es de «En uso»: «Disponible» va neutro (como en Android).
        XCTAssertEqual(estado.tono, .neutro)
    }

    func testEstadoDeUnidad_conSolicitudPendienteNoDiceDisponible() throws {
        let libre = try vehiculo(#"{"id":12,"nombre":"Nissan NP300","placas":"DEM-456-B","estatus":"Disponible","disponible":true}"#)
        let pendiente = try solicitud(#"{"id":1,"nombreVehiculo":"Nissan NP300","placasVehiculo":"dem-456-b","estatusAprobacion":"Pendiente"}"#)
        XCTAssertTrue(FlotillaRules.tieneSolicitudPendiente(libre, solicitudes: [pendiente]))
        XCTAssertEqual(FlotillaRules.estadoDeUnidad(libre, solicitudes: [pendiente]).texto, "Solicitud pendiente")
    }

    func testEstadoDeUnidad_unaSolicitudYaDecididaNoCuenta() throws {
        let libre = try vehiculo(#"{"id":12,"nombre":"Nissan NP300","placas":"DEM-456-B","estatus":"Disponible","disponible":true}"#)
        let aprobada = try solicitud(#"{"id":1,"nombreVehiculo":"Nissan NP300","placasVehiculo":"DEM-456-B","estatusAprobacion":"Aprobada"}"#)
        let rechazada = try solicitud(#"{"id":2,"nombreVehiculo":"Nissan NP300","placasVehiculo":"DEM-456-B","estatusAprobacion":"Rechazado"}"#)
        XCTAssertEqual(FlotillaRules.estadoDeUnidad(libre, solicitudes: [aprobada, rechazada]).texto, "Disponible")
    }

    func testEstadoDeUnidad_otraUnidadNoSeConfunde() throws {
        let aveo = try vehiculo(#"{"id":13,"nombre":"Chevrolet Aveo","placas":"DEM-789-C","estatus":"Disponible","disponible":true}"#)
        let pendiente = try solicitud(#"{"id":1,"nombreVehiculo":"Nissan NP300","placasVehiculo":"DEM-456-B","estatusAprobacion":"Pendiente"}"#)
        XCTAssertEqual(FlotillaRules.estadoDeUnidad(aveo, solicitudes: [pendiente]).texto, "Disponible")
    }

    func testEstadoDeUnidad_enUsoYMantenimientoConSusPalabras() throws {
        let enUso = try vehiculo(#"{"id":14,"nombre":"Toyota Hilux","placas":"DEM-321-D","estatus":"En uso","disponible":false}"#)
        XCTAssertEqual(FlotillaRules.estadoDeUnidad(enUso, solicitudes: []).texto, "En uso")
        XCTAssertEqual(FlotillaRules.estadoDeUnidad(enUso, solicitudes: []).tono, .marca)
        let taller = try vehiculo(#"{"id":15,"nombre":"Ford Ranger","placas":"DEM-1","estatus":"Mantenimiento","disponible":false}"#)
        let estado = FlotillaRules.estadoDeUnidad(taller, solicitudes: [])
        XCTAssertEqual(estado.texto, "En mantenimiento")
        XCTAssertEqual(estado.tono, .aviso)
    }

    // MARK: Glosario de Vehículos (SISTEMA-APPS, ronda 5)

    func testLasAccionesSeLlamanRegistrarSalidaYRegistrarRegreso() {
        XCTAssertEqual(FlotillaRules.accionRegistrarSalida, "Registrar salida")
        XCTAssertEqual(FlotillaRules.accionRegistrarRegreso, "Registrar regreso")
        XCTAssertEqual(FlotillaRules.textoEnUso, "En uso")
        XCTAssertEqual(FlotillaRules.textoDisponible, "Disponible")
        XCTAssertEqual(FlotillaRules.textoDevuelto, "Devuelto")
    }

    func testLaFlotillaDeDireccionDiceEnUsoEnVerdeDeMarcaODisponible() throws {
        let enUso = try vehiculo(#"{"id":14,"nombre":"Toyota Hilux","placas":"DEM-321-D","estatus":"Asignado","disponible":false,"conductor":{"id":7,"nombre":"Diego Ramírez"}}"#)
        XCTAssertEqual(FlotillaRules.estadoDeFlotilla(enUso), FlotillaRules.EstadoMostrado(texto: "En uso", tono: .marca))
        XCTAssertEqual(FlotillaRules.quienLoTrae(enUso), "Lo trae Diego Ramírez")

        let libre = try vehiculo(#"{"id":12,"nombre":"Nissan NP300","placas":"DEM-456-B","estatus":"Disponible","disponible":true}"#)
        XCTAssertEqual(FlotillaRules.estadoDeFlotilla(libre), FlotillaRules.EstadoMostrado(texto: "Disponible", tono: .neutro))
        // Ya no se dice «Libre».
        XCTAssertEqual(FlotillaRules.quienLoTrae(libre), "Disponible")

        let sinDato = try vehiculo(#"{"id":15,"nombre":"Ford Ranger","placas":"DEM-1","estatus":"","disponible":false}"#)
        XCTAssertEqual(FlotillaRules.estadoDeFlotilla(sinDato).texto, "Sin asignar")
        XCTAssertEqual(FlotillaRules.quienLoTrae(sinDato), "Sin asignar")
    }

    func testLaUnidadPedidaDiceParaCuandoYAvisaSiEsaHoraYaPaso() throws {
        let ahora = ISO8601DateFormatter().date(from: "2026-12-29T18:00:00Z")!
        let pedida = try vehiculo(#"{"id":16,"nombre":"Chevrolet Tornado","placas":"DEM-9","estatus":"Disponible","disponible":true,"pedidaPor":"Eva","pedidaDesde":"2026-12-29T17:00:00.000Z","pedidaHasta":"2026-12-29T23:00:00.000Z"}"#)
        XCTAssertEqual(FlotillaRules.quienLoTrae(pedida, ahora: ahora), "La pidió Eva · hoy, de 11:00 a 17:00")
        XCTAssertEqual(FlotillaRules.avisoDePedida(pedida, ahora: ahora), "La hora de salida que pide ya pasó")
        XCTAssertNil(FlotillaRules.avisoDePedida(pedida, ahora: ISO8601DateFormatter().date(from: "2026-12-29T16:00:00Z")!))
        XCTAssertEqual(
            FlotillaRules.avisoDePedida(pedida, ahora: ISO8601DateFormatter().date(from: "2026-12-30T01:00:00Z")!),
            "Las fechas que pide ya pasaron"
        )
        // Un servidor anterior no manda las fechas en la flotilla: se queda en el nombre y no avisa.
        let sinFechas = try vehiculo(#"{"id":17,"nombre":"Chevrolet Tornado","placas":"DEM-9","estatus":"Disponible","disponible":true,"pedidaPor":"Eva"}"#)
        XCTAssertEqual(FlotillaRules.quienLoTrae(sinFechas, ahora: ahora), "La pidió Eva")
        XCTAssertNil(FlotillaRules.avisoDePedida(sinFechas, ahora: ahora))
        // Apartada manda sobre pedida: su aviso es «Sin recoger», no el de la solicitud.
        let apartada = try vehiculo(#"{"id":18,"nombre":"Nissan NP300","placas":"DEM-4","estatus":"Disponible","disponible":false,"apartadaPara":"Ana","apartadaDesde":"2026-12-29T17:00:00.000Z","pedidaPor":"Eva","pedidaDesde":"2026-12-29T17:00:00.000Z"}"#)
        XCTAssertNil(FlotillaRules.avisoDePedida(apartada, ahora: ahora))
    }

    func testLaUnidadEnUsoDiceAQueActividadVa() throws {
        let completa = try JSONDecoder().decode(
            ActividadDeViaje.self,
            from: Data(#"{"id":5154,"folio":"NEX-AN-5154","titulo":"Revisión de cámaras","proyecto":"Hotel Casa Azul"}"#.utf8)
        )
        XCTAssertEqual(FlotillaRules.actividadDeLaUnidad(completa), "NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul")
        XCTAssertEqual(FlotillaRules.destinoDeLaUnidad(completa), "Va a NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul")

        // Con lo que haya: el API manda el proyecto, no el cliente, y no se inventa.
        let sinProyecto = try JSONDecoder().decode(ActividadDeViaje.self, from: Data(#"{"id":9,"folio":"NEX-AN-9","titulo":"  "}"#.utf8))
        XCTAssertEqual(FlotillaRules.actividadDeLaUnidad(sinProyecto), "NEX-AN-9")

        // Una salida directa de inventario no trae actividad.
        XCTAssertNil(FlotillaRules.actividadDeLaUnidad(nil))
        XCTAssertNil(FlotillaRules.destinoDeLaUnidad(nil))
        let vacia = try JSONDecoder().decode(ActividadDeViaje.self, from: Data(#"{"id":1}"#.utf8))
        XCTAssertNil(FlotillaRules.actividadDeLaUnidad(vacia))
    }

    func testElVacioDeVehiculosYaNoDiceLibres() {
        XCTAssertFalse(FlotillaRules.vacioSinVehiculos(daDeAlta: true).contains("libres"))
        XCTAssertFalse(FlotillaRules.vacioSinVehiculos(daDeAlta: false).contains("libres"))
        XCTAssertTrue(FlotillaRules.vacioSinVehiculos(daDeAlta: false).contains("disponibles"))
    }

    func testKilometrajeYGasolinaConMilesYEspacioAntesDelPorcentaje() {
        XCTAssertEqual(FlotillaRules.kmEnteros(48210), "48,210 km")
        XCTAssertEqual(
            FlotillaRules.resumenDeSalida(km: 48210, combustiblePct: 75),
            "Salió con 48,210 km · Combustible 75\u{00A0}%"
        )
        XCTAssertEqual(
            FlotillaRules.resumenDeUnidad(km: 63120, combustiblePct: 50),
            "63,120 km · Combustible 50\u{00A0}%"
        )
        XCTAssertNil(FlotillaRules.resumenDeSalida(km: nil, combustiblePct: nil))
        XCTAssertNil(FlotillaRules.resumenDeUnidad(km: nil, combustiblePct: nil))
    }

    func testRangoDeFechas_sinAnioActualYEn24Horas() {
        // 2 dic 2026, 18:41 en México (UTC-6) = 3 dic 00:41 UTC; el 3 dic, 02:41 en México = 08:41 UTC.
        let ahora = ISO8601DateFormatter().date(from: "2026-12-03T15:00:00Z")!
        let texto = FlotillaRules.rango(inicio: "2026-12-03T00:41:00.000Z", fin: "2026-12-03T08:41:00.000Z", ahora: ahora)
        XCTAssertEqual(texto, "De ayer, 18:41 a hoy, 02:41")
        // El mismo día se dice una vez: 13:00 a 17:30 del 3 de diciembre en México.
        XCTAssertEqual(
            FlotillaRules.rango(inicio: "2026-12-03T19:00:00.000Z", fin: "2026-12-03T23:30:00.000Z", ahora: ahora),
            "Hoy, de 13:00 a 17:30"
        )
        XCTAssertNil(FlotillaRules.rango(inicio: nil, fin: "", ahora: ahora))
    }

    func testFechaHora_conAnioSoloSiNoEsElActual() {
        let ahora = ISO8601DateFormatter().date(from: "2026-12-03T15:00:00Z")!
        XCTAssertEqual(FlotillaRules.fechaHora(iso: "2025-10-28T18:30:00.000Z", ahora: ahora), "28 oct 2025, 12:30")
    }

    // MARK: Medidor de combustible (paridad Android ronda 7)

    func testNivelDeCombustiblePorTramos() {
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(0), .bajo)
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(25), .bajo)
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(26), .medio)
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(50), .medio)
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(51), .bien)
        XCTAssertEqual(FlotillaRules.nivelDeCombustible(100), .bien)
    }

    func testEtiquetaDeCombustibleAvisaSiEstaBajo() {
        XCTAssertTrue(FlotillaRules.etiquetaDeCombustible(20).hasSuffix(", bajo: carga antes de salir"))
        XCTAssertTrue(FlotillaRules.etiquetaDeCombustible(20).hasPrefix("Combustible "))
        XCTAssertFalse(FlotillaRules.etiquetaDeCombustible(75).contains("bajo"))
    }

}
