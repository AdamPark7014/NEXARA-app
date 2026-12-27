import Foundation

/// Lo que falta por pedir y los conteos físicos, sin pantalla. Mismos textos y cuentas que la web
/// (`lib/almacen-resumen-api.ts`); gemela de `ResumenAlmacenRules.kt`.
enum ResumenAlmacenReglas {

    enum Tono { case peligro, aviso, info }

    /// A cuántos días sin contar conviene programar uno.
    private static let diasSinContar = 30
    private static let maxMaterial = 300
    private static let maxPara = 200

    // MARK: - Bajo el mínimo

    /// «2 cajas», «140 pz»: las abreviaturas (pz, m, kg) no llevan plural.
    static func conUnidad(_ cantidad: Double, _ unidad: String?) -> String {
        let limpia = limpio(unidad) ?? "pz"
        return "\(AlmacenReglas.cantidad(cantidad)) \(limpia.count > 3 ? plural(limpia, cantidad) : limpia)"
    }

    private static func plural(_ nombre: String, _ cantidad: Double) -> String {
        let bajo = nombre.lowercased()
        guard cantidad != 1, let ultima = bajo.last else { return bajo }
        if "aeiou".contains(ultima) { return bajo + "s" }
        if ultima == "z" { return bajo.dropLast() + "ces" }
        return bajo + "es"
    }

    static func agotado(_ f: FaltanteAlmacen) -> Bool { f.agotado ?? ((f.existencia ?? 0) <= 0) }

    static func titulo(_ f: FaltanteAlmacen) -> String { limpio(f.producto) ?? limpio(f.sku) ?? "Producto sin nombre" }

    /// «Quedan 2 pz · mínimo 5 · Central».
    static func detalle(_ f: FaltanteAlmacen) -> String {
        [
            agotado(f) ? "Sin existencia" : "Quedan \(conUnidad(f.existencia ?? 0, f.unidad))",
            "mínimo \(AlmacenReglas.cantidad(f.minimo ?? 0))",
            limpio(f.lugar),
        ].compactMap { $0 }.joined(separator: " · ")
    }

    static func chip(_ f: FaltanteAlmacen) -> (texto: String, tono: Tono) {
        guard let pedido = f.pedido else { return agotado(f) ? ("Agotado", .peligro) : ("Bajo mínimo", .aviso) }
        switch pedido.estado {
        case "APROBADO": return ("Compra aprobada", .info)
        case "EN_CAMINO": return ("En camino", .info)
        default: return ("Ya pedido", .info)
        }
    }

    static func avance(_ f: FaltanteAlmacen) -> Double {
        guard let minimo = f.minimo, minimo > 0 else { return 0 }
        return min(max((f.existencia ?? 0) / minimo, 0), 1)
    }

    static func filtrar(_ filas: [FaltanteAlmacen], consulta: String) -> [FaltanteAlmacen] {
        guard let q = limpio(consulta)?.lowercased() else { return filas }
        return filas.filter { f in [f.producto, f.sku, f.lugar].compactMap { $0?.lowercased() }.contains { $0.contains(q) } }
    }

    static func sinPedir(_ filas: [FaltanteAlmacen]) -> [FaltanteAlmacen] { filas.filter { $0.pedido == nil } }

    /// Lo sugerido llega de la API (hasta el máximo); sin máximo, al menos lo que falta para el mínimo.
    static func cantidadPorPedir(_ f: FaltanteAlmacen) -> Int {
        let sugerido = f.sugerido.flatMap { $0 > 0 ? $0 : nil } ?? ((f.minimo ?? 0) - (f.existencia ?? 0))
        return max(1, Int(min(sugerido, 1e9).rounded(.up)))
    }

    /// «Nombre (SKU)»: con el SKU entre paréntesis el servidor reconoce el artículo y lo marca «Ya pedido».
    static func descripcion(_ f: FaltanteAlmacen) -> String {
        let cola = limpio(f.sku).map { " (\($0))" } ?? ""
        return String((f.producto ?? "").prefix(max(0, maxMaterial - cola.count))) + cola
    }

