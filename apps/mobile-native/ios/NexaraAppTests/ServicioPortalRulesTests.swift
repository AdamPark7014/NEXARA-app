import XCTest
@testable import NexaraApp

/// Reglas puras del portal de servicio del cliente (18-12-2026): las mismas palabras, el mismo orden y la misma decisión de
/// 401 que Android (`ServicioPortalRulesTest`). Sin red ni pantallas.
final class ServicioPortalRulesTests: XCTestCase {

    /// Lo que el equipo borró o movió sale de la pantalla del cliente sin perder lo recién llegado.
    func testLaVueltaCompletaQuitaLoBorrado() {
        func m(_ id: Int) -> ServicioPortalMensaje { ServicioPortalMensaje(id: id) }
        let antes = [m(1), m(2), m(3), m(4)]
        XCTAssertEqual(ServicioPortalRules.alDia(antes, [m(1), m(3)], hasta: 3, completa: true).map(\.id), [1, 3, 4])
        XCTAssertEqual(ServicioPortalRules.alDia(antes, [m(5)], hasta: 4, completa: false).map(\.id), [1, 2, 3, 4, 5])
        XCTAssertTrue(ServicioPortalRules.tocaCompleta(5))
        XCTAssertFalse(ServicioPortalRules.tocaCompleta(6))
        XCTAssertTrue(ServicioPortalRules.esImagen("Foto 1.JPG"))
        XCTAssertFalse(ServicioPortalRules.esImagen("reporte.pdf"))
    }
    // MARK: Sesión

    private func sesion(rol: String?) -> SessionUser {
        SessionUser(
            id: "7", nombre: "Tiendas del Centro", email: "cuenta@cliente.mx", role: rol, department: nil, token: "t",
            permissions: [], isSuperAdmin: false, isClient: true, isBranchUser: false, clientId: "7", branchId: nil
        )
    }

    func testSoloLosRolesDeServicioSonSesionDeServicio() {
        XCTAssertTrue(ServicioPortalRules.esSesion(sesion(rol: "SERVICIO_CLIENTE")))
        XCTAssertTrue(ServicioPortalRules.esSesion(sesion(rol: "SERVICIO_SUCURSAL")))
        XCTAssertFalse(ServicioPortalRules.esSesion(sesion(rol: "CLIENT_PORTAL")))
        XCTAssertFalse(ServicioPortalRules.esSesion(sesion(rol: "BRANCH_PORTAL")))
        XCTAssertFalse(ServicioPortalRules.esSesion(sesion(rol: nil)))
        XCTAssertFalse(ServicioPortalRules.esSesion(nil))
    }

    func testSoloElRolDeSucursalEsSucursal() {
        XCTAssertTrue(ServicioPortalRules.esSucursal(sesion(rol: "SERVICIO_SUCURSAL")))
        XCTAssertFalse(ServicioPortalRules.esSucursal(sesion(rol: "SERVICIO_CLIENTE")))
        XCTAssertFalse(ServicioPortalRules.esSucursal(nil))
    }

    // MARK: 401

