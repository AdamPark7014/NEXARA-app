import XCTest
import SwiftUI
@testable import NexaraApp

// MARK: - Pruebas de «Módulos» (dirección v2, punto 1)
//
// El catálogo de trece módulos y quién ve cuáles, las cinco familias, los favoritos (por omisión, guardados, con
// tope de 4 y sin repetirse abajo), la búsqueda sin acentos, el agrupado de resultados con máximo 5 por grupo, las
// cifras vivas («6 por aprobar», «$297,133 por cerrar») y cuándo la cuadrícula pasa a lista. Son reglas puras de
// `ModulosRules` y del formato de `ModulosFavoritosStore`: no dependen de la pantalla. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI.

final class ModulosRulesTests: XCTestCase {

    // MARK: Datos de apoyo

    /// Dirección: todo el catálogo, con Clientes.
    private var todos: [ModulosRules.Modulo] {
        ModulosRules.visibles(extras: CoreExtraModule.allCases, tieneClientes: true)
    }

    /// Técnico: lo que ve el personal sin navegación (Herramientas, Vehículos y Viáticos).
    private var tecnico: [ModulosRules.Modulo] {
        ModulosRules.visibles(extras: [.herramientas, .vehiculos, .viaticos], tieneClientes: false)
    }

    func testQuienNoSupervisaANadieVeMiPlan() {
        let suyos = ModulosRules.visibles(extras: [.supervision, .proyectos], tieneClientes: false, soloMiPlan: true)
        XCTAssertEqual(suyos.map { $0.etiqueta }, ["Proyectos", "Mi plan"])
        XCTAssertEqual(suyos.last.map { ModulosRules.resumen($0, rol: RolDelMenu.de(nil)) }, "Tu plan del día")
        XCTAssertEqual(ModulosRules.visibles(extras: [.supervision], tieneClientes: false).map { $0.etiqueta }, ["Supervisión"])
    }

    private func claves(_ modulos: [ModulosRules.Modulo]) -> [String] {
        modulos.map { $0.clave }
    }

    private func modulo(_ extra: CoreExtraModule) throws -> ModulosRules.Modulo {
        try XCTUnwrap(ModulosRules.porClave(extra.rawValue))
    }

    private func familia(_ extra: CoreExtraModule) -> NxFamiliaModulo? {
        ModulosRules.porClave(extra.rawValue)?.familia
    }

    private func cotizacion(_ json: String) throws -> CotizacionResumen {
        try JSONDecoder().decode(CotizacionResumen.self, from: Data(json.utf8))
    }

    private func resultado(_ tipo: ModulosRules.TipoResultado, _ numero: Int) -> ModulosRules.Resultado {
        ModulosRules.Resultado(
            tipo: tipo,
            idNumero: numero,
            clave: "\(tipo.rawValue)-\(numero)",
            titulo: "T\(numero)",
            detalle: nil
        )
    }

    // MARK: Catálogo

    func testElCatalogoTieneLosDoceModulosSinRepetirse() {
        let catalogo = ModulosRules.catalogo
        XCTAssertEqual(catalogo.count, 20)
        XCTAssertEqual(Set(catalogo.map { $0.clave }).count, 20)
        // Un SF Symbol distinto por módulo.
        XCTAssertEqual(Set(catalogo.map { $0.icono }).count, 20)
        // Cada módulo de `CoreExtraModule` está, y Clientes es el único que no es un extra.
        XCTAssertEqual(Set(catalogo.compactMap { $0.extra }), Set(CoreExtraModule.allCases))
        XCTAssertEqual(catalogo.filter { $0.extra == nil }.map { $0.clave }, [ModulosRules.claveClientes])
    }

    func testClientesVaEnSuFamiliaYControlTieneEtiquetaCorta() throws {
        let clientes = try XCTUnwrap(ModulosRules.porClave(ModulosRules.claveClientes))
        XCTAssertNil(clientes.extra)
        XCTAssertEqual(clientes.familia, NxFamiliaModulo.clientesObra)
        XCTAssertEqual(clientes.etiqueta, "Clientes")

        let control = try modulo(.control)
        XCTAssertEqual(control.etiqueta, "Centro de control")
        XCTAssertEqual(control.etiquetaCorta, "Control")
        let nomina = try modulo(.pagosEmpleados)
        XCTAssertEqual(nomina.etiqueta, "Nómina")
        XCTAssertNil(ModulosRules.porClave("no-existe"))
    }

    func testLasEtiquetasDelMosaicoCabenEnUnaLinea() {
        for modulo in ModulosRules.catalogo {
            XCTAssertLessThanOrEqual(modulo.etiquetaCorta.count, 13, modulo.clave)
        }
    }

