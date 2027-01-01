import Foundation

/// Lo que se lee y lo que se puede hacer con una factura — espejo de `FacturasRules.kt`. Mismos textos que la web
/// (`erp/invoicing`); los saldos y estados los da la API.
enum FacturasReglas {
    /// «Facturar» de los accesos rápidos: Facturación abre con el formulario puesto (se consume al abrir).
    static var nuevaAlAbrir = false

    struct Estado: Equatable {
        let texto: String
        let tono: NxTone
    }

    // MARK: Quién

    private static let facturan: Set<String> = [
        RolePanelMatrix.superAdmin, RolePanelMatrix.ceo, RolePanelMatrix.dirAdmin, RolePanelMatrix.contabilidad, RolePanelMatrix.administrativo,
    ]

    private static func rol(_ user: SessionUser) -> String {
        RolePanelMatrix.canonicalRoleKey(roleKey: user.roleKey, orgRoleKey: user.orgRoleKey, roleDisplayName: user.role) ?? ""
    }

    /// Emite y cobra facturas: los mismos puestos que la web (Adam, 24-12-2026: todo administrativo; Tere y Liz no).
    static func puedeFacturar(_ user: SessionUser?) -> Bool {
        guard let user else { return false }
        return user.isSuperAdmin || facturan.contains(rol(user))
    }

    /// Crear las series que falten con el proveedor: dirección y contabilidad.
    static func puedeCrearSeries(_ user: SessionUser?) -> Bool {
        guard let user, puedeFacturar(user) else { return false }
        return user.isSuperAdmin || rol(user) != RolePanelMatrix.administrativo
    }

    // MARK: Lectura