    func testUn401DentroDelPortalDeServicioEsSesionVencida() {
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/tickets"), .sesionVencida)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "servicios/portal/tickets/12/conformidad"), .sesionVencida)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/sala"), .sesionVencida)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/yo"), .sesionVencida)
        // La vista de la caja es una lectura de la sesión: si vence, vence.
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/caja"), .sesionVencida)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/Servicios/Portal/Tickets"), .sesionVencida)
    }

    func testUn401FueraDelPortalDeServicioNoCierraLaSesion() {
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/devices/push-token"), .noCierraSesion)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/attendance/hoy"), .noCierraSesion)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/tickets"), .noCierraSesion)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: ""), .noCierraSesion)
    }

    func testUn401EnLaCajaEsContrasenaIncorrectaYNoCierraLaSesion() {
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/caja/abrir"), .noCierraSesion)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/caja/secretos/5/ver"), .noCierraSesion)
    }

    func testUn401AlEntrarNoCierraNada() {
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "/api/servicios/portal/entrar"), .noCierraSesion)
        XCTAssertEqual(ServicioPortalRules.respuesta401(path: "servicios/portal/entrar"), .noCierraSesion)
    }

    func testLoQueEnvieElPortalDeServicioNuncaVaALaColaSinConexion() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "servicios/portal/tickets"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "/servicios/portal/tickets/9/conformidad"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "servicios/portal/sala"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "client-portal/projects/4/sala"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "servicios/portal/caja/abrir"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "servicios/portal/entrar"))
    }

    func testNadaDeLaCajaSeGuardaEnCache() {
        XCTAssertTrue(ApiClient.esCajaFuerte("https://api.nexara.mx/api/servicios/portal/caja"))
        XCTAssertTrue(ApiClient.esCajaFuerte("https://api.nexara.mx/api/servicios/portal/caja/secretos/3/ver"))
        XCTAssertFalse(ApiClient.esCajaFuerte("https://api.nexara.mx/api/servicios/portal/tickets?vista=abiertos"))
    }

    // MARK: Barra de arriba

    func testLaBarraDiceLaSucursalOElClienteYQuienDaElServicio() {
        let cuenta = ServicioPortalYo(tipo: "cliente", cliente: ServicioRef(id: 7, nombre: "Tiendas del Centro"), proveedor: "NEXARA")
        XCTAssertEqual(ServicioPortalRules.tituloBarra(cuenta), "Tiendas del Centro")
        XCTAssertEqual(ServicioPortalRules.subtituloBarra(cuenta), "Servicio de NEXARA")

        let sucursal = ServicioPortalYo(
            tipo: "sucursal",
            cliente: ServicioRef(id: 7, nombre: "Tiendas del Centro"),
            sucursal: ServicioSucursal(id: 101, nombre: "Centro")
        )
        XCTAssertEqual(ServicioPortalRules.tituloBarra(sucursal), "Centro")
        XCTAssertEqual(ServicioPortalRules.subtituloBarra(sucursal), "Tiendas del Centro")

        XCTAssertEqual(ServicioPortalRules.tituloBarra(nil), "NEXARA Servicio")
        XCTAssertNil(ServicioPortalRules.subtituloBarra(nil))
        XCTAssertEqual(ServicioPortalRules.subtituloBarra(ServicioPortalYo(tipo: "cliente")), "Servicio de NEXARA")
    }

    // MARK: Textos de estado

    func testElEstadoSeDiceEnPalabrasDelCliente() {
        XCTAssertEqual(ServicioPortalRules.estado("ABIERTO"), "Recibido")
        XCTAssertEqual(ServicioPortalRules.estado("ASIGNADO"), "Técnico asignado")
        XCTAssertEqual(ServicioPortalRules.estado("EN_SITIO"), "Técnico en sitio")
        XCTAssertEqual(ServicioPortalRules.estado("RESUELTO"), "Resuelto · falta tu visto bueno")
        XCTAssertEqual(ServicioPortalRules.estado("CERRADO"), "Cerrado")
        XCTAssertEqual(ServicioPortalRules.estado("CANCELADO"), "Cancelado")
        XCTAssertEqual(ServicioPortalRules.estado("LO_QUE_SEA"), "En revisión")
        XCTAssertEqual(ServicioPortalRules.estado(nil), "En revisión")
    }

    func testCadaEstadoTieneSuTono() {
        XCTAssertEqual(ServicioPortalRules.tono("ABIERTO"), .info)
        XCTAssertEqual(ServicioPortalRules.tono("ASIGNADO"), .brand)
        XCTAssertEqual(ServicioPortalRules.tono("EN_SITIO"), .brand)
        XCTAssertEqual(ServicioPortalRules.tono("RESUELTO"), .warning)
        XCTAssertEqual(ServicioPortalRules.tono("CERRADO"), .success)
        XCTAssertEqual(ServicioPortalRules.tono("CANCELADO"), .neutral)
        XCTAssertEqual(ServicioPortalRules.tono(nil), .neutral)
    }

    func testCategoriaYPrioridadSinPalabrasInternas() {
        XCTAssertEqual(ServicioPortalRules.categoria("POS"), "Punto de venta")
        XCTAssertEqual(ServicioPortalRules.categoria("CCTV"), "Cámaras")
        XCTAssertEqual(ServicioPortalRules.categoria("RED"), "Red y cableado")
        XCTAssertEqual(ServicioPortalRules.categoria("COMPUTO"), "Cómputo")
        XCTAssertEqual(ServicioPortalRules.categoria("ACCESO"), "Control de acceso")
        XCTAssertEqual(ServicioPortalRules.categoria("ELECTRICO"), "Eléctrico")
        XCTAssertEqual(ServicioPortalRules.categoria("OTRO"), "Otro")
        XCTAssertNil(ServicioPortalRules.categoria("X"))
        XCTAssertEqual(ServicioPortalRules.prioridad("BAJA"), "Prioridad baja")
        XCTAssertEqual(ServicioPortalRules.prioridad("NORMAL"), "Prioridad normal")
        XCTAssertEqual(ServicioPortalRules.prioridad("ALTA"), "Prioridad alta")
        XCTAssertEqual(ServicioPortalRules.prioridad("URGENTE"), "Urgente")
        XCTAssertNil(ServicioPortalRules.prioridad(nil))
    }

    func testElSeguimientoUsaLosNombresDelCliente() {
        XCTAssertEqual(ServicioPortalRules.evento("LEVANTADO"), "Levantado")
        XCTAssertEqual(ServicioPortalRules.evento("ASIGNADO"), "Técnico asignado")
        XCTAssertEqual(ServicioPortalRules.evento("REASIGNADO"), "Cambio de técnico")
        XCTAssertEqual(ServicioPortalRules.evento("ENTRADA"), "Llegó el técnico")
        XCTAssertEqual(ServicioPortalRules.evento("SALIDA"), "Salió el técnico")
        XCTAssertEqual(ServicioPortalRules.evento("RESUELTO"), "Resuelto")
        XCTAssertEqual(ServicioPortalRules.evento("CERRADO_CLIENTE"), "Diste el visto bueno")
        XCTAssertEqual(ServicioPortalRules.evento("REABIERTO_CLIENTE"), "Lo regresaste")
        XCTAssertEqual(ServicioPortalRules.evento("CERRAR"), "Cerrado")
        XCTAssertEqual(ServicioPortalRules.evento("REABRIR"), "Reabierto")
        XCTAssertEqual(ServicioPortalRules.evento("CANCELAR"), "Cancelado")
        XCTAssertEqual(ServicioPortalRules.evento("NOTA_INTERNA"), "Actualización")
        XCTAssertEqual(ServicioPortalRules.evento(nil), "Actualización")
    }

    func testElSeguimientoNoTraeLasFotosYSoloEnseñaElDetalleDelCliente() {
        let eventos = [
            ServicioPortalEvento(tipo: "LEVANTADO", detalle: "interno", fecha: "2026-12-01T10:00:00Z"),
            ServicioPortalEvento(tipo: "FOTO_ANTES", detalle: nil, fecha: nil),
            ServicioPortalEvento(tipo: "FOTO_DESPUES", detalle: nil, fecha: nil),
            ServicioPortalEvento(tipo: "RESUELTO", detalle: "Se cambió la fuente", fecha: nil),
            ServicioPortalEvento(tipo: "REABIERTO_CLIENTE", detalle: "Sigue sin encender", fecha: nil),
            ServicioPortalEvento(tipo: "CERRADO_CLIENTE", detalle: "  ", fecha: nil),
        ]
        let visibles = ServicioPortalRules.seguimiento(eventos)
        XCTAssertEqual(visibles.map(\.tipo), ["LEVANTADO", "RESUELTO", "REABIERTO_CLIENTE", "CERRADO_CLIENTE"])
        XCTAssertNil(ServicioPortalRules.detalleVisible(visibles[0]))
        XCTAssertEqual(ServicioPortalRules.detalleVisible(visibles[1]), "Se cambió la fuente")
        XCTAssertEqual(ServicioPortalRules.detalleVisible(visibles[2]), "Sigue sin encender")
        XCTAssertNil(ServicioPortalRules.detalleVisible(visibles[3]))
        XCTAssertEqual(ServicioPortalRules.seguimiento(nil), [])
    }

    func testElAvisoDeVistoBuenoCuentaLosResueltos() {
        let filas = [
            ServicioPortalTicket(id: 1, estado: "RESUELTO"),
            ServicioPortalTicket(id: 2, estado: "ABIERTO"),
            ServicioPortalTicket(id: 3, estado: "RESUELTO"),
        ]
        XCTAssertEqual(ServicioPortalRules.porRevisar(filas), 2)
        XCTAssertEqual(ServicioPortalRules.porRevisar([]), 0)
        XCTAssertNil(ServicioPortalRules.avisoPorRevisar(0))
        XCTAssertEqual(ServicioPortalRules.avisoPorRevisar(1), "Un ticket espera tu visto bueno.")
        XCTAssertEqual(ServicioPortalRules.avisoPorRevisar(2), "2 tickets esperan tu visto bueno.")
    }

    func testLaSucursalSeDiceCortaYLarga() {
        let s = ServicioSucursal(id: 101, nombre: "Centro", clave: "101", ciudad: "Puebla")
        XCTAssertEqual(ServicioPortalRules.sucursalCorta(s), "101 · Centro")
        XCTAssertEqual(ServicioPortalRules.sucursalLarga(s), "101 · Centro, Puebla")
        XCTAssertEqual(ServicioPortalRules.sucursalCorta(ServicioSucursal(id: 1, nombre: "Norte")), "Norte")
        XCTAssertNil(ServicioPortalRules.sucursalCorta(nil))
        XCTAssertNil(ServicioPortalRules.sucursalCorta(ServicioSucursal(id: 1)))
        XCTAssertEqual(ServicioPortalRules.sucursalLarga(ServicioSucursal(id: 1)), "Sucursal")
    }

    func testElEncabezadoDeLaFichaJuntaLoQueHay() {
        let t = ServicioPortalTicket(
            id: 5, folio: "PUE-0005", categoria: "POS", prioridad: "ALTA",
            sucursal: ServicioSucursal(id: 101, nombre: "Centro", clave: "101")
        )
        XCTAssertEqual(ServicioPortalRules.encabezadoFicha(t), "PUE-0005 · 101 · Centro · Punto de venta · Prioridad alta")
        XCTAssertEqual(ServicioPortalRules.encabezadoFicha(ServicioPortalTicket(id: 6)), "")
    }

    // MARK: Levantar un ticket

    func testLaCuentaDelClienteConSucursalesPideElegirUna() {
        let sucursales = [ServicioSucursal(id: 101, nombre: "Centro")]
        XCTAssertTrue(ServicioPortalRules.pideSucursal(esSucursal: false, sucursales: sucursales))
        XCTAssertFalse(ServicioPortalRules.pideSucursal(esSucursal: false, sucursales: []))
        XCTAssertFalse(ServicioPortalRules.pideSucursal(esSucursal: true, sucursales: sucursales))
    }

    func testSoloSePuedeLevantarConTituloYSucursalSiSePide() {
        XCTAssertTrue(ServicioPortalRules.puedeLevantar(titulo: "La caja 2 no enciende", pideSucursal: false, sucursalId: nil))
        XCTAssertFalse(ServicioPortalRules.puedeLevantar(titulo: "   ", pideSucursal: false, sucursalId: nil))
        XCTAssertFalse(ServicioPortalRules.puedeLevantar(titulo: "", pideSucursal: false, sucursalId: nil))
        XCTAssertFalse(ServicioPortalRules.puedeLevantar(titulo: "Falla", pideSucursal: true, sucursalId: nil))
        XCTAssertTrue(ServicioPortalRules.puedeLevantar(titulo: "Falla", pideSucursal: true, sucursalId: 101))
    }

    func testElTextoSeRecortaAlLimiteYLoVacioNoSeManda() {
        XCTAssertNil(ServicioPortalRules.recortar("   ", max: 10))
        XCTAssertEqual(ServicioPortalRules.recortar("  hola  ", max: 10), "hola")
        XCTAssertEqual(ServicioPortalRules.recortar("abcdefghij", max: 4), "abcd")
    }

    func testLosAvisosDeConfirmacion() {
        XCTAssertEqual(ServicioPortalRules.avisoCreado(ServicioPortalCreado(id: 9, folio: "PUE-0009")), "Listo. Tu folio es PUE-0009.")
        XCTAssertEqual(ServicioPortalRules.avisoCreado(ServicioPortalCreado(id: 9, folio: nil)), "Listo. Tu folio es 9.")
        XCTAssertEqual(ServicioPortalRules.avisoRespuesta(conforme: true), "Gracias. El ticket quedó cerrado.")
        XCTAssertEqual(ServicioPortalRules.avisoRespuesta(conforme: false), "Lo regresamos al técnico con tu comentario.")
    }

    func testLasEstrellasVanDeUnoACinco() {
        XCTAssertEqual(ServicioPortalRules.estrellas(0), 1)
        XCTAssertEqual(ServicioPortalRules.estrellas(3), 3)
        XCTAssertEqual(ServicioPortalRules.estrellas(9), 5)
    }

    // MARK: Mensajes

    func testLosNombresDeLasConversaciones() {
        let cuenta = ServicioPortalCarril(id: 1, clave: "cliente", nombre: "Cliente directo")
        let sucursal = ServicioPortalCarril(id: 2, clave: "sucursal:101", nombre: "101 · Centro")
        XCTAssertEqual(ServicioPortalRules.nombreCarril(cuenta), "Tu cuenta")
        XCTAssertEqual(ServicioPortalRules.nombreCarril(sucursal), "101 · Centro")
        XCTAssertEqual(ServicioPortalRules.nombreCarril(ServicioPortalCarril(id: 3, clave: "sucursal:9", nombre: nil)), "Sucursal")
        XCTAssertEqual(ServicioPortalRules.tituloCarril(nil), "Mensajes")
        XCTAssertEqual(ServicioPortalRules.tituloCarril(cuenta), "Tu cuenta con NEXARA")
        XCTAssertEqual(ServicioPortalRules.tituloCarril(sucursal), "101 · Centro")
    }

    func testElAvisoDeLaConversacionDependeDeQuienEscribe() {
        XCTAssertEqual(
            ServicioPortalRules.avisoCarril(esSucursal: false),
            "Te contesta tu equipo de NEXARA. Cada sucursal ve solo la suya."
        )
        XCTAssertEqual(
            ServicioPortalRules.avisoCarril(esSucursal: true),
            "Te contesta tu equipo de NEXARA. Solo tu sucursal y tu cuenta ven esta conversación."
        )
    }

    func testLosChipsDeConversacionSoloSalenConMasDeUnaEnLaCuentaDelCliente() {
        let uno = [ServicioPortalCarril(id: 1, clave: "cliente")]
        let dos = uno + [ServicioPortalCarril(id: 2, clave: "sucursal:101")]
        XCTAssertFalse(ServicioPortalRules.muestraCarriles(esSucursal: false, carriles: uno))
        XCTAssertTrue(ServicioPortalRules.muestraCarriles(esSucursal: false, carriles: dos))
        XCTAssertFalse(ServicioPortalRules.muestraCarriles(esSucursal: true, carriles: dos))
    }

    private func mensaje(_ id: Int, carril: Int = 1, at: String? = nil) -> ServicioPortalMensaje {
        ServicioPortalMensaje(id: id, carrilId: carril, deNexara: false, autor: "Ana", cuerpo: "m\(id)", at: at)
    }

    func testJuntarMensajesNoRepiteYDejaElOrden() {
        let previos = [mensaje(3), mensaje(1)]
        let nuevos = [mensaje(3), mensaje(5), mensaje(2)]
        XCTAssertEqual(ServicioPortalRules.juntar(previos, nuevos).map(\.id), [1, 2, 3, 5])
        XCTAssertEqual(ServicioPortalRules.juntar(previos, []).map(\.id), [3, 1])
        XCTAssertEqual(ServicioPortalRules.juntar([], [mensaje(2), mensaje(1)]).map(\.id), [1, 2])
    }

    func testCadaConversacionSoloVeSusMensajes() {
        let todos = [mensaje(1, carril: 1), mensaje(2, carril: 2), mensaje(3, carril: 1)]
        XCTAssertEqual(ServicioPortalRules.delCarril(todos, carrilId: 1).map(\.id), [1, 3])
        XCTAssertEqual(ServicioPortalRules.delCarril(todos, carrilId: 2).map(\.id), [2])
        XCTAssertEqual(ServicioPortalRules.delCarril(todos, carrilId: nil), [])
    }

    func testElDiaSoloSeAbreEnElPrimerMensajeDeCadaDia() {
        let filas = ServicioPortalRules.filas([
            mensaje(1, at: "2026-10-05T16:00:00Z"),
            mensaje(2, at: "2026-10-05T17:30:00Z"),
            mensaje(3, at: "2026-10-06T16:00:00Z"),
            mensaje(4, at: nil),
        ])
        XCTAssertEqual(filas.map(\.id), [1, 2, 3, 4])
        XCTAssertEqual(filas[0].dia, "5 oct 2026")
        XCTAssertNil(filas[1].dia)
        XCTAssertEqual(filas[2].dia, "6 oct 2026")
        XCTAssertNil(filas[3].dia)
    }

    func testLaHoraDelMensajeEsLaDeMexico() {
        // 16:30 UTC = 10:30 en la Ciudad de México (UTC-6, sin horario de verano).
        XCTAssertEqual(ServicioPortalRules.horaMensaje("2026-12-01T16:30:00Z"), "10:30")
        XCTAssertNil(ServicioPortalRules.horaMensaje(nil))
        XCTAssertNil(ServicioPortalRules.horaMensaje("2026-12-01"))
    }

    // MARK: Caja fuerte

    private func secreto(_ id: Int, _ etiqueta: String) -> CajaSecreto {
        CajaSecreto(id: id, tipo: "PORTAL", etiqueta: etiqueta)
    }

    func testLosGruposDeLaCajaVanDeLoGeneralALaSucursal() {
        let caja = ServicioPortalCaja(
            configurada: true,
            cliente: CajaCliente(id: 7, nombre: "Tiendas del Centro", secretos: [secreto(1, "Router")]),
            sucursales: [
                CajaSucursal(id: 101, clave: "101", nombre: "Centro", activa: true, secretos: [secreto(2, "DVR")]),
                CajaSucursal(id: 102, clave: "102", nombre: "Norte", activa: false, secretos: [secreto(3, "Caja")]),
                CajaSucursal(id: 103, clave: "103", nombre: "Sur", activa: true, secretos: []),
                CajaSucursal(id: 104, clave: nil, nombre: nil, activa: nil, secretos: [secreto(4, "Switch")]),
            ]
        )
        let grupos = ServicioPortalRules.gruposCaja(caja)
        XCTAssertEqual(grupos.map(\.titulo), ["Generales de Tiendas del Centro", "101 · Centro", "Sucursal"])
        XCTAssertEqual(grupos.map { $0.secretos.map(\.id) }, [[1], [2], [4]])
    }

    func testSinGeneralesNiNombreDelClienteLaCajaSigueSiendoLegible() {
        let caja = ServicioPortalCaja(
            cliente: CajaCliente(id: nil, nombre: nil, secretos: [secreto(1, "Router")]),
            sucursales: nil
        )
        XCTAssertEqual(ServicioPortalRules.gruposCaja(caja).map(\.titulo), ["Generales de tu cuenta"])
        XCTAssertEqual(ServicioPortalRules.gruposCaja(nil), [])
        XCTAssertEqual(ServicioPortalRules.gruposCaja(ServicioPortalCaja()), [])
    }

    func testLaContrasenaQueSePideDependeDeQuienAbre() {
        XCTAssertEqual(ServicioPortalRules.etiquetaContrasena(esSucursal: false), "Contraseña de tu caja fuerte")
        XCTAssertEqual(ServicioPortalRules.etiquetaContrasena(esSucursal: true), "Tu contraseña de entrada")
    }

    func testSoloLaCuentaDelClienteSinContrasenaDeCajaTieneQueConfigurar() {
        XCTAssertTrue(ServicioPortalRules.faltaConfigurar(ServicioPortalCaja(configurada: false), esSucursal: false))
        XCTAssertFalse(ServicioPortalRules.faltaConfigurar(ServicioPortalCaja(configurada: true), esSucursal: false))
        XCTAssertFalse(ServicioPortalRules.faltaConfigurar(ServicioPortalCaja(configurada: false), esSucursal: true))
        XCTAssertFalse(ServicioPortalRules.faltaConfigurar(ServicioPortalCaja(), esSucursal: false))
        XCTAssertFalse(ServicioPortalRules.faltaConfigurar(nil, esSucursal: false))
    }

    func testLaCajaSeCierraCuandoLoDiceElServidorOALosCincoMinutos() {
        let ahora = Date(timeIntervalSince1970: 1_800_000_000)
        let delServidor = CajaFicha(ficha: "f", venceEn: (1_800_000_000 + 120) * 1000)
        XCTAssertEqual(ServicioPortalRules.venceCaja(delServidor, ahora: ahora), ahora.addingTimeInterval(120))
        let yaVencida = CajaFicha(ficha: "f", venceEn: (1_800_000_000 - 10) * 1000)
        XCTAssertEqual(ServicioPortalRules.venceCaja(yaVencida, ahora: ahora), ahora.addingTimeInterval(300))
        let sinHora = CajaFicha(ficha: "f", venceEn: nil)
        XCTAssertEqual(ServicioPortalRules.venceCaja(sinHora, ahora: ahora), ahora.addingTimeInterval(300))
    }

    func testUn401DeLaCajaNoDiceSesionExpiradaDiceLoQueDiceElServidor() {
        let incorrecta = ApiError.http(401, "{\"message\":\"Contraseña incorrecta.\"}")
        XCTAssertEqual(ServicioPortalRules.mensajeCaja(incorrecta, porOmision: "No se pudo abrir la caja"), "Contraseña incorrecta.")
        let cerrada = ApiError.http(401, "{\"message\":\"La caja se cerró. Vuelve a abrirla.\"}")
        XCTAssertEqual(ServicioPortalRules.mensajeCaja(cerrada, porOmision: "x"), "La caja se cerró. Vuelve a abrirla.")
        XCTAssertEqual(
            ServicioPortalRules.mensajeCaja(ApiError.http(401, nil), porOmision: "x"),
            "Contraseña incorrecta o la caja se cerró."
        )
        XCTAssertEqual(
            ServicioPortalRules.mensajeCaja(ApiError.http(404, "{\"message\":\"No existe\"}"), porOmision: "x"),
            "No existe"
        )
    }

    func testUnaFichaRechazadaCierraLaCaja() {
        XCTAssertTrue(ServicioPortalRules.fichaVencida(ApiError.http(401, nil)))
        XCTAssertTrue(ServicioPortalRules.fichaVencida(ApiError.http(403, nil)))
        XCTAssertFalse(ServicioPortalRules.fichaVencida(ApiError.http(500, nil)))
        XCTAssertFalse(ServicioPortalRules.fichaVencida(ApiError.invalidURL))
    }

    // MARK: Lo que manda la API

    func testLaRespuestaDeEntrarSeLee() throws {
        let json = """
        {"token":"abc","tipo":"sucursal","cliente":{"id":7,"nombre":"Tiendas del Centro"},
         "sucursal":{"id":101,"nombre":"Centro","clave":"101","ciudad":"Puebla"},
         "sucursales":[{"id":101,"nombre":"Centro"}],"abiertos":2,"proveedor":"NEXARA","extra":true}
        """
        let r = try JSONDecoder().decode(ServicioPortalYo.self, from: Data(json.utf8))
        XCTAssertEqual(r.token, "abc")
        XCTAssertEqual(r.tipo, "sucursal")
        XCTAssertEqual(r.cliente?.id, 7)
        XCTAssertEqual(r.sucursal?.clave, "101")
        XCTAssertEqual(r.sucursales?.count, 1)
        XCTAssertEqual(r.abiertos, 2)
        XCTAssertEqual(r.proveedor, "NEXARA")
    }

    func testLaSalaDeMensajesSeLee() throws {
        let json = """
        {"carriles":[{"id":1,"clave":"cliente","nombre":"Cliente directo"}],
         "mensajes":[{"id":10,"carrilId":1,"deNexara":true,"autor":"Luis","cuerpo":"Ya vamos",
                      "adjunto":{"url":"/uploads/a.pdf","nombre":"a.pdf"},"at":"2026-12-01T16:30:00Z"},
                     {"id":11,"carrilId":1,"deNexara":false,"autor":"Ana","cuerpo":"Gracias","adjunto":null,"at":"2026-12-01T16:31:00Z"}]}
        """
        let sala = try JSONDecoder().decode(ServicioPortalSala.self, from: Data(json.utf8))
        XCTAssertEqual(sala.carriles?.first?.clave, "cliente")
        XCTAssertEqual(sala.mensajes?.map(\.id), [10, 11])
        XCTAssertEqual(sala.mensajes?.first?.deNexara, true)
        XCTAssertEqual(sala.mensajes?.first?.adjunto?.nombre, "a.pdf")
        XCTAssertNil(sala.mensajes?.last?.adjunto)
    }

    func testLaFichaDelTicketSeLeeConFotosYSeguimiento() throws {
        let json = """
        {"id":5,"folio":"PUE-0005","titulo":"La caja 2 no enciende","estado":"RESUELTO","categoria":"POS",
         "prioridad":"ALTA","sucursal":{"id":101,"nombre":"Centro","clave":"101"},"atiende":{"id":3,"nombre":"Mario"},
         "resolucion":"Se cambió la fuente","calificacion":4,
         "evidencias":[{"id":1,"momento":"ANTES","url":"/uploads/1.jpg","nota":null,"creado":"2026-12-01T10:00:00Z"}],
         "eventos":[{"tipo":"LEVANTADO","detalle":null,"autor":"Ana","fecha":"2026-12-01T10:00:00Z"}]}
        """
        let t = try JSONDecoder().decode(ServicioPortalTicket.self, from: Data(json.utf8))
        XCTAssertEqual(t.id, 5)
        XCTAssertEqual(t.atiende?.nombre, "Mario")
        XCTAssertEqual(t.evidencias?.first?.momento, "ANTES")
        XCTAssertEqual(t.eventos?.count, 1)
        XCTAssertEqual(t.calificacion, 4)
    }

    func testLaContrasenaDeLaCajaSePoneAquiYDiceQueLeFalta() {
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "", nueva: "Segura2026x", repetir: "Segura2026x", correo: "a@b.mx"), "Escribe tu contraseña de entrada.")
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "entrada1", nueva: "corta1", repetir: "corta1", correo: "a@b.mx"), "La contraseña de la caja lleva al menos 10 caracteres.")
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "entrada1", nueva: "solamenteletras", repetir: "solamenteletras", correo: "a@b.mx"), "Usa letras y números.")
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "Segura2026x", nueva: "Segura2026x", repetir: "Segura2026x", correo: "a@b.mx"), "Usa una distinta a la de entrar al portal.")
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "entrada1", nueva: "Segura2026x", repetir: "otra", correo: "a@b.mx"), "Las dos contraseñas nuevas no son iguales.")
        XCTAssertEqual(ServicioPortalRules.faltaParaConfigurar(entrada: "entrada1", nueva: "Segura2026x", repetir: "Segura2026x", correo: "sin arroba"), "Escribe el correo donde quieres recuperarla.")
        XCTAssertNil(ServicioPortalRules.faltaParaConfigurar(entrada: "entrada1", nueva: "Segura2026x", repetir: "Segura2026x", correo: " a@b.mx "))
    }
}