    /// «Pedir compra» ya lleno con lo que falta: solo queda revisar cantidades.
    static func formulario(_ faltantes: [FaltanteAlmacen]) -> PedirCompraReglas.Formulario {
        let filas = Array(faltantes.prefix(PedirCompraReglas.maxRenglones))
        let para = filas.count == 1 ? "Reponer \(filas[0].producto ?? "")" : "Reponer \(filas.count) artículos de almacén"
        var f = PedirCompraReglas.Formulario()
        f.para = String(para.prefix(maxPara))
        f.renglones = filas.enumerated().map { i, fila in
            PedirCompraReglas.Renglon(clave: i + 1, material: descripcion(fila), cantidad: String(cantidadPorPedir(fila)))
        }
        f.urgente = filas.contains(where: agotado)
        return f
    }

    // MARK: - Conteo

    struct AvisoDeConteo: Equatable {
        let titulo: String
        let detalle: String
        let boton: String
    }

    /// Sin ningún costo capturado, $0.00 no es lo que vale el inventario: es que no se sabe, y no se pinta como cero.
    static func seSabeElValor(_ r: ResumenAlmacen) -> Bool {
        guard let total = r.valor?.total else { return false }
        return total > 0 || (r.valor?.sinCosto ?? 0) == 0
    }

    /// Sin cifra, el título dice qué falta: «Valor del inventario» sin número parecía una falla.
    static func tituloDelValor(_ r: ResumenAlmacen) -> String {
        seSabeElValor(r) ? "Valor del inventario" : "Faltan costos para saber cuánto vale el inventario"
    }

    /// Lo que hay que saber para leer la cifra: cuántos artículos suma y cuántos no traen costo.
    static func detalleDelValor(_ r: ResumenAlmacen) -> String {
        let n = r.articulos ?? 0
        let sin = r.valor?.sinCosto ?? 0
        return (n == 1 ? "1 artículo" : "\(n) artículos") + (sin > 0 ? " · \(sin) sin costo capturado" : "")
    }

