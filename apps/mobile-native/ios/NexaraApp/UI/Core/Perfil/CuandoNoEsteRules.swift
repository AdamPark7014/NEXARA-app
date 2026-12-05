import Foundation

// MARK: - «Cuando no esté» (dirección v2, punto 6): reglas puras
//
// Todo lo que la tarjeta y su hoja deciden sin pintar nada: textos de cada delegación («Luis cubre tus aprobaciones
// del 7 al 14 dic»), cuáles se muestran, cómo se dice una fecha, la validación del formulario antes de viajar a la
// API (con las MISMAS palabras que usa ella) y el filtro de personas. La regla de negocio (quién puede aprobar,
// traslapes, «nadie aprueba lo suyo») la hace cumplir el servidor; aquí solo se adelantan los errores de captura que
// no hace falta viajar para saber. Espejo de `apps/web/lib/delegaciones-reglas.ts`.

// MARK: Días de México

/// Días `AAAA-MM-DD` de México, contados sin zona ni calendario del teléfono: la aritmética es de calendario puro
/// (así «del 7 al 14 dic» sale igual en cualquier simulador y las pruebas no dependen de la hora).
enum DiaMx {
    struct Dia: Equatable {
        let anio: Int
        let mes: Int
        let dia: Int
    }

    static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static func cero(_ numero: Int, ancho: Int) -> String {
        let texto = String(numero)
        return String(repeating: "0", count: max(0, ancho - texto.count)) + texto
    }

    static func esBisiesto(_ anio: Int) -> Bool {
        (anio % 4 == 0 && anio % 100 != 0) || anio % 400 == 0
    }

    static func diasDelMes(_ anio: Int, _ mes: Int) -> Int {
        if mes == 2 { return esBisiesto(anio) ? 29 : 28 }
        let treinta = [4, 6, 9, 11]
        return treinta.contains(mes) ? 30 : 31
    }

