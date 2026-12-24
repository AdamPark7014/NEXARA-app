import Foundation

/// Definir lo que hay que llevar a una actividad. Gemelo de `HerramientasEditorRules.kt`; límites y atajos de
/// `apps/web/lib/herramientas-checklist.ts`.
enum HerramientasEditorReglas {
    static let maxRenglones = 40
    static let maxLargo = 300

    static let atajosDeCuadrilla = [
        "Escalera", "Taladro con brocas", "Ponchadora RJ45", "Probador de red", "Multímetro", "Juego de desarmadores",
        "Pinzas de electricista", "Arnés de seguridad", "Extensión eléctrica", "Laptop de configuración",
    ]

    /// `id` nulo = todavía no está guardado. `toolId` = una pieza concreta del almacén, con su `serie`.
    struct Renglon: Equatable {
        var id: Int?
        var descripcion: String
        var cantidad: Double = 1
        var productId: Int?
        var toolId: Int?
        var serie: String?
    }

    static func desde(_ requisitos: [HerramientaRequisito]) -> [Renglon] {
        requisitos.map {
            Renglon(
                id: $0.id, descripcion: $0.descripcion ?? "", cantidad: $0.cantidad ?? 1,
                productId: $0.productId, toolId: $0.toolId, serie: $0.herramienta?.serie
            )
        }
    }

    /// Sin acentos, mayúsculas ni espacios de más: así decide el servidor qué está repetido, y lo repetido lo tira callado.
    static func clave(_ descripcion: String) -> String {
        descripcion
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
    }

    /// Por qué no se puede agregar; nulo si se puede.
    static func impedimento(_ lista: [Renglon], _ descripcion: String) -> String? {
        let nueva = clave(descripcion)
        if nueva.isEmpty { return "Escribe qué herramienta." }
        if lista.contains(where: { clave($0.descripcion) == nueva }) { return "Esa herramienta ya está en la lista." }
        if lista.count >= maxRenglones { return "La lista llega hasta \(maxRenglones) herramientas." }
        return nil
    }

    static func agregar(_ lista: [Renglon], _ renglon: Renglon) -> [Renglon] {
        impedimento(lista, renglon.descripcion) == nil ? lista + [renglon] : lista
    }

    static func escrita(_ texto: String) -> Renglon {
        Renglon(descripcion: String(limpio(texto).prefix(maxLargo)))
    }

    static func dePieza(id: Int, nombre: String?, modelo: String?, serie: String?) -> Renglon {
        let partes = [nombre, modelo].map { limpio($0 ?? "") }.filter { !$0.isEmpty }
        return conSerie(Renglon(descripcion: partes.joined(separator: " "), toolId: id, serie: serie))
    }

    static func atajos(_ lista: [Renglon]) -> [String] {
        atajosDeCuadrilla.filter { impedimento(lista, $0) == nil }
    }

    /// De uno en uno y nunca menos de 1; «30.5 metros» baja a 29.5.
    static func masOMenos(_ cantidad: Double, _ paso: Int) -> Double {
        min(max(cantidad + Double(paso), min(cantidad, 1)), 9999)
    }

    /// Lo que se manda, en orden: si el servidor rechaza uno (400) se prueba el siguiente.
    ///
    /// Al leer la lista el servidor no dice si la pieza guardada salió del almacén o de un kit, y al guardar exige que la de
    /// almacén siga libre. La que ya se prestó para esta misma actividad se rechazaría, y no se podría corregir ningún otro
    /// renglón. Por eso, al final, la pieza ya guardada se manda por su nombre y su serie. Lo recién elegido va siempre como de
    /// almacén: si ya no está libre, el servidor tiene que decirlo.
    static func intentos(_ lista: [Renglon]) -> [[HerramientaPedida]] {
        func armar(_ guardadas: (Renglon) -> HerramientaPedida) -> [HerramientaPedida] {
            lista.map { r in
                if r.toolId == nil { return pedida(r, nil) }
                if r.id == nil { return pedida(r, "INVENTORY") }
                return guardadas(r)
            }
        }
        guard lista.contains(where: { $0.toolId != nil && $0.id != nil }) else { return [armar { pedida($0, nil) }] }
        return [
            armar { pedida($0, "INVENTORY") },
            armar { pedida($0, "KIT") },
            armar { r in
                var suelta = conSerie(r)
                suelta.toolId = nil
                return pedida(suelta, nil)
            },
        ]
    }

    static func aviso(_ guardadas: Int, porNombre: Bool) -> String {
        if guardadas == 0 { return "Sin lista: la actividad puede iniciar sin revisar herramientas." }
        if porNombre { return "Lista guardada. Lo que ya salió del almacén quedó anotado por su nombre y serie." }
        return guardadas == 1 ? "Guardado: 1 herramienta por llevar." : "Guardado: \(guardadas) herramientas por llevar."
    }

    private static func conSerie(_ r: Renglon) -> Renglon {
        let serie = limpio(r.serie ?? "")
        guard !serie.isEmpty, r.descripcion.range(of: serie, options: .caseInsensitive) == nil else { return r }
        var con = r
        con.descripcion = String("\(limpio(r.descripcion)) · Serie \(serie)".prefix(maxLargo))
        return con
    }

    private static func pedida(_ r: Renglon, _ fuente: String?) -> HerramientaPedida {
        HerramientaPedida(
            id: r.id, descripcion: limpio(r.descripcion), cantidad: r.cantidad,
            productId: r.productId, toolId: r.toolId, toolSource: fuente
        )
    }

    private static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }
}
