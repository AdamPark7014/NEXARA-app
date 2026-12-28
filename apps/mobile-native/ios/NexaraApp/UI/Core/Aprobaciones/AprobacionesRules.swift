import SwiftUI

/// Aprobaciones en el teléfono: qué dice cada pendiente antes de pedir una
/// decisión, en qué orden salen y qué cifras van arriba. Traducción de
/// `AprobacionesRules.kt` de Android (probado en `AprobacionesRulesTest.kt`).
///
/// **La regla que manda:** una aprobación se presenta con **qué es, de quién y
/// cuánto** antes de decidir. Y lo que no se sabe se dice con palabras: sin
/// importe sale «Sin importe», nunca «—» ni $0.00.
///
/// Diferencia deliberada con Android: el importe se lee además de `resumen.monto`,
/// el campo con el que `listMyPending` ya manda de cuánto es cada solicitud
/// (`apps/api/src/workflow/entity-summary.ts`, el mismo que usa la web). Android
/// solo mira `instance.amount` / `instance.total`, que el API nunca manda, y por
/// eso su celda dice siempre «—»: su propio comentario dice que «el día que el
/// backend lo mande, la cifra aparece sola», y ese día ya llegó.
enum AprobacionesRules {

    /// La zona en la que trabaja la gente; con ella se decide qué día fue un instante.
    static let zona: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? .current

    /// Lo que se escribe cuando el dato no se puede leer. Nunca un cero fingido.
    static let sinDato = "—"

    /// Lo que dice la tarjeta cuando la solicitud no trae importe (SISTEMA-APPS: nada de «Importe —»).
    static let sinImporte = "Sin importe"

    // MARK: Dinero

    static func centavos(_ valor: String?) -> Int? { DineroApi.centavos(valor) }

    /// `"$12,345.67"` (el formato único de dinero: coma de miles y dos decimales), o «—» si no hay cifra.
    static func pesos(_ valor: String?) -> String { centavos(valor).map { DineroInicioRules.monto($0) } ?? sinDato }

    /// Cuánto vale la solicitud en centavos de **pesos**: `amount`, `total` y, al
    /// final, el `resumen` del API cuando su moneda es MXN. `nil` si no hay cifra.
    static func centavosDe(_ dto: AprobacionPendiente) -> Int? {
        if let instancia = dto.instance,
           let propio = centavos(instancia.amount) ?? centavos(instancia.total) {
            return propio
        }
        guard let resumen = dto.resumen, esPeso(resumen.moneda) else { return nil }
        return centavos(resumen.monto)
    }

    /// El importe listo para leer, con centavos y en el formato único de dinero. Otra moneda se agrega a la cifra
    /// («$2,340.00 USD») y no entra en la suma en pesos del encabezado. Sin cifra: «Sin importe».
    static func importeTexto(_ dto: AprobacionPendiente) -> String {
        if let pesos = centavosDe(dto) { return DineroInicioRules.monto(pesos) }
        if let resumen = dto.resumen, !esPeso(resumen.moneda), let c = centavos(resumen.monto) {
            return DineroInicioRules.monto(c, moneda: resumen.moneda)
        }
        return sinImporte
    }

    private static func esPeso(_ moneda: String?) -> Bool {
        let m = (moneda ?? "").trimmingCharacters(in: .whitespaces).uppercased()
        return m.isEmpty || m == "MXN"
    }

    // MARK: Tipo de entidad

    /// Qué se está autorizando, en español (`entityApprovalHref` de la web más
    /// `buildEntityContext`). Lo desconocido se capitaliza, no se esconde.
    private static let etiquetaEntidad: [String: String] = [
        "PURCHASE_ORDER": "Orden de compra",
        "PURCHASE_REQUISITION": "Requisición",
        "REQUISITION": "Requisición",
        "EXPENSE": "Gasto",
        "VIATIC": "Viático",
        "VIATICS": "Viático",
        "QUOTE": "Cotización",
        "COTIZACION": "Cotización",
        "DISCOUNT": "Descuento",
        "HIRING": "Contratación",
        "VACATION": "Vacaciones",
        "CONTRACT": "Contrato",
        "MAINTENANCE_CONTRACT": "Contrato",
        "PROJECT": "Proyecto",
        "SALES_PROJECT": "Proyecto",
        "OPPORTUNITY": "Oportunidad",
    ]