    func testCadaModuloVaEnSuFamilia() {
        XCTAssertEqual(familia(.cotizaciones), NxFamiliaModulo.clientesObra)
        XCTAssertEqual(familia(.proyectos), NxFamiliaModulo.clientesObra)
        XCTAssertEqual(familia(.aprobaciones), NxFamiliaModulo.equipo)
        XCTAssertEqual(familia(.kpisEquipo), NxFamiliaModulo.equipo)
        XCTAssertEqual(familia(.almacen), NxFamiliaModulo.recursos)
        XCTAssertEqual(familia(.herramientas), NxFamiliaModulo.recursos)
        XCTAssertEqual(familia(.vehiculos), NxFamiliaModulo.recursos)
        XCTAssertEqual(familia(.gastos), NxFamiliaModulo.dinero)
        XCTAssertEqual(familia(.pagosEmpleados), NxFamiliaModulo.dinero)
        XCTAssertEqual(familia(.viaticos), NxFamiliaModulo.dinero)
        XCTAssertEqual(familia(.control), NxFamiliaModulo.plataforma)
    }

    func testDentroDeUnaFamiliaCadaModuloTieneSuPropioTono() {
        for grupo in ModulosRules.porFamilia(ModulosRules.catalogo) {
            let variaciones = Set(grupo.modulos.map { $0.variacion })
            XCTAssertEqual(variaciones.count, grupo.modulos.count, grupo.familia.titulo)
        }
    }

    // MARK: Quién ve qué

    func testDireccionVeLosTreceYSinClientesVeDoce() {
        XCTAssertEqual(todos.count, 20)
        let sinClientes = ModulosRules.visibles(extras: CoreExtraModule.allCases, tieneClientes: false)
        XCTAssertEqual(sinClientes.count, 19)
        XCTAssertFalse(claves(sinClientes).contains(ModulosRules.claveClientes))
    }

    func testElTecnicoSoloVeLoQueTodoElPersonalTiene() {
        XCTAssertEqual(claves(tecnico), ["erp-herramientas", "erp-vehiculos", "viatics"])
    }

    func testSinModulosNiClientesNoSaleNada() {
        XCTAssertTrue(ModulosRules.visibles(extras: [], tieneClientes: false).isEmpty)
        XCTAssertEqual(claves(ModulosRules.visibles(extras: [], tieneClientes: true)), ["clientes"])
    }

    func testLosVisiblesSalenEnElOrdenDelCatalogo() {
        // Se piden al revés: salen como el catálogo (Aprobaciones antes que Almacén, y Viáticos al final).
        let visibles = ModulosRules.visibles(extras: [.viaticos, .almacen, .aprobaciones], tieneClientes: false)
        XCTAssertEqual(claves(visibles), ["erp-aprobaciones", "erp-almacen", "viatics"])
    }

    // MARK: Familias

    func testLasFamiliasSalenEnOrdenConSusModulos() {
        let grupos = ModulosRules.porFamilia(todos)
        XCTAssertEqual(grupos.map { $0.familia }, [.clientesObra, .equipo, .recursos, .dinero, .plataforma])
        XCTAssertEqual(grupos.map { $0.modulos.count }, [7, 3, 4, 4, 2])  // Clientes y obra con Servicios, Operativo y Ventas; Recursos: Almacén, Herramientas, Vehículos y Reuniones; Plataforma: Usuarios y Control
        XCTAssertEqual(claves(grupos[0].modulos), ["clientes", "erp-cotizaciones", "erp-proyectos", "erp-servicios", "erp-operativo", "erp-ventas", "erp-documentos"])
        XCTAssertEqual(NxFamiliaModulo.allCases.map { $0.titulo }, ["Clientes y obra", "Equipo", "Recursos", "Dinero", "Plataforma"])
    }

    func testLasFamiliasVaciasNoSalen() {
        let grupos = ModulosRules.porFamilia(tecnico)
        XCTAssertEqual(grupos.map { $0.familia }, [.recursos, .dinero])
        XCTAssertEqual(grupos.map { $0.modulos.count }, [2, 1])
        XCTAssertTrue(ModulosRules.porFamilia([]).isEmpty)
    }

    func testPartirUnaListaEnFilas() {
        XCTAssertEqual(ModulosRules.partir([1, 2, 3, 4, 5], de: 2), [[1, 2], [3, 4], [5]])
        XCTAssertEqual(ModulosRules.partir([1, 2, 3], de: 4), [[1, 2, 3]])
        XCTAssertEqual(ModulosRules.partir([Int](), de: 4), [])
        // Un tamaño absurdo no rompe: una por fila.
        XCTAssertEqual(ModulosRules.partir([1, 2], de: 0), [[1], [2]])
    }

    // MARK: Favoritos

    func testFavoritosPorOmision() {
        // Quien firma: Aprobaciones y Cotizaciones, en ese orden.
        XCTAssertEqual(ModulosRules.favoritosPorOmision(todos), ["erp-aprobaciones", "erp-cotizaciones"])
        // Solo Cotizaciones entre los visibles.
        let soloCotizaciones = ModulosRules.visibles(extras: [.cotizaciones, .almacen], tieneClientes: false)
        XCTAssertEqual(ModulosRules.favoritosPorOmision(soloCotizaciones), ["erp-cotizaciones"])
        // El técnico: Herramientas y Viáticos.
        XCTAssertEqual(ModulosRules.favoritosPorOmision(tecnico), ["erp-herramientas", "viatics"])
        // Sin ninguno de esos: nada.
        let soloAlmacen = ModulosRules.visibles(extras: [.almacen], tieneClientes: true)
        XCTAssertTrue(ModulosRules.favoritosPorOmision(soloAlmacen).isEmpty)
        XCTAssertTrue(ModulosRules.favoritosPorOmision([]).isEmpty)
        // Cada puesto empieza con lo suyo; si no abre nada de eso, rige lo de siempre.
        XCTAssertEqual(ModulosRules.favoritosPorOmision(todos, puesto: .gestora), ["viatics", "erp-vehiculos"])
        XCTAssertTrue(ModulosRules.favoritosPorOmision([], puesto: .gestora).isEmpty)
    }