    /// `nil` si se contó hace poco y no hay nada programado: no hay nada que decir.
    static func avisoDeConteo(_ r: ResumenAlmacen) -> AvisoDeConteo? {
        guard let conteo = r.conteo else { return nil }
        let ultimo: String
        switch conteo.diasDesdeElUltimo {
        case nil: ultimo = "nunca se ha contado"
        case 0: ultimo = "el último fue hoy"
        case 1: ultimo = "el último fue ayer"
        case let dias?: ultimo = "el último fue hace \(dias) días"
        }
        guard let toca = conteo.toca else {
            if let dias = conteo.diasDesdeElUltimo, dias < diasSinContar { return nil }
            if (r.articulos ?? 0) == 0 { return nil }
            // Quien no puede programarlo no puede hacer nada con el aviso.
            guard r.puede?.mover == true else { return nil }
            return AvisoDeConteo(
                titulo: "Hace falta un conteo",
                detalle: ultimo.prefix(1).uppercased() + ultimo.dropFirst(),
                boton: "Programar conteo"
            )
        }
        let empezado = toca.empezado == true
        let cuantos = toca.articulos == 1 ? "1 artículo" : "\(toca.articulos ?? 0) artículos"
        let para = empezado ? "" : (diaCercano(toca.para, hoy: r.hoy).map { ", para \($0)" } ?? "")
        return AvisoDeConteo(
            titulo: "Conteo \(empezado ? "a medias" : "pendiente") · \(toca.almacen ?? "")",
            detalle: "\(cuantos)\(para) · \(ultimo)",
            boton: empezado ? "Seguir conteo" : "Empezar conteo"
        )
    }

    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }()

    private static func dia(_ texto: String?) -> Date? {
        let partes = (texto ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        return calendario.date(from: DateComponents(year: partes[0], month: partes[1], day: partes[2]))
    }

    /// «hoy», «ayer», «mañana» o «lun 14», contra el día que dice el servidor.
    static func diaCercano(_ texto: String?, hoy: String?) -> String? {
        guard let d = dia(texto), let h = dia(hoy) else { return nil }
        let partes = calendario.dateComponents([.weekday, .day, .month], from: d)
        guard let numero = partes.day, let semana = partes.weekday, let mes = partes.month else { return nil }
        switch calendario.dateComponents([.day], from: h, to: d).day ?? 0 {
        case 0: return "hoy"
        case -1: return "ayer"
        case 1: return "mañana"
        case -6...6: return "\(["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][semana - 1]) \(numero)"
        default:
            return "\(numero) \(["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][mes - 1])"
        }
    }

    /// Lo contado: cero también cuenta. `nil` si no es un número.
    static func contado(_ texto: String) -> Double? {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard let valor = Double(limpio), valor.isFinite, valor >= 0 else { return nil }
        return valor
    }

    /// Lo ya guardado, para abrir la captura con ello: por producto. Sin coma de miles, porque se vuelve a leer como número.
    static func capturaInicial(_ items: [RenglonConteo]) -> [Int: String] {
        var captura: [Int: String] = [:]
        for item in items {
            guard let contado = item.contado else { continue }
            captura[item.productId] = AlmacenReglas.cantidad(contado).replacingOccurrences(of: ",", with: "")
        }
        return captura
    }

    /// Primero lo que falta por contar, y luego por nombre. El orden se fija al abrir: no salta mientras se escribe.
    static func ordenar(_ items: [RenglonConteo]) -> [RenglonConteo] {
        items.sorted { a, b in
            if (a.contado == nil) != (b.contado == nil) { return a.contado == nil }
            return nombre(a).lowercased() < nombre(b).lowercased()
        }
    }

    static func nombre(_ item: RenglonConteo) -> String {
        limpio(item.product?.name) ?? limpio(item.product?.sku) ?? "Producto"
    }

    /// «En sistema 10 · faltan 3», «En sistema 10 · sobran 2», «En sistema 10 · cuadra».
    static func comparacion(_ item: RenglonConteo, texto: String) -> String {
        let sistema = item.esperado ?? 0
        let base = "En sistema \(AlmacenReglas.cantidad(sistema))"
        guard let hay = contado(texto) else { return base }
        let diferencia = hay - sistema
        if abs(diferencia) < 0.005 { return "\(base) · cuadra" }
        return diferencia < 0
            ? "\(base) · faltan \(AlmacenReglas.cantidad(-diferencia))"
            : "\(base) · sobran \(AlmacenReglas.cantidad(diferencia))"
    }

    /// Lo que no se puede guardar, con su nombre; `nil` si todo está bien. En blanco es «sin contar», no un error, salvo
    /// que ya estuviera contado: el servidor conservaría la cantidad anterior sin que se note.
    static func capturaMala(_ items: [RenglonConteo], _ captura: [Int: String]) -> String? {
        for item in items {
            guard let texto = limpio(captura[item.productId]) else {
                if item.contado != nil { return "«\(nombre(item))» ya estaba contado: escribe cuánto hay" }
                continue
            }
            if contado(texto) == nil { return "Revisa la cantidad de «\(nombre(item))»" }
        }
        return nil
    }

    static func cuerpo(_ items: [RenglonConteo], _ captura: [Int: String]) -> [CantidadContada] {
        items.compactMap { item in
            contado(captura[item.productId] ?? "").map { CantidadContada(productId: item.productId, countedQty: $0) }
        }
    }

    /// Hay algo escrito que el servidor todavía no tiene.
    static func sinGuardar(_ items: [RenglonConteo], _ captura: [Int: String]) -> Bool {
        captura.filter { limpio($0.value) != nil } != capturaInicial(items)
    }

    /// «4 de 12 contados».
    static func progreso(_ items: [RenglonConteo], _ captura: [Int: String]) -> String {
        "\(cuerpo(items, captura).count) de \(items.count) contados"
    }

    static func avisoDeCierre(_ items: [RenglonConteo], _ captura: [Int: String]) -> String {
        let faltan: String
        switch items.count - cuerpo(items, captura).count {
        case 0: faltan = ""
        case 1: faltan = " Falta 1 artículo por contar: se queda como está."
        case let n: faltan = " Faltan \(n) artículos por contar: se quedan como están."
        }
        return "Las diferencias entre lo contado y el sistema se ajustarán en el stock.\(faltan) Esto no se puede deshacer."
    }

    private static func limpio(_ texto: String?) -> String? {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
