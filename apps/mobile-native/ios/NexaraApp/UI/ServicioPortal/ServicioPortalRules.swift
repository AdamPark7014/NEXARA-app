import Foundation

/// Reglas del portal de servicio en la app (18-12-2026) — Android `ServicioPortalRules.kt`, web `app/servicio/page.tsx`,
/// `SalaPortal.tsx` y `CajaFuerte.tsx`. Quién ve qué lo decide la API; aquí solo las palabras que ve el cliente, el orden
/// y lo que se puede tocar. Sin pantallas y sin red: se prueba con `ServicioPortalRulesTests`.
enum ServicioPortalRules {
    // MARK: Sesión

    /// Roles que guarda la sesión de este portal (no son los de `portal/login` ni los del personal).
    static let rolCliente = "SERVICIO_CLIENTE"
    static let rolSucursal = "SERVICIO_SUCURSAL"

    static func esSesion(_ user: SessionUser?) -> Bool {
        guard let rol = user?.role else { return false }
        return rol == rolCliente || rol == rolSucursal
    }

    static func esSucursal(_ user: SessionUser?) -> Bool {
        user?.role == rolSucursal
    }

    // MARK: 401 del token del portal de servicio

    /// Qué hace un 401 con una sesión de este portal.
    enum Respuesta401: Equatable {
        /// La sesión terminó (el token dura 12 h y no se renueva): se avisa y se vuelve a la pantalla de entrada.
        case sesionVencida
        /// No es la sesión: no se cierra nada.
        case noCierraSesion
    }

    /// El token del portal de servicio solo vale en `servicios/portal/*`. Ahí un 401 es la sesión vencida; en cualquier otra
    /// ruta (avisos al teléfono, llamadas) es «aquí no aplica» y no debe sacar al cliente. Dos excepciones dentro del portal:
    /// `entrar` (credenciales malas, aún sin sesión) y `caja/<algo>` (abrir, ver un secreto): ahí el 401 es «contraseña
    /// incorrecta» o «la caja se cerró». La vista de la caja (`GET …/caja`) sí cuenta como sesión.
    static func respuesta401(path: String) -> Respuesta401 {
        let limpio = path.trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
        let p = "/" + limpio
        if p.hasSuffix("/servicios/portal/entrar") { return .noCierraSesion }
        if p.contains("/servicios/portal/caja/") { return .noCierraSesion }
        if p.contains("/servicios/portal/") || p.hasSuffix("/servicios/portal") { return .sesionVencida }
        return .noCierraSesion
    }

    // MARK: Barra de arriba

    /// El nombre de la sucursal o, si es la cuenta del cliente, el del cliente.
    static func tituloBarra(_ yo: ServicioPortalYo?) -> String {
        yo?.sucursal?.nombre?.nilSiVacio ?? yo?.cliente?.nombre?.nilSiVacio ?? "NEXARA Servicio"
    }

    /// La sucursal dice de qué cliente es; la cuenta del cliente, quién le da el servicio.
    static func subtituloBarra(_ yo: ServicioPortalYo?) -> String? {
        guard let yo else { return nil }
        if yo.sucursal != nil { return yo.cliente?.nombre?.nilSiVacio }
        return "Servicio de \(yo.proveedor?.nilSiVacio ?? "NEXARA")"
    }

    // MARK: Tickets

    /// Lo que ve el cliente: sin palabras internas.
    static func estado(_ estado: String?) -> String {
        switch estado {
        case "ABIERTO": return "Recibido"
        case "ASIGNADO": return "Técnico asignado"
        case "EN_SITIO": return "Técnico en sitio"
        case "RESUELTO": return "Resuelto · falta tu visto bueno"
        case "CERRADO": return "Cerrado"
        case "CANCELADO": return "Cancelado"
        default: return "En revisión"
        }
    }

    static func tono(_ estado: String?) -> NxTone {
        switch estado {
        case "ABIERTO": return .info
        case "ASIGNADO", "EN_SITIO": return .brand
        case "RESUELTO": return .warning
        case "CERRADO": return .success
        default: return .neutral
        }
    }

    static func categoria(_ c: String?) -> String? {
        switch c {
        case "POS": return "Punto de venta"
        case "CCTV": return "Cámaras"
        case "RED": return "Red y cableado"
        case "COMPUTO": return "Cómputo"
        case "ACCESO": return "Control de acceso"
        case "ELECTRICO": return "Eléctrico"
        case "OTRO": return "Otro"
        default: return nil
        }
    }