    func testNuncaTocadosRigenLosDeOmision() {
        XCTAssertEqual(claves(ModulosRules.favoritos(guardados: nil, visibles: todos)), ["erp-aprobaciones", "erp-cotizaciones"])
        XCTAssertEqual(claves(ModulosRules.favoritos(guardados: nil, visibles: tecnico)), ["erp-herramientas", "viatics"])
    }

    func testLosGuardadosManganYUnaListaVaciaEsNoQuieroNinguno() {
        let guardados = ["viatics", "erp-herramientas"]
        XCTAssertEqual(claves(ModulosRules.favoritos(guardados: guardados, visibles: todos)), ["viatics", "erp-herramientas"])
        XCTAssertTrue(ModulosRules.favoritos(guardados: [], visibles: todos).isEmpty)
    }

    func testUnGuardadoQueElRolYaNoAbreSeSuelta() {
        let guardados = ["erp-control", "erp-herramientas", "no-existe"]
        XCTAssertEqual(claves(ModulosRules.favoritos(guardados: guardados, visibles: tecnico)), ["erp-herramientas"])
    }

    func testLosFavoritosNoSeRepitenYTienenTope() {
        let repetidos = ["viatics", "viatics", "erp-vehiculos", "viatics"]
        XCTAssertEqual(claves(ModulosRules.favoritos(guardados: repetidos, visibles: tecnico)), ["viatics", "erp-vehiculos"])

        let seis = ["clientes", "erp-cotizaciones", "erp-proyectos", "erp-aprobaciones", "kpis-equipo", "erp-almacen"]
        let cuatro = ModulosRules.favoritos(guardados: seis, visibles: todos)
        XCTAssertEqual(cuatro.count, ModulosRules.maxFavoritos)
        XCTAssertEqual(claves(cuatro), ["clientes", "erp-cotizaciones", "erp-proyectos", "erp-aprobaciones"])
    }

    func testLosFavoritosNoSeRepitenAbajoSalvoAlEditar() {
        let favoritos = ModulosRules.favoritos(guardados: nil, visibles: todos)
        let abajo = ModulosRules.restantes(visibles: todos, favoritos: favoritos, editando: false)
        XCTAssertEqual(abajo.count, todos.count - favoritos.count)
        XCTAssertFalse(claves(abajo).contains("erp-aprobaciones"))
        XCTAssertFalse(claves(abajo).contains("erp-cotizaciones"))
        XCTAssertEqual(abajo.first?.clave, "clientes")

        // Editando salen todos, para poder marcarlos.
        let editando = ModulosRules.restantes(visibles: todos, favoritos: favoritos, editando: true)
        XCTAssertEqual(editando.count, todos.count)

        // Sin favoritos, abajo está todo.
        let sinFavoritos = ModulosRules.restantes(visibles: todos, favoritos: [], editando: false)
        XCTAssertEqual(sinFavoritos.count, todos.count)
    }

    func testAlternarUnFavoritoConTopeDeCuatro() {
        let marca = ModulosRules.alternarFavorito(actuales: [], clave: "x")
        XCTAssertEqual(marca.lista, ["x"])
        XCTAssertTrue(marca.cupo)

        let desmarca = ModulosRules.alternarFavorito(actuales: ["x"], clave: "x")
        XCTAssertEqual(desmarca.lista, [])
        XCTAssertTrue(desmarca.cupo)

        // Con tres todavía cabe el cuarto.
        let cuarto = ModulosRules.alternarFavorito(actuales: ["a", "b", "c"], clave: "d")
        XCTAssertEqual(cuarto.lista, ["a", "b", "c", "d"])
        XCTAssertTrue(cuarto.cupo)

        // Con cuatro no cabe un quinto: la lista no cambia y avisa.
        let lleno = ModulosRules.alternarFavorito(actuales: ["a", "b", "c", "d"], clave: "e")
        XCTAssertEqual(lleno.lista, ["a", "b", "c", "d"])
        XCTAssertFalse(lleno.cupo)

        // Pero con cuatro sí se puede quitar uno.
        let quita = ModulosRules.alternarFavorito(actuales: ["a", "b", "c", "d"], clave: "c")
        XCTAssertEqual(quita.lista, ["a", "b", "d"])
        XCTAssertTrue(quita.cupo)
    }

