import Foundation

// MARK: - «Nueva cotización» desde el iPhone (espejo de `NuevaCotizacionRules.kt` de Android)
//
// Un flujo corto (cliente → partidas → guardar, con revisión opcional) que deja un BORRADOR con folio. Los textos y
// las plantillas van en `TextosCotizacionRules`; los planos, los paquetes y los términos se cambian en su ficha (`PlanosCotizacionView`); aquí no se rehace ninguna regla: el folio, los
// totales, la vigencia y quién puede enviarla los decide el servidor (`POST cotizaciones`).
//
// Valores por omisión: se leen de `GET cotizaciones/valores-por-omision` para que un borrador hecho en el teléfono y otro
// hecho en la computadora salgan iguales; si la API no contesta o manda algo fuera de rango rigen `Valores.respaldo` (los
// mismos números: 15 días, 50 % de anticipo, 20 % de margen, IVA 16 %, pesos).
//
// Totales en vivo: subtotal, IVA, margen, total y anticipo los calcula el servidor sin guardar (`cotizaciones/vista-previa`);
// la app solo manda las partidas y pinta lo que vuelve (`filasDeTotales`).
//
// Dónde va el margen (decisión de Adam, 05-12-2026): una cotización nueva lo lleva ANTES del IVA (el total no cambia) y quien
// la maneja puede pasarlo a DESPUÉS del IVA.
//
// Sin Mac: `NuevaCotizacionRulesTests`.

extension CotizacionMargenModo {
    /// Con lo que nace una cotización nueva.
    static let nueva: CotizacionMargenModo = .antesIva

    /// El modo que manda `valores-por-omision`; `nil` si no manda uno reconocible (API vieja).
    static func conocido(_ crudo: String?) -> CotizacionMargenModo? {
        allCases.first { $0.rawValue == crudo }
    }

    /// La explicación bajo cada opción del selector (la misma de Android).
    var explicacion: String {
        switch self {
        case .antesIva: return "El margen entra al subtotal y el IVA se calcula sobre él"
        case .despuesIva: return "El margen se suma al final, sobre el total con IVA"
        }
    }
}

enum NuevaCotizacionRules {
    /// «Cotizar» de los accesos rápidos: Cotizaciones abre con el formulario puesto (se consume al abrir).
    static var nuevaAlAbrir = false

    static let segmento = "COMERCIAL"
    static let trabajo = "Ventas"
    static let moneda = "MXN"
    static let dolares = "USD"
    static let maxTipoCambio = 200
    static let unidad = "Pieza"
    static let minLetrasPartida = 2
    static let maxCantidad = 99_999

    /// Con qué abre una cotización nueva.
    struct Valores: Equatable {
        var margenPct: Double
        var anticipoPct: Int
        var vigenciaDias: Int
        var ivaPct: Int
        var conIva: Bool
        var moneda: String
        /// Dónde sugiere la API aplicar el margen; `nil` si no lo dijo (entonces no se manda y la API usa antes del IVA).
        var modoMargen: CotizacionMargenModo? = nil

        static let respaldo = Valores(margenPct: 20, anticipoPct: 50, vigenciaDias: 15, ivaPct: 16, conIva: true, moneda: "MXN")
    }

    /// La moneda de algo guardado: sin dato son pesos; `nil` si no es una de las dos con las que se cotiza.
    static func monedaDe(_ texto: String?) -> String? {
        let m = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if m.isEmpty { return moneda }
        return m == moneda || m == dolares ? m : nil
    }