    /// `AAAA-MM-DD` (o un ISO que empiece así) → el día; `nil` si no es una fecha real («2026-02-30»).
    static func analizar(_ texto: String?) -> Dia? {
        let limpio = String((texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(10))
        let partes = limpio.split(separator: "-", omittingEmptySubsequences: false)
        guard limpio.count == 10, partes.count == 3, partes[0].count == 4, partes[1].count == 2, partes[2].count == 2,
              let anio = Int(partes[0]), let mes = Int(partes[1]), let dia = Int(partes[2]) else { return nil }
        guard (1...12).contains(mes), dia >= 1, dia <= diasDelMes(anio, mes) else { return nil }
        return Dia(anio: anio, mes: mes, dia: dia)
    }

    static func texto(_ dia: Dia) -> String {
        "\(cero(dia.anio, ancho: 4))-\(cero(dia.mes, ancho: 2))-\(cero(dia.dia, ancho: 2))"
    }

    /// Número de día corrido desde 1970-01-01 (calendario gregoriano proléptico).
    static func serie(_ dia: Dia) -> Int {
        let y = dia.mes <= 2 ? dia.anio - 1 : dia.anio
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let mp = (dia.mes + 9) % 12
        let doy = (153 * mp + 2) / 5 + dia.dia - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146_097 + doe - 719_468
    }

    static func desdeSerie(_ numero: Int) -> Dia {
        let z = numero + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let doe = z - era * 146_097
        let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365
        let y = yoe + era * 400
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let dia = doy - (153 * mp + 2) / 5 + 1
        let mes = mp < 10 ? mp + 3 : mp - 9
        return Dia(anio: mes <= 2 ? y + 1 : y, mes: mes, dia: dia)
    }

    /// Suma (o resta) días a un `AAAA-MM-DD`; `nil` si el texto no es una fecha.
    static func sumar(_ texto: String, dias: Int) -> String? {
        guard let dia = analizar(texto) else { return nil }
        return Self.texto(desdeSerie(serie(dia) + dias))
    }

    /// Días de `desde` a `hasta` (7 → 14 son 7); `nil` si alguno no es fecha.
    static func entre(_ desde: String, _ hasta: String) -> Int? {
        guard let a = analizar(desde), let b = analizar(hasta) else { return nil }
        return serie(b) - serie(a)
    }

    /// «7 dic». Con `hoy` de otro año, también el año («7 ene 2027»). Un texto que no es fecha se devuelve igual.
    static func corto(_ texto: String, hoy: String? = nil) -> String {
        guard let dia = analizar(texto) else { return texto }
        let base = "\(dia.dia) \(meses[dia.mes - 1])"
        if let hoy, let actual = analizar(hoy), actual.anio != dia.anio { return "\(base) \(dia.anio)" }
        return base
    }

    /// «del 7 al 14 dic» · «del 28 nov al 4 dic» · «el 7 dic» (un solo día) · «del 28 dic 2026 al 4 ene 2027».
    static func rango(_ desde: String, _ hasta: String, hoy: String? = nil) -> String {
        guard let a = analizar(desde), let b = analizar(hasta) else { return "del \(desde) al \(hasta)" }
        if a.anio != b.anio {
            return "del \(a.dia) \(meses[a.mes - 1]) \(a.anio) al \(b.dia) \(meses[b.mes - 1]) \(b.anio)"
        }
        var sufijo = ""
        if let hoy, let actual = analizar(hoy), actual.anio != a.anio { sufijo = " \(a.anio)" }
        if a.mes == b.mes {
            if a.dia == b.dia { return "el \(a.dia) \(meses[a.mes - 1])\(sufijo)" }
            return "del \(a.dia) al \(b.dia) \(meses[a.mes - 1])\(sufijo)"
        }
        return "del \(a.dia) \(meses[a.mes - 1]) al \(b.dia) \(meses[b.mes - 1])\(sufijo)"
    }
}

// MARK: Estado de la tarjeta

/// Cómo va la carga de «Cuando no esté». `.oculto` = la API dijo que este rol no aprueba (403) o no la tiene (404):
/// el bloque no se pinta.
enum CuandoNoEsteEstado: Equatable {
    case cargando
    case oculto
    case listo(DelegacionesMias)
    case error(String)
}

// MARK: Reglas

enum CuandoNoEsteRules {
    /// Una delegación dura de 1 a 90 días, ambos inclusive.
    static let maxDias = 90
    static let motivoMinimo = 3
    static let motivoMaximo = 300
    /// Cuántas personas se listan antes de pedir que se busque por nombre.
    static let personasVisibles = 6

    static let titulo = "Cuando no esté"
    static let textoDelBoton = "Delegar mis aprobaciones"
    static let textoVacio = "No hay nadie cubriéndote. Cuando salgas de viaje, delega tus aprobaciones."
    static let tituloDeCancelacion = "¿Cancelar la delegación?"

    // MARK: Quién lo ve

    /// El bloque es de personal; las cuentas de portal (cliente y sucursal) no aprueban.
    static func muestraBloque(esCliente: Bool, esSucursal: Bool) -> Bool {
        !esCliente && !esSucursal
    }

    /// ¿Se dibuja la tarjeta? Mientras carga y si falla, solo dirección (el resto no la espera y no debe ver un
    /// esqueleto que desaparece). Con 403/404 nunca. Ya cargada, siempre: quien puede delegar ve su botón aunque no
    /// haya nada vigente.
    static func seDibuja(_ estado: CuandoNoEsteEstado, esDireccion: Bool) -> Bool {
        switch estado {
        case .cargando, .error: return esDireccion
        case .oculto: return false
        case .listo: return true
        }
    }

    /// La API manda 403 a quien su rol no deja aprobar y 404 si el servidor todavía no tiene la ruta: en los dos casos
    /// el bloque NO se pinta.
    static func esSinPermiso(_ error: Error) -> Bool {
        guard let api = error as? ApiError, case .http(let codigo, _) = api else { return false }
        return codigo == 403 || codigo == 404
    }

