import Foundation

/// Reglas de presentación del Inicio de DIRECCIÓN v2 (04-12-2026): qué esperas se enseñan, cuáles se aprueban
/// deslizando, la frase del día, las cifras con comparación y el equipo por excepción.
///
/// Espejo 1:1 de `InicioV2Rules.kt` de Android (`InicioV2RulesTest`). La regla de negocio vive en la API; aquí
/// solo se decide qué se ve y qué gesto se permite. Sin SwiftUI: se prueba sin pantalla (`InicioDirectorV2Tests`).
enum InicioV2Rules {

    // MARK: Constantes

    /// Deslizar para aprobar solo bajo $5,000 (en centavos). Lo de dinero grande siempre pasa por la hoja.
    static let umbralDeslizarCentavos = 500_000

    /// El tiempo que se tiene para deshacer lo aprobado deslizando, en milisegundos.
    static let plazoDeshacerMs = 5_000

    /// Lo mismo, en segundos.
    static var plazoDeshacer: TimeInterval { TimeInterval(plazoDeshacerMs) / 1000 }

    // MARK: Esperan tu aprobación

    enum Origen: Equatable {
        case workflow
        case evidencias
        case pagos
    }

    struct Espera: Identifiable, Equatable {
        let clave: String
        let origen: Origen
        let titulo: String
        let detalle: String
        let importeCentavos: Int?
        /// Id de la aprobación del workflow (solo `.workflow`).
        var aprobacionId: Int? = nil
        var atrasada: Bool = false
        /// «Gasto», «Viático», «Orden de compra»…: decide el glifo y la tinta de la fila (solo workflow).
        var tipo: String? = nil
        /// Quién lo pide («Joel Hernández»): va solo en la segunda línea para que no se corte.
        var solicita: String? = nil
        /// Id de quien lo pide, para no ofrecerle «Aprobar» a quien pidió su propio gasto.
        var solicitaId: Int? = nil
        /// Cuánto lleva esperando, corto («hace 5 días»): va a la derecha, bajo el importe.
        var espera: String? = nil
        /// El importe listo para leer, en el formato único de dinero y, si no es MXN, con su moneda
        /// («$1,284.50», «$2,340.00 USD»). nil = sin importe.
        var importeTexto: String? = nil
        var pendiente: AprobacionesRules.Pendiente? = nil
        /// A quién cubres con esta aprobación: «Cubres a Luis · hasta el 14 dic». nil si te toca por ti mismo.
        var cubresA: String? = nil
        /// Quién delegó («Luis»), para «Aprobada en nombre de Luis». nil sin delegación.
        var delegadoNombre: String? = nil

        var id: String { clave }

        /// Aprobar deslizando: solo workflow, con importe CONOCIDO (en pesos) y bajo el umbral. Sin importe,
        /// siempre la hoja. Una aprobación que cubres (delegación) se desliza con las MISMAS condiciones: la regla
        /// del servidor («no apruebas lo que tú pediste», «la delegación sigue vigente») manda con su 403.
        var sePuedeDeslizar: Bool {
            guard origen == .workflow, aprobacionId != nil, let importe = importeCentavos else { return false }
            return importe < InicioV2Rules.umbralDeslizarCentavos
        }
    }

