import Foundation

/// De qué día a qué día se paga (`AAAA-MM-DD`), los dos incluidos.
struct PeriodoNomina: Hashable {
    var desde: String
    var hasta: String

    var dias: Int { AusenciasReglas.dias(desde: desde, hasta: hasta).count }
}

/// Fechas, cuentas y textos de pagar un periodo — espejo de `PagoPeriodoRules.kt`. Los importes los calcula el API.
enum PagoPeriodoReglas {
    /// El aviso de la API «Tiene 1 h 2 min extra sin aprobar…»: ahí se ofrece ir a aprobarlas.
    static func faltanHorasPorAprobar(_ avisos: [String]?) -> Bool { (avisos ?? []).contains { $0.contains("extra sin aprobar") } }

    enum Tipo: String, CaseIterable, Hashable {
        case semana = "Semana"
        case quincena = "Quincena"
        case mes = "Mes"
        case fechas = "Fechas"
    }

    static let efectivo = "efectivo"
    static let formas: [(clave: String, texto: String)] = [
        ("transferencia", "Transferencia"), ("deposito", "Depósito"), (efectivo, "Efectivo"),
    ]

    /// El tope del API.
    static let maxDias = 92

    /// Quién paga: Christian, Getsemaní y quien tiene superadministración (Adam). Espejo de `puedePagarNomina` del API, que es
    /// quien decide.
    static func puedePagar(email: String?, isSuperAdmin: Bool) -> Bool {
        isSuperAdmin || CoreOrg.ceoEquivalentEmails.contains(CoreOrg.normalized(email))
    }

    // MARK: Fechas

    /// La semana (lunes a domingo), la quincena (1 al 15, 16 al fin) o el mes que contiene ese día.
    static func periodo(_ tipo: Tipo, dia: String) -> PeriodoNomina {
        let mes = AusenciasReglas.mes(de: dia)
        switch tipo {
        case .mes:
            return PeriodoNomina(desde: AusenciasReglas.primero(mes), hasta: AusenciasReglas.ultimo(mes))
        case .quincena:
            return dia <= mes + "-15"
                ? PeriodoNomina(desde: mes + "-01", hasta: mes + "-15")
                : PeriodoNomina(desde: mes + "-16", hasta: AusenciasReglas.ultimo(mes))
        case .semana, .fechas:
            let lunes = HorariosReglas.lunes(dia)
            return PeriodoNomina(desde: lunes, hasta: HorariosReglas.sumar(lunes, 6))
        }
    }

    /// El periodo de al lado, del mismo tamaño.
    static func mover(_ tipo: Tipo, _ p: PeriodoNomina, hacia: Int) -> PeriodoNomina {
        if tipo != .fechas {
            return periodo(tipo, dia: hacia < 0 ? HorariosReglas.sumar(p.desde, -1) : HorariosReglas.sumar(p.hasta, 1))
        }
        let n = p.dias * hacia
        return PeriodoNomina(desde: HorariosReglas.sumar(p.desde, n), hasta: HorariosReglas.sumar(p.hasta, n))
    }

    /// El primer toque empieza el rango y el segundo lo cierra, en cualquier orden.
    static func tocar(desde: String, hasta: String?, dia: String) -> (desde: String, hasta: String?) {
        if hasta != nil { return (dia, nil) }
        return dia < desde ? (dia, desde) : (desde, dia)
    }

    /// De un periodo pagado a medias, los días que faltan (los de después; si no hay, los de antes).
    static func loQueFalta(_ p: PeriodoNomina, _ pagado: YaPagado?) -> PeriodoNomina? {
        guard let desde = AusenciasReglas.dia(pagado?.desde), let hasta = AusenciasReglas.dia(pagado?.hasta) else { return nil }
        if hasta < p.hasta { return PeriodoNomina(desde: HorariosReglas.sumar(hasta, 1), hasta: p.hasta) }
        if desde > p.desde { return PeriodoNomina(desde: p.desde, hasta: HorariosReglas.sumar(desde, -1)) }
        return nil
    }

    static func titulo(_ p: PeriodoNomina) -> String { RecibosNominaRules.periodoCorto(inicio: p.desde, fin: p.hasta) }

    // MARK: Asistencia

    private static func veces(_ n: Int, _ uno: String, _ varios: String) -> String { "\(n) \(n == 1 ? uno : varios)" }

    /// «9 de 11» solo si cuadra: lo trabajado hoy o en descanso no está en los esperados, y «1 de 4» junto a 4 faltas no se entiende.
    private static func diasDe(_ a: AsistenciaNomina) -> String {
        let esperados = a.diasEsperados ?? 0
        let trabajados = a.diasTrabajados ?? 0
        return trabajados + (a.faltasInjustificadas ?? 0) <= esperados ? "\(trabajados) de \(esperados)" : "\(trabajados)"
    }

