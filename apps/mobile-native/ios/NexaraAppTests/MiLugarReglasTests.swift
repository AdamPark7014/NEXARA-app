import XCTest
@testable import NexaraApp

/// «Tu lugar» del Inicio (20-12-2026). Los casos son los de `apps/web/lib/inicio-lugar.spec.ts`: la misma lectura en la
/// web, en Android y aquí. Más la decodificación de `GET desempeno/mi-lugar`.
final class MiLugarReglasTests: XCTestCase {

    /// Base de la web: semana, «Campo y soporte», 3.º de 8, índice 92, promedio 85, el mejor 120, subió 4.
    private func base(
        periodo: String = "semana",
        posicion: Int? = 3,
        total: Int = 8,
        indice: Int? = 92,
        promedio: Int? = 85,
        mejor: Int? = 120,
        medidas: Int = 6,
        tendencia: MiLugar.Tendencia? = MiLugar.Tendencia(indiceAnterior: 88, delta: 4, sentido: "sube"),
        sinLugar: MiLugar.SinLugar? = nil,
        grupo: String? = "campo"
    ) -> MiLugar {
        MiLugar(
            periodo: periodo, desde: "2026-12-14", hasta: "2026-12-20",
            grupo: grupo, tituloGrupo: grupo == nil ? nil : "Campo y soporte",
            posicion: posicion, total: total, indice: indice, nivel: "EN_TIEMPO",
            promedioGrupo: promedio, mejorIndice: mejor,
            medidas: medidas, minimoMedidas: 3, tendencia: tendencia, sinLugar: sinLugar
        )
    }

    // MARK: Principal, cifras y mensaje

    func testConLugarDiceTercerLugarDeOchoYTresCifras() throws {
        let l = try XCTUnwrap(MiLugarReglas.lectura(base()))
        XCTAssertEqual(l.principal, "3.º de 8")
        XCTAssertTrue(l.conLugar)
        XCTAssertEqual(l.cifras, [
            MiLugarReglas.Cifra(etiqueta: "Tu índice", valor: 92, destaca: true),
            MiLugarReglas.Cifra(etiqueta: "Promedio", valor: 85),
            MiLugarReglas.Cifra(etiqueta: "El mejor", valor: 120),
        ])
        XCTAssertEqual(l.mensaje, "Estás arriba del promedio de tu rango.")
        XCTAssertNil(l.motivo)
    }

    func testAlFrenteSiVaEnPrimerLugarConMasDeUno() throws {
        let l = try XCTUnwrap(MiLugarReglas.lectura(base(posicion: 1, indice: 120)))
        XCTAssertEqual(l.principal, "1.º de 8")
        XCTAssertEqual(l.mensaje, "Vas al frente de tu rango.")
    }

    func testPorDebajoDelPromedio() throws {
        let l = try XCTUnwrap(MiLugarReglas.lectura(base(indice: 70)))
        XCTAssertEqual(l.mensaje, "Estás por debajo del promedio de tu rango.")
    }

    func testJustoEnElPromedio() throws {
        let l = try XCTUnwrap(MiLugarReglas.lectura(base(indice: 85)))
        XCTAssertEqual(l.mensaje, "Vas justo en el promedio de tu rango.")
    }

    func testSoloUnoEnElRangoNoDiceNadaNiMuestraElMejor() throws {
        let l = try XCTUnwrap(MiLugarReglas.lectura(base(posicion: 1, total: 1, indice: 92, promedio: 92, mejor: 92)))
        XCTAssertEqual(l.principal, "1.º de 1")
        XCTAssertEqual(l.cifras.map { $0.etiqueta }, ["Tu índice", "Promedio"])
        XCTAssertNil(l.mensaje)
        XCTAssertNil(l.barra?.mejor)
    }

    // MARK: Tendencia

    func testTendenciaQueSube() throws {
        let t = try XCTUnwrap(MiLugarReglas.lectura(base())?.tendencia)
        XCTAssertEqual(t.texto, "▲ 4 vs semana pasada")
        XCTAssertEqual(t.lectura, "Subes 4 puntos contra la semana pasada")
        XCTAssertEqual(t.sentido, .sube)
    }