    func testElTextoDelModoEditarAvisaCuandoYaHayCuatro() {
        XCTAssertEqual(
            ModulosRules.textoDeEdicion(cantidad: 2),
            "Toca un módulo para marcarlo o quitarlo. Máximo 4 favoritos."
        )
        XCTAssertEqual(
            ModulosRules.textoDeEdicion(cantidad: 4),
            "Ya tienes 4 favoritos: quita uno para elegir otro."
        )
    }

    // MARK: Letra grande

    func testLaCuadriculaPasaAListaDesdeLaEscalaDeAndroid() {
        XCTAssertFalse(ModulosRules.usaLista(escalaTotal: 1.0))
        XCTAssertFalse(ModulosRules.usaLista(escalaTotal: 1.14))
        XCTAssertTrue(ModulosRules.usaLista(escalaTotal: 1.15))
        XCTAssertTrue(ModulosRules.usaLista(escalaTotal: 2.0))
    }

    func testLaCuadriculaPasaAListaDesdeLaLetraAX1() {
        let cuadricula: [DynamicTypeSize] = [.xSmall, .small, .medium, .large, .xLarge, .xxLarge, .xxxLarge]
        for tamano in cuadricula {
            XCTAssertFalse(ModulosRules.usaLista(tamano: tamano), "\(tamano)")
        }
        let lista: [DynamicTypeSize] = [.accessibility1, .accessibility2, .accessibility3, .accessibility4, .accessibility5]
        for tamano in lista {
            XCTAssertTrue(ModulosRules.usaLista(tamano: tamano), "\(tamano)")
        }
    }

    // MARK: Búsqueda sin acentos

    func testNormalizarQuitaAcentosMayusculasYEspacios() {
        XCTAssertEqual(ModulosRules.normalizar("  Almacén  "), "almacen")
        XCTAssertEqual(ModulosRules.normalizar("NÓMINA"), "nomina")
        XCTAssertEqual(ModulosRules.normalizar("Viáticos"), "viaticos")
        XCTAssertEqual(ModulosRules.normalizar("Éxito Último"), "exito ultimo")
        XCTAssertEqual(ModulosRules.normalizar("gastos"), "gastos")
        XCTAssertEqual(ModulosRules.normalizar("   "), "")
    }