    /// Todo lo que espera tu aprobación: primero lo del flujo (lo más viejo arriba), luego evidencias y pagos.
    static func esperas(
        aprobaciones: [AprobacionPendiente]?,
        revisiones: [RevisionPendiente]?,
        pagos: [PagoEmpleado]?,
        ahora: Date = NxClock.now
    ) -> [Espera] {
        let reloj = NxClock.resolve(ahora)
        var salida: [Espera] = []

        let dtos = aprobaciones ?? []
        let porId = Dictionary(dtos.map { ($0.id, $0) }, uniquingKeysWith: { primero, _ in primero })
        for p in AprobacionesRules.ordenadas(dtos, ahora: reloj) {
            let solicita = p.solicita == "Sin solicitante" ? nil : p.solicita
            let solicitaId = porId[p.aprobacionId]?.instance?.startedBy?.id
            salida.append(Espera(
                clave: p.id,
                origen: .workflow,
                titulo: p.concepto ?? p.tituloCompleto,
                detalle: "\(p.solicita) · \(p.esperaTexto)",
                importeCentavos: p.importeCentavos,
                aprobacionId: p.aprobacionId,
                atrasada: p.atrasada,
                tipo: p.tipo,
                solicita: solicita,
                solicitaId: solicitaId,
                espera: esperaCorta(p.horasEsperando),
                importeTexto: p.traeImporte ? p.importe : nil,
                pendiente: p,
                cubresA: p.cubresA,
                delegadoNombre: p.delegadoNombre
            ))
        }

        // Evidencias: solo las que le tocan a quien mira (las demás las revisa su jefe directo).
        let tocan = (revisiones ?? []).filter { $0.paraTi != false }
        if !tocan.isEmpty {
            let vieja = EnEsperaRevision.ordenar(tocan).first
            let minutos = EnEsperaRevision.minutosEsperando(vieja?.enviadaAt, ahora: reloj)
            let detalle = minutos.map { "La más vieja, de \(EnEsperaRevision.textoEspera($0))" } ?? "Lo que tu equipo envió"
            salida.append(Espera(
                clave: "evidencias",
                origen: .evidencias,
                titulo: "Evidencias por aprobar · \(tocan.count)",
                detalle: detalle,
                importeCentavos: nil
            ))
        }

        let borradores = (pagos ?? []).filter { PagosRules.estadoDe($0) == .borrador }
        if !borradores.isEmpty {
            let total = borradores.reduce(0) { suma, pago in suma + (PagosRules.centavosDe(pago) ?? 0) }
            salida.append(Espera(
                clave: "pagos",
                origen: .pagos,
                titulo: "Pagos por aprobar · \(borradores.count)",
                detalle: "En borrador",
                importeCentavos: total > 0 ? total : nil,
                importeTexto: total > 0 ? Dinero.pesos(total) : nil
            ))
        }
        return salida
    }

    /// Lo que lleva esperando, en dos o tres palabras para la columna derecha: «ahora», «hace 5 h», «hace 3 días».
    static func esperaCorta(_ horas: Int?) -> String? {
        guard let horas else { return nil }
        if horas < 1 { return "ahora" }
        if horas < 24 { return "hace \(horas) h" }
        if horas < 48 { return "hace 1 día" }
        return "hace \(horas / 24) días"
    }

    /// Qué glifo y qué familia de tinta lleva una espera según lo que se aprueba.
    enum Clase: Equatable {
        case gasto
        case viatico
        case compra
        case cotizacion
        case general
    }

