import Foundation

/// Lo que las pantallas de vehículos dicen y ofrecen de un préstamo: en qué va, hasta cuándo, qué falta para pedirlo o extenderlo. Quién
/// puede y si la unidad está libre lo decide la API. Web: `lib/vehiculos-prestamos.ts`; espejo Android: `PrestamosRules.kt`.
enum PrestamosReglas {
    static let maxFotos = 6
    static let minDescripcion = 5
    static let maxNota = 250

    private static let dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c
    }()

    // MARK: Fechas

    static func instante(_ iso: String?) -> Date? {
        guard let t = iso?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        if let d = f.date(from: t) { return d }
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: t)
    }

    private static func dia(_ d: Date, _ ahora: Date) -> String {
        let c = calendario
        let entre = c.dateComponents([.day], from: c.startOfDay(for: ahora), to: c.startOfDay(for: d)).day ?? 0
        switch entre {
        case 0: return "hoy"
        case 1: return "mañana"
        case -1: return "ayer"
        default:
            let p = c.dateComponents([.weekday, .day, .month], from: d)
            return "\(dias[(p.weekday ?? 1) - 1]) \(p.day ?? 1) \(meses[(p.month ?? 1) - 1])"
        }
    }

    private static func hora(_ d: Date) -> String {
        let p = calendario.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", p.hour ?? 0, p.minute ?? 0)
    }

    /// «hoy, 19:00» · «vie 18 dic, 09:00».
    static func momento(_ d: Date, ahora: Date) -> String { "\(dia(d, ahora)), \(hora(d))" }

    /// «mañana, de 07:00 a 18:00» · «de mié 16 dic, 07:00 a vie 18 dic, 18:00».
    static func periodo(_ desde: String?, _ hasta: String?, ahora: Date) -> String {
        switch (instante(desde), instante(hasta)) {
        case (nil, nil): return "sin fecha"
        case (nil, let b?): return "hasta \(momento(b, ahora: ahora))"
        case (let a?, nil): return "desde \(momento(a, ahora: ahora))"
        case (let a?, let b?):
            if calendario.isDate(a, inSameDayAs: b) { return "\(dia(a, ahora)), de \(hora(a)) a \(hora(b))" }
            return "de \(momento(a, ahora: ahora)) a \(momento(b, ahora: ahora))"
        }
    }

    /// «Otra persona lo pidió: mañana, de 07:00 a 18:00» (que está sin autorizar lo dice el título del grupo); a quien los lleva, con nombre y si falta la firma final. Nil si nadie, si no se sabe para cuándo o si ya pasó.
    static func pedidaPorOtro(
        _ pedida: Bool, desde: String?, hasta: String?, ahora: Date, quien: String? = nil, firmada: Bool = false
    ) -> String? {
        guard pedida, instante(desde) != nil || instante(hasta) != nil else { return nil }
        if let fin = instante(hasta), fin < ahora { return nil }
        let falta = firmada ? " · falta la firma final" : ""
        return "\(conTexto(quien) ?? "Otra persona") lo pidió: \(periodo(desde, hasta, ahora: ahora))\(falta)"
    }

    /// La siguiente media hora en punto, para no empezar la salida en el pasado.
    static func salidaSugerida(ahora: Date) -> Date {
        let p = calendario.dateComponents([.year, .month, .day, .hour, .minute], from: ahora)
        let minuto = p.minute ?? 0
        var enPunto = p
        enPunto.minute = 0
        let base = calendario.date(from: enPunto) ?? ahora
        return base.addingTimeInterval(minuto < 30 ? 1800 : 3600)
    }

    /// Hoy a las seis de la tarde; si ya casi es hora, mañana.
    static func regresoSugerido(ahora: Date) -> Date {
        let hoy = calendario.date(bySettingHour: 18, minute: 0, second: 0, of: ahora) ?? ahora
        guard hoy.timeIntervalSince(ahora) < 3600 else { return hoy }
        return calendario.date(byAdding: .day, value: 1, to: hoy) ?? hoy
    }

    /// Desde el regreso que tiene, o desde ahora si ya se pasó.
    static func atajos(hasta: String?, ahora: Date) -> [(texto: String, valor: Date)] {
        let base = instante(hasta).flatMap { $0 > ahora ? $0 : nil } ?? alMinuto(ahora)
        return [("3 horas más", 3.0), ("Un día más", 24.0), ("Una semana más", 168.0)]
            .map { (texto: $0.0, valor: base.addingTimeInterval($0.1 * 3600)) }
    }

    private static func alMinuto(_ d: Date) -> Date {
        Date(timeIntervalSinceReferenceDate: (d.timeIntervalSinceReferenceDate / 60).rounded(.down) * 60)
    }

    // MARK: Lo mío

    /// `viva`: todavía falta algo; las demás se guardan abajo, en «Anteriores».
    struct Estado: Equatable {
        let texto: String
        let tono: NxTone
        let viva: Bool
    }

    private static func llano(_ x: String?) -> String { (x ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }

    private static func conTexto(_ x: String?) -> String? {
        guard let t = x?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }

    static func aprobada(_ s: SolicitudResumen) -> Bool { llano(s.estatusAprobacion).hasPrefix("aprobad") }

    static func estado(_ s: SolicitudResumen) -> Estado {
        let estatus = llano(s.estatusAprobacion)
        let entrega = llano(s.entregaEstatus)
        if estatus.hasPrefix("rechazad") { return Estado(texto: "Rechazada", tono: .danger, viva: false) }
        if estatus.hasPrefix("cancelad") { return Estado(texto: "Cancelada", tono: .neutral, viva: false) }
        if !aprobada(s) { return Estado(texto: conTexto(s.espera).map { "En espera de \($0)" } ?? "Por aprobar", tono: .warning, viva: true) }
        if entrega == "devuelto" { return Estado(texto: "Devuelto", tono: .neutral, viva: false) }
        if entrega == "en uso" { return Estado(texto: "Lo traes", tono: .info, viva: true) }
        return Estado(texto: "Aprobada", tono: .success, viva: true)
    }

    /// A quien pidió, lo mismo que ya se le dice a quien autoriza: su hora pasó y nadie ha firmado. Nil si aún no llega.
    static func horaVencida(_ s: SolicitudResumen, ahora: Date) -> String? {
        guard s.pendiente else { return nil }
        if let fin = instante(s.fechaFinSolicitada), fin <= ahora { return "ya pasó hasta el regreso: cámbiale la hora" }
        if let inicio = instante(s.fechaInicioSolicitada), inicio < ahora { return "ya pasó tu hora de salida" }
        return nil
    }

    /// Al cambiar la hora se propone la siguiente media hora, con lo que iba a durar.
    static func horarioSugerido(_ s: SolicitudResumen, ahora: Date) -> (desde: Date, hasta: Date) {
        let media: TimeInterval = 1800
        let desde = Date(timeIntervalSince1970: (((ahora.timeIntervalSince1970 + 60) / media).rounded(.down) + 1) * media)
        var dura: TimeInterval = 7200
        if let inicio = instante(s.fechaInicioSolicitada), let fin = instante(s.fechaFinSolicitada), fin > inicio {
            dura = fin.timeIntervalSince(inicio)
        }
        return (desde, desde.addingTimeInterval(dura))
    }

    static func fallaDeHorario(desde: Date, hasta: Date, ahora: Date) -> String? {
        if desde.addingTimeInterval(60) < ahora { return "Esa hora de salida ya pasó." }
        if hasta <= desde { return "El regreso tiene que ser después de la salida." }
        return nil
    }

    /// Aprobada y sin salir: «Ya no lo ocupo» la deja libre para alguien más.
    static func seSuelta(_ s: SolicitudResumen) -> Bool { s.id > 0 && aprobada(s) && llano(s.entregaEstatus) == "pendiente" }

    /// Lo dice la API; con una vieja, la regla de siempre.
    static func puedeCancelar(_ s: SolicitudResumen) -> Bool { s.id > 0 && (s.puedeCancelar ?? s.pendiente) }

    /// Lo pedido sin lo que ya sale en la tarjeta de arriba.
    static func pendientes(_ filas: [SolicitudResumen], activa: AsignacionActiva?) -> [SolicitudResumen] {
        filas.filter { s in
            guard estado(s).viva else { return false }
            guard let activa, !activa.esInventario else { return true }
            return s.id != activa.id
        }
    }

    static func anteriores(_ filas: [SolicitudResumen]) -> [SolicitudResumen] { filas.filter { !estado($0).viva } }

    static func vaTarde(_ a: AsignacionActiva, ahora: Date) -> Bool {
        guard !a.requiereSalida, let fin = instante(a.fin) else { return false }
        return fin < ahora
    }

    /// «Te lo asignó Lizeth Antonio · «Lleva la escalera»».
    static func quienLoAsigno(_ por: String?, nota: String? = nil) -> String? {
        guard let por = conTexto(por) else { return nil }
        return ["Te lo asignó \(por)", conTexto(nota).map { "«\($0)»" }].compactMap { $0 }.joined(separator: " · ")
    }

    // MARK: Pedir

    /// Salida y regreso de entrada: el día de la actividad si es otro; si no, la siguiente media hora y las seis de la tarde, o la
    /// entrega de la actividad si es hoy más tarde (en la noche proponía regresar al día siguiente y apartaba la unidad de más).
    static func fechasSugeridas(fechaDeActividad: String?, ahora: Date) -> (sale: Date, regresa: Date) {
        if let otroDia = AsignarReglas.fechasDeActividad(fechaDeActividad, ahora: ahora) { return otroDia }
        if let entrega = entregaDeHoy(fechaDeActividad, ahora: ahora) { return (salidaSugerida(ahora: ahora), entrega) }
        return manana(ahora: ahora) ?? (salidaSugerida(ahora: ahora), regresoSugerido(ahora: ahora))
    }

    /// De noche o de madrugada nadie sale en media hora: se propone la mañana que sigue, de nueve a seis.
    private static func manana(ahora: Date) -> (sale: Date, regresa: Date)? {
        let hora = calendario.component(.hour, from: ahora)
        guard hora >= 20 || hora < 7 else { return nil }
        let hoy = calendario.startOfDay(for: ahora)
        guard let dia = hora >= 20 ? calendario.date(byAdding: .day, value: 1, to: hoy) : hoy,
              let sale = calendario.date(bySettingHour: 9, minute: 0, second: 0, of: dia),
              let regresa = calendario.date(bySettingHour: 18, minute: 0, second: 0, of: dia)
        else { return nil }
        return (sale, regresa)
    }

    /// La entrega de hoy, a la media hora siguiente, si cae después de las seis y deja al menos media hora de uso.
    private static func entregaDeHoy(_ fecha: String?, ahora: Date) -> Date? {
        guard let d = instante(fecha), calendario.isDate(d, inSameDayAs: ahora), calendario.component(.hour, from: d) >= 18 else { return nil }
        let media: TimeInterval = 30 * 60
        let fin = Date(timeIntervalSince1970: (d.timeIntervalSince1970 / media).rounded(.up) * media)
        return fin >= ahora.addingTimeInterval(3600) ? fin : nil
    }

    /// Primero lo libre, luego por nombre.
    static func ordenar(_ filas: [VehiculoPedible]) -> [VehiculoPedible] {
        filas.sorted { a, b in
            let (la, lb) = (a.disponible == true, b.disponible == true)
            return la != lb ? la : llano(a.nombre) < llano(b.nombre)
        }
    }

    static func nombre(_ v: VehiculoPedible) -> String { conTexto(v.nombre) ?? "Vehículo \(v.id)" }

    static let libres = "Libres"
    static let noLibres = "Afuera, apartados o en revisión"

    /// Lo que dice la fila del vehículo mientras no hay uno elegido (web: `rotuloDeApoyo`). `flotilla` es `nil` mientras carga.
    static func sinVehiculo(_ flotilla: [VehiculoPedible]?, fallo: Bool) -> String {
        guard let flotilla else { return fallo ? "No cargaron" : "Cargando…" }
        return flotilla.isEmpty ? "Sin vehículos" : "Elige el vehículo"
    }

    /// La lista para elegir, en dos grupos: lo libre y lo demás, que también se puede apartar para después. `consulta` busca por
    /// nombre o placas.
    static func paraElegir(_ flotilla: [VehiculoPedible], _ consulta: String) -> (libres: [VehiculoPedible], otros: [VehiculoPedible]) {
        let q = llano(consulta)
        let visibles = q.isEmpty ? flotilla : flotilla.filter { llano("\($0.nombre ?? "") \($0.placas ?? "")").contains(q) }
        let orden = ordenar(visibles)
        let esLibre: (VehiculoPedible) -> Bool = { $0.disponible == true && $0.enRevision != true }
        return (orden.filter(esLibre), orden.filter { !esLibre($0) })
    }

    /// Las que hoy no se pueden sacar: antes desaparecían de la pantalla sin decir por qué.
    /// `yaArriba`: las que quien gestiona ya ve en «Prestados y apartados»; cada unidad sale una vez.
    static func noDisponibles(_ flotilla: [VehiculoPedible], disponibles: [Int], activa: Int?, yaArriba: Set<Int> = []) -> [VehiculoPedible] {
        ordenar(flotilla.filter { $0.disponible != true && !disponibles.contains($0.id) && $0.id != activa && !yaArriba.contains($0.id) })
    }

    /// «TXA-12-34 · afuera hasta mañana, 18:00», bajo el nombre de la unidad.
    static func porQueNo(_ v: VehiculoPedible, ahora: Date) -> String {
        [conTexto(v.placas), anda(v, ahora: ahora)].compactMap { $0 }.joined(separator: " · ")
    }

    /// «Frontier · TXA-12-34 · afuera hasta mañana, 18:00».
    static func opcion(_ v: VehiculoPedible, ahora: Date) -> String {
        [nombre(v), conTexto(v.placas), anda(v, ahora: ahora)].compactMap { $0 }.joined(separator: " · ")
    }

    private static func anda(_ v: VehiculoPedible, ahora: Date) -> String? {
        if v.enRevision == true {
            return "en revisión"
        } else if v.disponible == true {
            return nil
        } else if let hasta = instante(v.ocupadoHasta) {
            return "afuera hasta \(momento(hasta, ahora: ahora))"
        } else if instante(v.apartadoDesde) != nil {
            return "apartado \(periodo(v.apartadoDesde, v.apartadoHasta, ahora: ahora))"
        } else {
            return "afuera"
        }
    }

    /// No lo impide: avisa que quizá no se pueda.
    static func aviso(_ v: VehiculoPedible?, sale: Date, ahora: Date, asigna: Bool = false, regresa: Date? = nil) -> String? {
        guard let v else { return nil }
        if v.enRevision == true {
            return asigna
                ? "\(nombre(v)) está en revisión. Asígnalo solo si ya se puede manejar."
                : "\(nombre(v)) está en revisión. Puedes pedirlo; quien aprueba te dice si ya estará listo."
        }
        if let desde = instante(v.apartadoDesde) {
            // Ya es de otra persona en ese rato: se dice antes de mandarla, no después de que la rechacen.
            let hasta = instante(v.apartadoHasta)
            guard (regresa ?? sale) > desde, hasta.map({ sale < $0 }) ?? true else { return nil }
            return "\(nombre(v)) está apartado \(periodo(v.apartadoDesde, v.apartadoHasta, ahora: ahora)). Mueve las fechas o elige otro."
        }
        guard let libre = instante(v.ocupadoHasta), libre > sale else { return nil }
        return "\(nombre(v)) anda afuera hasta \(momento(libre, ahora: ahora)). Mueve la salida o elige otro."
    }

    /// Si la unidad está ocupada a esa hora, desde cuándo se puede (a los 5 minutos siguientes); `nil` si no choca o no se sabe.
    static func libreDesde(_ v: VehiculoPedible?, sale: Date, ahora: Date, regresa: Date? = nil) -> Date? {
        guard let v, v.enRevision != true, aviso(v, sale: sale, ahora: ahora, regresa: regresa) != nil else { return nil }
        let libre = instante(v.apartadoDesde) != nil ? instante(v.apartadoHasta) : instante(v.ocupadoHasta)
        guard let libre, libre > ahora else { return nil }
        return Date(timeIntervalSince1970: (libre.timeIntervalSince1970 / 300).rounded(.up) * 300)
    }

    static func fallaDePeriodo(sale: Date, regresa: Date, ahora: Date) -> String? {
        if regresa <= sale { return "El regreso tiene que ser después de la salida." }
        if regresa <= ahora { return "La hora de regreso ya pasó." }
        return nil
    }

    /// Mover el regreso: `hasta` es el acordado hoy.
    static func fallaDeExtension(_ nueva: Date, hasta: String?, ahora: Date) -> String? {
        if nueva <= ahora { return "Esa hora ya pasó." }
        if let actual = instante(hasta), nueva <= actual { return "Tiene que ser después del regreso de hoy." }
        return nil
    }

    // MARK: Reportar

    struct TipoReporte: Hashable {
        let clave: String
        let etiqueta: String
        let ejemplo: String
    }

    static let tiposDeReporte = [
        TipoReporte(clave: "DANO", etiqueta: "Golpe", ejemplo: "Ej. raspón en la puerta derecha, lo vi al regresar"),
        TipoReporte(clave: "FALLA", etiqueta: "Falla", ejemplo: "Ej. se prende el testigo de frenos"),
        TipoReporte(clave: "MULTA", etiqueta: "Multa", ejemplo: "Ej. multa por velocidad en la autopista a Puebla"),
        TipoReporte(clave: "OTRO", etiqueta: "Otra cosa", ejemplo: "Cuenta qué pasó"),
    ]

    static func reporteListo(_ descripcion: String) -> Bool {
        descripcion.trimmingCharacters(in: .whitespacesAndNewlines).count >= minDescripcion
    }

    // MARK: Quien gestiona

    static func nombre(_ v: FilaVehiculo) -> String { conTexto(v.nombre) ?? "Vehículo \(v.id)" }

    static func placas(_ v: FilaVehiculo) -> String? { conTexto(v.placas) }

    static func afuera(_ v: FilaVehiculo) -> Bool { v.estado == "PRESTADO" }

    static func prestado(_ v: FilaVehiculo) -> Bool { afuera(v) || v.estado == "APARTADO" }

    /// Arriba lo que pide atención: va tarde, pide más tiempo; después lo que anda afuera y lo que está por salir.
    static func prestados(_ filas: [FilaVehiculo]) -> [FilaVehiculo] {
        func peso(_ v: FilaVehiculo) -> Int {
            if v.atrasado == true { return 0 }
            if v.extension != nil { return 1 }
            return afuera(v) ? 2 : 3
        }
        return filas.filter(prestado).sorted { (peso($0), llano($0.nombre)) < (peso($1), llano($1.nombre)) }
    }

    /// «2 de 3 libres ahora» y cuáles: arriba solo salía lo prestado. Nil sin unidades activas. La que está en revisión no
    /// cuenta, ni la que alguien ya pidió (`pedidas`): abajo «Disponibles» tampoco la suma.
    static func libres(_ filas: [FilaVehiculo], pedidas: Set<Int> = []) -> (titulo: String, cuales: String?)? {
        let activas = filas.filter { $0.estado != "INACTIVO" }
        guard !activas.isEmpty else { return nil }
        let disponibles = activas.filter { $0.estado == "DISPONIBLE" && $0.revision == nil }
        let libres = disponibles.filter { !pedidas.contains($0.id) }.map { nombre($0) }.sorted()
        let yaPedidas = disponibles.count - libres.count
        let enRevision = activas.filter { $0.revision != nil }.count
        let titulo = libres.isEmpty ? "Ninguna libre ahora" : "\(libres.count) de \(activas.count) \(libres.count == 1 ? "libre" : "libres") ahora"
        var partes: [String] = libres
        if yaPedidas > 0 { partes.append(yaPedidas == 1 ? "1 pedida" : "\(yaPedidas) pedidas") }
        if enRevision > 0 { partes.append("\(enRevision) en revisión") }
        return (titulo, partes.isEmpty ? nil : partes.joined(separator: " · "))
    }

    /// Lo mismo en una línea, para el pie de «Prestados y apartados»: «1 de 3 libre ahora: Hilux · 1 pedida».
    static func pieDeLibres(_ filas: [FilaVehiculo], pedidas: Set<Int> = []) -> String? {
        guard let resumen = libres(filas, pedidas: pedidas) else { return nil }
        guard let cuales = resumen.cuales else { return resumen.titulo }
        return "\(resumen.titulo): \(cuales)"
    }

    /// Todas las activas, como las ve quien pide: la que anda afuera se puede apartar para después.
    static func asignables(_ filas: [FilaVehiculo]) -> [VehiculoPedible] {
        filas.filter { $0.estado != "INACTIVO" }.map { v in
            VehiculoPedible(
                id: v.id,
                nombre: v.nombre,
                placas: v.placas,
                disponible: v.estado == "DISPONIBLE" && v.revision == nil,
                enRevision: v.revision != nil,
                ocupadoHasta: afuera(v) ? v.hasta : nil,
                apartadoDesde: v.estado == "APARTADO" ? v.desde : nil,
                apartadoHasta: v.estado == "APARTADO" ? v.hasta : nil
            )
        }
    }

    /// Apartada, y ya pasó la hora de recogerla: lo que sigue es entregarla (o cancelar).
    static func faltaEntregar(_ v: FilaVehiculo, ahora: Date = NxClock.now) -> Bool {
        v.estado == "APARTADO" && v.atrasado != true && v.extension == nil && FlotillaRules.sinRecoger(inicio: instante(v.desde), ahora: ahora)
    }

    /// Apartada y sale hoy (o ya debía): Inicio dice «por entregar hoy» y aquí tiene que estar el botón.
    static func tocaEntregar(_ v: FilaVehiculo, ahora: Date = NxClock.now) -> Bool {
        guard v.estado == "APARTADO", v.atrasado != true, v.extension == nil, let sale = instante(v.desde) else { return false }
        return sale < ahora || calendario.isDate(sale, inSameDayAs: ahora)
    }

    /// Antes de pedir otro: el que ya trae, tiene apartado o espera respuesta. nil si no tiene ninguno. Se avisa, no se impide.
    static func yaTengo(_ activa: AsignacionActiva?, solicitudes: [SolicitudResumen]) -> String? {
        if let nombre = activa?.vehiculo?.nombre.nilSiVacio {
            return activa?.requiereSalida == true ? "Ya tienes apartado: \(nombre)." : "Ya traes: \(nombre)."
        }
        let apartada = solicitudes.first { $0.estatusAprobacion == "Aprobado" && $0.entregaEstatus == "Pendiente" }
        if let nombre = apartada?.nombreVehiculo?.nilSiVacio { return "Ya tienes apartado: \(nombre)." }
        let pedida = solicitudes.first { $0.estatusAprobacion == "Pendiente" }
        return pedida?.nombreVehiculo?.nilSiVacio.map { "Ya pediste: \($0). Falta que te contesten." }
    }

    /// «Tornado: póliza vencida el 8 ene» si es una; «2 unidades con papeles por renovar» si son más. nil si todo está al día.
    static func papelesPorRenovar(_ filas: [FilaVehiculo]) -> String? {
        let urgen = filas.filter { !($0.papel?.texto ?? "").isEmpty }
        guard let uno = urgen.first else { return nil }
        if urgen.count > 1 { return "\(urgen.count) unidades con papeles por renovar" }
        let texto = uno.papel?.texto ?? ""
        return "\(nombre(uno)): \(texto.prefix(1).lowercased())\(texto.dropFirst())"
    }

    /// «No ha salido: 29 min tarde». nil si va a tiempo.
    static func tardeDeSalida(_ v: FilaVehiculo, ahora: Date = NxClock.now) -> String? {
        guard faltaEntregar(v, ahora: ahora), let sale = instante(v.desde) else { return nil }
        let minutos = Int(ahora.timeIntervalSince(sale) / 60)
        return "No ha salido: \(NxFormat.duracion(minutos: minutos)) tarde"
    }

    static func estado(_ v: FilaVehiculo, ahora: Date = NxClock.now) -> (texto: String, tono: NxTone) {
        if v.atrasado == true { return ("Va tarde", .danger) }
        if v.extension != nil { return ("Pide más tiempo", .warning) }
        if afuera(v) { return ("Prestado", .info) }
        // Ya pasó su hora y la unidad sigue apartada: alguien más la puede necesitar.
        if v.estado == "APARTADO" { return FlotillaRules.sinRecoger(inicio: instante(v.desde), ahora: ahora) ? ("Sin recoger", .warning) : ("Por recoger", .info) }
        if v.revision != nil { return ("En revisión", .warning) }
        return ("Disponible", .success)
    }

    /// El acceso «Pedir vehículo» de Inicio: Vehículos abre directo la hoja.
    @MainActor static var pedirAlAbrir = false

    /// «Oscar Muñoz · regresa hoy, 18:00» o, si no lo han recogido, «Oscar Muñoz · sale hoy, 12:55».
    static func resumen(_ v: FilaVehiculo, ahora: Date) -> String {
        let cuando: String
        if v.estado == "APARTADO", let sale = instante(v.desde) {
            // Todavía no lo recogen: primero cuándo sale, y hasta cuándo queda ocupada.
            let salida = (sale < ahora ? "debía salir " : "sale ") + momento(sale, ahora: ahora)
            if let fin = instante(v.hasta) {
                let regreso = calendario.isDate(sale, inSameDayAs: fin) ? hora(fin) : momento(fin, ahora: ahora)
                cuando = "\(salida) · regresa \(regreso)"
            } else {
                cuando = salida
            }
        } else if let fin = instante(v.hasta) {
            cuando = (v.atrasado == true ? "debía regresar " : "regresa ") + momento(fin, ahora: ahora)
        } else {
            cuando = "sin fecha de regreso"
        }
        return [conTexto(v.conQuien?.nombre), cuando].compactMap { $0 }.joined(separator: " · ")
    }

    /// La persona elegida ya trae otra unidad: se avisa, no se impide.
    static func yaTrae(_ filas: [FilaVehiculo], vehiculoId: Int?, personaId: Int?) -> String? {
        guard let personaId else { return nil }
        return filas.first { $0.id != vehiculoId && $0.conQuien?.id == personaId }.map { nombre($0) }
    }

    /// Registrar por quien lo trae la salida o el regreso. Sin préstamo (salida directa del inventario) el regreso va contra la unidad.
    static func accion(_ v: FilaVehiculo, devolucion: Bool) -> ChecklistVehiculoAccion? {
        let prestamo = v.prestamoId.flatMap { $0 > 0 ? $0 : nil }
        if devolucion {
            return afuera(v) ? .devolucion(asignacion: prestamo ?? v.id, inventario: prestamo == nil) : nil
        }
        guard v.estado == "APARTADO", let prestamo else { return nil }
        return .salida(asignacion: prestamo, inventario: false)
    }
}