    /// «9 de 11 días · 2 faltas · 1 retardo»: solo lo que hay.
    static func asistenciaCorta(_ a: AsistenciaNomina?) -> String {
        guard let a else { return "Sin asistencia" }
        let esperados = a.diasEsperados ?? 0
        let trabajados = a.diasTrabajados ?? 0
        if esperados == 0 && trabajados == 0 { return "Sin días por checar" }
        let dias = diasDe(a)
        var partes = [dias.contains(" de ") ? "\(dias) \(esperados == 1 ? "día" : "días")" : veces(trabajados, "día trabajado", "días trabajados")]
        func si(_ n: Int?, _ texto: (Int) -> String) {
            if let n, n > 0 { partes.append(texto(n)) }
        }
        si(a.faltasInjustificadas) { veces($0, "falta", "faltas") }
        si(a.faltasJustificadas) { veces($0, "justificada", "justificadas") }
        si(a.vacaciones) { "\($0) de vacaciones" }
        si(a.festivosTrabajados) { veces($0, "festivo trabajado", "festivos trabajados") }
        si(a.retardos) { veces($0, "retardo", "retardos") }
        si(a.minutosExtraAprobados) { "\(HorariosReglas.horas($0)) extra".replacingOccurrences(of: " ", with: "\u{00A0}") }
        return partes.joined(separator: " · ")
    }

    /// «2: lun 28 dic, mar 29 dic»: con qué días preguntar o justificar. Con más de tres, los primeros y cuántos quedan.
    private static func conDias(_ n: Int?, _ dias: [DiaDeNomina], _ lugar: String) -> String {
        let fechas = dias.filter { $0.lugar == lugar }.compactMap { $0.fecha.map { String($0.prefix(10)) } }.sorted()
        guard let n, n > 0, !fechas.isEmpty else { return "\(n ?? 0)" }
        let resto = fechas.count - 3
        let texto = fechas.prefix(3).map { GuardiasReglas.diaCorto($0) }.joined(separator: ", ")
        return "\(n): \(texto)\(resto > 0 ? " y \(resto) más" : "")"
    }

    /// Los ocho datos de asistencia que también lleva el recibo. Con `dias`, las faltas dicen de cuándo son.
    static func asistenciaEnDatos(_ a: AsistenciaNomina, dias: [DiaDeNomina] = []) -> [(titulo: String, valor: String)] {
        func cuanto(_ n: Int?, _ min: Int?) -> String {
            guard let n, n > 0 else { return "Nunca" }
            return "\(veces(n, "vez", "veces")), \(HorariosReglas.horas(min))"
        }
        let extra = a.minutosExtraAprobados ?? 0
        return [
            ("Días trabajados", diasDe(a)),
            ("Faltas sin justificar", conDias(a.faltasInjustificadas, dias, "Falta")),
            ("Faltas justificadas", conDias(a.faltasJustificadas, dias, "Falta justificada")),
            ("Vacaciones y permisos", "\((a.vacaciones ?? 0) + (a.permisos ?? 0))"),
            ("Horas trabajadas", (a.minutosTrabajados ?? 0) + (a.minutosEsperados ?? 0) == 0 ? "Ninguna" : "\(HorariosReglas.horas(a.minutosTrabajados)) de \(HorariosReglas.horas(a.minutosEsperados))"),
            ("Horas extra pagadas", extra > 0 ? HorariosReglas.horas(extra) : "Ninguna"),
            ("Llegó tarde", cuanto(a.retardos, a.minutosTarde)),
            ("Salió antes sin permiso", cuanto(a.salidasAntes, a.minutosAntes)),
        ]
    }

    // MARK: Dinero

    /// El total con lo que se va eligiendo; el API lo vuelve a sumar y avisa si no cuadra.
    static func totalElegido(total: Double?, sugeridos: [DescuentoSugerido], descontar: Set<String>, ajuste: Int) -> Int {
        let menos = sugeridos
            .filter { descontar.contains($0.fecha ?? "") }
            .reduce(0) { $0 + HorariosReglas.centavos($1.monto) }
        return HorariosReglas.centavos(total) - menos + ajuste
    }

    /// «-1234.50»: sin comas, para el servidor.
    static func decimal(_ centavos: Int) -> String {
        (centavos < 0 ? "-" : "") + String(format: "%d.%02d", abs(centavos) / 100, abs(centavos) % 100)
    }

    /// nil = se puede pagar. `ajuste` es nil si no se quiso ajustar; 0 si falta el importe.
    static func faltaParaPagar(total: Int, forma: String, conComprobante: Bool, ajuste: Int?, motivo: String) -> String? {
        if ajuste == 0 { return "Escribe cuánto sumar o restar en el ajuste." }
        if ajuste != nil, motivo.trimmingCharacters(in: .whitespacesAndNewlines).count < 5 {
            return "Escribe el motivo del ajuste (al menos 5 letras)."
        }
        if total <= 0 { return "El total queda en cero: no hay nada que pagar." }
        if forma != efectivo && !conComprobante { return "Adjunta el comprobante de la transferencia o del depósito." }
        return nil
    }
}
