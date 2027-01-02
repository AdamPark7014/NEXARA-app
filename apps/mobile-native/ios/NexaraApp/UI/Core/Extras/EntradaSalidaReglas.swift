import Foundation

/// «Entrada» y «Salida» desde la pantalla de Almacén, sin leer una etiqueta: el artículo se elige en una lista.
/// Aquí se arma esa lista, sin pantalla: un renglón por artículo con lo que hay entre todos los almacenes y, si no se
/// puede sacar, por qué. El servidor lo vuelve a revisar (existencia menos lo apartado). Espejo de
/// `EntradaSalidaRules.kt` en Android.
enum EntradaSalidaReglas {
    static let sinClave = "Sin clave"
    static let sinExistencia = "Sin existencia"
    static let todoApartado = "Todo apartado"

    /// Con menos letras no se pregunta al catálogo: saldría medio catálogo.
    static let minimoDeBusqueda = 2

    /// Los que se pintan sin buscar: con cientos de artículos la hoja tardaba en abrir.
    static let aLaVista = 40

    /// `clave` es con lo que el servidor encuentra el artículo; `bloqueo` dice por qué no se puede elegir.
    struct Articulo: Identifiable, Equatable {
        let productId: Int?
        let nombre: String
        let clave: String?
        let detalle: String
        var bloqueo: String?

        var id: String {
            if let productId { return "p\(productId)" }
            return "c\(clave ?? nombre)"
        }

        /// El motivo va al final del renglón solo si el renglón no lo dice ya.
        var motivoAlFinal: String? { bloqueo == detalle ? nil : bloqueo }
    }

    static func titulo(sale: Bool) -> String { sale ? "¿Qué sale?" : "¿Qué entra?" }

    private static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Solo una entrada pregunta al catálogo: lo que nunca ha tenido existencias no puede salir.
    static func buscaEnCatalogo(sale: Bool, consulta: String) -> Bool {
        !sale && limpio(consulta).count >= minimoDeBusqueda
    }

    /// Un renglón por artículo. En una salida, primero lo que sí se puede sacar.
    static func deInventario(_ niveles: [StockNivel], sale: Bool) -> [Articulo] {
        var orden: [String] = []
        var grupos: [String: [StockNivel]] = [:]
        for nivel in niveles {
            guard let producto = nivel.product else { continue }
            let llave: String = producto.id > 0 ? "p\(producto.id)" : "c\(producto.sku.lowercased())"
            if grupos[llave] == nil { orden.append(llave) }
            grupos[llave, default: []].append(nivel)
        }
        var lista: [Articulo] = []
        for llave in orden {
            guard let grupo = grupos[llave], let primero = grupo.first, let producto = primero.product else { continue }
            let clave: String? = producto.sku.nilSiVacio
            let hay: Double = grupo.reduce(0) { suma, nivel in suma + (nivel.cantidad ?? 0) }
            let libres: Double = grupo.reduce(0) { suma, nivel in suma + max(0, nivel.disponible ?? 0) }
            var bloqueo: String?
            if clave == nil {
                bloqueo = sinClave
            } else if sale, hay <= 0 {
                bloqueo = sinExistencia
            } else if sale, libres <= 0 {
                bloqueo = todoApartado
            }
            lista.append(Articulo(
                productId: producto.id > 0 ? producto.id : nil,
                nombre: primero.titulo,
                clave: clave,
                detalle: detalle(hay: hay, libres: libres, unidad: producto.unitName, sale: sale),
                bloqueo: bloqueo
            ))
        }
        return lista.sorted { a, b in
            let bloqueadoA = sale && a.bloqueo != nil
            let bloqueadoB = sale && b.bloqueo != nil
            if bloqueadoA != bloqueadoB { return !bloqueadoA }
            let nombreA = a.nombre.lowercased()
            let nombreB = b.nombre.lowercased()
            if nombreA != nombreB { return nombreA < nombreB }
            return a.id < b.id
        }
    }

    /// «Hay 610 metros · 530 libres»: lo apartado solo importa al sacar.
    private static func detalle(hay: Double, libres: Double, unidad: String?, sale: Bool) -> String {
        guard hay > 0 else { return sinExistencia }
        let partes: [String] = ["Hay", AlmacenReglas.cantidad(hay), AlmacenReglas.unidad(unidad, hay)]
        let existencia = partes.filter { !$0.isEmpty }.joined(separator: " ")
        guard sale, libres > 0, libres < hay else { return existencia }
        let palabra = libres == 1 ? "libre" : "libres"
        return "\(existencia) · \(AlmacenReglas.cantidad(libres)) \(palabra)"
    }

    /// Por nombre o por clave, como el buscador de la pantalla.
    static func filtrar(_ lista: [Articulo], _ consulta: String) -> [Articulo] {
        let q = limpio(consulta).lowercased()
        guard !q.isEmpty else { return lista }
        return lista.filter { articulo in
            if articulo.nombre.lowercased().contains(q) { return true }
            return articulo.clave?.lowercased().contains(q) ?? false
        }
    }

    /// Lo que está en el catálogo y todavía no en el almacén: solo sirve para darle entrada.
    static func delCatalogo(_ encontrados: [ProductoCodigo], yaEstan: [Articulo]) -> [Articulo] {
        let ids = Set(yaEstan.compactMap { $0.productId })
        let claves = Set(yaEstan.compactMap { $0.clave?.lowercased() })
        var lista: [Articulo] = []
        for producto in encontrados {
            if let id = producto.id, ids.contains(id) { continue }
            let candidatas: [String?] = [producto.sku, producto.codigoBarras, producto.ean, producto.upc]
            let clave: String? = candidatas.compactMap { $0?.nilSiVacio }.first
            if let clave, claves.contains(clave.lowercased()) { continue }
            var texto = sinExistencia
            if let clave { texto = "\(sinExistencia) · clave \(clave)" }
            let nombre: String = producto.name?.nilSiVacio ?? clave ?? "Producto sin nombre"
            lista.append(Articulo(
                productId: producto.id,
                nombre: nombre,
                clave: clave,
                detalle: texto,
                bloqueo: clave == nil ? sinClave : nil
            ))
        }
        return lista
    }

    /// Lo que se lee cuando no hay renglones que enseñar.
    static func vacio(sale: Bool, consulta: String) -> String {
        let q = limpio(consulta)
        if sale {
            return q.isEmpty
                ? "Todavía no hay nada en el almacén. Primero registra una entrada."
                : "Nada del almacén coincide con «\(q)»."
        }
        if q.isEmpty { return "El almacén todavía no tiene artículos. Busca el que llega por nombre o clave." }
        if q.count < minimoDeBusqueda { return "Escribe al menos dos letras para buscarlo en el catálogo." }
        return "Ningún artículo coincide con «\(q)»."
    }

    /// Sin buscar solo se pintan los primeros `aLaVista`; de los demás se dice cuántos son y cómo llegar a ellos.
    static func losDeMas(_ total: Int) -> String? {
        let mas = total - aLaVista
        guard mas > 0 else { return nil }
        if mas == 1 { return "Hay 1 más. Escribe el nombre o la clave para encontrarlo." }
        return "Hay \(mas) más. Escribe el nombre o la clave para encontrarlos."
    }
}