    func testUnModuloCoincidePorNombreFamiliaOLoQueHace() throws {
        let almacen = try modulo(.almacen)
        let resumen = "Existencias y movimientos"
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "almacen", resumen: resumen))
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "ALMACÉN", resumen: resumen))
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "alma", resumen: resumen))
        // Por lo que hace el módulo.
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "existen", resumen: resumen))
        // Por su familia.
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "recursos", resumen: resumen))
        // Sin consulta coincide todo.
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "", resumen: resumen))
        XCTAssertTrue(ModulosRules.coincide(almacen, consulta: "   ", resumen: resumen))
        // El que empieza con lo escrito va antes que el que solo lo menciona.
        XCTAssertEqual(ModulosRules.cercania(almacen, consulta: "alma"), 0)
        XCTAssertEqual(ModulosRules.cercania(almacen, consulta: "macen"), 1)
        XCTAssertEqual(ModulosRules.cercania(almacen, consulta: "recursos"), 2)
        // Y lo que no es suyo, no.
        XCTAssertFalse(ModulosRules.coincide(almacen, consulta: "vehiculo", resumen: resumen))
        XCTAssertFalse(ModulosRules.coincide(almacen, consulta: "gastos", resumen: resumen))
    }

    func testNominaSeEncuentraSinAcento() throws {
        let nomina = try modulo(.pagosEmpleados)
        XCTAssertTrue(ModulosRules.coincide(nomina, consulta: "nomina", resumen: "Pagos al personal"))
        XCTAssertTrue(ModulosRules.coincide(nomina, consulta: "Nómina", resumen: "Pagos al personal"))
        XCTAssertTrue(ModulosRules.coincide(nomina, consulta: "personal", resumen: "Pagos al personal"))
        XCTAssertTrue(ModulosRules.coincide(nomina, consulta: "dinero", resumen: "Pagos al personal"))
    }

    func testMenosDeDosLetrasNoConsultaALaRed() {
        XCTAssertFalse(ModulosRules.consultaRemota(""))
        XCTAssertFalse(ModulosRules.consultaRemota("a"))
        XCTAssertFalse(ModulosRules.consultaRemota("  a  "))
        XCTAssertTrue(ModulosRules.consultaRemota("ab"))
        XCTAssertTrue(ModulosRules.consultaRemota("  ab "))
    }

    func testLosModulosQueCoincidenSalenComoResultados() {
        let porNombre = ModulosRules.resultadosDeModulos(todos, consulta: "cotiz", rol: .direccion)
        XCTAssertEqual(porNombre.map { $0.clave }, ["erp-cotizaciones"])
        XCTAssertEqual(porNombre.first?.tipo, ModulosRules.TipoResultado.modulo)
        XCTAssertEqual(porNombre.first?.titulo, "Cotizaciones")
        XCTAssertEqual(porNombre.first?.detalle, "Propuestas y su aprobación")

        let porFamilia = ModulosRules.resultadosDeModulos(todos, consulta: "dinero", rol: .direccion)
        XCTAssertEqual(porFamilia.map { $0.clave }, ["erp-gastos", "erp-pagos-empleados", "viatics", "invoicing"])

        XCTAssertTrue(ModulosRules.resultadosDeModulos(todos, consulta: "zzzz", rol: .direccion).isEmpty)
    }

    // MARK: Resultados de personas, clientes y cotizaciones

    func testLasPersonasSeBuscanSinAcentos() {
        let personas = [
            ReunionPersona(id: 1, nombre: "Valeria Montes"),
            ReunionPersona(id: 2, nombre: "Joel Pérez"),
            ReunionPersona(id: 3, nombre: "   "),
            ReunionPersona(id: 4, nombre: "Valentín Ruiz", puesto: "Almacén"),
        ]
        let porInicio = ModulosRules.resultadosDePersonas(personas, consulta: "val")
        XCTAssertEqual(porInicio.map { $0.idNumero }, [1, 4])
        XCTAssertEqual(porInicio.first?.clave, "persona-1")
        XCTAssertEqual(porInicio.first?.titulo, "Valeria Montes")
        XCTAssertEqual(porInicio.first?.tipo, ModulosRules.TipoResultado.persona)

        XCTAssertEqual(ModulosRules.resultadosDePersonas(personas, consulta: "PEREZ").map { $0.idNumero }, [2])
        XCTAssertEqual(ModulosRules.resultadosDePersonas(personas, consulta: "almacen").first?.detalle, "Almacén")
        XCTAssertTrue(ModulosRules.resultadosDePersonas(personas, consulta: "zzzz").isEmpty)
        XCTAssertTrue(ModulosRules.resultadosDePersonas(personas, consulta: "").isEmpty)
    }

    func testLosClientesSeBuscanPorNombreORazonSocial() throws {
        func cliente(_ json: String) throws -> CoreSalesClient {
            try JSONDecoder().decode(CoreSalesClient.self, from: Data(json.utf8))
        }
        let clientes = [
            try cliente(#"{"id": 5, "name": "Corporativo Atlixco", "legalName": "Atlixco SA de CV"}"#),
            try cliente(#"{"id": 6, "name": "Hotel Casa Azul"}"#),
        ]
        let porNombre = ModulosRules.resultadosDeClientes(clientes, consulta: "atlixco")
        XCTAssertEqual(porNombre.map { $0.idNumero }, [5])
        XCTAssertEqual(porNombre.first?.clave, "cliente-5")
        XCTAssertEqual(porNombre.first?.titulo, "Corporativo Atlixco")
        // La razón social se enseña debajo porque es distinta del nombre.
        XCTAssertEqual(porNombre.first?.detalle, "Atlixco SA de CV")

        // Solo por la razón social también aparece.
        XCTAssertEqual(ModulosRules.resultadosDeClientes(clientes, consulta: "sa de cv").map { $0.idNumero }, [5])

        let sinRazon = ModulosRules.resultadosDeClientes(clientes, consulta: "AZUL")
        XCTAssertEqual(sinRazon.map { $0.idNumero }, [6])
        XCTAssertNil(sinRazon.first?.detalle)
        XCTAssertTrue(ModulosRules.resultadosDeClientes(clientes, consulta: "zzzz").isEmpty)
    }

    func testLasCotizacionesSalenPorFolioYClienteLaMasRecientePrimero() throws {
        let filas = [
            try cotizacion(#"{"id": 7, "folio": "NEX-0010", "clienteEmpresa": "Corporativo Atlixco", "createdAt": "2026-12-01T10:00:00.000Z"}"#),
            try cotizacion(#"{"id": 8, "folio": "NEX-0011", "clienteNombre": "Hotel Casa Azul", "createdAt": "2026-12-03T10:00:00.000Z"}"#),
            try cotizacion(#"{"id": 9, "clienteEmpresa": "Atlixco Norte", "createdAt": "2026-12-02T10:00:00.000Z"}"#),
            try cotizacion(#"{"folio": "X-1", "clienteEmpresa": "Atlixco Sur"}"#),
        ]
        let porCliente = ModulosRules.resultadosDeCotizaciones(filas, consulta: "atlixco")
        // La 9 es más reciente que la 7; la que no trae id no se puede abrir y no sale.
        XCTAssertEqual(porCliente.map { $0.idNumero }, [9, 7])
        XCTAssertEqual(porCliente.map { $0.clave }, ["cotizacion-9", "cotizacion-7"])
        // Sin folio: «Cotización 9». Con folio, el folio; debajo, el cliente.
        XCTAssertEqual(porCliente.map { $0.titulo }, ["Cotización 9", "NEX-0010"])
        XCTAssertEqual(porCliente.map { $0.detalle }, ["Atlixco Norte", "Corporativo Atlixco"])
        XCTAssertEqual(porCliente.first?.tipo, ModulosRules.TipoResultado.cotizacion)

        let porFolio = ModulosRules.resultadosDeCotizaciones(filas, consulta: "0011")
        XCTAssertEqual(porFolio.map { $0.idNumero }, [8])
        XCTAssertEqual(porFolio.first?.detalle, "Hotel Casa Azul")
        XCTAssertTrue(ModulosRules.resultadosDeCotizaciones(filas, consulta: "zzzz").isEmpty)
    }

    // MARK: Agrupar resultados

    func testLosResultadosSeAgrupanEnOrdenConMaximoCincoPorGrupo() {
        var entrada: [ModulosRules.Resultado] = [resultado(.cotizacion, 1)]
        entrada += (1...7).map { resultado(.persona, $0) }
        entrada += [resultado(.modulo, 1), resultado(.modulo, 2)]
        entrada += [resultado(.cliente, 1), resultado(.cliente, 2)]

        let grupos = ModulosRules.agruparResultados(entrada)
        XCTAssertEqual(grupos.map { $0.tipo }, [.modulo, .persona, .cliente, .cotizacion])
        XCTAssertEqual(grupos.map { $0.tipo.titulo }, ["Módulos", "Personas", "Clientes", "Cotizaciones"])
        XCTAssertEqual(grupos.map { $0.resultados.count }, [2, 5, 2, 1])
        // De las siete personas quedan las cinco primeras, en su orden.
        XCTAssertEqual(grupos[1].resultados.map { $0.idNumero }, [1, 2, 3, 4, 5])
    }

    func testLosGruposVaciosNoSalenYElMaximoSePuedeCambiar() {
        XCTAssertTrue(ModulosRules.agruparResultados([]).isEmpty)

        let soloClientes = ModulosRules.agruparResultados([resultado(.cliente, 1), resultado(.cliente, 2)])
        XCTAssertEqual(soloClientes.map { $0.tipo }, [.cliente])
        XCTAssertEqual(soloClientes.first?.id, "grupo-\(ModulosRules.TipoResultado.cliente.rawValue)")

        let uno = ModulosRules.agruparResultados(
            [resultado(.modulo, 1), resultado(.modulo, 2), resultado(.persona, 1), resultado(.persona, 2)],
            maxPorGrupo: 1
        )
        XCTAssertEqual(uno.map { $0.resultados.count }, [1, 1])
    }

    func testCadaResultadoTieneSuPropiaClave() {
        let entrada = [resultado(.persona, 1), resultado(.cliente, 1), resultado(.cotizacion, 1), resultado(.modulo, 1)]
        XCTAssertEqual(Set(entrada.map { $0.id }).count, 4)
    }

    // MARK: Cifras vivas

    func testLaCifraDeAprobaciones() {
        XCTAssertEqual(ModulosRules.cifraAprobaciones(pendientes: 6), ModulosRules.Cifra(valor: "6", pie: "por aprobar"))
        XCTAssertEqual(ModulosRules.cifraAprobaciones(pendientes: 1).valor, "1")
        XCTAssertEqual(ModulosRules.cifraAprobaciones(pendientes: 0).valor, "0")
        // Un conteo negativo no se pinta.
        XCTAssertEqual(ModulosRules.cifraAprobaciones(pendientes: -3).valor, "0")
    }

    func testLaCifraDeCotizacionesLlevaSiempreSusDosDecimales() {
        XCTAssertEqual(
            ModulosRules.cifraCotizaciones(porCerrar: "$297,133.00"),
            ModulosRules.Cifra(valor: "$297,133.00", pie: "por cerrar · MXN")
        )
        // Con centavos de verdad se conservan.
        XCTAssertEqual(ModulosRules.cifraCotizaciones(porCerrar: "$297,133.50").valor, "$297,133.50")
        XCTAssertEqual(ModulosRules.cifraCotizaciones(porCerrar: "$0.00").valor, "$0.00")
    }

    func testLaCifraDeCotizacionesSumaSoloLasEnviadas() throws {
        let filas = [
            try cotizacion(#"{"id": 1, "estado": "ENVIADA", "total": "100000"}"#),
            try cotizacion(#"{"id": 2, "estado": "ENVIADA", "total": "197133"}"#),
            try cotizacion(#"{"id": 3, "estado": "BORRADOR", "total": "999"}"#),
            try cotizacion(#"{"id": 4, "estado": "APROBADA", "total": "5000"}"#),
        ]
        let cifra = ModulosRules.cifraCotizaciones(lista: filas)
        XCTAssertEqual(cifra, ModulosRules.Cifra(valor: "$297,133.00", pie: "por cerrar · MXN"))
        // Los dólares no se suman a los pesos; si solo hay dólares, se dice.
        let dolares = try cotizacion(#"{"id": 5, "estado": "ENVIADA", "total": "300", "currency": "USD"}"#)
        XCTAssertEqual(ModulosRules.cifraCotizaciones(lista: filas + [dolares]).valor, "$297,133.00")
        XCTAssertEqual(ModulosRules.cifraCotizaciones(lista: [dolares]), ModulosRules.Cifra(valor: "$300.00", pie: "por cerrar · USD"))
        // Sin enviadas no hay nada en la mesa.
        XCTAssertEqual(ModulosRules.cifraCotizaciones(lista: []).valor, "$0.00")
    }

    func testSoloAprobacionesYCotizacionesTraenDatoVivo() throws {
        let aprobaciones = try modulo(.aprobaciones)
        let cotizaciones = try modulo(.cotizaciones)
        let almacen = try modulo(.almacen)
        XCTAssertTrue(ModulosRules.tieneCifraViva(aprobaciones))
        XCTAssertTrue(ModulosRules.tieneCifraViva(cotizaciones))
        XCTAssertFalse(ModulosRules.tieneCifraViva(almacen))
        let clientes = try XCTUnwrap(ModulosRules.porClave(ModulosRules.claveClientes))
        XCTAssertFalse(ModulosRules.tieneCifraViva(clientes))
    }

    // MARK: Textos

    func testElResumenDependeDelRol() throws {
        let clientes = try XCTUnwrap(ModulosRules.porClave(ModulosRules.claveClientes))
        XCTAssertEqual(ModulosRules.resumen(clientes, rol: .personal), "Fichas y sucursales")

        let cotizaciones = try modulo(.cotizaciones)
        XCTAssertEqual(ModulosRules.resumen(cotizaciones, rol: .direccion), "Propuestas y su aprobación")
        XCTAssertEqual(ModulosRules.resumen(cotizaciones, rol: .administra), "Propuestas y seguimiento")
        XCTAssertEqual(ModulosRules.resumen(cotizaciones, rol: .personal), "Propuestas y seguimiento")

        let vehiculos = try modulo(.vehiculos)
        XCTAssertEqual(ModulosRules.resumen(vehiculos, rol: .direccion), "Flotilla, costos y pendientes")
        XCTAssertEqual(ModulosRules.resumen(vehiculos, rol: .administra), "Salidas, regresos y altas")
        XCTAssertEqual(ModulosRules.resumen(vehiculos, rol: .personal), "Saca, regresa y carga gasolina")

        let herramientas = try modulo(.herramientas)
        XCTAssertEqual(ModulosRules.resumen(herramientas, rol: .direccion), "Préstamos e inventario")
        XCTAssertEqual(ModulosRules.resumen(herramientas, rol: .personal), "Tu kit y tus préstamos")
    }

    func testTodoResumenCabeEnUnaLinea() {
        let roles: [RolDelMenu] = [.direccion, .administra, .personal]
        for modulo in ModulosRules.catalogo {
            for rol in roles {
                let texto = ModulosRules.resumen(modulo, rol: rol)
                XCTAssertFalse(texto.isEmpty, modulo.clave)
                XCTAssertLessThanOrEqual(texto.count, ModulosRules.maxCaracteresResumen, "\(modulo.clave): \(texto)")
            }
        }
    }

    func testLaDescripcionDeVoiceOver() throws {
        let aprobaciones = try modulo(.aprobaciones)
        let almacen = try modulo(.almacen)
        let cifra = ModulosRules.Cifra(valor: "6", pie: "por aprobar")
        XCTAssertEqual(ModulosRules.descripcion(aprobaciones, cifra: cifra), "Aprobaciones, 6 por aprobar")
        XCTAssertEqual(
            ModulosRules.descripcion(aprobaciones, cifra: cifra, favorito: true),
            "Aprobaciones, 6 por aprobar, favorito"
        )
        XCTAssertEqual(ModulosRules.descripcion(almacen, cifra: nil), "Almacén")
        XCTAssertEqual(ModulosRules.descripcion(almacen, cifra: nil, favorito: true), "Almacén, favorito")
    }

    func testLaDescripcionDeUnResultado() {
        let cotizacion = ModulosRules.Resultado(
            tipo: .cotizacion, idNumero: 7, clave: "cotizacion-7", titulo: "NEX-0010", detalle: "Corporativo Atlixco"
        )
        XCTAssertEqual(ModulosRules.descripcion(cotizacion), "Cotización NEX-0010, Corporativo Atlixco")
        let persona = ModulosRules.Resultado(
            tipo: .persona, idNumero: 1, clave: "persona-1", titulo: "Valeria Montes", detalle: nil
        )
        XCTAssertEqual(ModulosRules.descripcion(persona), "Persona Valeria Montes")
    }

    // MARK: Favoritos guardados en el teléfono

    func testElFormatoGuardadoEsClaveComaClave() {
        XCTAssertEqual(ModulosFavoritosStore.clavePrefs, "nexara_modulos_favoritos")
        XCTAssertEqual(ModulosFavoritosStore.codificar(["erp-aprobaciones", "viatics"]), "erp-aprobaciones,viatics")
        XCTAssertEqual(ModulosFavoritosStore.codificar([]), "")
        // Nunca guardado: nil. Guardado sin ninguno: lista vacía.
        XCTAssertNil(ModulosFavoritosStore.decodificar(nil))
        XCTAssertEqual(ModulosFavoritosStore.decodificar("") ?? ["x"], [])
        XCTAssertEqual(ModulosFavoritosStore.decodificar("a, b,,c ") ?? [], ["a", "b", "c"])
    }

    func testLosFavoritosSobrevivenAlReabrirLaApp() throws {
        let nombre = "mx.nexara.pruebas.modulos-favoritos"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: nombre))
        defaults.removePersistentDomain(forName: nombre)
        defer { defaults.removePersistentDomain(forName: nombre) }

        let almacen = ModulosFavoritosStore(defaults: defaults)
        XCTAssertNil(almacen.favoritos)

        almacen.guardar(["erp-aprobaciones", "viatics"])
        XCTAssertEqual(almacen.favoritos ?? [], ["erp-aprobaciones", "viatics"])
        XCTAssertEqual(defaults.string(forKey: ModulosFavoritosStore.clavePrefs), "erp-aprobaciones,viatics")

        // Otra instancia (la app abierta de nuevo) lee lo mismo.
        let reabierto = ModulosFavoritosStore(defaults: defaults)
        XCTAssertEqual(reabierto.favoritos ?? [], ["erp-aprobaciones", "viatics"])

        // «No quiero ninguno» se guarda y no vuelve a los de omisión.
        reabierto.guardar([])
        let sinNinguno = ModulosFavoritosStore(defaults: defaults)
        XCTAssertEqual(sinNinguno.favoritos ?? ["x"], [])
    }

    // MARK: Bloques de la rejilla

    func testDosFamiliasChicasSeguidasCompartenFila() {
        let grupos = ModulosRules.porFamilia(todos)
        let bloques = ModulosRules.bloques(grupos)
        // No se pierde ni se repite ninguna familia, y el orden se respeta.
        XCTAssertEqual(bloques.flatMap { $0 }.map { $0.familia }, grupos.map { $0.familia })
        for bloque in bloques {
            XCTAssertTrue(bloque.count == 1 || bloque.count == 2)
            if bloque.count == 2 {
                XCTAssertTrue(bloque.allSatisfy { $0.modulos.count <= 2 }, "solo las familias chicas van lado a lado")
            }
        }
        XCTAssertTrue(ModulosRules.bloques([]).isEmpty)
    }

    // MARK: Vertientes

    func testQuienLlevaProyectosYClientesVeLasCuatroAreasYNoSeRepitenAbajo() {
        let v = ModulosRules.vertientes(visibles: todos)
        // Mismo orden y frases que la web (18-12-2026).
        XCTAssertEqual(v.map { $0.vertiente }, [.proyectos, .servicios, .comercial, .operativo])
        XCTAssertEqual(ModulosRules.Vertiente.comercial.frase, "Clientes que solo piden suministro de equipo")
        XCTAssertEqual(ModulosRules.Vertiente.operativo.frase, "Tareas internas, traslados y lo administrativo")
        // Comercial y Operativo abren el módulo Operativo, cada una en su área; Clientes queda abajo.
        XCTAssertEqual(
            v.map { $0.modulo?.clave },
            [CoreExtraModule.proyectos.rawValue, CoreExtraModule.servicios.rawValue, CoreExtraModule.operativo.rawValue, CoreExtraModule.operativo.rawValue]
        )
        XCTAssertEqual(v.map { OperativoRules.area(deTarjeta: $0.vertiente) }, [nil, nil, .comercial, .interna])
        XCTAssertEqual(v[2].icono, "cart")
        let abajo = claves(ModulosRules.sinVertientes(visibles: todos, vertientes: v))
        XCTAssertFalse(abajo.contains(CoreExtraModule.proyectos.rawValue))
        XCTAssertFalse(abajo.contains(CoreExtraModule.servicios.rawValue))
        XCTAssertFalse(abajo.contains(CoreExtraModule.operativo.rawValue))
        XCTAssertTrue(abajo.contains(ModulosRules.claveClientes))
        XCTAssertEqual(abajo.count, todos.count - 3)
    }

    func testLoQueAtiendeCadaPuestoVaAlFrenteDeLaTira() {
        let claves = ["resumen", "actividades", "asistencia", "erp-gastos", "viatics", "invoicing", "erp-vehiculos"]
        XCTAssertEqual(
            ModulosRules.ordenDeTira(claves, puesto: .contadora),
            ["resumen", "invoicing", "viatics", "erp-gastos", "actividades", "asistencia", "erp-vehiculos"]
        )
        XCTAssertEqual(ModulosRules.ordenDeTira(["actividades", "asistencia", "viatics"], puesto: .gestora), ["viatics", "actividades", "asistencia"])
        XCTAssertEqual(ModulosRules.ordenDeTira(claves, puesto: .porModulos), claves)
    }

    func testElPersonalDeCampoNoVeVertientesYConservaSusModulos() {
        let v = ModulosRules.vertientes(visibles: tecnico)
        XCTAssertTrue(v.isEmpty)
        XCTAssertEqual(ModulosRules.sinVertientes(visibles: tecnico, vertientes: v), tecnico)
    }

    func testUnCuadroSoloNoAgrupaNadaYSuModuloVaConLosDemas() {
        let soloProyectos = ModulosRules.visibles(extras: [.proyectos, .gastos], tieneClientes: false)
        XCTAssertTrue(ModulosRules.vertientes(visibles: soloProyectos).isEmpty)
        let conServicios = ModulosRules.visibles(extras: [.proyectos, .servicios], tieneClientes: false)
        XCTAssertEqual(ModulosRules.vertientes(visibles: conServicios).map { $0.vertiente }, [.proyectos, .servicios])
    }

}