    static func limpio(_ texto: String?) -> String? {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    static func centavos(_ monto: NumeroDeApi?) -> Int { DineroApi.centavos(monto?.texto) ?? 0 }

    static func pesos(_ monto: NumeroDeApi?) -> String { Dinero.pesos(centavos(monto)) }

    /// Todo lo que se debe ya venció: «Vencido» y «Por cobrar» serían la misma cifra dos veces.
    static func todoVencido(_ r: FacturasResumen) -> Bool { centavos(r.vencido) > 0 && centavos(r.vencido) == centavos(r.porCobrar) }

    /// El importe de la factura; si no es en pesos, dice en qué moneda va («$1,200.00 USD»).
    static func importe(_ f: Factura) -> String {
        let moneda = (f.currency ?? "").trimmingCharacters(in: .whitespaces).uppercased()
        return pesos(f.totalAmount) + (moneda.isEmpty || moneda == "MXN" ? "" : " \(moneda)")
    }

    static func esIngreso(_ f: Factura) -> Bool { f.type == "ACCOUNTS_RECEIVABLE" || f.type == "INCOME" }

    static func esNota(_ f: Factura) -> Bool { f.esNotaCredito == true }

    static func cancelada(_ f: Factura) -> Bool { f.isCancelled == true || f.status == "CANCELLED" }

    static func timbrada(_ f: Factura) -> Bool { limpio(f.cfdiUuid) != nil }

    static func cancelacionEnEspera(_ f: Factura) -> Bool { !cancelada(f) && limpio(f.cancelRequestedAt) != nil }

    static func saldo(_ f: Factura) -> Int { max(0, centavos(f.totalAmount) - centavos(f.paidAmount)) }

    static func quien(_ f: Factura) -> String {
        let nombre = esIngreso(f) ? (f.receptorName ?? f.emisorName) : (f.emisorName ?? f.receptorName)
        return limpio(nombre) ?? "Sin nombre"
    }

    static func folio(_ f: Factura) -> String { limpio(f.invoiceNumber) ?? f.id.map { "Factura \($0)" } ?? "Factura" }

    static func tipo(_ f: Factura) -> String {
        if !esIngreso(f) { return "Egreso" }
        return esNota(f) ? "Nota de crédito" : "Ingreso"
    }

    /// Lo primero que se busca en una factura: cómo está ante el SAT.
    static func estadoFiscal(_ f: Factura) -> Estado {
        if cancelada(f) { return Estado(texto: "Cancelada", tono: .danger) }
        if !timbrada(f) { return Estado(texto: "Sin timbrar", tono: .warning) }
        if cancelacionEnEspera(f) { return Estado(texto: "Cancelación en espera", tono: .warning) }
        return Estado(texto: f.satPaymentMethod == "PPD" ? "Timbrada · PPD" : "Timbrada", tono: .neutral)
    }

    /// En qué va el dinero.
    static func estadoComercial(_ f: Factura) -> Estado {
        if cancelada(f) { return Estado(texto: "Cancelada", tono: .danger) }
        if esNota(f) { return Estado(texto: "Nota de crédito", tono: .neutral) }
        if f.vencida == true || f.status == "OVERDUE" { return Estado(texto: "Vencida", tono: .danger) }
        switch f.status ?? "" {
        case "DRAFT": return Estado(texto: "Borrador", tono: .neutral)
        case "STAMPING": return Estado(texto: "Timbrando", tono: .info)
        case "SENT": return Estado(texto: "Enviada", tono: .neutral)
        case "PARTIALLY_PAID": return Estado(texto: "Pago parcial", tono: .neutral)
        case "PAID": return Estado(texto: "Pagada", tono: .success)
        case "CREDITED": return Estado(texto: "Con nota de crédito", tono: .neutral)
        case "": return Estado(texto: "—", tono: .neutral)
        case let otro: return Estado(texto: otro.replacingOccurrences(of: "_", with: " ").lowercased(), tono: .neutral)
        }
    }

    /// Todavía es un borrador: ni se debe ni se cobra. Lo registrado como enviado sí, aunque su CFDI no esté aquí.
    private static func enBorrador(_ f: Factura) -> Bool { !timbrada(f) && (f.status == "DRAFT" || f.status == "STAMPING") }

    /// El chip de la lista: uno solo; al que no se puede timbrar todavía le dice por qué. En un ingreso por timbrar (o que se está cancelando) manda lo fiscal; si no, el cobro.
    static func estadoDeFila(_ f: Factura) -> Estado {
        if faltaParaTimbrar(f) != nil { return Estado(texto: "Faltan datos", tono: .warning) }
        return cancelada(f) || cancelacionEnEspera(f) || (esIngreso(f) && enBorrador(f)) ? estadoFiscal(f) : estadoComercial(f)
    }

    private static let meses = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    /// Fechas de calendario: se leen los primeros diez caracteres, sin zona, para que no se recorran un día.
    private static func dia(_ iso: String?) -> (dia: Int, mes: String, anio: Int)? {
        let partes = String((iso ?? "").prefix(10)).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3, (1...12).contains(partes[1]), (1...31).contains(partes[2]) else { return nil }
        return (partes[2], meses[partes[1] - 1], partes[0])
    }

    static func fecha(_ iso: String?) -> String { dia(iso).map { "\($0.dia) \($0.mes.prefix(3))" } ?? "—" }

    static func fechaLarga(_ iso: String?) -> String { dia(iso).map { "\($0.dia) de \($0.mes) de \($0.anio)" } ?? "—" }

    /// «venció hace 36 días»: la fecha de emisión no decía cuánto llevan debiéndola. nil si no está vencida o no trae fecha.
    static func vencio(_ f: Factura, ahora: Date = NxClock.now) -> String? {
        guard estadoComercial(f).texto == "Vencida", let limite = dia(f.dueDate) else { return nil }
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        let mes = (meses.firstIndex(of: limite.mes) ?? 0) + 1
        guard let fin = calendario.date(from: DateComponents(year: limite.anio, month: mes, day: limite.dia)) else { return nil }
        let dias = calendario.dateComponents([.day], from: fin, to: calendario.startOfDay(for: ahora)).day ?? 0
        if dias < 1 { return nil }
        return dias == 1 ? "venció ayer" : "venció hace \(dias) días"
    }

    static func secundario(_ f: Factura, ahora: Date = NxClock.now) -> String {
        var partes = [folio(f), vencio(f, ahora: ahora) ?? fecha(f.issueDate)]
        if tipo(f) != "Ingreso" { partes.append(tipo(f)) }
        if saldo(f) > 0 && centavos(f.paidAmount) > 0 && !cancelada(f) && !esNota(f) { partes.append("pendiente \(Dinero.pesos(saldo(f)))") }
        if let falta = queFalta(f) { partes.append(falta) }
        return partes.joined(separator: " · ")
    }

    // MARK: Lista

    enum Filtro: String, CaseIterable, Hashable {
        case todas = "Todas", porTimbrar = "Por timbrar", porCobrar = "Por cobrar", vencidas = "Vencidas", pagadas = "Pagadas"
        case notas = "Notas de crédito", egresos = "Egresos", canceladas = "Canceladas"
    }

    static func cumple(_ f: Factura, _ filtro: Filtro) -> Bool {
        switch filtro {
        case .todas: return true
        case .porTimbrar: return esIngreso(f) && enBorrador(f) && !cancelada(f)
        case .porCobrar: return esIngreso(f) && !esNota(f) && !enBorrador(f) && !cancelada(f) && saldo(f) > 0
        case .vencidas: return !cancelada(f) && estadoComercial(f).texto == "Vencida"
        case .pagadas: return f.status == "PAID" && !cancelada(f)
        case .notas: return esNota(f)
        case .egresos: return !esIngreso(f)
        case .canceladas: return cancelada(f)
        }
    }

    static func aplicar(_ todas: [Factura], _ filtro: Filtro, _ consulta: String) -> [Factura] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return todas.filter { f in
            guard cumple(f, filtro) else { return false }
            if q.isEmpty { return true }
            let donde: [String?] = [f.invoiceNumber, f.receptorName, f.emisorName, f.receptorRfc, f.cfdiUuid]
            return donde.contains { ($0 ?? "").lowercased().contains(q) }
        }
    }