    /// Lo que manda `valores-por-omision`, campo por campo: lo que falte o venga fuera de rango cae en su respaldo. Se
    /// abre en pesos; los dólares se eligen en cada cotización.
    static func valoresDe(_ dto: CotizacionValoresDto?) -> Valores {
        let base = Valores.respaldo
        guard let dto else { return base }
        var v = base
        if let m = dto.marginPercent, m.isFinite, m >= -100, m <= 1000 { v.margenPct = m }
        if let a = dto.depositPercent, (0...100).contains(a) { v.anticipoPct = a }
        if let d = dto.validityDays, (1...365).contains(d) { v.vigenciaDias = d }
        if let i = dto.taxPercent, (0...100).contains(i) { v.ivaPct = i }
        if let c = dto.conIva { v.conIva = c }
        if let mon = dto.currency?.trimmingCharacters(in: .whitespaces).uppercased(), mon == moneda { v.moneda = mon }
        v.modoMargen = CotizacionMargenModo.conocido(dto.marginMode)
        return v
    }

    /// El cliente elegido. `id == nil` = solo el nombre, sin darlo de alta.
    struct Cliente: Equatable {
        var id: Int?
        var nombre: String
        var razonSocial: String? = nil
        var correo: String? = nil
        var telefono: String? = nil

        var sinAlta: Bool { id == nil }
    }

    /// Una partida del borrador. `clave` es local (identifica la fila); no viaja a la API.
    struct Partida: Equatable, Identifiable {
        var clave: Int
        var nombre: String
        var descripcion: String? = nil
        var marca: String? = nil
        var modelo: String? = nil
        var unidad: String = NuevaCotizacionRules.unidad
        var cantidad: Int = 1
        var precioCentavos: Int = 0
        var costoCentavos: Int? = nil
        var veces: Int? = nil
        /// «Cotizar con IA»: lo que se pidió con palabras, y si hay que revisarla (no es seguro que sea eso o no trae precio).
        var pedido: String? = nil
        var revisar: Bool = false
        /// Al editar: el id de la partida guardada y lo que trae y aquí no se cambia; cuenta para los totales.
        var idGuardada: Int? = nil
        var descuentoPct: Int = 0
        var ivaPct: Int? = nil
        var iepsPct: Int? = nil
        var retencionPct: Int? = nil
        var horasManoDeObra: Double? = nil
        var tarifaManoDeObra: Double? = nil
        /// Solo de una plantilla: en qué grupo de la propuesta va y su foto.
        var grupo: String? = nil
        var imagenUrl: String? = nil

        var id: Int { clave }
        var manoDeObraCentavos: Int { Int(((horasManoDeObra ?? 0) * (tarifaManoDeObra ?? 0) * 100).rounded()) }
        var importeCentavos: Int { precioCentavos * cantidad + manoDeObraCentavos }
    }

    struct Borrador: Equatable {
        var cliente: Cliente? = nil
        var proyecto: String = ""
        var partidas: [Partida] = []
        /// A quién se le pide revisión al guardar; `nil` = solo guardar.
        var revisorId: Int? = nil
        /// Dónde se aplica el margen, si quien cotiza lo eligió.
        var modoMargen: CotizacionMargenModo? = nil
        /// La actividad iniciada de la que sale (Adam, 18-12-2026); sin ella no se abre el formulario.
        var activityId: Int? = nil
        /// Condiciones que quien cotiza cambió solo para esta cotización; `nil` = las de la empresa ([Valores]).
        var margenPct: Double? = nil
        var anticipoPct: Int? = nil
        var vigenciaDias: Int? = nil
        var conIva: Bool? = nil
        /// La moneda, si no es la de [Valores]. Cambiarla no convierte los precios (igual que la web).
        var moneda: String? = nil
        /// Los textos de la propuesta; vacíos, el PDF lleva los generales.
        var textos = TextosCotizacionRules.Textos()
        /// Personalización del PDF, tal como la manda el servidor; `nil` = la de siempre.
        var opciones: AsistenteJson? = nil
        var plantilla: TextosCotizacionRules.Plantilla? = nil
    }

    // MARK: Condiciones de esta cotización

    /// Las condiciones que rigen el borrador: lo cambiado aquí y, lo demás, lo de la empresa. Es lo que viaja al guardar
    /// y a la vista previa (igual que Android).
    static func condiciones(_ b: Borrador, _ v: Valores = .respaldo) -> Valores {
        var c = v
        if let m = b.margenPct { c.margenPct = m }
        if let a = b.anticipoPct { c.anticipoPct = a }
        if let d = b.vigenciaDias { c.vigenciaDias = d }
        if let i = b.conIva { c.conIva = i }
        if let m = b.moneda { c.moneda = m }
        return c
    }