    static func claseDe(_ tipo: String?) -> Clase {
        let limpio = (tipo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch limpio {
        case "gasto": return .gasto
        case "viático", "viatico": return .viatico
        case "orden de compra", "requisición", "requisicion": return .compra
        case "cotización", "cotizacion", "descuento": return .cotizacion
        default: return .general
        }
    }

    /// «6 aprobaciones esperan · $305,732.50», «1 aprobación espera» o «Nada espera tu aprobación».
    static func resumenDelDia(_ esperas: [Espera]) -> String {
        let n = esperas.count
        if n == 0 { return "Nada espera tu aprobación" }
        let verbo = n == 1 ? "aprobación espera" : "aprobaciones esperan"
        let importes = esperas.compactMap { $0.importeCentavos }
        // Solo se suma si TODAS traen importe: una suma parcial sería una cifra falsa.
        let total = importes.count == n ? " · \(Dinero.pesos(importes.reduce(0, +)))" : ""
        return "\(n) \(verbo)\(total)"
    }

    // MARK: Cuenta regresiva del «Deshacer»

    /// Segundos que quedan para deshacer lo aprobado deslizando (nunca negativos).
    static func segundosRestantes(inicio: Date, ahora: Date) -> TimeInterval {
        max(0, plazoDeshacer - ahora.timeIntervalSince(inicio))
    }

    /// El número que se ve en el botón «Deshacer»: 5, 4, 3, 2, 1 (nunca 0: mientras haya plazo, 1).
    static func segundosVisibles(_ restante: TimeInterval) -> Int {
        max(1, Int(restante.rounded(.up)))
    }

    // MARK: Permiso para aprobar

    /// Por qué ESTA persona no puede aprobar ESTA espera, o nil si puede (espejo de `motivoParaNoAprobar` de Gastos,
    /// FIN-08): nadie aprueba un gasto suyo, y lo de más de $5,000 lo aprueba dirección. Rechazar nunca se limita.
    /// Es una pista para no ofrecer un «Aprobar» que el servidor va a negar; su 403 sigue mandando.
    static func motivoParaNoAprobar(_ espera: Espera, miUsuarioId: Int?, esDireccion: Bool = true) -> String? {
        guard espera.origen == .workflow else { return nil }
        return motivoParaNoAprobar(
            clase: claseDe(espera.tipo),
            importeCentavos: espera.importeCentavos,
            solicitaId: espera.solicitaId,
            miUsuarioId: miUsuarioId,
            esDireccion: esDireccion
        )
    }

    /// La misma regla sin depender de la forma de la fila: la usan la hoja del Inicio y el detalle de Aprobaciones.
    static func motivoParaNoAprobar(
        clase: Clase,
        importeCentavos: Int?,
        solicitaId: Int?,
        miUsuarioId: Int?,
        esDireccion: Bool = true
    ) -> String? {
        guard clase == .gasto else { return nil }
        if let yo = miUsuarioId, let quien = solicitaId, yo == quien {
            return "Nadie aprueba un gasto suyo: pídele a otra persona que lo apruebe."
        }
        if let monto = importeCentavos, monto > GastosRules.topeSinDireccionCentavos, !esDireccion {
            return "Los gastos de más de $5,000 los aprueba dirección."
        }
        return nil
    }

    /// Deslizar para aprobar solo si la regla del umbral lo permite Y la persona puede aprobarlo.
    static func puedeDeslizar(_ espera: Espera, miUsuarioId: Int?, esDireccion: Bool = true) -> Bool {
        espera.sePuedeDeslizar && motivoParaNoAprobar(espera, miUsuarioId: miUsuarioId, esDireccion: esDireccion) == nil
    }

    // MARK: Cifras con comparación

    struct Comparacion: Equatable {
        let texto: String
        /// true = sube, false = baja, nil = igual.
        let sube: Bool?

        /// Lo que lee VoiceOver: «Sube 4 vs semana pasada» en vez de «▲ 4 vs…».
        var leido: String {
            switch sube {
            case .some(true): return texto.replacingOccurrences(of: "▲", with: "Sube")
            case .some(false): return texto.replacingOccurrences(of: "▼", with: "Baja")
            case .none: return texto
            }
        }
    }

    /// «▲ 4 vs semana pasada» / «▼ 2 vs semana pasada» / «Igual que la semana pasada»; sin dato anterior (o en cero:
    /// nadie midió), no hay comparación.
    static func comparar(_ actual: Int?, _ anterior: Int?, contra: String = "semana pasada") -> Comparacion? {
        guard let actual, let anterior, anterior != 0 else { return nil }
        let d = actual - anterior
        if d > 0 { return Comparacion(texto: "▲ \(d) vs \(contra)", sube: true) }
        if d < 0 { return Comparacion(texto: "▼ \(abs(d)) vs \(contra)", sube: false) }
        return Comparacion(texto: "Igual que la \(contra)", sube: nil)
    }

    /// «▲ 12 % vs semana pasada»; sin anterior (o con anterior en cero) no hay comparación.
    static func compararPorcentaje(_ actual: Double?, _ anterior: Double?, contra: String = "semana pasada") -> Comparacion? {
        guard let actual, let anterior, actual.isFinite, anterior.isFinite, anterior != 0 else { return nil }
        let pct = redondear((actual - anterior) / anterior * 100)
        let simbolo = "\(NxFormat.espacioDuro)%"
        if pct > 0 { return Comparacion(texto: "▲ \(pct)\(simbolo) vs \(contra)", sube: true) }
        if pct < 0 { return Comparacion(texto: "▼ \(abs(pct))\(simbolo) vs \(contra)", sube: false) }
        return Comparacion(texto: "Igual que la \(contra)", sube: nil)
    }

    /// Diferencia de puntos porcentuales («▲ 3 pts vs semana pasada»), cada lado redondeado como lo ve la persona.
    static func compararPuntos(_ actual: Double?, _ anterior: Double?, contra: String = "semana pasada") -> Comparacion? {
        guard let actual, let anterior, actual.isFinite, anterior.isFinite else { return nil }
        let d = redondear(actual) - redondear(anterior)
        let pts = "\(NxFormat.espacioDuro)pts"
        if d > 0 { return Comparacion(texto: "▲ \(d)\(pts) vs \(contra)", sube: true) }
        if d < 0 { return Comparacion(texto: "▼ \(abs(d))\(pts) vs \(contra)", sube: false) }
        return Comparacion(texto: "Igual que la \(contra)", sube: nil)
    }

    /// Como `roundToInt` de Kotlin: la mitad sube (−12.5 → −12), no se aleja del cero.
    private static func redondear(_ valor: Double) -> Int {
        Int((min(max(valor, -1_000_000), 1_000_000) + 0.5).rounded(.down))
    }

    struct Cifra: Identifiable, Equatable {
        let clave: String
        let etiqueta: String
        let valor: String
        let pie: String
        let comparacion: Comparacion?

        var id: String { clave }
        /// Tono del valor, si se califica.
        var tono: Tono = .normal

        enum Tono: Equatable { case bien, normal, mal }
    }

    /// Con menos medidas no se saca porcentaje («1 de 1» no es un «100 %»): el mismo mínimo que pide el ranking.
    static let medidasParaPorcentaje = 3

    /// Verde solo si va bien: un 33 % en verde decía lo contrario.
    static func tonoATiempo(_ pct: Double) -> Cifra.Tono { pct >= 90 ? .bien : pct >= 70 ? .normal : .mal }

    /// Las cifras del equipo con su comparación contra la semana anterior: el índice (0–100) y las actividades a
    /// tiempo. Cada una sale solo si la API trae su dato; sin periodo anterior no hay flecha.
    static func cifrasDelEquipo(actual: KpisEquipoResumen?, anterior: KpisEquipoResumen?) -> [Cifra] {
        var salida: [Cifra] = []
        if let desempeno = InicioCeoRules.desempeno(actual), let indice = desempeno.indicePct,
           // Con casi nada medido no es la nota del equipo («85 de 100» junto a «aún nadie junta 3 medidas»): no se enseña.
           !desempeno.provisional {
            let previo = InicioCeoRules.desempeno(anterior)?.indicePct
            salida.append(Cifra(
                clave: "indice",
                etiqueta: "Índice del equipo",
                valor: "\(indice)",
                pie: "Últimos 7 días",
                comparacion: comparar(indice, previo)
            ))
        }
        if let entregas = actual?.equipo?.totales?.entregas,
           entregas.medidas > 0,
           let pct = KpisEquipoRules.pctATiempo(entregas),
           pct.isFinite {
            let previo = KpisEquipoRules.pctATiempo(anterior?.equipo?.totales?.entregas)
            let pocas = entregas.medidas < medidasParaPorcentaje
            salida.append(Cifra(
                clave: "a-tiempo",
                etiqueta: "Actividades a tiempo",
                valor: pocas ? "\(entregas.aTiempo) de \(entregas.medidas)" : NxFormat.percent(redondear(pct)),
                pie: pocas ? "Aún son pocas para sacar porcentaje" : "\(entregas.aTiempo) de \(entregas.medidas) a tiempo",
                comparacion: pocas ? nil : compararPuntos(pct, previo),
                tono: pocas ? .normal : tonoATiempo(pct)
            ))
        }
        return salida
    }

    // MARK: Equipo por excepción

    enum MotivoExcepcion: Equatable {
        case atrasada
        case sinActividad
        case sinEntrada

        var etiqueta: String {
            switch self {
            case .atrasada: return "Atrasada"
            case .sinActividad: return "Sin actividad"
            case .sinEntrada: return "Sin entrada"
            }
        }
    }

    struct Excepcion: Identifiable, Equatable {
        let persona: TeamBoardUser
        let motivo: MotivoExcepcion
        let detalle: String?

        var id: Int { persona.id }
    }

    struct EquipoExcepcion: Equatable {
        let excepciones: [Excepcion]
        let vanBien: [TeamBoardUser]
        let total: Int
    }

    /// Solo quien necesita algo (atrasada, sin actividad, sin entrada); el resto se cuenta aparte con caras. Quien
    /// ya salió de su jornada no pide nada ni cuenta entre los que van bien.
    /// En día de descanso (domingo en México) nadie checa: «Sin entrada» no es una excepción y esas personas no se
    /// listan ni cuentan entre los que van bien (Adam 21-12: el domingo salían 17 «Sin entrada»).
    static func equipoPorExcepcion(
        _ users: [TeamBoardUser],
        ahora: Date = NxClock.now,
        descanso: Bool? = nil
    ) -> EquipoExcepcion {
        let momento = NxClock.resolve(ahora)
        let esDescanso = descanso ?? esDiaDeDescanso(momento)
        let atencion = ActividadesEquipo.atencion(users, ahora: momento)
        var excepciones: [Excepcion] = []
        for x in atencion.atrasados {
            excepciones.append(Excepcion(persona: x.persona, motivo: .atrasada, detalle: x.detalle))
        }
        for x in atencion.sinNada {
            excepciones.append(Excepcion(
                persona: x.persona,
                motivo: .sinActividad,
                detalle: detalleSinNada(minutos: x.minutosSinNada, entrada: x.entrada)
            ))
        }
        if !esDescanso {
            for x in atencion.sinEntrada {
                excepciones.append(Excepcion(persona: x.persona, motivo: .sinEntrada, detalle: nil))
            }
        }
        var ids = Set(excepciones.map { $0.persona.id })
        if esDescanso { ids.formUnion(atencion.sinEntrada.map { $0.persona.id }) }
        let vanBien = users.filter { usuario in
            !ids.contains(usuario.id) && ActividadesEquipo.motivoSinActividad(usuario) != .yaSalio
        }
        return EquipoExcepcion(excepciones: excepciones, vanBien: vanBien, total: users.count)
    }

    /// Domingo en la Ciudad de México.
    static func esDiaDeDescanso(_ ahora: Date) -> Bool {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return calendario.component(.weekday, from: ahora) == 1
    }

    /// Las filas de una por persona: atrasadas y sin actividad. Quien no ha checado va junto en una fila de caras.
    static func filasIndividuales(_ equipo: EquipoExcepcion) -> [Excepcion] {
        equipo.excepciones.filter { $0.motivo != .sinEntrada }
    }

    static func sinEntrada(_ equipo: EquipoExcepcion) -> [TeamBoardUser] {
        equipo.excepciones.filter { $0.motivo == .sinEntrada }.map(\.persona)
    }

    /// «3 sin entrada» / «1 sin entrada».
    static func textoSinEntrada(_ cuantos: Int) -> String { "\(cuantos) sin entrada" }

    /// Lo que cuenta de alguien sin actividad: cuánto lleva así («1 h 20 min») o, sin ese dato, su entrada.
    static func detalleSinNada(minutos: Int?, entrada: String?) -> String? {
        if let minutos, minutos >= 1 { return NxFormat.duracion(minutos: minutos) }
        return entrada
    }

    /// La segunda línea de una excepción: el motivo una sola vez y lo que cuenta («Atrasada · 45 min»). La API a veces
    /// ya trae el motivo dentro del detalle: se quita para no leer «Atrasada · Atrasada · 45 min».
    static func detalleExcepcion(_ motivo: MotivoExcepcion, _ detalle: String?) -> String {
        let etiqueta = motivo.etiqueta
        let crudo = (detalle ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var limpio = crudo
        // Solo se quita la etiqueta si es una palabra completa: «Sin actividad» no se come «Sin actividades terminadas».
        let patron = "^" + NSRegularExpression.escapedPattern(for: etiqueta) + "(?![\\p{L}])"
        if let regex = try? NSRegularExpression(pattern: patron, options: [.caseInsensitive]) {
            let rango = NSRange(crudo.startIndex..<crudo.endIndex, in: crudo)
            limpio = regex.stringByReplacingMatches(in: crudo, options: [], range: rango, withTemplate: "")
        }
        let sinSeparadores = limpio.drop(while: { " ·-:—".contains($0) })
        let final = String(sinSeparadores).trimmingCharacters(in: .whitespacesAndNewlines)
        return final.isEmpty ? etiqueta : "\(etiqueta) · \(final)"
    }

    /// Solo habla de hoy: «Todo el equipo va bien» salía en domingo, con nadie en jornada y el índice en 49 (27-12).
    static func encabezadoEquipo(_ equipo: EquipoExcepcion) -> String {
        switch equipo.excepciones.count {
        case 0: return equipo.vanBien.isEmpty ? "Nadie en jornada ahora" : "Nadie atrasado ni sin actividad"
        case 1: return "1 necesita atención"
        default: return "\(equipo.excepciones.count) necesitan atención"
        }
    }

    /// «6 sin actividades atrasadas»: solo mira actividades. «Van bien» se contradecía con los retardos de Nómina.
    static func textoVanBien(_ cuantos: Int) -> String {
        "\(cuantos) sin actividades atrasadas"
    }

    /// Nombre y primer apellido; «Sin nombre» si no hay.
    static func nombreCorto(_ nombre: String?) -> String {
        let partes = (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).map { String($0) }
        return partes.isEmpty ? "Sin nombre" : partes.joined(separator: " ")
    }
}
