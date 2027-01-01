import Foundation

/// Las cuentas y los textos del material del almacén, sin SwiftUI. La regla manda en la API (`warehouse/material/material-reglas.ts`); aquí
/// se valida antes para decir qué falta sin gastar un viaje. Web: `lib/material-api.ts`; espejo Android: `MaterialRules.kt`.
enum MaterialReglas {
    static let maxFotos = 6
    static let maxRenglones = 30
    static let motivoMinimo = 3

    enum Estatus: String {
        case pendiente = "PENDIENTE"
        case apartado = "APARTADO"
        case entregado = "ENTREGADO"
        case porDevolver = "POR_DEVOLVER"
        case cerrado = "CERRADO"
        case rechazado = "RECHAZADO"
        case cancelado = "CANCELADO"

        var texto: String {
            switch self {
            case .pendiente: return "Por aprobar"
            case .apartado: return "Apartado"
            case .entregado: return "Por comprobar"
            case .porDevolver: return "Por regresar"
            case .cerrado: return "Comprobado"
            case .rechazado: return "Rechazado"
            case .cancelado: return "Cancelado"
            }
        }

        var tono: HerramientasReglas.Tono {
            switch self {
            case .pendiente, .entregado, .porDevolver: return .aviso
            case .apartado: return .info
            case .cerrado: return .exito
            case .rechazado: return .peligro
            case .cancelado: return .neutro
            }
        }
    }

    static func estatus(_ x: SolicitudMaterial) -> Estatus? { x.estatus.flatMap(Estatus.init(rawValue:)) }

    /// Qué se mira: quien opera el almacén, lo de todos; los demás, lo suyo.
    enum Vista: CaseIterable, Hashable {
        case abiertas, todas, mio

        var etiqueta: String {
            switch self {
            case .abiertas: return "Por atender"
            case .todas: return "Todo"
            case .mio: return "Lo mío"
            }
        }
    }

    static func vistas(opera: Bool, pide: Bool) -> [Vista] {
        guard opera else { return [.mio] }
        return pide ? Vista.allCases : [.abiertas, .todas]
    }

    enum Accion: Hashable {
        case aprobar, rechazar, entregar, recibir, comprobar, cancelar

        var verbo: String {
            switch self {
            case .aprobar: return "Aprobar"
            case .rechazar: return "Rechazar"
            case .entregar: return "Entregar"
            case .recibir: return "Recibir"
            case .comprobar: return "Comprobar"
            case .cancelar: return "Cancelar"
            }
        }

        /// Las que se dicen en rojo y no son el paso que sigue.
        var niega: Bool { self == .rechazar || self == .cancelar }
    }

    /// Qué puede hacer quien mira, en el estado en que va. La API lo vuelve a revisar.
    static func acciones(_ x: SolicitudMaterial, miId: Int?, opera: Bool) -> [Accion] {
        let mio = esMio(x, miId: miId)
        switch estatus(x) {
        case .pendiente: return mio ? [.cancelar] : opera ? [.aprobar, .rechazar] : []
        case .apartado: return opera ? [.entregar, .cancelar] : []
        case .entregado: return mio ? [.comprobar] : []
        case .porDevolver: return opera ? [.recibir] : []
        default: return []
        }
    }

    static func esMio(_ x: SolicitudMaterial, miId: Int?) -> Bool { miId != nil && x.usuario?.id == miId }

    /// Lo que sigue para la persona cuando no le toca un botón.
    static func queSigue(_ x: SolicitudMaterial, miId: Int?, opera: Bool) -> String? {
        guard esMio(x, miId: miId) else { return nil }
        switch estatus(x) {
        case .pendiente: return opera ? "Lo pediste tú: lo aprueba dirección." : nil
        case .apartado: return "Pasa por él al almacén."
        case .porDevolver: return "Lleva al almacén lo que sobró."
        default: return nil
        }
    }

    // MARK: - Cantidades

