import XCTest
@testable import NexaraApp

/// La minuta en el iPhone: el borrador por asunto, lo que falta antes de aprobar y las notas por tramo (24-12-2026).
/// Mismas reglas y mismas palabras que Android (`MinutaRulesTest`).
final class MinutaReunionTests: XCTestCase {
    private typealias Reglas = MinutaReglas

    private func persona(_ id: Int, _ nombre: String) -> [String: Any] { ["id": id, "nombre": nombre] }

    private func minuta() -> MinutaIA {
        let acuerdos: [[String: Any]] = [
            ["descripcion": "Enviar la cotización", "responsable": persona(7, "Luis"), "fechaCompromiso": "2026-12-24", "prioridad": "alta", "asunto": "Bodega"],
            ["descripcion": "Llamar al proveedor", "textoResponsable": " el de compras ", "responsableCandidatos": [persona(9, "Compras 1")], "prioridad": "urgente"],
            ["descripcion": "   "],
        ]
        return MinutaIA(mapa: [
            "resumenEjecutivo": "Se revisó el avance.", "acuerdos": acuerdos, "lecciones": ["Pedir con anticipación"],
            "riesgos": [["riesgo": "Lluvia"]],
        ])
    }

    private func propuesta(_ cambiar: (inout Reglas.Propuesta) -> Void = { _ in }) -> Reglas.Propuesta {
        var p = Reglas.acuerdoAMano(id: 0)
        p.descripcion = "Pedir el rack"
        p.responsableId = 7
        p.fecha = "2026-12-18"
        p.prioridad = "alta"
        cambiar(&p)
        return p
    }

    func testAntesDeAprobarDiceQueFaltaYEnCualAcuerdo() {
        var p = Reglas.propuestas(de: minuta())
        XCTAssertEqual(Reglas.loQueFalta(p)?.indice, 1)
        XCTAssertEqual(Reglas.loQueFalta(p)?.texto, "Falta a quién le toca este acuerdo. Asígnalo o quítalo.")
        var quitado = p
        quitado[1].incluir = false
        XCTAssertNil(Reglas.loQueFalta(quitado))
        p[1].responsableId = 9
        XCTAssertNil(Reglas.loQueFalta(p))
        // Uno agregado a mano y dejado en blanco tampoco se reparte.
        var enBlanco = Reglas.acuerdoAMano(id: p.count, asunto: "Bodega")
        enBlanco.responsableId = 9
        XCTAssertEqual(Reglas.loQueFalta(p + [enBlanco])?.indice, p.count)
        XCTAssertEqual(Reglas.loQueFalta(p + [enBlanco])?.texto, "Hay un acuerdo sin texto. Escríbelo o quítalo.")
        // Una lección en blanco no se manda, pero no detiene.
        XCTAssertNil(Reglas.loQueFalta([propuesta { $0.tipo = "LECCION"; $0.descripcion = ""; $0.responsableId = nil }]))
    }

    func testUnAcuerdoAManoNaceMarcadoConActividadYEnElAsuntoQueSeEstaViendo() {
        let a = Reglas.acuerdoAMano(id: 4, asunto: "Bodega")
        XCTAssertEqual(a.id, 4)
        XCTAssertTrue(a.incluir && a.comoActividad)
        XCTAssertEqual(a.tipo, "ACUERDO")
        XCTAssertEqual(a.asunto, "Bodega")
        XCTAssertEqual(Reglas.propuestas(de: minuta()).first?.asunto, "Bodega")
    }

    func testElRenglonDiceQuienParaCuandoYSiUrge() {
        XCTAssertEqual(Reglas.lineaDe(propuesta(), nombre: "David Salas"), "David · vie 18 dic · prioridad alta")
        XCTAssertEqual(Reglas.lineaDe(propuesta { $0.fecha = ""; $0.prioridad = "media" }, nombre: "David Salas"), "David · sin fecha")
        XCTAssertNil(Reglas.lineaDe(propuesta { $0.responsableId = nil }, nombre: nil))
        XCTAssertNil(Reglas.lineaDe(propuesta(), nombre: " "))
    }

    func testAlElegirAQuienVanPrimeroEntreQuienesDudoLaIA() {
        let p = Reglas.propuestas(de: minuta())
        XCTAssertEqual(Reglas.quiza(p[1]), [9])
        XCTAssertEqual(Reglas.loQueDijeron(p[1]), "En la reunión dijeron «el de compras»")
        var asignado = p[1]
        asignado.responsableId = 9
        XCTAssertEqual(Reglas.quiza(asignado), [])
        XCTAssertNil(Reglas.loQueDijeron(asignado))
    }