    // MARK: Qué se puede hacer (la API vuelve a comprobarlo todo)

    static func puedeTimbrar(_ f: Factura) -> Bool {
        esIngreso(f) && !timbrada(f) && !cancelada(f) && (f.status == "DRAFT" || f.timbradoAtorado == true)
    }

    /// «Falta: RFC del receptor y uso de CFDI.»; nada si ya se puede timbrar.
    /// Un renglón por dueño del dato: lo del cliente, lo de la factura y lo de la empresa se corrigen en lugares distintos.
    static func faltaParaTimbrar(_ f: Factura) -> String? {
        // Con importe ya hay un renglón: lo que le falta es decir qué se vendió, igual que al editarla.
        let conImporte = conceptoDelImporte(f) != nil
        let falta: [String] = (f.faltaParaTimbrar ?? []).map { dato in
            let corto = dato.components(separatedBy: " (")[0]
            return corto == "al menos un concepto" && conImporte ? "descripción del concepto" : corto
        }
        guard puedeTimbrar(f), !falta.isEmpty else { return nil }
        let receptor = " del receptor"
        let emisor = " del emisor"
        let cliente: [String] = falta.filter { $0.hasSuffix(receptor) }.map { String($0.dropLast(receptor.count)) }
        let empresa: [String] = falta.filter { $0.hasSuffix(emisor) }.map { String($0.dropLast(emisor.count)) }
        let factura: [String] = falta.filter { !$0.hasSuffix(receptor) && !$0.hasSuffix(emisor) }
        let renglones: [String?] = [renglon("Del cliente", cliente), renglon("De la factura", factura), renglon("De tu empresa", empresa)]
        return renglones.compactMap { $0 }.joined(separator: "\n")
    }

    /// «falta RFC, CP fiscal y 4 más»: en la lista, «Faltan datos» a secas obligaba a entrar para saber cuáles.
    static func queFalta(_ f: Factura) -> String? {
        guard puedeTimbrar(f) else { return nil }
        let conImporte = conceptoDelImporte(f) != nil
        var datos: [String] = []
        for dato in f.faltaParaTimbrar ?? [] {
            var corto = dato.components(separatedBy: " (")[0]
            for dueno in [" del receptor", " del emisor"] where corto.hasSuffix(dueno) { corto = String(corto.dropLast(dueno.count)) }
            if corto == "al menos un concepto", conImporte { corto = "descripción del concepto" }
            if !datos.contains(corto) { datos.append(corto) }
        }
        switch datos.count {
        case 0: return nil
        case 1: return "falta \(datos[0])"
        case 2: return "falta \(datos[0]) y \(datos[1])"
        default: return "falta \(datos[0]), \(datos[1]) y \(datos.count - 2) más"
        }
    }