    static func prioridad(_ p: String?) -> String? {
        switch p {
        case "BAJA": return "Prioridad baja"
        case "NORMAL": return "Prioridad normal"
        case "ALTA": return "Prioridad alta"
        case "URGENTE": return "Urgente"
        default: return nil
        }
    }

    private static let eventos: [String: String] = [
        "LEVANTADO": "Levantado",
        "ASIGNADO": "Técnico asignado",
        "REASIGNADO": "Cambio de técnico",
        "ENTRADA": "Llegó el técnico",
        "SALIDA": "Salió el técnico",
        "RESUELTO": "Resuelto",
        "CERRADO_CLIENTE": "Diste el visto bueno",
        "REABIERTO_CLIENTE": "Lo regresaste",
        "CERRAR": "Cerrado",
        "REABRIR": "Reabierto",
        "CANCELAR": "Cancelado",
        "CORRECCION": "Corregido",
    ]

    static func evento(_ tipo: String?) -> String {
        guard let tipo, let texto = eventos[tipo] else { return "Actualización" }
        return texto
    }

    /// El seguimiento sin las fotos (van aparte).
    static func seguimiento(_ eventos: [ServicioPortalEvento]?) -> [ServicioPortalEvento] {
        (eventos ?? []).filter { !($0.tipo ?? "").hasPrefix("FOTO_") }
    }

    /// El detalle solo se enseña donde lo escribió el cliente o es la resolución; lo demás es interno.
    static func detalleVisible(_ e: ServicioPortalEvento) -> String? {
        guard let tipo = e.tipo, tipo == "RESUELTO" || tipo.hasSuffix("_CLIENTE") else { return nil }
        return e.detalle?.nilSiVacio
    }

    static func porRevisar(_ filas: [ServicioPortalTicket]) -> Int {
        filas.filter { $0.estado == "RESUELTO" }.count
    }

    static func avisoPorRevisar(_ n: Int) -> String? {
        if n <= 0 { return nil }
        if n == 1 { return "Un ticket espera tu visto bueno." }
        return "\(n) tickets esperan tu visto bueno."
    }

    /// «101 · Centro».
    static func sucursalCorta(_ s: ServicioSucursal?) -> String? {
        guard let s else { return nil }
        let texto = [s.clave?.nilSiVacio, s.nombre?.nilSiVacio].compactMap { $0 }.joined(separator: " · ")
        return texto.isEmpty ? nil : texto
    }

    /// «101 · Centro, Puebla».
    static func sucursalLarga(_ s: ServicioSucursal) -> String {
        let base = sucursalCorta(s) ?? "Sucursal"
        guard let ciudad = s.ciudad?.nilSiVacio else { return base }
        return "\(base), \(ciudad)"
    }

