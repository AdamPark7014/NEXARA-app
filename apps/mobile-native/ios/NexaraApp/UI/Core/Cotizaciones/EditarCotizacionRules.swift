import Foundation

/// Editar una cotización que ya existe y mandarla por correo, como el editor de la web (espejo de `EditarCotizacionRules.kt`
/// de Android). Se edita con la misma pantalla de «Nueva cotización»; al guardar solo viaja lo que cambió, y los
/// planos y los términos quedan como estaban.
///
/// Sin Mac: `EditarCotizacionRulesTests`.
enum EditarCotizacionRules {
    typealias R = NuevaCotizacionRules

    /// Una ganada ya no se cambia (la API la rechaza) y aquí se cotiza en pesos o en dólares: otra moneda no ofrece «Editar».
    static func puede(_ d: CotizacionDetalle) -> Bool {
        d.margenReservado != true && d.id != nil && d.items != nil && CotizacionesRules.estado(d.estado) != .aprobada && R.monedaDe(d.currency) != nil
    }

    /// Ya salió o se cerró: guardar conserva la versión que vio el cliente y la regresa a borrador.
    static func avisoDeVersion(_ d: CotizacionDetalle) -> String? {
        guard d.bloqueada == true else { return nil }
        return "Esta cotización ya salió. Al guardar se conserva la versión enviada y la nueva queda en borrador, para volver a mandarla."
    }

    private static func texto(_ s: String?) -> String? {
        let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    private static func numero(_ s: String?) -> Double? {
        guard let t = texto(s), let v = Double(t), v.isFinite, abs(v) < 1e12 else { return nil }
        return v
    }

    private static func entero(_ s: String?) -> Int? { numero(s).map { Int($0.rounded()) } }

    private static func sinCero<T: Numeric>(_ v: T?) -> T? {
        guard let v, v != T.zero else { return nil }
        return v
    }

    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }()