    /// Lo que se muestra cuando la carga falla.
    static func estado(trasError error: Error) -> CuandoNoEsteEstado {
        if esSinPermiso(error) { return .oculto }
        return .error(error.toUserMessage(fallback: "No se pudo cargar «Cuando no esté»"))
    }

    // MARK: Lista

    /// Lo programado y lo vigente, por fecha de inicio y luego por id (lo vencido y lo cancelado no se muestra).
    static func activas(_ lista: [Delegacion]) -> [Delegacion] {
        lista
            .filter { $0.estado == .programada || $0.estado == .vigente }
            .sorted { izquierda, derecha in
                if izquierda.desde != derecha.desde { return izquierda.desde < derecha.desde }
                return izquierda.id < derecha.id
            }
    }

    /// Solo lo programado o vigente se puede cancelar.
    static func sePuedeCancelar(_ delegacion: Delegacion) -> Bool {
        delegacion.estado == .programada || delegacion.estado == .vigente
    }

    /// «Luis», no «Luis Fernando Torres»; sin nombre, «Alguien».
    static func primerNombre(_ nombre: String?) -> String {
        let texto = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let primera = texto.split(whereSeparator: { $0.isWhitespace }).first else { return "Alguien" }
        return String(primera)
    }

    // MARK: Textos de cada delegación

    /// Lo que delegué: «Luis cubre tus aprobaciones del 7 al 14 dic».
    static func titularDada(_ delegacion: Delegacion, hoy: String? = nil) -> String {
        let quien = primerNombre(delegacion.delegado?.nombre)
        return "\(quien) cubre tus aprobaciones \(DiaMx.rango(delegacion.desde, delegacion.hasta, hoy: hoy))"
    }

    /// Lo que me delegaron: «Cubres a Luis · hasta el 14 dic» (vigente) o «Cubrirás a Luis · del 7 al 14 dic».
    static func titularRecibida(_ delegacion: Delegacion, hoy: String? = nil) -> String {
        let quien = primerNombre(delegacion.delegador?.nombre)
        if delegacion.estado == .programada {
            return "Cubrirás a \(quien) · \(DiaMx.rango(delegacion.desde, delegacion.hasta, hoy: hoy))"
        }
        return "Cubres a \(quien) · hasta el \(DiaMx.corto(delegacion.hasta, hoy: hoy))"
    }

    /// El estado en una píldora: «Vigente», «Empieza el 7 dic», «Terminó», «Cancelada».
    static func etiquetaDeEstado(_ delegacion: Delegacion, hoy: String? = nil) -> String {
        switch delegacion.estado {
        case .programada: return "Empieza el \(DiaMx.corto(delegacion.desde, hoy: hoy))"
        case .vigente: return "Vigente"
        case .vencida: return "Terminó"
        case .cancelada: return "Cancelada"
        }
    }

