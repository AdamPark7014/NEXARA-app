import Foundation

/// Quién ve qué en Almacén y cómo se dice un movimiento, sin una línea de SwiftUI.
///
/// Se decide igual que en el servidor: dirección por rol o correo; quien opera, porque trae
/// `stock.manage` sin ser dirección; los demás solo consultan. Es pista para no enseñar
/// botones de más: quien decide es el API.
///
/// Los textos de cada existencia salen de aquí para que la fila diga una sola vez lo que
/// importa («Quedan 2 · mínimo 5 · Bodega central») y no repita «Bajo mínimo» en cada renglón.
enum AlmacenReglas {

    enum Perfil: Hashable {
        case direccion, opera, consulta
    }

    /// Las pestañas de la pantalla. Abre en lo que está bajo mínimo: la pregunta en campo
    /// es «¿alcanza o hay que pedir?».
    enum Vista: String, CaseIterable, Identifiable {
        case bajoMinimo
        case todo
        case movimientos

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .bajoMinimo: return "Bajo mínimo"
            case .todo: return "Inventario"
            case .movimientos: return "Movimientos"
            }
        }
    }

    static func perfil(esDireccion: Bool, permisos: [String]) -> Perfil {
        if esDireccion { return .direccion }
        return permisos.contains("stock.manage") ? .opera : .consulta
    }

    static func perfil(de usuario: SessionUser?) -> Perfil {
        // Nivel alto (Christian, Getzemani, Adam): da de alta con el escáner y registra movimientos, como Iván.
        if CoreOrg.puedeBorrarDefinitivo(usuario?.email) { return .opera }
        return perfil(
            esDireccion: CoreOrg.esDireccion(email: usuario?.email, roleKey: usuario?.roleKey),
            permisos: usuario?.permissions ?? []
        )
    }

    /// Crea órdenes de compra y da de alta proveedores: lo mismo que pide `POST procurement/purchase-orders`.
    static func creaOrdenes(_ usuario: SessionUser?) -> Bool {
        usuario.map { $0.isSuperAdmin || $0.permissions.contains("procurement.manage") } ?? false
    }

    /// Elige al proveedor de una comparación, lo que crea la orden: lo mismo que pide `POST procurement/rfq/:id/award`.
    static func apruebaCompras(_ usuario: SessionUser?) -> Bool {
        usuario.map { $0.isSuperAdmin || $0.permissions.contains("procurement.approve") } ?? false
    }

    /// Da de alta y corrige artículos: lo mismo que pide `POST catalog/products`.
    static func corrigeArticulos(_ usuario: SessionUser?) -> Bool {
        usuario.map { $0.isSuperAdmin || $0.permissions.contains("catalog.manage") } ?? false
    }

    /// Da de alta y corrige almacenes: lo mismo que pide `POST warehouse`.
    static func administraAlmacenes(_ usuario: SessionUser?) -> Bool {
        usuario.map { $0.isSuperAdmin || $0.permissions.contains("warehouse.manage") } ?? false
    }

    /// Solo quien opera escanea: registrar entradas y salidas es suyo.
    static func muestraEscaner(_ perfil: Perfil) -> Bool { perfil == .opera }

    static func vistas(_ perfil: Perfil) -> [Vista] {
        switch perfil {
        case .direccion, .opera: return [.bajoMinimo, .todo, .movimientos]
        case .consulta: return [.bajoMinimo, .todo]
        }
    }

    /// Abre en lo que falta; si no falta nada, en el inventario y no en una pestaña vacía.
    static func vistaInicial(bajoMinimo: Int, existencias: Int) -> Vista {
        bajoMinimo == 0 && existencias > 0 ? .todo : .bajoMinimo
    }

    /// Sin ningún mínimo puesto, «Nada bajo mínimo» sería una falsa calma.
    static func hayMinimos(_ niveles: [StockNivel]) -> Bool {
        niveles.contains { ($0.puntoDeReorden ?? 0) > 0 }
    }

    /// El renglón de «Bajo mínimo» cuando no hay nada que listar: el título y su explicación.
    static func nadaBajoMinimo(_ perfil: Perfil, hayMinimos: Bool) -> (titulo: String, explicacion: String) {
        if hayMinimos {
            return ("Nada bajo mínimo", "Ningún producto está por acabarse. Toca para ver el inventario.")
        }
        if perfil == .opera {
            return (
                "Ningún producto tiene mínimo",
                "Ponle mínimo a lo que no debe faltar y aquí avisa cuando se esté acabando. Toca para ver el inventario."
            )
        }
        return ("Ningún producto tiene mínimo", "Almacén todavía no fija mínimos, así que aquí no sale nada. Toca para ver el inventario.")
    }

    /// El vacío de una empresa sin existencias, dicho con lo que sigue para quien mira.
    static func vacioExistencias(_ perfil: Perfil) -> String {
        switch perfil {
        case .direccion:
            return "Todavía no hay productos con existencia. Cuando almacén dé de alta el primero y registre su entrada, aquí lo ves."
        case .opera:
            return "Todavía no hay productos con existencia. Escanea el primero, dalo de alta y registra su entrada."
        case .consulta:
            return "Todavía no hay productos con existencia. Cuando almacén los registre, aquí ves qué hay y en dónde."
        }
    }

    static func vacioMovimientos(_ perfil: Perfil) -> String {
        perfil == .opera
            ? "Cada movimiento que registres queda aquí, con quién lo hizo."
            : "Cada entrada y salida que registre almacén queda aquí, con quién la hizo."
    }

    // MARK: - Existencias

    /// Coma de miles y punto decimal SIEMPRE (el estándar de las apps): con `es_MX` el sistema puede
    /// dejar sin coma los números de cuatro cifras.
    private static let formatoCantidad: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = true
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = 2
        return f
    }()

    /// «1,200» · «12.5» · «—»: miles con coma y decimales solo si los tiene. Sin dato es «—», no cero.
    static func cantidad(_ valor: Double?) -> String {
        guard let valor, valor.isFinite, abs(valor) < 1e15 else { return "—" }
        return formatoCantidad.string(from: NSNumber(value: valor)) ?? CoreExtrasFormato.numero(valor)
    }

    /// «m», «pz», «bobinas»: la unidad del producto junto a la cantidad («Hay 610» no decía de qué).
    static func unidad(_ nombre: String?, _ cuantos: Double?) -> String {
        let u = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard u.count > 3, !u.contains(" "), cuantos != 1, !u.hasSuffix("s"), let ultima = u.last else { return u }
        return u + ("aeiou".contains(ultima) ? "s" : "es")
    }

    /// «610 m»: lo que hay, con su unidad.
    static func existencia(_ nivel: StockNivel) -> String {
        [cantidad(nivel.cantidad), unidad(nivel.product?.unitName, nivel.cantidad)].filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// Lo apartado y lo que de verdad se puede tomar. Sin nada apartado sobran.
    static func cuentas(_ nivel: StockNivel) -> [(nombre: String, valor: String)] {
        guard let apartado = nivel.reservado, apartado > 0 else { return [] }
        return [("Apartado", cantidad(apartado)), ("Libre para usar", cantidad(nivel.cantidad.map { $0 - apartado }))]
    }

    /// El renglón de datos de una existencia, en una sola línea:
    /// «Quedan 2 · mínimo 5 · Bodega Norte», «Hay 90 · mínimo 50 · 80 libres · Bodega central».
    /// El estado no se repite con palabras en cada fila: lo dice el filtro de arriba y la barra.
    static func detalleExistencia(_ nivel: StockNivel, avisaSinMinimo: Bool = false) -> String {
        var partes: [String] = []
        let existencia = Self.existencia(nivel)
        if nivel.agotado {
            partes.append("Sin existencia")
        } else if nivel.bajoMinimo {
            partes.append("Quedan \(existencia)")
        } else {
            partes.append("Hay \(existencia)")
        }
        if let punto = nivel.puntoDeReorden, punto > 0 {
            partes.append("mínimo \(cantidad(punto))")
        } else if avisaSinMinimo {
            // A quien lo puede poner: sin mínimo, «Bajo mínimo» nunca avisa de este producto.
            partes.append("sin mínimo")
        }
        if let apartado = nivel.reservado, apartado > 0 {
            // Lo que se puede usar, no lo apartado: la resta la hacía la persona.
            let libres = nivel.disponible ?? 0
            partes.append("\(cantidad(libres)) \(libres == 1 ? "libre" : "libres")")
        }
        partes.append(nivel.warehouse?.name.nilSiVacio ?? nivel.warehouse?.code.nilSiVacio ?? "Sin almacén asignado")
        return partes.joined(separator: " · ")
    }

    /// El encabezado de la lista: LA cuenta de esa vista, dicha una sola vez («3 productos bajo mínimo»).
    static func tituloLista(_ vista: Vista, total: Int) -> String {
        switch vista {
        case .bajoMinimo: return total == 1 ? "1 producto bajo mínimo" : "\(total) productos bajo mínimo"
        case .todo: return total == 1 ? "1 producto" : "\(total) productos"
        case .movimientos: return total == 1 ? "1 movimiento" : "\(total) movimientos"
        }
    }

    /// La línea que va bajo los filtros: el orden de la lista y, si hay, lo que ya se acabó.
    static func subtituloLista(_ vista: Vista, agotados: Int) -> String {
        switch vista {
        case .bajoMinimo:
            return agotados > 0
                ? "\(agotados) sin existencia"
                : ""
        case .todo:
            return ""
        case .movimientos:
            return "Del más reciente al más viejo"
        }
    }

    // MARK: - Movimientos

    /// Los mismos nombres que el Kardex de la web (`stock-movement-pdf.ts`).
    static func etiquetaMovimiento(_ tipo: String?) -> String {
        switch (tipo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased() {
        case "RECEIPT": return "Entrada"
        case "DISPATCH": return "Salida"
        case "TRANSFER": return "Traspaso"
        case "ADJUSTMENT": return "Ajuste"
        case "RETURN": return "Devolución"
        case "SCRAP": return "Merma"
        case "PRODUCTION_IN": return "Entrada de producción"
        case "PRODUCTION_OUT": return "Salida a producción"
        default: return "Movimiento"
        }
    }

    /// Qué tan «serio» es el tipo de movimiento para el chip: entradas en verde, salidas y
    /// traspasos en azul, ajustes y mermas en ámbar, el resto neutro.
    enum Tono { case exito, info, aviso, neutro }

    static func tonoMovimiento(_ tipo: String?) -> Tono {
        switch (tipo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased() {
        case "RECEIPT", "PRODUCTION_IN", "RETURN": return .exito
        case "DISPATCH", "TRANSFER", "PRODUCTION_OUT": return .info
        case "ADJUSTMENT", "SCRAP": return .aviso
        default: return .neutro
        }
    }

    /// «Hoy, 08:06», «Ayer, 22:47» o «2 dic, 16:42» (24 h, hora de México; con año solo si no es el
    /// actual), contados con el reloj de la app. `nil` si no hay fecha.
    static func cuando(iso: String?) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty, texto != "null" else { return nil }
        guard let leida = FechaMexico.leer(texto) else { return texto }
        let ahora = NxClock.now
        if leida.soloDia { return NxFormat.day(leida.fecha, now: ahora) }
        let calendario = NxFormat.calendar
        let ayer = calendario.date(byAdding: .day, value: -1, to: ahora)
        if calendario.isDate(leida.fecha, inSameDayAs: ahora) || (ayer.map { calendario.isDate(leida.fecha, inSameDayAs: $0) } ?? false) {
            return NxFormat.friendly(leida.fecha, now: ahora)
        }
        return NxFormat.dayTime(leida.fecha, now: ahora)
    }

    /// De dónde sale y a dónde entra; `nil` si el movimiento no dice ninguno de los dos.
    static func rutaMovimiento(_ movimiento: MovimientoDeAlmacen) -> String? {
        let origen = movimiento.fromWarehouse?.name.nilSiVacio
        let destino = movimiento.toWarehouse?.name.nilSiVacio
        if let origen, let destino { return "\(origen) → \(destino)" }
        if let origen { return "Sale de \(origen)" }
        if let destino { return "Entra a \(destino)" }
        return nil
    }

    /// Quién lo hizo. Sin dato se dice, no se deja el hueco.
    static func quienLoHizo(_ movimiento: MovimientoDeAlmacen) -> String {
        movimiento.createdBy?.nombre?.nilSiVacio ?? "Sin persona registrada"
    }

    static func tituloMovimiento(_ movimiento: MovimientoDeAlmacen) -> String {
        movimiento.product?.name.nilSiVacio ?? "Producto sin nombre"
    }

    static func buscarMovimientos(_ movimientos: [MovimientoDeAlmacen], consulta: String) -> [MovimientoDeAlmacen] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return movimientos }
        return movimientos.filter { m in
            [m.product?.name, m.product?.sku, m.createdBy?.nombre, m.movementNumber, m.fromWarehouse?.name, m.toWarehouse?.name]
                .compactMap { $0 }
                .contains { $0.lowercased().contains(q) }
        }
    }
}