    /// La línea de arriba de la ficha: folio, sucursal, categoría y prioridad.
    static func encabezadoFicha(_ t: ServicioPortalTicket) -> String {
        [t.folio?.nilSiVacio, sucursalCorta(t.sucursal), categoria(t.categoria), prioridad(t.prioridad)]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    // MARK: Levantar ticket

    static let tituloMax = 200
    static let detalleMax = 4000
    static let quienMax = 120
    static let comentarioMax = 600

    /// La cuenta del cliente con sucursales elige una; la sucursal no elige (es la suya).
    static func pideSucursal(esSucursal: Bool, sucursales: [ServicioSucursal]) -> Bool {
        !esSucursal && !sucursales.isEmpty
    }

    static func puedeLevantar(titulo: String, pideSucursal: Bool, sucursalId: Int?) -> Bool {
        !titulo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && (!pideSucursal || sucursalId != nil)
    }

    /// El texto recortado a lo que cabe, sin espacios en los bordes; `nil` si queda vacío.
    static func recortar(_ texto: String, max: Int) -> String? {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio.isEmpty { return nil }
        return String(limpio.prefix(max))
    }

    /// «Listo. Tu folio es PUE-0012.» Sin folio, el número del ticket.
    static func avisoCreado(_ r: ServicioPortalCreado) -> String {
        "Listo. Tu folio es \(r.folio?.nilSiVacio ?? String(r.id))."
    }

    static func avisoRespuesta(conforme: Bool) -> String {
        conforme ? "Gracias. El ticket quedó cerrado." : "Lo regresamos al técnico con tu comentario."
    }

    /// De 1 a 5, aunque llegue otra cosa.
    static func estrellas(_ n: Int) -> Int { min(5, max(1, n)) }

    // MARK: Mensajes

    static func nombreCarril(_ c: ServicioPortalCarril) -> String {
        if c.clave == "cliente" { return "Tu cuenta" }
        return c.nombre?.nilSiVacio ?? "Sucursal"
    }

    static func tituloCarril(_ c: ServicioPortalCarril?) -> String {
        guard let c else { return "Mensajes" }
        if c.clave == "cliente" { return "Tu cuenta con NEXARA" }
        return c.nombre?.nilSiVacio ?? "Sucursal"
    }

    /// Debajo del nombre del proyecto, en su conversación.
    static let avisoProyecto = "Te contesta tu equipo de NEXARA."

    static func avisoCarril(esSucursal: Bool) -> String {
        "Te contesta tu equipo de NEXARA. "
            + (esSucursal ? "Solo tu sucursal y tu cuenta ven esta conversación." : "Cada sucursal ve solo la suya.")
    }

    /// La cuenta del cliente con más de una conversación las elige arriba; la sucursal solo tiene la suya.
    static func muestraCarriles(esSucursal: Bool, carriles: [ServicioPortalCarril]) -> Bool {
        !esSucursal && carriles.count > 1
    }

    /// Cada quinta vuelta (30 s) se pide toda la conversación: así se quita lo que el equipo borró o movió.
    static func tocaCompleta(_ vuelta: Int) -> Bool { vuelta % 5 == 0 }

    /// `completa`: `nuevos` es toda la conversación y manda sobre lo de antes; lo que llegó mientras contestaba (`hasta`) se queda.
    static func alDia(
        _ previos: [ServicioPortalMensaje], _ nuevos: [ServicioPortalMensaje], hasta: Int?, completa: Bool
    ) -> [ServicioPortalMensaje] {
        guard completa, let hasta else { return juntar(previos, nuevos) }
        return juntar(previos.filter { $0.id > hasta }, nuevos)
    }

    static func esImagen(_ nombre: String) -> Bool {
        ["jpg", "jpeg", "png", "webp", "gif", "heic"].contains((nombre as NSString).pathExtension.lowercased())
    }

    /// Une lo nuevo sin repetir y en orden; el último id sirve para preguntar solo por lo nuevo.
    static func juntar(_ previos: [ServicioPortalMensaje], _ nuevos: [ServicioPortalMensaje]) -> [ServicioPortalMensaje] {
        if nuevos.isEmpty { return previos }
        var vistos = Set(previos.map(\.id))
        var salida = previos
        for m in nuevos {
            if vistos.insert(m.id).inserted { salida.append(m) }
        }
        return salida.sorted { $0.id < $1.id }
    }

    static func delCarril(_ mensajes: [ServicioPortalMensaje], carrilId: Int?) -> [ServicioPortalMensaje] {
        guard let carrilId else { return [] }
        return mensajes.filter { $0.carrilId == carrilId }
    }

    /// Un mensaje con el día que lo abre, si cambió respecto al anterior.
    struct FilaMensaje: Identifiable, Equatable {
        let mensaje: ServicioPortalMensaje
        /// «5 oct 2026» solo en el primer mensaje de cada día.
        let dia: String?
        var id: Int { mensaje.id }
    }

    static func filas(_ mensajes: [ServicioPortalMensaje]) -> [FilaMensaje] {
        var anterior: String?
        var salida: [FilaMensaje] = []
        for m in mensajes {
            // Sin hora de envío no se abre día nuevo (la fecha saldría «—»).
            guard let at = m.at?.nilSiVacio else {
                salida.append(FilaMensaje(mensaje: m, dia: nil))
                continue
            }
            let dia = PortalFormat.date(at)
            salida.append(FilaMensaje(mensaje: m, dia: dia == anterior ? nil : dia))
            anterior = dia
        }
        return salida
    }

    /// «18:30» en hora de México; `nil` si el mensaje no trae hora.
    static func horaMensaje(_ at: String?) -> String? {
        guard let at, !PortalFormat.esSoloDia(at), let fecha = PortalFormat.parse(at) else { return nil }
        return NxFormat.time(fecha)
    }

    static let textoMax = 4000

    /// Cada cuánto se pregunta por lo nuevo mientras la pantalla está a la vista (la web: 6 s, sin socket).
    static let sondeoSegundos: Double = 6

    // MARK: Caja fuerte

    struct GrupoCaja: Equatable {
        let titulo: String
        let secretos: [CajaSecreto]
    }

    /// Lo de la cuenta primero y luego cada sucursal activa (la sucursal solo ve la suya: lo decide la API). Sin secretos,
    /// el grupo no sale.
    static func gruposCaja(_ vista: ServicioPortalCaja?) -> [GrupoCaja] {
        guard let vista else { return [] }
        let nombre = vista.cliente?.nombre?.nilSiVacio ?? "tu cuenta"
        var grupos = [GrupoCaja(titulo: "Generales de \(nombre)", secretos: vista.cliente?.secretos ?? [])]
        let sucursales = vista.sucursales ?? []
        for s in sucursales where s.activa != false {
            let titulo = [s.clave?.nilSiVacio, s.nombre?.nilSiVacio].compactMap { $0 }.joined(separator: " · ")
            grupos.append(GrupoCaja(titulo: titulo.isEmpty ? "Sucursal" : titulo, secretos: s.secretos ?? []))
        }
        return grupos.filter { !$0.secretos.isEmpty }
    }

    /// La cuenta del cliente abre con la contraseña de su caja; la sucursal, con la de su entrada al portal.
    static func etiquetaContrasena(esSucursal: Bool) -> String {
        esSucursal ? "Tu contraseña de entrada" : "Contraseña de tu caja fuerte"
    }

    /// Las mismas condiciones que la API (`contrasenaBovedaValida`): lo que falta para guardar, o `nil`.
    static func faltaParaConfigurar(entrada: String, nueva: String, repetir: String, correo: String) -> String? {
        if entrada.isEmpty { return "Escribe tu contraseña de entrada." }
        if nueva.count < 10 { return "La contraseña de la caja lleva al menos 10 caracteres." }
        if nueva.range(of: "[A-Za-z]", options: .regularExpression) == nil || nueva.range(of: "[0-9]", options: .regularExpression) == nil {
            return "Usa letras y números."
        }
        if nueva == entrada { return "Usa una distinta a la de entrar al portal." }
        if nueva != repetir { return "Las dos contraseñas nuevas no son iguales." }
        let limpio = correo.trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio.range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$", options: .regularExpression) == nil {
            return "Escribe el correo donde quieres recuperarla."
        }
        return nil
    }