    /// El día (`AAAA-MM-DD`) de una fecha de la API.
    private static func dia(_ s: String?) -> Date? {
        let partes = (s ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        return calendario.date(from: DateComponents(year: partes[0], month: partes[1], day: partes[2]))
    }

    /// Lo guardado, en la forma en que se captura.
    static func borrador(_ d: CotizacionDetalle) -> R.Borrador {
        var b = R.Borrador()
        if let nombre = texto(d.clientName) {
            b.cliente = R.Cliente(
                id: d.salesClientId, nombre: nombre, razonSocial: texto(d.clientCompany),
                correo: texto(d.clientEmail), telefono: texto(d.clientPhone)
            )
        }
        b.proyecto = texto(d.projectName) ?? ""
        b.partidas = (d.items ?? []).enumerated().map { i, p in
            R.Partida(
                clave: i + 1,
                nombre: texto(p.name) ?? "",
                descripcion: texto(p.description),
                marca: texto(p.brand),
                modelo: texto(p.model),
                unidad: texto(p.unit) ?? R.unidad,
                cantidad: max(1, entero(p.qty) ?? 1),
                precioCentavos: R.centavosDe(p.unitPrice) ?? 0,
                costoCentavos: R.centavosDe(p.unitCost),
                idGuardada: p.id,
                descuentoPct: entero(p.discount) ?? 0,
                ivaPct: entero(p.tax),
                iepsPct: sinCero(entero(p.ieps)),
                retencionPct: sinCero(entero(p.retention)),
                horasManoDeObra: sinCero(numero(p.laborHours)),
                tarifaManoDeObra: sinCero(numero(p.laborRate))
            )
        }
        b.textos = TextosCotizacionRules.leer(d.objetivo, d.alcanceBloques)
        b.opciones = d.opcionesCrudas
        return b
    }

    /// Las condiciones que ya tiene: son las que rigen mientras no se cambien aquí.
    static func valores(_ d: CotizacionDetalle) -> R.Valores {
        var dias = R.Valores.respaldo.vigenciaDias
        if let emitida = dia(d.issueDate), let vence = dia(d.validUntil),
           let n = calendario.dateComponents([.day], from: emitida, to: vence).day, (1...365).contains(n) { dias = n }
        let iva = (d.items ?? []).lazy.compactMap { entero($0.tax) }.first { $0 > 0 }
        return R.Valores(
            margenPct: numero(d.marginPercent) ?? 0,
            anticipoPct: entero(d.depositPercent).flatMap { (0...100).contains($0) ? $0 : nil } ?? 0,
            vigenciaDias: dias,
            ivaPct: iva ?? R.Valores.respaldo.ivaPct,
            conIva: d.conIva != false,
            moneda: R.monedaDe(d.currency) ?? R.moneda,
            modoMargen: CotizacionMargenModo.desdeApi(d.marginMode)
        )
    }

    /// ¿Hay algo que guardar? Elegir revisor no cambia la cotización.
    static func hayCambios(_ original: R.Borrador, _ b: R.Borrador) -> Bool {
        var igual = b
        igual.revisorId = original.revisorId
        return igual != original
    }

    /// Lo que cambió, y nada más. La vigencia se cuenta desde la fecha de emisión (como al crearla). Cambiar a un cliente sin
    /// alta manda la liga en 0: si solo viajara el nombre, la cotización seguiría ligada al cliente anterior.
    static func cuerpo(_ d: CotizacionDetalle, original: R.Borrador, _ b: R.Borrador, ahora: Date = Date()) -> EditarCotizacionCuerpo {
        var c = EditarCotizacionCuerpo(versionEsperada: d.updatedAt)
        if let cliente = b.cliente, cliente != original.cliente {
            c.salesClientId = cliente.id ?? 0
            c.clientName = cliente.nombre
            c.clientCompany = cliente.razonSocial ?? ""
            c.clientEmail = cliente.correo
            c.clientPhone = cliente.telefono ?? ""
            c.clienteSinAlta = cliente.sinAlta ? true : nil
        }
        let proyecto = b.proyecto.trimmingCharacters(in: .whitespacesAndNewlines)
        if proyecto != original.proyecto { c.projectName = proyecto }
        if let dias = b.vigenciaDias, let emitida = dia(d.issueDate) ?? dia(R.fechaMexico(ahora)),
           let vence = calendario.date(byAdding: .day, value: dias, to: emitida) {
            let f = calendario.dateComponents([.year, .month, .day], from: vence)
            c.validUntil = String(format: "%04d-%02d-%02d", f.year ?? 2000, f.month ?? 1, f.day ?? 1)
        }
        c.depositPercent = b.anticipoPct
        c.marginPercent = b.margenPct
        c.conIva = b.conIva
        if let moneda = b.moneda, moneda != valores(d).moneda { c.currency = moneda }
        c.marginMode = b.modoMargen?.rawValue
        let objetivo = TextosCotizacionRules.escribirObjetivo(b.textos)
        if objetivo != TextosCotizacionRules.escribirObjetivo(original.textos) { c.objetivo = objetivo }
        if b.textos.bloques != original.textos.bloques { c.alcanceBloques = TextosCotizacionRules.bloquesParaApi(b.textos.bloques) }
        if b.opciones != original.opciones { c.opciones = b.opciones }
        if b.partidas != original.partidas { c.items = R.partidasDeApi(b.partidas, R.condiciones(b, valores(d))) }
        return c
    }

    // MARK: Enviar por correo

    /// Sale por correo un borrador completo o, otra vez, una que ya se envió.
    static func puedeIrPorCorreo(_ d: CotizacionDetalle) -> Bool {
        let e = CotizacionesRules.estado(d.estado)
        return (e == .borrador || e == .enviada) && CotizacionesRules.faltasParaEnviar(d).isEmpty
    }

    static let avisoCorreo = "Correo enviado al cliente: arranca su seguimiento."
    static let maxCopias = 10

    /// El mismo texto con que abre la web (`DialogoEnvio.tsx`).
    static func mensajeInicial(_ d: CotizacionDetalle) -> String {
        let saludo = texto(d.clientName).map { "Estimado(a) \($0):" } ?? "Buen día:"
        let sobre = texto(d.projectName).map { " para «\($0)»" } ?? ""
        return "\(saludo)\n\nLe compartimos nuestra propuesta técnica\(sobre). Quedamos atentos a sus comentarios y a cualquier ajuste que necesite."
    }

    /// Correos separados por coma, punto y coma o espacio.
    static func copias(_ escrito: String) -> (validas: [String], invalidas: [String]) {
        var vistas: [String] = []
        for parte in escrito.split(whereSeparator: { $0.isWhitespace || $0 == "," || $0 == ";" }).map(String.init) where !vistas.contains(parte) {
            vistas.append(parte)
        }
        return (vistas.filter { R.correoDeCliente($0) != nil }, vistas.filter { R.correoDeCliente($0) == nil })
    }

    /// Lo que impide mandarla, en una frase; `nil` = lista.
    static func problemaDeCorreo(para: String, copias escritas: String) -> String? {
        if para.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Escribe el correo del cliente" }
        if R.correoDeCliente(para) == nil { return "Revisa el correo: parece incompleto" }
        let c = copias(escritas)
        if !c.invalidas.isEmpty { return "Revisa la copia: \(c.invalidas.joined(separator: ", "))" }
        if c.validas.count > maxCopias { return "Máximo \(maxCopias) correos en copia" }
        return nil
    }

    static func cuerpoCorreo(para: String, copias escritas: String, mensaje: String) -> EnviarCotizacionCuerpo {
        let c = copias(escritas).validas
        return EnviarCotizacionCuerpo(
            email: para.trimmingCharacters(in: .whitespacesAndNewlines),
            cc: c.isEmpty ? nil : c,
            message: texto(mensaje)
        )
    }
}