    func testTendenciaQueBajaEnElMesYUnPuntoEnSingular() throws {
        let m = base(periodo: "mes", tendencia: MiLugar.Tendencia(indiceAnterior: 93, delta: -1, sentido: "baja"))
        let t = try XCTUnwrap(MiLugarReglas.lectura(m)?.tendencia)
        XCTAssertEqual(t.texto, "▼ 1 vs mes pasado")
        XCTAssertEqual(t.lectura, "Bajas 1 punto contra el mes pasado")
        XCTAssertEqual(t.sentido, .baja)
    }

    func testTendenciaIgual() throws {
        let l = base(tendencia: MiLugar.Tendencia(indiceAnterior: 92, delta: 0, sentido: "igual"))
        let t = try XCTUnwrap(MiLugarReglas.lectura(l)?.tendencia)
        XCTAssertEqual(t.texto, "Igual que la semana pasada")
        XCTAssertEqual(t.lectura, "Igual que la semana pasada")
        XCTAssertEqual(t.sentido, .igual)
    }

    func testSinTendenciaNoHayTendencia() {
        XCTAssertNil(MiLugarReglas.lectura(base(tendencia: nil))?.tendencia)
    }

    // MARK: Sin lugar y sin tarjeta

    func testSinLugarAunPorPocasActividades() throws {
        let motivo = "Llevas 1 de 3 actividades medidas esta semana; con 3 entras al ranking."
        let l = base(
            posicion: nil, total: 8, indice: 100, promedio: 85, mejor: 120, medidas: 1, tendencia: nil,
            sinLugar: MiLugar.SinLugar(codigo: "pocas_actividades", motivo: motivo)
        )
        let lectura = try XCTUnwrap(MiLugarReglas.lectura(l))
        XCTAssertEqual(lectura.principal, "Sin lugar aún")
        XCTAssertFalse(lectura.conLugar)
        XCTAssertTrue(lectura.cifras.isEmpty)
        XCTAssertNil(lectura.barra)
        XCTAssertTrue(lectura.motivo?.contains("1 de 3") == true)
    }

    func testNoSeMideNoSaleTarjeta() {
        let l = base(
            posicion: nil, indice: nil, promedio: nil, mejor: nil, tendencia: nil,
            sinLugar: MiLugar.SinLugar(codigo: "no_se_mide", motivo: "No se mide"), grupo: nil
        )
        XCTAssertNil(MiLugarReglas.lectura(l))
    }

    func testSinGrupoNoSaleTarjeta() {
        XCTAssertNil(MiLugarReglas.lectura(base(grupo: nil)))
        XCTAssertNil(MiLugarReglas.lectura(base(grupo: "")))
    }

    func testSinRespuestaNoSaleTarjeta() {
        XCTAssertNil(MiLugarReglas.lectura(nil))
    }

    // MARK: Barra y ordinales

    func testAnchoDeLaBarra() {
        XCTAssertEqual(MiLugarReglas.ancho(100), 50)
        XCTAssertEqual(MiLugarReglas.ancho(300), 100)
        XCTAssertEqual(MiLugarReglas.ancho(40), 4)
    }

    func testBarraConIndicePromedioYMejorEnCien() throws {
        let l = base(indice: 100, promedio: 100, mejor: 100)
        let barra = try XCTUnwrap(MiLugarReglas.lectura(l)?.barra)
        XCTAssertEqual(barra, MiLugarReglas.Barra(indice: 50, promedio: 50, mejor: 50))
    }

    func testOrdinal() {
        XCTAssertEqual(MiLugarReglas.ordinal(1), "1.º")
        XCTAssertEqual(MiLugarReglas.ordinal(12), "12.º")
    }

    // MARK: Lo que lee VoiceOver

    func testEtiquetaDeVozLeeTodoEnUnaFrase() throws {
        let actual = base()
        let lectura = try XCTUnwrap(MiLugarReglas.lectura(actual))
        let voz = MiLugarReglas.etiquetaVoz(lectura, titulo: actual.tituloGrupo, periodo: .semana)
        XCTAssertEqual(
            voz,
            "Tu lugar, Campo y soporte, esta semana: 3.º de 8. Estás arriba del promedio de tu rango. "
                + "Tu índice 92, Promedio 85, El mejor 120. Subes 4 puntos contra la semana pasada."
        )
    }