    static let todaLaCuenta = "Toda la cuenta"

    /// Sin contraseña de caja puesta, la cuenta del cliente la pone aquí mismo («Ponle contraseña a tu caja»).
    static func faltaConfigurar(_ vista: ServicioPortalCaja?, esSucursal: Bool) -> Bool {
        !esSucursal && vista?.configurada == false
    }

    static func textoVacia(falta: Bool, abierta: Bool) -> String {
        if falta { return "Ponle contraseña y guarda aquí las de tus equipos y sistemas." }
        return abierta
            ? "Guarda aquí las contraseñas de tus equipos y sistemas."
            : "Ábrela para guardar las contraseñas de tus equipos y sistemas."
    }

    /// Cuándo se cierra la caja: la hora que manda el servidor (milisegundos) si todavía no pasa; si no viene, los 5 minutos.
    static func venceCaja(_ ficha: CajaFicha, ahora: Date) -> Date {
        if let ms = ficha.venceEn {
            let servidor = Date(timeIntervalSince1970: ms / 1000)
            if servidor > ahora { return servidor }
        }
        return ahora.addingTimeInterval(CajaTicketRules.vigencia)
    }

    /// El texto de un error de la caja. Aquí un 401 NO es «sesión expirada»: es «contraseña incorrecta» o «la caja se
    /// cerró», y el servidor dice cuál.
    static func mensajeCaja(_ error: Error, porOmision: String) -> String {
        if case ApiError.http(let codigo, let cuerpo) = error, codigo == 401 {
            return ApiError.parseServerErrorBody(cuerpo) ?? "Contraseña incorrecta o la caja se cerró."
        }
        return error.toUserMessage(fallback: porOmision)
    }

    /// ¿Esta respuesta de la caja quiere decir que la ficha ya no sirve? Entonces se cierra para volver a abrirla.
    static func fichaVencida(_ error: Error) -> Bool {
        if case ApiError.http(let codigo, _) = error { return codigo == 401 || codigo == 403 }
        return false
    }
}