    static func etiquetaTipo(_ tipo: String?) -> String {
        let crudo = (tipo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if crudo.isEmpty { return "Solicitud" }
        // El flujo de autorización por monto llega como `COTIZACION_MONTO` (`tipoBase` del API).
        var clave = crudo.uppercased(with: espanol)
        if clave.hasSuffix("_MONTO") { clave = String(clave.dropLast("_MONTO".count)) }
        if let conocida = etiquetaEntidad[clave] { return conocida }
        let minusculas = crudo.lowercased(with: espanol)
        return String(minusculas.prefix(1)).uppercased(with: espanol) + String(minusculas.dropFirst())
    }

    /// La persona si el paso nombra una; si no, el rol; si no, el nombre del paso. El nombre de una persona
    /// va tal cual; un rol o un paso va en minúscula salvo la primera letra («Dirección de operaciones»).
    static func etiquetaAprobador(_ paso: WfPaso?) -> String {
        guard let paso else { return "Aprobador" }
        return noVacio(paso.approverUser?.nombre)
            ?? noVacio(paso.approverRole?.nombre).map(nombreDePaso)
            ?? noVacio(paso.name).map(nombreDePaso)
            ?? "Aprobador"
    }

    /// El nombre de un rol, paso o flujo que escribió la empresa, leído con el glosario y en minúscula salvo la
    /// primera letra: «Autorización Dirección» → «Aprobación dirección».
    private static func nombreDePaso(_ texto: String) -> String {
        oracion(nombreLegible(texto))
    }

    /// Puestos, roles y pasos en minúscula salvo la primera letra (SISTEMA-APPS: «Ingeniero de campo», no
    /// «Ingeniero de Campo»). Las siglas en mayúsculas se respetan («Técnico de CCTV»).
    static func oracion(_ texto: String) -> String {
        let palabras = texto.split(separator: " ", omittingEmptySubsequences: true).map(String.init)
        var salida: [String] = []
        for (indice, palabra) in palabras.enumerated() {
            let esSigla = palabra.count >= 2 && palabra == palabra.uppercased() && palabra.contains { $0.isLetter }
            if esSigla {
                salida.append(palabra)
                continue
            }
            let minusculas = palabra.lowercased(with: espanol)
            if indice == 0 {
                salida.append(String(minusculas.prefix(1)).uppercased(with: espanol) + String(minusculas.dropFirst()))
            } else {
                salida.append(minusculas)
            }
        }
        return salida.joined(separator: " ")
    }

    // MARK: Glosario

    /// Lo que la empresa escribe en sus flujos y pasos y el glosario único cambia (SISTEMA-APPS, ronda 5:
    /// «Aprobación», no firma ni autorización). Llaves en minúscula.
    private static let glosario: [String: String] = [
        "autorización": "aprobación",
        "autorizaciones": "aprobaciones",
        "autorizar": "aprobar",
        "autorizado": "aprobado",
        "autorizada": "aprobada",
        "autorizados": "aprobados",
        "autorizadas": "aprobadas",
    ]

    /// El nombre de un flujo o de un paso que escribió la empresa, leído con el glosario: «Autorización Dirección»
    /// → «Aprobación Dirección», «autorizar gastos» → «aprobar gastos», «AUTORIZACIÓN» → «APROBACIÓN». Respeta las
    /// mayúsculas de cada palabra y deja todo lo demás igual. Función pura: úsala en CADA pantalla de aprobaciones
    /// que pinte el nombre de un flujo o de un paso.
    static func nombreLegible(_ texto: String) -> String {
        var salida = ""
        var palabra = ""
        for caracter in texto {
            if caracter.isLetter {
                palabra.append(caracter)
            } else {
                salida += cambiarPalabra(palabra)
                palabra = ""
                salida.append(caracter)
            }
        }
        salida += cambiarPalabra(palabra)
        return salida
    }

    private static func cambiarPalabra(_ palabra: String) -> String {
        guard !palabra.isEmpty, let cambio = glosario[palabra.lowercased()] else { return palabra }
        if palabra.count >= 2 && palabra == palabra.uppercased() { return cambio.uppercased() }
        if let primera = palabra.first, primera.isUppercase {
            return String(cambio.prefix(1)).uppercased() + String(cambio.dropFirst())
        }
        return cambio
    }

    // MARK: Delegación («Cubres a Luis · hasta el 14 dic»)

    private static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// Un día `AAAA-MM-DD` de México en corto: «14 dic», con el año solo si no es el actual («14 dic 2027»). `nil` si
    /// no es un día. Los meses van a mano para no depender del idioma del teléfono.
    static func diaCorto(_ iso: String?, ahora: Date? = nil) -> String? {
        guard let texto = noVacio(iso), texto.count >= 10 else { return nil }
        let partes = texto.prefix(10).split(separator: "-")
        guard partes.count == 3,
              let anio = Int(partes[0]),
              let mes = Int(partes[1]), (1...12).contains(mes),
              let diaDelMes = Int(partes[2]), (1...31).contains(diaDelMes) else { return nil }
        let hoy = ahora ?? NxClock.now
        let anioActual = NxFormat.calendar.component(.year, from: hoy)
        let corto = "\(diaDelMes) \(mesesCortos[mes - 1])"
        return anio == anioActual ? corto : "\(corto) \(anio)"
    }

    /// La línea de una aprobación que cubres: «Cubres a Luis · hasta el 14 dic». Sin fecha legible queda «Cubres a
    /// Luis»; sin nombre, «Cubres a otra persona». `nil` si la aprobación te toca por ti mismo (`delegadoDe` nulo).
    static func cubresTexto(_ delegado: WfDelegadoDe?, ahora: Date? = nil) -> String? {
        guard let delegado else { return nil }
        let quien = noVacio(delegado.nombre) ?? "otra persona"
        guard let hasta = diaCorto(delegado.hasta, ahora: ahora) else { return "Cubres a \(quien)" }
        return "Cubres a \(quien) · hasta el \(hasta)"
    }

    /// «Aprobó Sofía en nombre de Luis» (con la persona que delegó) o «Aprobó Sofía».
    static func aproboTexto(quien: String, enNombreDe: String?) -> String {
        guard let delegador = noVacio(enNombreDe) else { return "Aprobó \(quien)" }
        return "Aprobó \(quien) en nombre de \(delegador)"
    }

    // MARK: Fechas

    private static let isoConFraccion: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoSinFraccion: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    /// Un **instante** del API (`createdAt`). Admite `Z` y desfase explícito.
    static func instante(_ iso: String?) -> Date? {
        guard let texto = iso?.trimmingCharacters(in: .whitespacesAndNewlines),
              !texto.isEmpty, texto != "null" else { return nil }
        return isoConFraccion.date(from: texto) ?? isoSinFraccion.date(from: texto)
    }

    private static var calendario: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    /// Cuándo llegó: «Hoy, 18:30», «Ayer, 09:05», «29 nov, 19:21» (con año solo si no es el actual). Hora de
    /// 24 h y siempre en la zona de México: medianoche en Greenwich es el día anterior aquí.
    static func recibidaTexto(_ iso: String?, ahora: Date? = nil) -> String {
        let ahora = ahora ?? NxClock.now
        guard let momento = instante(iso) else { return sinDato }
        let cal = calendario
        let hoy = cal.startOfDay(for: ahora)
        let dia = cal.startOfDay(for: momento)
        if dia == hoy { return "Hoy, \(NxFormat.time(momento))" }
        if let ayer = cal.date(byAdding: .day, value: -1, to: hoy), dia == ayer {
            return "Ayer, \(NxFormat.time(momento))"
        }
        return NxFormat.dayTime(momento, now: ahora)
    }

    /// Horas completas que lleva parada la solicitud. `nil` si no trae fecha.
    static func horasEsperando(_ iso: String?, ahora: Date? = nil) -> Int? {
        guard let minutos = minutosEsperando(iso, ahora: ahora) else { return nil }
        return minutos / 60
    }

    /// Minutos que lleva parada la solicitud. `nil` si no trae fecha.
    static func minutosEsperando(_ iso: String?, ahora: Date? = nil) -> Int? {
        guard let momento = instante(iso) else { return nil }
        return max(Int((ahora ?? NxClock.now).timeIntervalSince(momento) / 60), 0)
    }

    /// Dos días: el `timeout` más corto de `workflow-seed.service.ts` es de 48 h.
    static let horasAtrasada = 48

    static func estaAtrasada(_ horas: Int?) -> Bool { (horas ?? -1) >= horasAtrasada }

    /// Lo que dice el ÚNICO chip de estado de la tarjeta (SISTEMA-APPS: una señal por tarjeta): si ya pasó
    /// el plazo, «Atrasada · 3 días» en rojo (la alarma); si no, cuánto lleva en gris («Hace 40 min»,
    /// «Hace 16 h», «Hace 1 día»).
    static func chipEspera(minutos: Int?, atrasada: Bool) -> (texto: String, tono: NxTone) {
        guard let minutos else { return ("Sin fecha", .neutral) }
        let horas = minutos / 60
        if atrasada { return ("Atrasada · \(horas / 24) días", .danger) }
        if minutos < 1 { return ("Recién llegó", .neutral) }
        if minutos < 60 { return ("Hace \(minutos) min", .neutral) }
        if horas < 24 { return ("Hace \(horas) h", .neutral) }
        return ("Hace \(horas / 24) día\(horas / 24 == 1 ? "" : "s")", .neutral)
    }

    /// «Llegó hace un momento» · «Lleva 5 h sin resolver» · «Lleva 3 días sin resolver». Es la frase
    /// completa (para VoiceOver); en la tarjeta va el chip corto (`chipEspera`).
    static func esperaTexto(_ horas: Int?) -> String {
        guard let horas else { return "Sin fecha de solicitud" }
        if horas < 1 { return "Llegó hace un momento" }
        if horas == 1 { return "Lleva 1 h sin resolver" }
        if horas < 24 { return "Lleva \(horas) h sin resolver" }
        if horas < 48 { return "Lleva 1 día sin resolver" }
        return "Lleva \(horas / 24) días sin resolver"
    }

    // MARK: Cadena de pasos

    enum EstadoPaso { case aprobado, rechazado, pendiente, enEspera }

    struct PasoCadena: Hashable {
        let numero: Int
        let nombre: String
        let aprobador: String
        let estado: EstadoPaso
        /// El paso que te toca a ti. Solo puede haber uno.
        let esElTuyo: Bool
        /// Quién lo decidió, cuando ya está decidido.
        let decidioNombre: String?
        /// En nombre de quién lo decidió, si lo decidió un delegado («Luis»).
        var enNombreDe: String? = nil

        /// «Aprobó Sofía en nombre de Luis»; `nil` si todavía no lo decidió nadie.
        var aproboTexto: String? {
            decidioNombre.map { AprobacionesRules.aproboTexto(quien: $0, enNombreDe: enNombreDe) }
        }
    }

    /// Quién ya aprobó, dónde estás tú y quién falta. Un paso sin aprobación
    /// creada todavía está «en espera»: el servidor las crea de una en una.
    static func cadena(_ dto: AprobacionPendiente) -> [PasoCadena] {
        guard let instancia = dto.instance else { return [] }
        let pasos = (instancia.workflow?.steps ?? []).sorted { ($0.stepNumber ?? 0) < ($1.stepNumber ?? 0) }
        if pasos.isEmpty { return [] }

        var porPaso: [Int: WfAprobacion] = [:]
        for aprobacion in instancia.approvals ?? [] {
            if let stepId = aprobacion.stepId { porPaso[stepId] = aprobacion }
        }
        return pasos.enumerated().map { indice, paso in
            let aprobacion = paso.id.flatMap { porPaso[$0] }
            let estado: EstadoPaso
            switch (aprobacion?.status ?? "").trimmingCharacters(in: .whitespaces).uppercased() {
            case "APPROVED": estado = .aprobado
            case "REJECTED": estado = .rechazado
            case "PENDING": estado = .pendiente
            default: estado = .enEspera
            }
            return PasoCadena(
                numero: paso.stepNumber ?? (indice + 1),
                nombre: noVacio(paso.name).map(nombreDePaso) ?? "Paso \(indice + 1)",
                aprobador: etiquetaAprobador(paso),
                estado: estado,
                esElTuyo: aprobacion != nil && aprobacion?.id == dto.id,
                decidioNombre: noVacio(aprobacion?.decidedBy?.nombre),
                enNombreDe: noVacio(aprobacion?.enNombreDe?.nombre)
            )
        }
    }

    // MARK: La fila que se pinta

    struct Pendiente: Identifiable, Hashable {
        let aprobacionId: Int
        let instanciaId: Int
        /// QUÉ: «Gasto», «Viático», «Orden de compra».
        let tipo: String
        /// Titular: «Gasto», «Orden de compra». El número va aparte, con su etiqueta (`folio`).
        let titulo: String
        /// «Folio 482»; `nil` si la solicitud no trae número.
        let folio: String?
        /// El flujo configurado, leído con el glosario: «Aprobación de gastos» (la empresa lo escribió «Autorización de gastos»).
        let flujo: String
        /// «Paso 2 de 3 · Aprobación dirección».
        let paso: String
        /// «2 de 3» (o «2» si no se sabe cuántos pasos hay); `nil` sin paso.
        let pasoNumeros: String?
        /// Cómo se llama el paso que te toca: «Dirección de operaciones».
        let pasoNombre: String
        /// Al aprobar tú se cierra el flujo: no queda nadie después.
        let cierraElFlujo: Bool
        /// DE QUIÉN.
        let solicita: String
        let solicitaRol: String
        /// CUÁNTO, ya formateado con centavos. «Sin importe» cuando no hay.
        let importe: String
        let importeCentavos: Int?
        let recibida: String
        let horasEsperando: Int?
        let atrasada: Bool
        let esperaTexto: String
        let cadena: [PasoCadena]
        /// De qué es en concreto (`resumen.titulo` del API): «OC-1187 · Distribuidora Eléctrica del Valle».
        var concepto: String? = nil
        /// Minutos que lleva parada, para el chip («Hace 40 min»).
        var minutosEsperando: Int? = nil
        /// A quién cubres con esta aprobación: «Cubres a Luis · hasta el 14 dic». `nil` si te toca por ti mismo.
        var cubresA: String? = nil
        /// Quién delegó («Luis»), para decir «Aprobada en nombre de Luis». `nil` sin delegación.
        var delegadoNombre: String? = nil
        /// Id de quien pidió la solicitud: sirve para no ofrecer «Aprobar» a quien pidió su propio gasto.
        var solicitaId: Int? = nil
        /// Foto de quien pidió (`startedBy.avatarUrl`), para la fila «Lo pide» de la hoja.
        var solicitaAvatarUrl: String? = nil
        /// Lo que se firma: `VIATIC`, `COTIZACION`… y su id, para abrirlo completo antes de decidir.
        var entidad: String? = nil
        var entidadId: Int? = nil

        /// El proyecto de ventas no se abre desde aquí: su id no es el del proyecto en operación.
        var ficha: NxFicha? {
            guard let entidadId else { return nil }
            switch (entidad ?? "").uppercased() {
            case "VIATIC", "VIATICS", "VIATICO": return .viatico(entidadId)
            case "COTIZACION", "COTIZACION_MONTO": return .cotizacion(entidadId)
            default: return nil
            }
        }

        /// Clave estable de lista: la aprobación es única por paso e instancia.
        var id: String { "aprobacion-\(aprobacionId)" }

        /// El chip único de la tarjeta (ver `AprobacionesRules.chipEspera`).
        var chipEspera: (texto: String, tono: NxTone) {
            AprobacionesRules.chipEspera(minutos: minutosEsperando ?? horasEsperando.map { $0 * 60 }, atrasada: atrasada)
        }

        /// La línea de abajo del título: de quién y el folio, secundarios y sin monoespaciada:
        /// «Andrea Salgado Núñez · Folio 1187».
        var solicitaYFolio: String {
            [solicita == "Sin solicitante" ? nil : solicita, folio].compactMap { $0 }.joined(separator: " · ")
        }

        /// ¿Trae un importe que se pueda decir? (`false` = «Sin importe»).
        var traeImporte: Bool { importe != AprobacionesRules.sinImporte }

        /// «Orden de compra · Folio 1187»: lo que se lee en el diálogo de rechazo y en VoiceOver.
        var tituloCompleto: String { folio.map { "\(titulo) · \($0)" } ?? titulo }

        /// Bajo el título: «Folio 1187 · Autorización de órdenes de compra».
        var subtitulo: String {
            [folio, flujo == titulo ? nil : flujo].compactMap { $0 }.joined(separator: " · ")
        }
    }

    static func aPendiente(_ dto: AprobacionPendiente, ahora: Date? = nil) -> Pendiente {
        let ahora = ahora ?? NxClock.now
        let instancia = dto.instance
        let tipo = etiquetaTipo(instancia?.entityType ?? instancia?.workflow?.entityType)
        let laCadena = Self.cadena(dto)

        let miPaso = dto.step?.stepNumber ?? instancia?.currentStep
        let total = laCadena.isEmpty ? (instancia?.workflow?.steps?.count ?? 0) : laCadena.count
        let nombrePaso = noVacio(dto.step?.name).map(nombreDePaso) ?? etiquetaAprobador(dto.step)
        let horas = horasEsperando(dto.createdAt, ahora: ahora)
        let flujoLegible = noVacio(instancia?.workflow?.name).map { nombreLegible($0) }

        let paso: String
        let pasoNumeros: String?
        if let miPaso, total > 0 {
            paso = "Paso \(miPaso) de \(total) · \(nombrePaso)"
            pasoNumeros = "\(miPaso) de \(total)"
        } else if let miPaso {
            paso = "Paso \(miPaso) · \(nombrePaso)"
            pasoNumeros = "\(miPaso)"
        } else {
            paso = nombrePaso
            pasoNumeros = nil
        }

        return Pendiente(
            aprobacionId: dto.id,
            instanciaId: instancia?.id ?? 0,
            tipo: tipo,
            titulo: tipo,
            folio: instancia?.entityId.map { "Folio \($0)" },
            flujo: flujoLegible ?? tipo,
            paso: paso,
            pasoNumeros: pasoNumeros,
            pasoNombre: nombrePaso,
            // Sin saber cuántos pasos hay no se puede afirmar que cierras el flujo.
            cierraElFlujo: total > 0 && miPaso != nil && (miPaso ?? 0) >= total,
            solicita: noVacio(instancia?.startedBy?.nombre) ?? "Sin solicitante",
            solicitaRol: noVacio(instancia?.startedBy?.role?.nombre).map(oracion) ?? sinDato,
            importe: importeTexto(dto),
            importeCentavos: centavosDe(dto),
            recibida: recibidaTexto(dto.createdAt, ahora: ahora),
            horasEsperando: horas,
            atrasada: estaAtrasada(horas),
            esperaTexto: esperaTexto(horas),
            cadena: laCadena,
            concepto: noVacio(dto.resumen?.titulo),
            minutosEsperando: minutosEsperando(dto.createdAt, ahora: ahora),
            cubresA: cubresTexto(dto.delegadoDe, ahora: ahora),
            delegadoNombre: noVacio(dto.delegadoDe?.nombre),
            solicitaId: instancia?.startedBy?.id,
            solicitaAvatarUrl: noVacio(instancia?.startedBy?.avatarUrl),
            entidad: instancia?.entityType,
            entidadId: instancia?.entityId
        )
    }

    /// Lo que lleva más tiempo parado, primero; lo que no trae fecha, al final.
    static func ordenadas(_ dtos: [AprobacionPendiente], ahora: Date? = nil) -> [Pendiente] {
        let ahora = ahora ?? NxClock.now
        return dtos.map { aPendiente($0, ahora: ahora) }
            .sorted { a, b in
                let ha = a.horasEsperando ?? -1
                let hb = b.horasEsperando ?? -1
                if ha != hb { return ha > hb }
                return a.aprobacionId < b.aprobacionId
            }
    }

    // MARK: Filtros

    /// **Atrasadas**: más de dos días sin resolver. **Tu aprobación es la última**: tu aprobación
    /// acaba el flujo, y después de ti no queda nadie que lo revise.
    enum Filtro: CaseIterable, Identifiable {
        case todas, atrasadas, cierran

        var id: String { etiqueta }

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .atrasadas: return "Atrasadas"
            case .cierran: return "Tu aprobación es la última"
            }
        }
    }

    static func cumple(_ fila: Pendiente, _ filtro: Filtro) -> Bool {
        switch filtro {
        case .todas: return true
        case .atrasadas: return fila.atrasada
        case .cierran: return fila.cierraElFlujo
        }
    }

    static func aplicar(_ filas: [Pendiente], _ filtro: Filtro) -> [Pendiente] {
        filas.filter { cumple($0, filtro) }
    }

    static func conteos(_ filas: [Pendiente]) -> [Filtro: Int] {
        var resultado: [Filtro: Int] = [:]
        for filtro in Filtro.allCases { resultado[filtro] = filas.filter { cumple($0, filtro) }.count }
        return resultado
    }

    // MARK: Resumen del encabezado

    struct Cifras {
        let pendientes: Int
        let cierranContigo: Int
        let atrasadas: Int
        /// Suma de lo que SÍ trae importe en pesos.
        let importeCentavos: Int
        let conImporte: Int
        /// Con importe, pero en otra moneda (no entra en la suma en pesos).
        let otraMoneda: Int
        /// Sin importe.
        let sinImporte: Int
    }

    static func cifras(_ filas: [Pendiente]) -> Cifras {
        let importes = filas.compactMap(\.importeCentavos)
        return Cifras(
            pendientes: filas.count,
            cierranContigo: filas.filter(\.cierraElFlujo).count,
            atrasadas: filas.filter(\.atrasada).count,
            importeCentavos: importes.reduce(0, +),
            conImporte: importes.count,
            otraMoneda: filas.filter { $0.importeCentavos == nil && $0.traeImporte }.count,
            sinImporte: filas.filter { !$0.traeImporte }.count
        )
    }

    /// La ÚNICA línea de resumen de la pantalla, bajo «Esperan tu aprobación»: cuánto suma lo que trae
    /// importe en pesos, dicho con MXN y con lo que se quedó fuera: «Suman $296,032.50 MXN (sin contar 1 en
    /// otra moneda y 1 sin importe)». No repite cuántas son: eso ya lo dicen los chips. `nil` si ninguna
    /// trae importe en pesos.
    static func resumenImporte(_ filas: [Pendiente]) -> String? {
        let c = cifras(filas)
        guard c.conImporte > 0 else { return nil }
        var fuera: [String] = []
        if c.otraMoneda > 0 { fuera.append("\(c.otraMoneda) en otra moneda") }
        if c.sinImporte > 0 { fuera.append("\(c.sinImporte) sin importe") }
        let suma = "Suman \(Dinero.resumen(c.importeCentavos))"
        return fuera.isEmpty ? suma : "\(suma) (sin contar \(fuera.joined(separator: " y ")))"
    }

    // MARK: Decidir

    /// Lo mínimo que se acepta como motivo de rechazo, en caracteres.
    static let minimoMotivo = 4

    /// Rechazar cancela la instancia entera y avisa al solicitante con el motivo:
    /// un «no» sin explicación lo obliga a ir a preguntar.
    static func motivoValido(_ motivo: String?) -> Bool {
        (motivo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).count >= minimoMotivo
    }

    /// Qué se le dice a quien acaba de decidir. Manda la respuesta del servidor
    /// sobre la intención: es él quien acaba de escribir en la base. Si decidió un delegado, la respuesta trae
    /// `enNombreDe` y el aviso lo dice: «Aprobada en nombre de Luis.» / «Rechazada en nombre de Luis: …».
    static func mensajeDeDecision(aprobado: Bool, respuesta: DecisionRespuesta) -> String {
        let enNombre = noVacio(respuesta.enNombreDe?.nombre).map { " en nombre de \($0)" } ?? ""
        if !aprobado || respuesta.cancelled {
            return "Rechazada\(enNombre): la solicitud queda cancelada y el solicitante ya fue avisado."
        }
        if let siguiente = respuesta.nextStep { return "Aprobada\(enNombre): pasa al paso \(siguiente)." }
        if respuesta.complete { return "Aprobada\(enNombre): el flujo queda cerrado." }
        return "Aprobada\(enNombre)."
    }

    /// El título de la fila recién aprobada deslizando (Inicio): «Aprobada» / «Aprobando…», y con delegación
    /// «Aprobada en nombre de Luis» / «Aprobando en nombre de Luis…».
    static func tituloDeAviso(enviando: Bool, enNombreDe: String?) -> String {
        let enNombre = noVacio(enNombreDe).map { " en nombre de \($0)" } ?? ""
        return enviando ? "Aprobando\(enNombre)…" : "Aprobada\(enNombre)"
    }

    /// ¿Después de este fallo de `decide` conviene volver a pedir la bandeja? Sí cuando el servidor contestó con una
    /// regla de negocio (400 «Esta aprobación ya fue decidida», 403 «No puedes aprobar…» / «La delegación ya no está
    /// vigente.», 404, 409, 422): la fila vuelve a la lista y se recarga para que quede como la tiene el servidor.
    /// No cuando no hay señal (se recargaría en vano) ni cuando la sesión venció (401).
    static func recargaTrasFallo(_ error: Error) -> Bool {
        guard let api = error as? ApiError, case .http(let codigo, _) = api else { return false }
        return [400, 403, 404, 409, 422].contains(codigo)
    }

    /// La pista de por qué esta persona no puede aprobar ESTA solicitud, o `nil` si puede. Misma regla que la hoja
    /// del Inicio (`InicioV2Rules.motivoParaNoAprobar`); quien manda sigue siendo el 403 del servidor.
    static func motivoNoAprobar(_ fila: Pendiente, miUsuarioId: Int?, esDireccion: Bool = true) -> String? {
        InicioV2Rules.motivoParaNoAprobar(
            clase: InicioV2Rules.claseDe(fila.tipo),
            importeCentavos: fila.importeCentavos,
            solicitaId: fila.solicitaId,
            miUsuarioId: miUsuarioId,
            esDireccion: esDireccion
        )
    }

    // MARK: Constantes

    /// Los colores de `AprobacionesRules.kt` (ARGB) en el tema de la app.
    static let ambar = NxColors.naranja   // #D97706
    static let rojo = NxColors.rojo       // #DC2626
    static let verde = NxColors.verde     // #16A34A
    static let gris = NxColors.gris       // #94A3B8

    private static let espanol = Locale(identifier: "es_MX")

    private static func noVacio(_ texto: String?) -> String? {
        guard let limpio = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !limpio.isEmpty else { return nil }
        return limpio
    }
}