    func testElBotonDiceCuantosAcuerdosYActividades() {
        var p = Reglas.propuestas(de: minuta())
        p[1].responsableId = 9
        XCTAssertEqual(Reglas.textoGuardar(p), "Guardar 2 y crear 2 actividades")
        XCTAssertEqual(Reglas.textoGuardar([p[0]]), "Guardar 1 y crear 1 actividad")
        XCTAssertEqual(Reglas.textoGuardar([propuesta { $0.comoActividad = false }]), "Guardar 1")
        XCTAssertEqual(Reglas.textoGuardar([]), "Guardar")
    }

    func testUnAcuerdoAManoPideTextoYResponsablePeroUnaLeccionNo() {
        typealias A = ReunionesAccionesRules
        XCTAssertEqual(A.motivoAcuerdo(tipo: "ACUERDO", descripcion: "  ", responsableId: 3), "Escribe qué se acordó.")
        XCTAssertEqual(A.motivoAcuerdo(tipo: "LECCION", descripcion: "", responsableId: nil), "Escríbelo para guardarlo.")
        XCTAssertEqual(A.motivoAcuerdo(tipo: "ACUERDO", descripcion: "Comprar", responsableId: nil), "Un acuerdo necesita a alguien a cargo.")
        XCTAssertEqual(A.motivoAcuerdo(tipo: "RIESGO", descripcion: String(repeating: "x", count: 4001), responsableId: nil), "El texto es muy largo.")
        XCTAssertNil(A.motivoAcuerdo(tipo: "LECCION", descripcion: "Pedir antes", responsableId: nil))
    }

    func testCorregirUnAcuerdoGuardadoNoLeQuitaElDiaQueTenia() {
        typealias A = ReunionesAccionesRules
        XCTAssertEqual(
            A.correccion(tipo: "ACUERDO", descripcion: " Pedir dos racks ", responsableId: 7, fecha: ""),
            ReunionAcuerdoCambio(descripcion: "Pedir dos racks", responsableId: 7)
        )
        XCTAssertEqual(A.correccion(tipo: "ACUERDO", descripcion: "x", responsableId: 7, fecha: "2026-12-30").fechaCompromiso, "2026-12-30")
        XCTAssertEqual(A.correccion(tipo: "LECCION", descripcion: "x", responsableId: 7, fecha: "2026-12-30"), ReunionAcuerdoCambio(descripcion: "x"))
    }

    func testLasNotasPorTramoDicenDeQueMinutoSonYQuedanMarcadas() {
        let notas: [String: Any] = [
            "temas": [["titulo": " Cámaras ", "puntos": ["Faltan 4"]], ["titulo": " "]],
            "decisiones": ["Se compra el lunes"],
            "acuerdos": [
                ["que": "Pedir el rack", "responsable": "David", "fecha": "2026-12-18", "prioridad": "alta"],
                ["que": "Llamar al cliente"],
            ] as [[String: Any]],
            "pendientes": ["Contrato"], "riesgos": ["Lluvia"],
        ]
        let t = Reglas.tramos([
            GrabacionNota(mapa: ["desde": 1, "hasta": 4, "inicioMs": 0, "finMs": 240_000, "notas": notas]),
            GrabacionNota(mapa: ["desde": 5, "hasta": 8, "notas": [String: Any]()]),
        ])
        XCTAssertEqual(t.map(\.rango), ["0 s a 4 min", "Parte 5 a 8"])
        XCTAssertEqual(t[0].temas.map(\.titulo), ["Cámaras"])
        XCTAssertEqual(t[0].marcas, [
            Reglas.Marca(tipo: "Decisión", texto: "Se compra el lunes"),
            Reglas.Marca(tipo: "Acuerdo", texto: "Pedir el rack", dato: "David · vie 18 dic · prioridad alta"),
            Reglas.Marca(tipo: "Acuerdo", texto: "Llamar al cliente", dato: "sin responsable"),
            Reglas.Marca(tipo: "Pendiente", texto: "Contrato"),
            Reglas.Marca(tipo: "Riesgo", texto: "Lluvia"),
        ])
        XCTAssertTrue(t[1].vacio)
        XCTAssertFalse(t[0].vacio)
    }

    func testLasDuracionesSeLeenEnPalabras() {
        XCTAssertEqual(Reglas.duracionLegible(ms: 45_000), "45 s")
        XCTAssertEqual(Reglas.duracionLegible(ms: 12 * 60_000 + 30_000), "12 min")
        XCTAssertEqual(Reglas.duracionLegible(ms: 65 * 60_000), "1 h 05 min")
        XCTAssertEqual(Reglas.duracionLegible(ms: nil), "0 s")
    }

    func testLasNotasPegadasNecesitanQuincePalabrasYDiceCuantasLlevas() {
        XCTAssertEqual(GrabacionReglas.errorDeTexto("uno dos tres"), "Pega un poco más: la minuta necesita al menos 15 palabras (llevas 3).")
        XCTAssertNil(GrabacionReglas.errorDeTexto(Array(repeating: "palabra", count: 15).joined(separator: " ")))
    }
}