    func testEtiquetaDeVozDelMesYSinLugar() throws {
        let sin = base(
            periodo: "mes", posicion: nil, indice: 100, medidas: 1, tendencia: nil,
            sinLugar: MiLugar.SinLugar(codigo: "pocas_actividades", motivo: "Llevas 1 de 3 actividades medidas.")
        )
        let lectura = try XCTUnwrap(MiLugarReglas.lectura(sin))
        let voz = MiLugarReglas.etiquetaVoz(lectura, titulo: "Campo y soporte", periodo: .mes)
        XCTAssertEqual(voz, "Tu lugar, Campo y soporte, este mes: Sin lugar aún. Llevas 1 de 3 actividades medidas.")
    }

    // MARK: Decodificación de `GET desempeno/mi-lugar`

    func testDecodificaLaRespuestaCompleta() throws {
        let json = """
        {"periodo":"semana","desde":"2026-12-14","hasta":"2026-12-20","grupo":"campo","tituloGrupo":"Campo y soporte",
         "posicion":3,"total":8,"indice":92,"nivel":"EN_TIEMPO","promedioGrupo":85,"mejorIndice":120,
         "medidas":6,"minimoMedidas":3,
         "tendencia":{"indiceAnterior":88,"delta":4,"sentido":"sube"},"sinLugar":null}
        """
        let l = try JSONDecoder().decode(MiLugar.self, from: Data(json.utf8))
        XCTAssertEqual(l.periodo, "semana")
        XCTAssertEqual(l.tituloGrupo, "Campo y soporte")
        XCTAssertEqual(l.posicion, 3)
        XCTAssertEqual(l.total, 8)
        XCTAssertEqual(l.indice, 92)
        XCTAssertEqual(l.promedioGrupo, 85)
        XCTAssertEqual(l.mejorIndice, 120)
        XCTAssertEqual(l.tendencia, MiLugar.Tendencia(indiceAnterior: 88, delta: 4, sentido: "sube"))
        XCTAssertNil(l.sinLugar)
        XCTAssertEqual(MiLugarReglas.lectura(l)?.principal, "3.º de 8")
    }

    func testDecodificaSinLugarYNulos() throws {
        let json = """
        {"periodo":"mes","desde":"2026-12-01","hasta":"2026-12-31","grupo":"campo","tituloGrupo":"Campo y soporte",
         "posicion":null,"total":8,"indice":null,"nivel":null,"promedioGrupo":85,"mejorIndice":120,
         "medidas":1,"minimoMedidas":3,"tendencia":null,
         "sinLugar":{"codigo":"pocas_actividades","motivo":"Llevas 1 de 3 actividades medidas este mes; con 3 entras al ranking."}}
        """
        let l = try JSONDecoder().decode(MiLugar.self, from: Data(json.utf8))
        XCTAssertNil(l.posicion)
        XCTAssertNil(l.indice)
        XCTAssertNil(l.tendencia)
        XCTAssertEqual(l.sinLugar?.codigo, "pocas_actividades")
        XCTAssertEqual(MiLugarReglas.lectura(l)?.principal, "Sin lugar aún")
    }

    func testDecodificaNumerosConDecimalONoEnterosSinTirarLaTarjeta() throws {
        // El API redondea, pero una versión nueva o un proxy puede mandar 92.0 o «92»: se lee como 92.
        let json = #"{"periodo":"semana","grupo":"campo","tituloGrupo":"Campo","posicion":"3","total":8.0,"indice":92.4,"promedioGrupo":85}"#
        let l = try JSONDecoder().decode(MiLugar.self, from: Data(json.utf8))
        XCTAssertEqual(l.posicion, 3)
        XCTAssertEqual(l.total, 8)
        XCTAssertEqual(l.indice, 92)
    }

    func testDecodificaUnCuerpoVacioSinTirarse() throws {
        let l = try JSONDecoder().decode(MiLugar.self, from: Data("{}".utf8))
        XCTAssertNil(l.grupo)
        XCTAssertNil(MiLugarReglas.lectura(l))
    }

    func testDeCuantosConYSinRango() {
        XCTAssertEqual(MiLugarReglas.deCuantos(MiLugar(grupo: "campo", tituloGrupo: "Campo y soporte", total: 9)), "de 9 en Campo y soporte")
        XCTAssertEqual(MiLugarReglas.deCuantos(MiLugar(grupo: "campo", total: 4)), "de 4")
    }
}
