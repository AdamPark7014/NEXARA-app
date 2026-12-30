import SwiftUI

/// Gastos administrativos en el teléfono: qué se enseña de cada uno, en qué
/// orden y qué se puede hacer con él. Traducción línea a línea de
/// `GastosRules.kt` de Android (probado en `GastosRulesTest.kt`).
///
/// Cada gasto es una fila densa que contesta **qué se compró y cuánto**, **en
/// qué va** y **si falta el comprobante**, que es lo único que bloquea el
/// cierre contable.
///
/// Los importes pasan por `centavos`, que se traga número o texto y devuelve
/// `nil` si no entiende — nunca un cero fingido.
enum GastosRules {

    // MARK: Estado

    /// Los cuatro estados de `estatusPago` (`expenses.service.ts`). Pendiente →
    /// Aprobado → Pagado; Rechazado es la salida.
    enum Estado: CaseIterable {
        case pendiente, aprobado, pagado, rechazado, desconocido

        var clave: String {
            switch self {
            case .pendiente: return "Pendiente"
            case .aprobado: return "Aprobado"
            case .pagado: return "Pagado"
            case .rechazado: return "Rechazado"
            case .desconocido: return ""
            }
        }

        var etiqueta: String {
            switch self {
            case .pendiente: return "Por aprobar"
            case .aprobado: return "Aprobado"
            case .pagado: return "Pagado"
            case .rechazado: return "Rechazado"
            case .desconocido: return "Sin estado"
            }
        }
    }

    /// Estado a partir de lo que mande el servidor, con las equivalencias de
    /// `normalizeStatus` (mayúsculas viejas y sinónimos en inglés).
    static func estado(_ valor: String?) -> Estado {
        let crudo = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if crudo.isEmpty { return .desconocido }
        switch crudo.lowercased(with: espanol) {
        case "pagado", "paid", "aprobado_pagado": return .pagado
        case "aprobado", "approved", "autorizado": return .aprobado
        case "rechazado", "rejected", "cancelado": return .rechazado
        case "pendiente", "borrador", "pendiente_aprobacion", "draft": return .pendiente
        default: return .desconocido
        }
    }

    static func estadoDe(_ gasto: Gasto) -> Estado { estado(gasto.estatusPago) }

    static func etiquetaEstado(_ gasto: Gasto) -> String { estadoDe(gasto).etiqueta }

    /// Tono del chip de estado (SISTEMA-APPS: una sola señal de estado por fila). «Aprobado» va
    /// en `info`: ya pasó la firma y solo espera el pago.
    static func tonoEstado(_ estado: Estado) -> NxTone {
        switch estado {
        case .pendiente: return .warning
        case .aprobado: return .info
        case .pagado: return .success
        case .rechazado: return .danger
        case .desconocido: return .neutral
        }
    }