    private static func renglon(_ de: String, _ datos: [String]) -> String? {
        guard let ultimo = datos.last else { return nil }
        if datos.count == 1 { return "\(de): \(ultimo)." }
        let anteriores: String = datos.dropLast().joined(separator: ", ")
        return "\(de): \(anteriores) y \(ultimo)."
    }

    static func puedeEditar(_ f: Factura) -> Bool { f.status == "DRAFT" && !timbrada(f) && !esNota(f) }

    static func puedeEliminar(_ f: Factura) -> Bool { f.status == "DRAFT" && !timbrada(f) }

    static func cotejoPendiente(_ f: Factura) -> Bool {
        f.type == "ACCOUNTS_PAYABLE" && (f.purchaseOrderId != nil || f.goodsReceiptId != nil)
            && !["MATCHED", "WAIVED", "NOT_REQUIRED"].contains(f.matchStatus ?? "")
    }

    static func puedePagar(_ f: Factura) -> Bool {
        !esNota(f) && !cancelada(f) && !(esIngreso(f) && enBorrador(f)) && saldo(f) > 0 && !["STAMPING", "PAID", "CREDITED"].contains(f.status ?? "") && !cotejoPendiente(f)
    }

    private static func viva(_ f: Factura) -> Bool { esIngreso(f) && timbrada(f) && !cancelada(f) }

    static func puedeEnviar(_ f: Factura) -> Bool { viva(f) }

    static func puedeAcreditar(_ f: Factura) -> Bool { viva(f) && !esNota(f) && f.status != "CREDITED" }

    static func puedeCancelar(_ f: Factura) -> Bool { viva(f) && !cancelacionEnEspera(f) }

    static func faltaComplemento(_ f: Factura, _ p: FacturaPago) -> Bool {
        viva(f) && f.satPaymentMethod == "PPD" && limpio(p.cfdiPaymentUuid) == nil
    }

    /// El botón grande de abajo: UNA cosa, la que toca según en qué va la factura.
    enum Principal: String {
        case timbrar = "Timbrar CFDI", retomar = "Retomar timbrado", pagar = "Registrar pago", enviar = "Enviar al cliente"

        var timbra: Bool { self == .timbrar || self == .retomar }
    }

    static func principal(_ f: Factura, edita: Bool) -> Principal? {
        guard edita else { return nil }
        if puedeTimbrar(f) { return f.timbradoAtorado == true ? .retomar : .timbrar }
        // Recién timbrada, lo que sigue es mandarla; ya mandada, cobrarla.
        if puedeEnviar(f) && limpio(f.emailSentAt) == nil { return .enviar }
        return puedePagar(f) ? .pagar : nil
    }

    // MARK: Servicio de timbrado

    /// Con el proveedor caído un momento se deja intentar; con la cuenta sin acceso o sin configurar, no.
    static func timbradoBloqueado(_ c: FacturasConexion?) -> Bool {
        guard let estado = c?.estado else { return false }
        return estado != "conectado" && estado != "sin_respuesta"
    }

    static func textoDeTimbrado(_ c: FacturasConexion) -> String {
        let proveedor = c.proveedor ?? ""
        if proveedor == "mock" { return "Timbrado de prueba: las facturas no son fiscales" }
        let nombre = proveedor.prefix(1).uppercased() + proveedor.dropFirst()
        return "Timbra con \(nombre)" + (c.ambiente == "pruebas" ? " en pruebas: las facturas no son fiscales" : "")
    }

    /// «Internal server error» y las páginas de un proxy no le dicen nada a nadie.
    static func mensajeDeCaida(_ cuerpo: String?) -> String? {
        guard let texto = limpio(ApiError.parseServerErrorBody(cuerpo)) else { return nil }
        if texto.localizedCaseInsensitiveContains("internal server error") || texto == "Bad Gateway" || texto == "Service Unavailable" { return nil }
        return texto
    }

    // MARK: Textos de lo hecho

    static func avisoDePago(_ r: FacturaPagoRespuesta) -> String {
        if limpio(r.complement?.cfdiPaymentUuid) != nil { return "Pago registrado y complemento timbrado" }
        if let aviso = limpio(r.complementStampWarning) { return "Pago registrado, pero el complemento no se timbró: \(aviso)" }
        return "Pago registrado"
    }