    /// El motivo, recortado; vacío si no hay.
    static func motivoVisible(_ delegacion: Delegacion) -> String {
        delegacion.motivo.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Lo que lee VoiceOver de una fila: titular, motivo y estado, separados por puntos.
    static func descripcion(titular: String, delegacion: Delegacion, hoy: String? = nil) -> String {
        [titular, motivoVisible(delegacion), etiquetaDeEstado(delegacion, hoy: hoy)]
            .filter { !$0.isEmpty }
            .joined(separator: ". ")
    }

    /// El texto de la confirmación de cancelar: «Lo que Luis ya decidió no se toca.»
    static func mensajeDeCancelacion(_ delegacion: Delegacion?) -> String {
        "Lo que \(primerNombre(delegacion?.delegado?.nombre)) ya decidió no se toca."
    }

    /// El aviso corto al crear: «Listo: Paola cubrirá tus aprobaciones del 7 al 14 dic.»
    static func avisoDeCreada(_ delegacion: Delegacion, hoy: String? = nil) -> String {
        let quien = primerNombre(delegacion.delegado?.nombre)
        let verbo = delegacion.estado == .vigente ? "cubre" : "cubrirá"
        return "Listo: \(quien) \(verbo) tus aprobaciones \(DiaMx.rango(delegacion.desde, delegacion.hasta, hoy: hoy))."
    }

    // MARK: Formulario

    /// Días que dura una delegación (ambos extremos incluidos); 0 si alguna fecha no es válida.
    static func diasDeDelegacion(desde: String, hasta: String) -> Int {
        guard let diferencia = DiaMx.entre(desde, hasta) else { return 0 }
        return diferencia + 1
    }

    /// El primer error de captura, con las palabras del servidor, o `nil` si se puede mandar. No sustituye al
    /// servidor (traslapes y permisos los decide él).
    static func errorDelegacion(
        delegadoId: Int?,
        miId: Int? = nil,
        desde: String,
        hasta: String,
        motivo: String,
        hoy: String
    ) -> String? {
        guard let delegadoId else { return "Elige a quién le delegas tus aprobaciones." }
        if let miId, miId == delegadoId { return "No puedes delegarte tus propias aprobaciones." }
        guard DiaMx.analizar(desde) != nil, DiaMx.analizar(hasta) != nil else {
            return "Indica desde y hasta con una fecha válida (AAAA-MM-DD)."
        }
        if desde < hoy { return "La delegación no puede empezar en el pasado." }
        if hasta < desde { return "La fecha final no puede ser anterior a la inicial." }
        if diasDeDelegacion(desde: desde, hasta: hasta) > maxDias {
            return "Una delegación dura máximo 90 días; renuévala al terminar."
        }
        let largo = motivoLimpio(motivo).utf16.count
        if largo < motivoMinimo || largo > motivoMaximo { return "Escribe el motivo (de 3 a 300 caracteres)." }
        return nil
    }

    /// El motivo como se manda: sin espacios en las puntas.
    static func motivoLimpio(_ motivo: String) -> String {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// «12/300»: lo que lleva escrito (la API cuenta como JavaScript, en unidades UTF-16).
    static func contadorDeMotivo(_ motivo: String) -> String {
        "\(motivoLimpio(motivo).utf16.count)/\(motivoMaximo)"
    }

    /// Recorta lo que se pasa de 300 (un pegado largo); no toca lo que cabe.
    static func recortarMotivo(_ motivo: String) -> String {
        var salida = motivo
        while salida.utf16.count > motivoMaximo { salida.removeLast() }
        return salida
    }

    /// «8 días · del 7 al 14 dic» (bajo las fechas); `nil` si las fechas no se entienden o van al revés.
    static func resumenDeFechas(desde: String, hasta: String, hoy: String? = nil) -> String? {
        guard DiaMx.analizar(desde) != nil, DiaMx.analizar(hasta) != nil, hasta >= desde else { return nil }
        let dias = diasDeDelegacion(desde: desde, hasta: hasta)
        let cuenta = dias == 1 ? "1 día" : "\(dias) días"
        return "\(cuenta) · \(DiaMx.rango(desde, hasta, hoy: hoy))"
    }

    // MARK: Personas

    /// Minúsculas y sin acentos, para que «sofia» encuentre a «Sofía».
    static func normalizar(_ texto: String) -> String {
        texto
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Las personas que coinciden con lo escrito, sin la propia persona.
    static func filtrarPersonas(_ personas: [PersonaAsignable], consulta: String, miId: Int? = nil) -> [PersonaAsignable] {
        let buscado = normalizar(consulta)
        return personas.filter { persona in
            if let miId, persona.id == miId { return false }
            return buscado.isEmpty || normalizar(persona.nombre).contains(buscado)
        }
    }

    /// Las primeras que se listan; el resto se encuentra escribiendo.
    static func visibles(_ personas: [PersonaAsignable]) -> [PersonaAsignable] {
        Array(personas.prefix(personasVisibles))
    }

    /// El pie bajo la lista cuando hay más de las que caben; `nil` si caben todas.
    static func pieDeLista(total: Int) -> String? {
        total > personasVisibles ? "Hay más personas; escribe un nombre para buscarlas." : nil
    }
}