    /// ¿Alguna condición difiere de la de la empresa? (para ofrecer «Volver a las de la empresa»).
    static func condicionesCambiadas(_ b: Borrador, _ v: Valores = .respaldo) -> Bool {
        var c = condiciones(b, v)
        c.moneda = v.moneda
        return c != v
    }

    static func enDolares(_ b: Borrador, _ v: Valores = .respaldo) -> Bool { condiciones(b, v).moneda == dolares }

    static func conDolares(_ b: Borrador, _ si: Bool, _ v: Valores = .respaldo) -> Borrador {
        let elegida = si ? dolares : moneda
        var n = b
        n.moneda = elegida == v.moneda ? nil : elegida
        return n
    }

    static func textoDolares(_ b: Borrador, _ v: Valores = .respaldo) -> String {
        if !b.partidas.isEmpty && b.moneda != nil { return "Cambiar la moneda no convierte los precios" }
        return enDolares(b, v) ? "Los precios van en dólares" : "Los precios van en pesos"
    }

    private static let claveTipoCambio = "tipoCambioNota"

    /// La nota de tipo de cambio que sale en el PDF; vive en la personalización, como en la web.
    static func tipoCambio(_ b: Borrador) -> String {
        guard case .object(let o)? = b.opciones, case .string(let nota)? = o[claveTipoCambio] else { return "" }
        return nota.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func conTipoCambio(_ b: Borrador, _ nota: String) -> Borrador {
        let limpia = String(nota.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(maxTipoCambio))
        guard limpia != tipoCambio(b) else { return b }
        var o: [String: AsistenteJson] = [:]
        if case .object(let previas)? = b.opciones { o = previas }
        o[claveTipoCambio] = .string(limpia)
        var n = b
        n.opciones = .object(o)
        return n
    }

    private static func numero(_ texto: String) -> Double? {
        var t = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        if t.hasSuffix("%") { t.removeLast() }
        guard let d = Double(t.trimmingCharacters(in: .whitespaces)), d.isFinite else { return nil }
        return d
    }

    /// Margen escrito: de −50 a 300 % (lo de afuera suele ser un dedazo); `nil` si no se entiende.
    static func margenDe(_ texto: String) -> Double? {
        guard let d = numero(texto), d >= -50, d <= 300 else { return nil }
        return (d * 100).rounded() / 100
    }

    /// Anticipo escrito: entero de 0 a 100 %.
    static func anticipoDe(_ texto: String) -> Int? {
        guard let d = numero(texto), d == d.rounded(), d >= 0, d <= 100 else { return nil }
        return Int(d)
    }

    /// Vigencia escrita: de 1 a 365 días.
    static func vigenciaDe(_ texto: String) -> Int? {
        guard let d = numero(texto), d == d.rounded(), d >= 1, d <= 365 else { return nil }
        return Int(d)
    }

    static func textoDias(_ n: Int) -> String { n == 1 ? "1 día" : "\(n) días" }

    /// El título de la actividad que se crea para cotizar: «Cotización …» (como la web y Android).
    static func tituloActividad(_ texto: String) -> String {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        let titulo = t.lowercased().hasPrefix("cotizaci") ? t : "Cotización \(t)"
        return String(titulo.prefix(200))
    }

    static func puedeCrearActividad(_ texto: String) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).count >= 6
    }

    /// Cuerpo de `POST me/activities`: comercial, a mi nombre (responsable y creador los pone el servidor).
    static func cuerpoActividad(_ texto: String, ahora: Date = Date()) -> [String: AsistenteJson] {
        [
            "titulo": .string(tituloActividad(texto)),
            "descripcion": .string("Hacer la cotización y enviársela al cliente."),
            "coreKind": .string("comercial"),
            "activityType": .string("INTERNAL"),
            "fechaInicio": .string(ISO8601DateFormatter().string(from: ahora)),
        ]
    }

    /// El modo que rige: lo elegido, si no lo que sugiere la API y, si tampoco, antes del IVA.
    static func modoDe(_ b: Borrador, _ valores: Valores = .respaldo) -> CotizacionMargenModo {
        b.modoMargen ?? valores.modoMargen ?? .nueva
    }

    /// El borrador con el modo elegido; `nil` si ya era ese (un segundo toque no pide otro cálculo).
    static func conModoMargen(_ b: Borrador, _ modo: CotizacionMargenModo, _ valores: Valores = .respaldo) -> Borrador? {
        guard modoDe(b, valores) != modo else { return nil }
        var nuevo = b
        nuevo.modoMargen = modo
        return nuevo
    }

    // MARK: Texto

    /// Minúsculas, sin acentos y con un solo espacio: «Cámara  IP» y «camara ip» son lo mismo.
    static func normalizar(_ texto: String?) -> String {
        let sin = (texto ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
        return sin.lowercased().split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    private static func espacios(_ texto: String) -> String {
        texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    // MARK: Cliente

    /// El padrón filtrado (nombre o razón social), solo activos, por orden alfabético y con tope.
    static func filtrarClientes(_ todos: [CotizacionClienteDto], consulta: String, max: Int = 40) -> [CotizacionClienteDto] {
        let q = normalizar(consulta)
        let activos = todos.filter { $0.activo }
        let coinciden = q.isEmpty ? activos : activos.filter { normalizar("\($0.name ?? "") \($0.legalName ?? "")").contains(q) }
        return Array(coinciden.sorted { normalizar($0.name) < normalizar($1.name) }.prefix(max))
    }

    static func clienteDe(_ dto: CotizacionClienteDto) -> Cliente {
        let nombre = (dto.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let razon = (dto.legalName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let tel = (dto.billingPhone ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return Cliente(
            id: dto.id,
            nombre: nombre.isEmpty ? "Cliente #\(dto.id)" : nombre,
            razonSocial: razon.isEmpty ? nil : razon,
            // La API rechaza un correo mal escrito: se copia solo si lo es.
            correo: correoDeCliente(dto.billingEmail ?? ""),
            telefono: tel.isEmpty ? nil : tel
        )
    }

    /// «Usar «Nombre» sin dar de alta»: con 2 letras o más y sin que ya exista exacto en el padrón.
    static func puedeUsarSoloNombre(_ consulta: String, _ todos: [CotizacionClienteDto]) -> Bool {
        let q = normalizar(consulta)
        return q.count >= 2 && !todos.contains { normalizar($0.name) == q }
    }

    static func clienteSoloNombre(_ consulta: String) -> Cliente {
        Cliente(id: nil, nombre: espacios(consulta))
    }

    /// Un correo bien escrito; `nil` si lo escrito no es un correo.
    static func correoDeCliente(_ texto: String) -> String? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        return t.range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", options: .regularExpression) != nil ? t : nil
    }

    /// Un teléfono con al menos 8 dígitos; `nil` si no lo parece.
    static func telefonoDeCliente(_ texto: String) -> String? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        let digitos = t.filter(\.isNumber).count
        let permitidos = Set(" +-().")
        return digitos >= 8 && t.allSatisfy({ $0.isNumber || permitidos.contains($0) }) ? t : nil
    }

    /// El nombre de un cliente nuevo; `nil` con menos de 2 letras.
    static func nombreDeCliente(_ texto: String) -> String? {
        let limpio = espacios(texto)
        return limpio.count >= 2 ? limpio : nil
    }

    /// Lo que falta o está mal en el alta de un cliente, en una frase; `nil` = listo.
    static func problemaDeAltaDeCliente(nombre: String, correo: String, telefono: String) -> String? {
        if nombreDeCliente(nombre) == nil { return "Escribe el nombre (mínimo 2 letras)" }
        if !correo.trimmingCharacters(in: .whitespaces).isEmpty, correoDeCliente(correo) == nil { return "Revisa el correo: parece incompleto" }
        if !telefono.trimmingCharacters(in: .whitespaces).isEmpty, telefonoDeCliente(telefono) == nil { return "Revisa el teléfono: faltan dígitos" }
        return nil
    }

    // MARK: Partidas

    static func partidaDeFrecuente(_ f: PartidaFrecuenteDto, clave: Int) -> Partida {
        func limpio(_ s: String?) -> String? {
            let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        return Partida(
            clave: clave,
            nombre: limpio(f.name) ?? "",
            descripcion: limpio(f.description),
            marca: limpio(f.brand),
            modelo: limpio(f.model),
            unidad: limpio(f.unit) ?? unidad,
            cantidad: 1,
            precioCentavos: centavosDe(f.unitPrice) ?? 0,
            costoCentavos: centavosDe(f.unitCost),
            veces: f.veces
        )
    }

    /// Una partida escrita a mano; `nil` si falta el nombre, la cantidad no es entera positiva o el precio no se entiende.
    static func partidaManual(clave: Int, nombre: String, cantidad: String, precio: String) -> Partida? {
        let n = espacios(nombre)
        guard !n.isEmpty,
              let c = Int(cantidad.trimmingCharacters(in: .whitespaces)), (1...maxCantidad).contains(c),
              let p = Dinero.parsearCentavos(precio) else { return nil }
        return Partida(clave: clave, nombre: n, cantidad: c, precioCentavos: p)
    }

    static func conCantidad(_ ps: [Partida], clave: Int, cantidad: Int) -> [Partida] {
        ps.map { p in
            guard p.clave == clave else { return p }
            var n = p
            n.cantidad = min(max(cantidad, 1), maxCantidad)
            return n
        }
    }

    static func sinPartida(_ ps: [Partida], clave: Int) -> [Partida] { ps.filter { $0.clave != clave } }

    static func siguienteClave(_ ps: [Partida]) -> Int { (ps.map(\.clave).max() ?? 0) + 1 }

    /// Suma de cantidad × precio: solo para orientarse cuando el servidor no contesta.
    static func subtotalCentavos(_ ps: [Partida]) -> Int { ps.reduce(0) { $0 + $1.importeCentavos } }

    /// `"297134.5"` → 29713450; `nil` si no es un número.
    static func centavosDe(_ valor: String?) -> Int? { CotizacionesRules.centavos(valor) }

    static func textoPartidas(_ n: Int) -> String { n == 1 ? "1 partida" : "\(n) partidas" }

    // MARK: Cotizar con IA

    /// Lo mismo que acepta la API (`InterpretarCotizacionDto`).
    static let maxTextoIa = 6000

    /// Una partida que propuso «Cotizar con IA»; nil sin nombre ni lo pedido. Cantidad entera hacia arriba (mínimo 1).
    static func partidaDePropuesta(_ p: PartidaPropuestaDto, clave: Int) -> Partida? {
        func limpio(_ s: String?) -> String? {
            let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        let pedido = limpio(p.pedido)
        guard let nombre = limpio(p.name) ?? pedido else { return nil }
        let precio = p.unitPrice.map { Int(($0 * 100).rounded()) } ?? 0
        return Partida(
            clave: clave,
            nombre: String(nombre.prefix(200)),
            descripcion: limpio(p.description),
            marca: limpio(p.brand),
            modelo: limpio(p.model),
            unidad: limpio(p.unidad) ?? unidad,
            cantidad: max(1, Int((p.cantidad ?? 1).rounded(.up))),
            precioCentavos: precio,
            costoCentavos: p.unitCost.map { Int(($0 * 100).rounded()) },
            pedido: pedido,
            revisar: p.seguridad != "alta" || precio == 0
        )
    }

    /// Lo dictado se suma a lo ya escrito (no lo reemplaza).
    static func unirDictado(_ escrito: String, _ dictado: String) -> String {
        let partes = [escrito, dictado].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return String(partes.joined(separator: " ").prefix(maxTextoIa))
    }

    /// El margen o el IVA dichos en la frase («con 30 de margen», «sin IVA») quedan como condiciones de esta cotización.
    static func conCondicionesDeFrase(_ b: Borrador, _ dto: PropuestaCotizarDto) -> Borrador {
        var r = b
        if let m = dto.margen, m.isFinite, m >= -50, m <= 300 { r.margenPct = m }
        if dto.conIva == false { r.conIva = false }
        return r
    }

    /// «Suele ir con esto»: lo que la API ofrece como complemento, sin lo que ya está en el borrador.
    static func complementosDe(_ dto: PropuestaCotizarDto, _ b: Borrador) -> [PartidaPropuestaDto] {
        let ya = Set(b.partidas.map { normalizar($0.nombre) })
        return Array(dto.complementos.filter { c in
            guard let n = (c.name ?? c.pedido)?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty else { return false }
            return !ya.contains(normalizar(n))
        }.prefix(6))
    }

    /// «Ya cotizaste casi lo mismo: NEX-0412 para Parque Industrial · 5 de 6 partidas iguales». `nil` sin parecida.
    static func textoParecida(_ dto: PropuestaCotizarDto) -> String? {
        guard let p = dto.parecida else { return nil }
        func limpio(_ s: String?) -> String? {
            let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        let folio = limpio(p.folio) ?? "una cotización"
        let de = [limpio(p.cliente).map { "para \($0)" }, limpio(p.proyecto).map { "(\($0))" }].compactMap { $0 }.joined(separator: " ")
        var texto = "Ya cotizaste casi lo mismo: \(folio)" + (de.isEmpty ? "" : " \(de)")
        if let comun = p.enComun, let de = p.deLineas { texto += " · \(comun) de \(de) partidas iguales" }
        return texto
    }

    /// «Agregué 5 partidas; revisa 2.» (igual que Android).
    static func resumenDeIa(agregadas: Int, porRevisar: Int) -> String {
        if agregadas == 0 { return "No encontré partidas en lo que escribiste. Prueba con cantidades y productos, por ejemplo «8 cámaras domo y un NVR de 16»." }
        if porRevisar == 0 { return "Agregué \(textoPartidas(agregadas)). Revisa precios y cantidades antes de guardar." }
        return "Agregué \(textoPartidas(agregadas)); \(porRevisar == 1 ? "1 está marcada" : "\(porRevisar) están marcadas") para revisar."
    }

    // MARK: Guardar

    /// Lo que falta para poder guardar, en una frase; `nil` = listo.
    static func faltante(_ b: Borrador) -> String? {
        if b.cliente == nil { return "Elige el cliente" }
        if b.partidas.isEmpty { return "Agrega al menos una partida" }
        if b.partidas.contains(where: { $0.nombre.trimmingCharacters(in: .whitespaces).isEmpty }) { return "Hay una partida sin nombre" }
        // Lo que la IA dejó sin precio no se guarda en cero por descuido (igual que Android).
        if b.partidas.contains(where: { $0.revisar && $0.precioCentavos <= 0 }) { return "Hay una partida sin precio: tócala para ponérselo" }
        return nil
    }

    static func puedeGuardar(_ b: Borrador) -> Bool { faltante(b) == nil }

    /// Con revisión pedida, el botón lo dice: nadie cree que solo guardó.
    static func textoBoton(_ b: Borrador, editando: Bool = false) -> String {
        if b.revisorId != nil { return "Guardar y pedir revisión" }
        return editando ? "Guardar cambios" : "Guardar borrador"
    }

    /// Las partidas como viajan a la API: las MISMAS para guardar y para la vista previa.
    static func partidasDeApi(_ ps: [Partida], _ v: Valores) -> [CotizacionPartidaCuerpo] {
        ps.map { p in
            CotizacionPartidaCuerpo(
                name: p.nombre, description: p.descripcion, brand: p.marca, model: p.modelo, unit: p.unidad,
                qty: p.cantidad, unitPrice: Dinero.aApi(p.precioCentavos), unitCost: p.costoCentavos.map { Dinero.aApi($0) },
                discount: p.descuentoPct, tax: p.ivaPct ?? v.ivaPct, id: p.idGuardada,
                laborHours: p.horasManoDeObra, laborRate: p.tarifaManoDeObra, ieps: p.iepsPct, retention: p.retencionPct,
                grupo: p.grupo, imagenUrl: p.imagenUrl
            )
        }
    }

    private static func modoParaApi(_ b: Borrador, _ v: Valores) -> String? { (b.modoMargen ?? v.modoMargen)?.rawValue }

    /// `AAAA-MM-DD` de hoy (o `dias` después) en hora de México.
    static func fechaMexico(_ ahora: Date = Date(), mas dias: Int = 0) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        let fecha = cal.date(byAdding: .day, value: dias, to: ahora) ?? ahora
        let c = cal.dateComponents([.year, .month, .day], from: fecha)
        return String(format: "%04d-%02d-%02d", c.year ?? 2000, c.month ?? 1, c.day ?? 1)
    }

    /// El cuerpo de `POST cotizaciones`; `nil` sin cliente.
    static func cuerpo(_ b: Borrador, ahora: Date = Date(), valores empresa: Valores = .respaldo) -> CrearCotizacionCuerpo? {
        guard let c = b.cliente else { return nil }
        let valores = condiciones(b, empresa)
        let proyecto = b.proyecto.trimmingCharacters(in: .whitespacesAndNewlines)
        let objetivo = TextosCotizacionRules.escribirObjetivo(b.textos)
        let bloques = TextosCotizacionRules.bloquesParaApi(b.textos.bloques)
        return CrearCotizacionCuerpo(
            segmento: b.plantilla?.segmento ?? segmento,
            salesClientId: c.id,
            clientName: c.nombre,
            clientCompany: c.razonSocial,
            clientEmail: c.correo,
            clientPhone: c.telefono,
            clienteSinAlta: c.sinAlta ? true : nil,
            trabajo: trabajo,
            projectName: proyecto.isEmpty ? nil : proyecto,
            issueDate: fechaMexico(ahora),
            validUntil: fechaMexico(ahora, mas: valores.vigenciaDias),
            depositPercent: valores.anticipoPct,
            marginPercent: valores.margenPct,
            conIva: valores.conIva,
            currency: valores.moneda,
            marginMode: modoParaApi(b, valores),
            items: partidasDeApi(b.partidas, valores),
            activityId: b.activityId,
            objetivo: objetivo.isEmpty ? nil : objetivo,
            alcanceBloques: bloques.isEmpty ? nil : bloques,
            scope: b.plantilla?.entrada,
            note: b.plantilla?.nota,
            opciones: b.opciones
        )
    }

    // MARK: Totales en vivo

    /// El cuerpo de la vista previa; `nil` sin partidas.
    static func cuerpoVistaPrevia(_ b: Borrador, _ empresa: Valores = .respaldo) -> VistaPreviaCuerpo? {
        guard !b.partidas.isEmpty else { return nil }
        let valores = condiciones(b, empresa)
        return VistaPreviaCuerpo(
            items: partidasDeApi(b.partidas, valores).map {
                VistaPreviaPartidaCuerpo(
                    qty: $0.qty, unitPrice: $0.unitPrice, unitCost: $0.unitCost, discount: $0.discount, tax: $0.tax,
                    laborHours: $0.laborHours, laborRate: $0.laborRate, ieps: $0.ieps, retention: $0.retention
                )
            },
            marginPercent: valores.margenPct,
            depositPercent: valores.anticipoPct,
            conIva: valores.conIva,
            marginMode: modoParaApi(b, valores)
        )
    }

    /// Un renglón de totales. `tenue` = nota informativa («Incluye margen…»), no parte de la suma.
    struct FilaTotal: Equatable, Identifiable {
        var etiqueta: String
        var centavos: Int
        var destacada: Bool = false
        var tenue: Bool = false
        var id: String { etiqueta }
    }

    /// `20` → «20», `20.5` → «20.5».
    static func porcentaje(_ valor: Double) -> String {
        if valor == valor.rounded() { return String(Int(valor)) }
        var t = String(valor)
        while t.hasSuffix("0") { t.removeLast() }
        if t.hasSuffix(".") { t.removeLast() }
        return t
    }

    /// Los renglones de lo que contestó el servidor (Subtotal · Descuento · IVA · Margen · Total · Anticipo); `nil` sin total.
    /// Con el margen antes del IVA: sin renglón «Margen» y con la nota tenue «Incluye margen X %» al final.
    static func filasDeTotales(_ v: VistaPreviaDto?, _ valores: Valores = .respaldo) -> [FilaTotal]? {
        guard let v, let total = centavosDe(v.total) else { return nil }
        let subtotal = centavosDe(v.subtotal)
        let descuento = centavosDe(v.discountTotal).flatMap { $0 > 0 ? $0 : nil }
        let iva = centavosDe(v.taxTotal).flatMap { v.conIva != false && $0 != 0 ? $0 : nil }
        let margen = centavosDe(v.marginAmount).flatMap { $0 != 0 ? $0 : nil }
        let anticipo = centavosDe(v.depositAmount).flatMap { (v.depositPercent ?? 0) > 0 ? $0 : nil }
        let margenPct = (v.marginPercent?.trimmingCharacters(in: .whitespaces)).flatMap(Double.init).map(porcentaje) ?? porcentaje(valores.margenPct)
        var filas: [FilaTotal] = []
        if CotizacionMargenModo.desdeApi(v.marginMode) == .antesIva {
            let conMargen = centavosDe(v.marginSubtotalAmount).flatMap { $0 != 0 ? $0 : nil }
            let ieps = centavosDe(v.iepsTotal).flatMap { $0 != 0 ? $0 : nil }
            let retenciones = centavosDe(v.retentionTotal).flatMap { $0 != 0 ? $0 : nil }
            if let subtotal { filas.append(FilaTotal(etiqueta: conMargen != nil ? "Subtotal (con margen \(margenPct) %)" : "Subtotal", centavos: subtotal)) }
            if let descuento { filas.append(FilaTotal(etiqueta: "Descuento", centavos: -descuento)) }
            if let iva { filas.append(FilaTotal(etiqueta: "IVA \(valores.ivaPct) %", centavos: iva)) }
            if let ieps { filas.append(FilaTotal(etiqueta: "IEPS", centavos: ieps)) }
            if let retenciones { filas.append(FilaTotal(etiqueta: "Retenciones", centavos: -retenciones)) }
            filas.append(FilaTotal(etiqueta: "Total", centavos: total, destacada: true))
            if let anticipo { filas.append(FilaTotal(etiqueta: "Anticipo \(v.depositPercent ?? 0) %", centavos: anticipo)) }
            if let conMargen { filas.append(FilaTotal(etiqueta: "Incluye margen \(margenPct) %", centavos: conMargen, tenue: true)) }
            return filas
        }
        if let subtotal { filas.append(FilaTotal(etiqueta: "Subtotal", centavos: subtotal)) }
        if let descuento { filas.append(FilaTotal(etiqueta: "Descuento", centavos: -descuento)) }
        if let iva { filas.append(FilaTotal(etiqueta: "IVA \(valores.ivaPct) %", centavos: iva)) }
        if let margen { filas.append(FilaTotal(etiqueta: "Margen \(margenPct) %", centavos: margen)) }
        filas.append(FilaTotal(etiqueta: "Total", centavos: total, destacada: true))
        if let anticipo { filas.append(FilaTotal(etiqueta: "Anticipo \(v.depositPercent ?? 0) %", centavos: anticipo)) }
        return filas
    }
}