    static func avisoDeCancelacion(_ resultado: String?) -> String {
        switch resultado {
        case "cancelada": return "El cliente aceptó: la factura quedó cancelada"
        case "rechazada": return "El cliente rechazó la cancelación: la factura sigue vigente"
        default: return "El cliente todavía no contesta"
        }
    }

    /// Coma, punto y coma o espacio: como la gente pega varios correos.
    static func correos(_ texto: String) -> [String] {
        var vistos: [String] = []
        for parte in texto.split(whereSeparator: { $0.isWhitespace || $0 == "," || $0 == ";" }).map(String.init) where !vistos.contains(parte) {
            vistos.append(parte)
        }
        return vistos
    }

    static func correoValido(_ texto: String) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).range(of: "^[^\\s@,;]+@[^\\s@,;]+\\.[^\\s@,;]+$", options: .regularExpression) != nil
    }

    // MARK: Catálogos (los mismos de la web)

    typealias Opcion = (valor: String, texto: String)

    static let usos: [Opcion] = [
        ("G03", "Gastos en general"), ("I04", "Equipo de cómputo"), ("G01", "Adquisición de mercancías"), ("I01", "Construcciones"),
        ("I02", "Mobiliario y equipo de oficina"), ("I08", "Otra maquinaria y equipo"), ("S01", "Sin efectos fiscales"),
    ]
    static let metodosSat: [Opcion] = [("PUE", "Pago en una sola exhibición"), ("PPD", "Pago en parcialidades o diferido")]

    /// PUE es para lo que se cobra en el mes de la factura: con vencimiento después se avisa, sin cambiarlo por la persona.
    static func avisoDePue(metodo: String, emision: String, vencimiento: String) -> String? {
        let mes = String(emision.prefix(7)), vence = String(vencimiento.prefix(7))
        guard metodo == "PUE", mes.count == 7, vence.count == 7, vence > mes else { return nil }
        return "Vence después del mes de la factura. Si te van a pagar hasta entonces, elige «Pago en parcialidades o diferido»."
    }

    static let formasSat: [Opcion] = [
        ("03", "Transferencia"), ("01", "Efectivo"), ("02", "Cheque"), ("04", "Tarjeta de crédito"), ("28", "Tarjeta de débito"),
    ]
    static let metodosDePago: [Opcion] = [("SPEI", "SPEI / Transferencia"), ("CASH", "Efectivo"), ("CHECK", "Cheque"), ("CARD", "Tarjeta")]
    static let ivas: [Opcion] = [("16", "16 %"), ("8", "8 % (frontera)"), ("0", "0 %")]
    /// Las que se usan en México: RESICO y honorarios o arrendamiento; en el IVA, autotransporte y dos terceras partes.
    static let retencionesIsr: [Opcion] = [("", "Sin retención"), ("1.25", "1.25 % (RESICO)"), ("10", "10 %")]
    static let retencionesIva: [Opcion] = [("", "Sin retención"), ("4", "4 % (fletes)"), ("10.6667", "10.6667 %")]
    static let motivos: [Opcion] = [
        ("02", "Emitida con errores, sin relación"), ("01", "Emitida con errores, con relación"),
        ("03", "No se llevó a cabo la operación"), ("04", "Operación en factura global"),
    ]

    /// «G03 · Gastos en general»; una clave que no está en el catálogo sale sola.
    static func conNombre(_ clave: String?, _ catalogo: [Opcion]) -> String? {
        guard let clave = limpio(clave) else { return nil }
        return catalogo.first { $0.valor == clave }.map { "\(clave) · \($0.texto)" } ?? clave
    }

    static func metodoDePago(_ clave: String?) -> String {
        guard let clave = limpio(clave), clave != "TRANSFER" else { return "Transferencia" }
        return metodosDePago.first { $0.valor == clave }?.texto ?? clave
    }

    static func problemaDeCancelacion(_ motivo: String, _ sustituto: String) -> String? {
        let uuid = sustituto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard motivo == "01", uuid.range(of: "^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", options: .regularExpression) == nil else { return nil }
        return "Con este motivo escribe el folio fiscal completo de la factura que la sustituye."
    }

    // MARK: Alta y edición

    struct Concepto: Equatable, Identifiable {
        var clave: Int
        var descripcion = ""
        var cantidad = "1"
        var precio = ""
        var iva = "16"
        var claveProducto = "80101500"
        var claveUnidad = "E48"
        var unidad = "Servicio"
        /// En pesos y sobre el concepto completo; las retenciones, en por ciento. `nil` = no lleva.
        var descuento: Double?
        var retIsr: Double?
        var retIva: Double?

        var id: Int { clave }
    }

    struct Borrador: Equatable {
        var ingreso = true
        var contraparteId: Int?
        var nombre = ""
        var rfc = ""
        var cp = ""
        var regimen = "601"
        var uso = "G03"
        var metodo = "PUE"
        var forma = "03"
        var emision = ""
        var vencimiento = ""
        var moneda = "MXN"
        var tipoCambio = ""
        var conceptos: [Concepto] = []
        /// El renglón que se armó solo con el importe: mientras siga igual no se pide ni se manda.
        var delImporte: Concepto?
        /// Lo que falta de la empresa que emite (RFC, CP fiscal…): no se corrige aquí, pero también frena el timbrado.
        var faltaDeEmpresa: [String] = []
    }

    private static func importeSinTocar(_ b: Borrador) -> Bool {
        guard let solo = b.delImporte else { return false }
        return b.conceptos == [solo]
    }

    private static func numero(_ texto: String?) -> Double? {
        var t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: "")
        if t.hasPrefix("$") { t.removeFirst() }
        guard let n = Double(t), n.isFinite else { return nil }
        return n
    }

    /// Con tope: doce cifras de cantidad por doce de precio no caben en un entero y tirarían la app.
    private static func entero(_ n: Double) -> Int {
        guard n.isFinite else { return 0 }
        return Int(max(-9.0e15, min(9.0e15, (n + 0.5 + 1e-6).rounded(.down))))
    }

    static func importe(_ c: Concepto) -> Int { entero((numero(c.cantidad) ?? 0) * (numero(c.precio) ?? 0) * 100) }

    /// Mismo redondeo que el servidor, que es quien manda: esto solo adelanta el total en pantalla.
    static func total(_ conceptos: [Concepto]) -> Int {
        conceptos.reduce(0) { suma, c in
            let base = importe(c) - entero((c.descuento ?? 0) * 100)
            func parte(_ tasa: Double) -> Int { entero(Double(base) * tasa / 100) }
            return suma + base + parte(numero(c.iva) ?? 0) - parte(c.retIsr ?? 0) - parte(c.retIva ?? 0)
        }
    }

    /// 10.0 → «10»; `nil` → «» (no lleva).
    static func claveDeTasa(_ tasa: Double?) -> String {
        guard let tasa else { return "" }
        let t = String(tasa)
        return t.hasSuffix(".0") ? String(t.dropLast(2)) : t
    }

    /// Las de siempre y, si el borrador trae otra, también esa: cambiarla es decisión de quien captura.
    static func conLaActual(_ opciones: [Opcion], _ tasa: Double?) -> [Opcion] {
        let clave = claveDeTasa(tasa)
        return opciones.contains { $0.valor == clave } ? opciones : opciones + [(clave, "\(clave) %")]
    }

    static func problemaDeConcepto(_ c: Concepto) -> String? {
        if limpio(c.descripcion) == nil { return "Escribe la descripción." }
        if (numero(c.cantidad) ?? 0) <= 0 { return "La cantidad debe ser mayor a cero." }
        if (numero(c.precio) ?? 0) <= 0 { return "El precio debe ser mayor a cero." }
        if entero((c.descuento ?? 0) * 100) >= importe(c) { return "El descuento debe ser menor que el importe." }
        if !soloDigitos(c.claveProducto, 8) { return "La clave SAT de producto lleva 8 dígitos." }
        if limpio(c.claveUnidad) == nil { return "Escribe la clave SAT de unidad." }
        return nil
    }

    private static func soloDigitos(_ texto: String, _ cuantos: Int) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).range(of: "^[0-9]{\(cuantos)}$", options: .regularExpression) != nil
    }

    /// Hasta cuatro decimales, como lo publica el DOF; `nil` = no sirve.
    static func tipoDeCambio(_ texto: String) -> Double? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.range(of: "^[0-9]{1,5}(\\.[0-9]{1,4})?$", options: .regularExpression) != nil, let n = Double(t), n > 0 else { return nil }
        return n
    }

    /// Lo primero que falta, en una frase; `nil` = se puede guardar.
    static func falta(_ b: Borrador) -> String? {
        if limpio(b.nombre) == nil {
            return b.ingreso ? "Elige el cliente o escribe su razón social" : "Elige el proveedor o escribe su nombre"
        }
        // Vacío se guarda (es un borrador) y se dice en `faltaDespues`; a medias, no.
        if limpio(b.cp) != nil, !soloDigitos(b.cp, 5) { return "El código postal fiscal lleva 5 dígitos" }
        // Vacío se puede guardar: el servidor lo pide al timbrar.
        if b.moneda != "MXN", limpio(b.tipoCambio) != nil, tipoDeCambio(b.tipoCambio) == nil {
            return "El tipo de cambio lleva hasta 4 decimales"
        }
        if b.conceptos.isEmpty { return "Agrega al menos un concepto" }
        if importeSinTocar(b) { return nil }
        for (i, c) in b.conceptos.enumerated() {
            if let problema = problemaDeConcepto(c) { return b.conceptos.count > 1 ? "Concepto \(i + 1): \(problema)" : problema }
        }
        return nil
    }

    /// Lo que el borrador todavía necesita para timbrarse, todo de una vez y con las palabras de la ficha; `nil` si nada.
    static func faltaDespues(_ b: Borrador) -> String? {
        guard b.ingreso else { return nil }
        var datos: [String] = []
        if limpio(b.rfc) == nil { datos.append("RFC") }
        if limpio(b.cp) == nil { datos.append("CP fiscal") }
        if limpio(b.regimen) == nil { datos.append("régimen fiscal") }
        if b.conceptos.contains(where: { limpio($0.descripcion) == nil }) { datos.append("descripción del concepto") }
        let renglones: [String?] = [renglon("Para timbrar falta", datos), renglon("De tu empresa falta", b.faltaDeEmpresa)]
        let texto: String = renglones.compactMap { $0 }.joined(separator: "\n")
        return texto.isEmpty ? nil : texto
    }

    static func cuerpo(_ b: Borrador, nueva: Bool) -> FacturaCuerpo {
        FacturaCuerpo(
            type: nueva ? (b.ingreso ? "ACCOUNTS_RECEIVABLE" : "ACCOUNTS_PAYABLE") : nil,
            clientId: nueva && b.ingreso ? b.contraparteId : nil,
            supplierId: nueva && !b.ingreso ? b.contraparteId : nil,
            issueDate: b.emision,
            dueDate: b.vencimiento,
            receptorName: limpio(b.nombre) ?? "",
            receptorRfc: limpio(b.rfc)?.uppercased(),
            receptorZipCode: limpio(b.cp),
            receptorRegime: limpio(b.regimen),
            cfdiUsage: b.uso,
            satPaymentMethod: b.metodo,
            // PPD siempre va con «99 · Por definir»: el SAT rechaza otra cosa.
            satPaymentForm: b.metodo == "PPD" ? "99" : b.forma,
            exchangeRate: nueva || b.moneda == "MXN" ? nil : tipoDeCambio(b.tipoCambio),
            items: !nueva && importeSinTocar(b) ? nil : b.conceptos.map { c in
                FacturaConceptoCuerpo(
                    description: limpio(c.descripcion) ?? "",
                    quantity: numero(c.cantidad) ?? 0,
                    unitPrice: numero(c.precio) ?? 0,
                    taxRate: numero(c.iva) ?? 16,
                    satProductKey: limpio(c.claveProducto) ?? "",
                    satUnitKey: (limpio(c.claveUnidad) ?? "").uppercased(),
                    unitName: c.unidad,
                    discount: c.descuento,
                    isrRetRate: c.retIsr,
                    ivaRetRate: c.retIva
                )
            }
        )
    }

    /// «16.0000» → «16»: lo que se enseña en un campo.
    private static func corto(_ valor: NumeroDeApi?, _ omision: String) -> String {
        guard var t = limpio(valor?.texto), Double(t) != nil else { return omision }
        guard t.contains(".") else { return t }
        while t.hasSuffix("0") { t.removeLast() }
        if t.hasSuffix(".") { t.removeLast() }
        return t.isEmpty ? "0" : t
    }

    private static func positivo(_ valor: NumeroDeApi?) -> Double? {
        guard let n = numero(valor?.texto), n > 0 else { return nil }
        return n
    }

    static func conceptos(de items: [FacturaConcepto]?) -> [Concepto] {
        (items ?? []).enumerated().map { i, x in
            Concepto(
                clave: i + 1,
                descripcion: x.description ?? "",
                cantidad: corto(x.quantity, "1"),
                precio: corto(x.unitPrice, ""),
                iva: corto(x.taxRate, "16"),
                claveProducto: x.satProductKey ?? "80101500",
                claveUnidad: x.satUnitKey ?? "E48",
                unidad: x.unitName ?? "Servicio",
                descuento: positivo(x.discount),
                retIsr: positivo(x.isrRetRate),
                retIva: positivo(x.ivaRetRate)
            )
        }
    }

    static func sinPrefijo(_ texto: String?, _ prefijo: String) -> String? {
        guard let t = limpio(texto) else { return nil }
        return t.hasPrefix(prefijo) ? String(t.dropFirst(prefijo.count)) : t
    }

    /// «R601» y «FP03» son las claves guardadas; en la pantalla van sin prefijo.
    static func borrador(de f: Factura) -> Borrador {
        var renglones: [Concepto] = conceptos(de: f.items)
        if renglones.isEmpty, let importe = conceptoDelImporte(f) { renglones = [importe] }
        let parcialidades = f.satPaymentMethod == "PPD"
        let emisor = " del emisor"
        let cortos: [String] = (f.faltaParaTimbrar ?? []).map { $0.components(separatedBy: " (")[0] }
        let deEmpresa: [String] = cortos.filter { $0.hasSuffix(emisor) }.map { String($0.dropLast(emisor.count)) }
        return Borrador(
            ingreso: esIngreso(f),
            contraparteId: nil,
            nombre: f.receptorName ?? "",
            rfc: f.receptorRfc ?? "",
            cp: f.receptorZipCode ?? "",
            regimen: sinPrefijo(f.receptorRegime, "R") ?? "601",
            uso: f.cfdiUsage ?? "G03",
            metodo: parcialidades ? "PPD" : "PUE",
            forma: parcialidades ? "03" : sinPrefijo(f.satPaymentForm, "FP") ?? "03",
            emision: String((f.issueDate ?? "").prefix(10)),
            vencimiento: String((f.dueDate ?? "").prefix(10)),
            moneda: limpio(f.currency)?.uppercased() ?? "MXN",
            tipoCambio: corto(f.exchangeRate, ""),
            conceptos: renglones,
            delImporte: (f.items ?? []).isEmpty ? renglones.first : nil,
            faltaDeEmpresa: deEmpresa
        )
    }

    /// Una factura capturada solo con su importe abría el editor en $0.00. Entra como un concepto que da el mismo total;
    /// falta escribir qué es. El IVA se toma incluido al 16 %, que es lo usual, y se puede cambiar.
    private static func conceptoDelImporte(_ f: Factura) -> Concepto? {
        guard let total: Double = Double(f.totalAmount?.texto ?? ""), total > 0 else { return nil }
        let precio: Double = total / 1.16
        var c = Concepto(clave: 1)
        c.precio = corto(NumeroDeApi(stringLiteral: String(format: "%.6f", precio)), "")
        return c
    }

    /// Solo dígitos y un punto, hasta seis decimales, que es lo que acepta el SAT en cantidad y precio.
    static func decimal(_ texto: String) -> String {
        // «1,500.00» pegado: ahí la coma es de millares; sola, es la coma decimal del teclado latino.
        let normal = texto.contains(".") ? texto.replacingOccurrences(of: ",", with: "") : texto.replacingOccurrences(of: ",", with: ".")
        let limpio = normal.filter { ("0"..."9").contains($0) || $0 == "." }
        guard let punto = limpio.firstIndex(of: ".") else { return String(limpio.prefix(12)) }
        let decimales = limpio[limpio.index(after: punto)...].filter { $0 != "." }.prefix(6)
        return String(limpio[..<punto].prefix(12)) + "." + String(decimales)
    }
}