    /// Un gasto sin su ticket. Los rechazados no cuentan: ya no van a ninguna póliza.
    static func sinComprobante(_ gasto: Gasto) -> Bool {
        let url = (gasto.ticketEvidenciaUrl ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return url.isEmpty && estadoDe(gasto) != .rechazado
    }

    /// Solo un pendiente se aprueba o se rechaza (`approveOrReject` lo exige).
    static func puedeAutorizar(_ gasto: Gasto) -> Bool { estadoDe(gasto) == .pendiente }

    /// Solo un aprobado se marca pagado (`markPagado` lo exige).
    static func puedePagar(_ gasto: Gasto) -> Bool { estadoDe(gasto) == .aprobado }

    /// Con qué salió el dinero: la clave que guarda el servidor y cómo se dice.
    enum FormaDePago: String, CaseIterable {
        case transferencia = "TRANSFERENCIA"
        case efectivo = "EFECTIVO"
        case tarjeta = "TARJETA"
        case cheque = "CHEQUE"

        var etiqueta: String {
            switch self {
            case .transferencia: return "Transferencia"
            case .efectivo: return "Efectivo"
            case .tarjeta: return "Tarjeta"
            case .cheque: return "Cheque"
            }
        }
    }

    static let referenciaMax = 60

    /// «28 dic · Transferencia»: cuándo y con qué se pagó. `nil` si no está pagado o es de antes de guardarlo.
    static func pagoTexto(_ gasto: Gasto) -> String? {
        guard estadoDe(gasto) == .pagado else { return nil }
        let clave = (gasto.formaPago ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let forma = FormaDePago(rawValue: clave)?.etiqueta
        let partes: [String] = [fechaLarga(gasto.fechaPago), forma].compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// Para quien solo lo mira: qué falta y quién lo hace. Lo pagado o rechazado no espera a nadie.
    static func quienSigue(_ gasto: Gasto) -> String? {
        // Finanzas no aprueba gastos (Adam, 28-12-2026): se le dice que no espera nada de su parte. Sin comprobante sí falta algo.
        let nada = sinComprobante(gasto) ? "" : " Tú no tienes que hacer nada."
        if puedeAutorizar(gasto) { return "Lo aprueba Dirección." + nada }
        if puedePagar(gasto) { return "Ya está aprobado: falta que Dirección lo pague." + nada }
        return nil
    }

    /// Contabilidad borra lo que no se ha pagado (`expenses.service.ts` → `remove`); lo pagado tiene póliza y se cancela allá.
    static func puedeBorrar(_ gasto: Gasto, puedeDecidir: Bool) -> Bool {
        puedeDecidir && gasto.idServidor != nil && estadoDe(gasto) != .pagado
    }

    /// Tope de lo que aprueba a mano quien no es dirección, en centavos: $5,000. Espejo de
    /// `TOPE_GASTO_SIN_DIRECCION` de `apps/api/src/expenses/autorizacion-gasto.ts` (el mismo tope del flujo
    /// «Aprobación de gasto operativo»).
    static let topeSinDireccionCentavos = 500_000

    /// Por qué ESTA persona no puede aprobar ESTE gasto a mano, o `nil` si puede. Espejo de `motivoParaNoAutorizar`
    /// de la API (FIN-08): nadie aprueba un gasto suyo (lo pidió o lo registró, dirección incluida) y lo de más de
    /// $5,000 lo aprueba dirección. Rechazar no se limita: frenar un gasto nunca saca dinero. Es una pista para no
    /// ofrecer un «Aprobar» que el servidor va a negar; su 403 sigue mandando y se enseña tal cual.
    static func motivoParaNoAprobar(_ gasto: Gasto, miUsuarioId: Int?, esDireccion: Bool) -> String? {
        // La API dice por gasto si lo puedes autorizar (494e2a8d2); la regla local queda para la API vieja.
        if gasto.puedeAutorizar == true { return nil }
        if gasto.puedeAutorizar == false {
            let motivo = (gasto.motivoNoAutorizar ?? "").trimmingCharacters(in: .whitespaces)
            return motivo.isEmpty ? "Este gasto no te toca aprobarlo." : motivo
        }
        if let yo = miUsuarioId,
           yo == gasto.usuarioId || yo == gasto.usuario?.id || yo == gasto.createdBy?.id {
            return "Nadie aprueba un gasto suyo: pídele a otra persona que lo apruebe."
        }
        if let monto = centavos(gasto.montoSolicitado), monto > topeSinDireccionCentavos, !esDireccion {
            return "Los gastos de más de $5,000 los aprueba dirección."
        }
        return nil
    }

    // MARK: Filtros

    /// Los filtros, por lo que hay que hacer con cada grupo. `rawValue` es la
    /// clave de la celda de la tira, para que tocar la cifra filtre sin traducir.
    enum Filtro: String, CaseIterable, Identifiable {
        case todos = "todos"
        case porAutorizar = "por_autorizar"
        case porPagar = "por_pagar"
        case sinComprobante = "sin_comprobante"
        case pagados = "pagados"
        case rechazados = "rechazados"

        var id: String { rawValue }
        var clave: String { rawValue }

        var etiqueta: String {
            switch self {
            case .todos: return "Todos"
            case .porAutorizar: return "Por aprobar"
            case .porPagar: return "Por pagar"
            case .sinComprobante: return "Sin comprobante"
            case .pagados: return "Pagados"
            case .rechazados: return "Rechazados"
            }
        }

        static func porClave(_ clave: String?) -> Filtro? {
            guard let clave else { return nil }
            let buscada = clave.trimmingCharacters(in: .whitespaces).lowercased(with: GastosRules.espanol)
            return Filtro.allCases.first { $0.clave == buscada }
        }
    }

    static func cumple(_ gasto: Gasto, _ filtro: Filtro) -> Bool {
        switch filtro {
        case .todos: return true
        case .porAutorizar: return estadoDe(gasto) == .pendiente
        case .porPagar: return estadoDe(gasto) == .aprobado
        case .sinComprobante: return sinComprobante(gasto)
        case .pagados: return estadoDe(gasto) == .pagado
        case .rechazados: return estadoDe(gasto) == .rechazado
        }
    }

    /// Lo que mira la búsqueda: concepto, quién y folio (como la web) más la categoría.
    private static func camposBuscables(_ gasto: Gasto) -> [String] {
        [
            gasto.concepto,
            gasto.razonGasto,
            gasto.categoria,
            gasto.usuario?.nombre,
            gasto.createdBy?.nombre,
            gasto.contabilidadRef,
            gasto.actividad?.anNumber,
        ].compactMap { $0 }
    }

    /// Los administrativos cuelgan de una actividad del sistema (`SYS-ADMIN-GASTOS`): no se enseña ni se abre.
    static func esInterna(_ folio: String?) -> Bool { (folio ?? "").hasPrefix("SYS-") }

    static func coincide(_ gasto: Gasto, _ consulta: String) -> Bool {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(with: espanol)
        if q.isEmpty { return true }
        return camposBuscables(gasto).contains { $0.lowercased(with: espanol).contains(q) }
    }

    /// El orden del servidor: el más reciente primero, por `fechaSolicitud`
    /// (la clave de `findAllAdministrative`), y sin fecha, por id descendente.
    /// Las fechas ISO se comparan como texto, que para ese formato ordena igual.
    static func ordenar(_ gastos: [Gasto]) -> [Gasto] {
        gastos.sorted { a, b in
            let fa = a.fechaSolicitud ?? a.fechaGasto ?? ""
            let fb = b.fechaSolicitud ?? b.fechaGasto ?? ""
            if fa != fb { return fa > fb }
            return (a.idServidor ?? 0) > (b.idServidor ?? 0)
        }
    }

    /// Filtro + búsqueda, ya ordenado: lo que se pinta.
    static func aplicar(_ gastos: [Gasto], filtro: Filtro, consulta: String) -> [Gasto] {
        ordenar(gastos.filter { cumple($0, filtro) && coincide($0, consulta) })
    }

    /// Cuántos hay en cada filtro, para el número de la pastilla.
    static func conteos(_ gastos: [Gasto]) -> [Filtro: Int] {
        var resultado: [Filtro: Int] = [:]
        for filtro in Filtro.allCases {
            resultado[filtro] = gastos.filter { cumple($0, filtro) }.count
        }
        return resultado
    }

    // MARK: Dinero

    /// Importe del API → centavos, con el `HALF_UP` del servidor
    /// (`Math.round(n * 100)`). `nil` si no es un número: nunca cero fingido.
    static func centavos(_ valor: String?) -> Int? {
        DineroApi.centavos(valor)
    }

    /// `"$1,234.56"`, o `"—"` si no hay cifra legible.
    static func pesos(_ valor: String?) -> String {
        centavos(valor).map { Dinero.pesos($0) } ?? "—"
    }

    static func montoTexto(_ gasto: Gasto) -> String { pesos(gasto.montoSolicitado) }

    // MARK: Resumen de la lista

    /// Lo que suma lo que se ve, dicho con MXN (los resúmenes de dinero dicen la moneda; las filas, solo con
    /// centavos). Los rechazados no suman (ya no van a ninguna póliza) y un importe ilegible tampoco.
    static func sumaCentavos(_ gastos: [Gasto]) -> Int {
        gastos.filter { estadoDe($0) != .rechazado }.reduce(0) { $0 + (centavos($1.montoSolicitado) ?? 0) }
    }

    /// Título de la lista: el nombre del filtro, SIN número (el recuento ya vive en el chip; repetirlo aquí y
    /// en una tira de cifras era el triple conteo que marcó el revisor).
    static func tituloLista(_ filtro: Filtro) -> String {
        filtro == .todos ? "Todos los gastos" : filtro.etiqueta
    }

    // MARK: Fechas

    /// Un día del calendario, sin hora ni huso.
    struct Dia: Hashable, Comparable {
        let anio: Int
        let mes: Int
        let dia: Int

        static func < (a: Dia, b: Dia) -> Bool {
            (a.anio, a.mes, a.dia) < (b.anio, b.mes, b.dia)
        }

        /// `YYYY-MM-DD`: lo que espera el servidor.
        var valorApi: String { String(format: "%04d-%02d-%02d", anio, mes, dia) }
    }

    /// Fecha del API como **el día, no el instante**: se cortan los diez primeros
    /// caracteres. `fechaGasto` se guarda a mediodía, y convertir
    /// `2026-09-18T00:00:00.000Z` a hora de México lo retrasaría al 17.
    static func fecha(_ iso: String?) -> Dia? {
        guard let texto = iso?.trimmingCharacters(in: .whitespacesAndNewlines), texto.count >= 10 else { return nil }
        let corte = Array(texto.prefix(10))
        guard corte[4] == "-", corte[7] == "-",
              let anio = Int(String(corte[0..<4])),
              let mes = Int(String(corte[5..<7])),
              let dia = Int(String(corte[8..<10])),
              (1...12).contains(mes), (1...31).contains(dia) else { return nil }
        return Dia(anio: anio, mes: mes, dia: dia)
    }

    /// El día del gasto: el que se capturó, y si falta, el de la solicitud.
    static func fechaDelGasto(_ gasto: Gasto) -> Dia? {
        fecha(gasto.fechaGasto) ?? fecha(gasto.fechaSolicitud)
    }

    /// «18 sep» y, solo si no es el año en curso, «18 sep 2025» (`NxFormat.day`). `nil` si no se puede leer.
    static func fechaCorta(_ iso: String?, ahora: Date? = nil) -> String? {
        fecha(iso).map { corta($0, ahora: ahora) }
    }

    /// La fecha de la ficha. Misma regla que la fila: el año solo aparece cuando no es el actual.
    static func fechaLarga(_ iso: String?, ahora: Date? = nil) -> String? {
        fecha(iso).map { corta($0, ahora: ahora) }
    }

    /// La fecha de la fila, ya corta. `"—"` cuando no hay ninguna legible.
    static func fechaTexto(_ gasto: Gasto, ahora: Date? = nil) -> String {
        fechaDelGasto(gasto).map { corta($0, ahora: ahora) } ?? "—"
    }

    /// Un día de calendario → «2 dic» con el formato único de la app. Se arma a mediodía en la hora
    /// de México para que ninguna zona corra el día.
    static func corta(_ dia: Dia, ahora: Date? = nil) -> String {
        let ahora = ahora ?? NxClock.now
        var partes = DateComponents()
        partes.year = dia.anio
        partes.month = dia.mes
        partes.day = dia.dia
        partes.hour = 12
        guard let fecha = calendarioMx.date(from: partes) else {
            return "\(dia.dia) \(mesesCortos[max(0, min(11, dia.mes - 1))])"
        }
        return NxFormat.day(fecha, now: ahora)
    }

    /// Las abreviaturas de `NxFormat` (es-MX): «sep», sin punto. Solo para quien no tiene una `Date`.
    static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// Un día del alta: la etiqueta que se toca y el `YYYY-MM-DD` que se manda.
    struct OpcionFecha: Hashable, Identifiable {
        let dia: Dia
        let etiqueta: String
        var valorApi: String { dia.valorApi }
        var id: String { valorApi }
    }

    /// Cuántos días atrás ofrece el alta, hoy incluido.
    static let diasDeAlta = 4

    /// Los días que ofrece el alta, del más reciente al más viejo: «Hoy», «Ayer»
    /// y dos fechas. «Hoy» es el de la Ciudad de México, la zona de la operación.
    static func opcionesDeFecha(hoy: Date? = nil) -> [OpcionFecha] {
        let hoy = hoy ?? NxClock.now
        return (0..<diasDeAlta).compactMap { atras -> OpcionFecha? in
            guard let fecha = calendarioMx.date(byAdding: .day, value: -atras, to: hoy) else { return nil }
            let c = calendarioMx.dateComponents([.year, .month, .day], from: fecha)
            guard let anio = c.year, let mes = c.month, let dia = c.day else { return nil }
            let d = Dia(anio: anio, mes: mes, dia: dia)
            let etiqueta: String
            switch atras {
            case 0: etiqueta = "Hoy"
            case 1: etiqueta = "Ayer"
            default: etiqueta = corta(d, ahora: hoy)
            }
            return OpcionFecha(dia: d, etiqueta: etiqueta)
        }
    }

    static let calendarioMx: Calendar = {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        calendario.locale = Locale(identifier: "es_MX")
        return calendario
    }()

    // MARK: Textos de la fila

    /// Qué se compró: `concepto` y, si falta, el texto libre heredado (`razonGasto`).
    static func conceptoTexto(_ gasto: Gasto) -> String {
        noVacio(gasto.concepto) ?? noVacio(gasto.razonGasto) ?? "Gasto sin concepto"
    }

    /// De quién es el gasto; si no se sabe, quién lo capturó.
    static func solicitanteTexto(_ gasto: Gasto) -> String? {
        noVacio(gasto.usuario?.nombre) ?? noVacio(gasto.createdBy?.nombre)
    }

    static func categoriaTexto(_ gasto: Gasto) -> String {
        noVacio(gasto.categoria) ?? "Sin categoría"
    }

    /// «Papelería» de categoría bajo un gasto que ya se llama «Papelería» no dice nada nuevo.
    static func categoriaSiAporta(_ gasto: Gasto) -> String? {
        let categoria = categoriaTexto(gasto)
        let concepto = conceptoTexto(gasto).trimmingCharacters(in: .whitespacesAndNewlines)
        return categoria.caseInsensitiveCompare(concepto) == .orderedSame ? nil : categoria
    }

    /// Categoría, quién y si se repite cada mes, en una línea de 11,5.
    static func contextoTexto(_ gasto: Gasto) -> String {
        [
            categoriaSiAporta(gasto),
            solicitanteTexto(gasto),
            gasto.esRecurrente == true ? "Recurrente" : nil,
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    /// «GAS-…» es la referencia con que se aprobó; al pagarse, la API pone en su lugar el folio de la póliza.
    static func etiquetaDeFolio(_ gasto: Gasto) -> String {
        noVacio(gasto.contabilidadRef)?.hasPrefix("GAS-") == true ? "Referencia" : "Póliza"
    }

    /// Folio de la póliza. `nil` mientras el API no lo haya escrito.
    static func referenciaTexto(_ gasto: Gasto) -> String? {
        noVacio(gasto.contabilidadRef).map { "Ref. \($0)" }
    }

    // MARK: Alta

    /// Las categorías que acepta el servidor (`EXPENSE_CATEGORIES`), en orden:
    /// `normalizeCategory` convierte en «Otro» lo que no reconozca, sin avisar.
    static let categorias = [
        "Renta", "Servicios", "Suscripciones", "Material", "Papelería", "Publicidad",
        "Equipo", "Nómina", "Impuestos", "Otro",
    ]

    /// Qué le falta al alta para poder mandarse, en el orden del formulario.
    /// `nil` = completo. Son las condiciones de `createAdministrative`.
    static func faltaParaRegistrar(concepto: String, importe: String, tieneTicket: Bool) -> String? {
        let montoCentavos = Dinero.parsearCentavos(importe)
        if importe.trimmingCharacters(in: .whitespaces).isEmpty { return "Captura cuánto se gastó" }
        guard let montoCentavos else { return "Ese importe no se entiende" }
        if montoCentavos <= 0 { return "El importe tiene que ser mayor que cero" }
        if concepto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Di en qué se gastó" }
        if !tieneTicket { return "Falta la foto del comprobante" }
        return nil
    }

    // MARK: Reporte por fechas

    enum RangoReporte: String, CaseIterable {
        case esteMes = "Este mes"
        case mesPasado = "Mes pasado"
        case esteAnio = "Este año"
    }

    /// De qué día a qué día («AAAA-MM-DD») cubre cada opción; lo que corre termina hoy. `hoy` ya viene contado en México.
    static func rango(_ opcion: RangoReporte, hoy: String) -> (desde: String, hasta: String) {
        let p = hoy.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return (hoy, hoy) }
        func iso(_ a: Int, _ m: Int, _ d: Int) -> String { String(format: "%04d-%02d-%02d", a, m, d) }
        switch opcion {
        case .esteMes: return (iso(p[0], p[1], 1), hoy)
        case .esteAnio: return (iso(p[0], 1, 1), hoy)
        case .mesPasado:
            let a = p[1] == 1 ? p[0] - 1 : p[0]
            let m = p[1] == 1 ? 12 : p[1] - 1
            let bisiesto = (a % 4 == 0 && a % 100 != 0) || a % 400 == 0
            let dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
            return (iso(a, m, 1), iso(a, m, dias[m - 1]))
        }
    }

    static func faltaParaReporte(desde: String, hasta: String) -> String? {
        if desde.isEmpty || hasta.isEmpty { return "Elige desde y hasta qué día." }
        return desde > hasta ? "La primera fecha va antes que la segunda." : nil
    }

    // MARK: Por rol

    /// Con qué filtro abre: dirección va directo a lo que falta aprobar, si hay algo.
    /// Sin pendientes abre en «Todos»: un filtro vacío parecería que no hay gastos.
    static func filtroInicial(_ gastos: [Gasto], esDireccion: Bool) -> Filtro {
        guard esDireccion, gastos.contains(where: { estadoDe($0) == .pendiente }) else { return .todos }
        return .porAutorizar
    }

    /// El vacío de una empresa sin gastos, dicho a dirección: ella no los captura.
    static let vacioDireccion = "Cuando el equipo registre el primero, aquí lo apruebas."

    /// Lo mismo, dicho a quien sí captura.
    static let vacioCaptura = "Registra el primero con la foto de su ticket."

    /// El icono propio del módulo en sus estados vacíos (no la bandeja de siempre).
    static let iconoVacio = "creditcard"

    /// Qué pasa al tocar un gasto.
    static func pistaLista(puedeDecidir: Bool) -> String {
        puedeDecidir ? "toca uno para ver su comprobante y aprobarlo." : "toca uno para ver su comprobante."
    }

    // MARK: Utilidades

    static let espanol = Locale(identifier: "es_MX")

    private static func plural(_ n: Int, _ singular: String, _ plural: String) -> String {
        "\(n) \(n == 1 ? singular : plural)"
    }

    private static func noVacio(_ texto: String?) -> String? {
        guard let limpio = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !limpio.isEmpty else { return nil }
        return limpio
    }
}

/// Importes del API (texto o número de un `Decimal` de Prisma) → centavos, con
/// el mismo redondeo `HALF_UP` que `BigDecimal` en Android y `Math.round(n * 100)`
/// en el servidor. Compartido por Gastos y Aprobaciones.
enum DineroApi {
    private static let patron = "^[+-]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][+-]?[0-9]+)?$"

    static func centavos(_ valor: String?) -> Int? {
        guard let texto = valor?.trimmingCharacters(in: .whitespacesAndNewlines),
              !texto.isEmpty, texto != "null",
              texto.range(of: patron, options: .regularExpression) != nil,
              let decimal = Decimal(string: texto, locale: Locale(identifier: "en_US_POSIX")) else {
            return nil
        }
        var porCien: Decimal = decimal * Decimal(100)
        var redondeado = Decimal()
        // `.plain` redondea la mitad alejándose del cero: el `HALF_UP` de Java.
        NSDecimalRound(&redondeado, &porCien, 0, .plain)
        let numero = NSDecimalNumber(decimal: redondeado)
        guard numero.doubleValue.magnitude < 9.0e15 else { return nil }
        return numero.intValue
    }
}