    private static let formato: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = true
        f.groupingSize = 3
        f.groupingSeparator = ","
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = 2
        return f
    }()

    private static func numero(_ n: Double) -> String { formato.string(from: NSNumber(value: n)) ?? "\(n)" }

    static func unidad(_ r: RenglonMaterial) -> String { r.unidad?.nilSiVacio ?? "pz" }

    static func nombre(_ r: RenglonMaterial) -> String { r.nombre?.nilSiVacio ?? r.sku?.nilSiVacio ?? "Artículo \(r.productId)" }

    /// Solo lo que va por metro admite fracciones.
    static func admiteFraccion(_ unidad: String) -> Bool { unidad == "m" }

    /// «12.5» o «12,5» → 12.5. `nil` si no es una cantidad que se pueda surtir.
    static func cantidad(_ texto: String, unidad: String) -> Double? {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard limpio.range(of: "^[0-9]+(\\.[0-9]{1,2})?$", options: .regularExpression) != nil, let n = Double(limpio) else { return nil }
        return admiteFraccion(unidad) || n.truncatingRemainder(dividingBy: 1) == 0 ? n : nil
    }

    /// Un número como se escribe en el campo: «12», «30.5».
    static func comoTexto(_ n: Double) -> String { numero(n).replacingOccurrences(of: ",", with: "") }

    /// «2 cajas», «140 pz»: la misma regla del resumen de Almacén.
    static func conUnidad(_ n: Double, _ unidad: String) -> String { ResumenAlmacenReglas.conUnidad(n, unidad) }

    /// Lo que falta por regresar de un renglón.
    static func sobra(_ r: RenglonMaterial) -> Double {
        let apartada = r.apartada ?? 0
        return max(0, ((apartada - (r.usada ?? apartada)) * 100).rounded() / 100)
    }

    /// Cómo va un renglón, en una línea.
    static func comoVa(_ r: RenglonMaterial) -> String {
        let u = unidad(r)
        let pedida = r.pedida ?? 0
        guard let apartada = r.apartada else { return conUnidad(pedida, u) }
        if apartada == 0 { return "pidió \(conUnidad(pedida, u)), no se surtió" }
        let base = apartada < pedida ? "\(conUnidad(apartada, u)) de \(conUnidad(pedida, u))" : conUnidad(apartada, u)
        guard let usada = r.usada else { return base }
        let devuelta = r.devuelta ?? 0
        if devuelta > 0 { return "\(base) · usó \(conUnidad(usada, u)), regresó \(conUnidad(devuelta, u))" }
        let falta = sobra(r)
        return falta > 0 ? "\(base) · usó \(conUnidad(usada, u)), regresa \(conUnidad(falta, u))" : "\(base) · se usó todo"
    }

    /// Qué tiene mal lo escrito al pedir o asignar; vacío no es un error, es que falta.
    static func problemaAlElegir(_ texto: String, unidad: String, disponible: Double, asigna: Bool) -> String? {
        if texto.nilSiVacio == nil { return nil }
        guard let n = cantidad(texto, unidad: unidad) else {
            return admiteFraccion(unidad) ? "Escribe metros, ej. 12.5" : "Va por pieza completa"
        }
        if n <= 0 { return "Tiene que ser más de cero" }
        return asigna && n > disponible ? "Solo hay \(conUnidad(disponible, unidad))" : nil
    }

    // MARK: - Los pasos con cantidades o fotos

    enum Paso: String {
        case aprobar, entregar, comprobar, recibir

        var boton: String {
            switch self {
            case .aprobar: return "Aprobar y apartar"
            case .entregar: return "Entregar"
            case .comprobar: return "Comprobar"
            case .recibir: return "Recibir"
            }
        }

        var listo: String {
            switch self {
            case .aprobar: return "Aprobado y apartado. Ya le avisamos."
            case .entregar: return "Entregado. Salió del inventario."
            case .comprobar: return "Listo, quedó comprobado."
            case .recibir: return "Recibido. Ya está de vuelta en el inventario."
            }
        }

        /// El título de sus fotos; `nil` si no las pide.
        var foto: String? {
            switch self {
            case .entregar: return "Foto de lo que sale"
            case .comprobar: return "Foto de dónde quedó"
            case .aprobar, .recibir: return nil
            }
        }

        var conCantidad: Bool { self != .entregar }

        var ayuda: String? {
            switch self {
            case .aprobar: return "Cambia la cantidad si vas a surtir menos. Con 0 ese artículo no se surte."
            case .comprobar: return "Escribe cuánto usaste. Lo que sobre lo regresas al almacén."
            case .recibir: return "Si llegó menos, corrige la cantidad: la diferencia queda como usada."
            case .entregar: return nil
            }
        }
    }

    static func paso(_ a: Accion) -> Paso? {
        switch a {
        case .aprobar: return .aprobar
        case .entregar: return .entregar
        case .comprobar: return .comprobar
        case .recibir: return .recibir
        case .rechazar, .cancelar: return nil
        }
    }

    static func renglones(_ p: Paso, _ x: SolicitudMaterial) -> [RenglonMaterial] {
        (x.items ?? []).filter { r in
            switch p {
            case .aprobar: return true
            case .entregar, .comprobar: return (r.apartada ?? 0) > 0
            case .recibir: return sobra(r) > 0 && r.devuelta == nil
            }
        }
    }

    private static func libres(_ r: RenglonMaterial, _ x: SolicitudMaterial) -> Double {
        x.disponibles?[String(r.productId)] ?? r.pedida ?? 0
    }

    static func tope(_ p: Paso, _ r: RenglonMaterial, _ x: SolicitudMaterial) -> Double {
        switch p {
        case .aprobar: return libres(r, x)
        case .recibir: return sobra(r)
        case .entregar, .comprobar: return r.apartada ?? 0
        }
    }

    static func propuesta(_ p: Paso, _ r: RenglonMaterial, _ x: SolicitudMaterial) -> Double {
        p == .aprobar ? min(r.pedida ?? 0, libres(r, x)) : tope(p, r, x)
    }

    static func detalle(_ p: Paso, _ r: RenglonMaterial, _ x: SolicitudMaterial) -> String {
        let u = unidad(r)
        switch p {
        case .aprobar: return "Pide \(conUnidad(r.pedida ?? 0, u)) · hay \(conUnidad(libres(r, x), u))"
        case .entregar: return conUnidad(r.apartada ?? 0, u)
        case .comprobar: return "Te entregaron \(conUnidad(r.apartada ?? 0, u))"
        case .recibir: return "Debe regresar \(conUnidad(sobra(r), u))"
        }
    }

    /// Lo que falta para dar el paso; `nil` si ya se puede.
    static func falta(_ p: Paso, _ x: SolicitudMaterial, valores: [Int: String], fotos: Int) -> String? {
        let filas = renglones(p, x)
        if p.conCantidad {
            var suma = 0.0
            for r in filas {
                let u = unidad(r)
                guard let n = cantidad(valores[r.id] ?? "", unidad: u) else {
                    return "\(nombre(r)): \(admiteFraccion(u) ? "revisa la cantidad" : "va por pieza completa")."
                }
                let maximo = tope(p, r, x)
                if n > maximo { return "\(nombre(r)): son \(conUnidad(maximo, u)) como máximo." }
                suma += n
            }
            if p == .aprobar && suma == 0 { return "Surte al menos un artículo, o recházala." }
        }
        return p.foto != nil && fotos == 0 ? "Falta una foto." : nil
    }

    // MARK: - Textos

    static func persona(_ x: SolicitudMaterial) -> String { x.usuario?.nombre?.nilSiVacio ?? "Sin persona registrada" }

    /// Lo que espera respuesta, para decirlo al abrir Almacén: «2 pedidos de material por aprobar» y de quién.
    static func porAprobar(_ filas: [SolicitudMaterial], miId: Int?) -> (titulo: String, quienes: String)? {
        let suyos = filas.filter { $0.estatus == "PENDIENTE" && !esMio($0, miId: miId) } // Nadie aprueba lo suyo.
        guard !suyos.isEmpty else { return nil }
        var nombres: [String] = []
        for x in suyos where !nombres.contains(persona(x)) { nombres.append(persona(x)) }
        let titulo = suyos.count == 1 ? "Un pedido de material por aprobar" : "\(suyos.count) pedidos de material por aprobar"
        return (titulo, nombres.joined(separator: ", "))
    }

    /// Lo ya aprobado que nadie ha entregado: Inicio lo avisaba y Almacén no lo enseñaba.
    static func porEntregar(_ filas: [SolicitudMaterial]) -> (titulo: String, quienes: String)? {
        let suyos = filas.filter { $0.estatus == "APARTADO" }
        guard !suyos.isEmpty else { return nil }
        var nombres: [String] = []
        for x in suyos where !nombres.contains(persona(x)) { nombres.append(persona(x)) }
        let titulo = suyos.count == 1 ? "Un pedido de material por entregar" : "\(suyos.count) pedidos de material por entregar"
        let quienes = nombres.joined(separator: ", ")
        return (titulo, "\(quienes) · ya está apartado")
    }

    static func trabajo(_ x: SolicitudMaterial) -> String {
        x.actividad?.titulo?.nilSiVacio ?? x.para?.nilSiVacio ?? "Material"
    }

    static func tituloDelPaso(_ p: Paso, _ x: SolicitudMaterial) -> String {
        switch p {
        case .aprobar: return "Aprobar material de \(persona(x))"
        case .entregar: return "Entregar material a \(persona(x))"
        case .comprobar: return "Comprobar material"
        case .recibir: return "Recibir lo que regresa \(persona(x))"
        }
    }

    static func quienAsigno(_ x: SolicitudMaterial, miId: Int?) -> String? {
        x.asignadoPor?.nombre?.nilSiVacio.map { esMio(x, miId: miId) ? "Te lo asignó \($0)" : "Lo asignó \($0)" }
    }

    static func vacio(_ v: Vista) -> (titulo: String, texto: String) {
        switch v {
        case .mio:
            return (
                "No tienes material pedido",
                "Pide lo que necesitas y aquí ves si ya está apartado, qué te entregaron y qué falta comprobar."
            )
        case .abiertas: return ("Nadie espera material", asignadoQuedaApartado)
        case .todas: return ("Todavía no se entrega material", asignadoQuedaApartado)
        }
    }

    private static let asignadoQuedaApartado =
        "Si asignas material, queda apartado: la persona pasa por él y comprueba en qué lo usó."
}
