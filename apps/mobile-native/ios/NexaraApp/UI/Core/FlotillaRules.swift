import Foundation

/// Reglas de la vista de dirección de Vehículos: espejo de `FlotillaRules.kt` de Android y de
/// `apps/web/lib/vehiculos-ficha.ts` (`repartoDelMes`, `textoServicio`, `fechaCorta`).
///
/// El CEO no pide vehículos: en vez de «Solicitar» y «Registrar salida» ve quién trae cada uno y lo que cuesta.
///
/// Glosario único de Vehículos (SISTEMA-APPS, ronda 5): **En uso** (siempre el verde de marca) · **Disponible** ·
/// **Devuelto**; las acciones se llaman «Registrar salida» y «Registrar regreso» (no «Salida» / «Regreso» sueltas ni
/// «Fuera»).
enum FlotillaRules {
    private static let meses = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]
    private static let mesesCortos = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    // MARK: Mes

    private static func partes(_ mes: String) -> (anio: Int, numero: Int)? {
        let trozos = mes.split(separator: "-")
        guard trozos.count == 2, let anio = Int(trozos[0]), let numero = Int(trozos[1]), (1...12).contains(numero) else {
            return nil
        }
        return (anio, numero)
    }

    /// El mes en curso en hora de México, como `2026-11`.
    static func mesDeHoy(_ ahora: Date = NxClock.now) -> String {
        let c = FechaMexico.calendario.dateComponents([.year, .month], from: ahora)
        return String(format: "%04d-%02d", c.year ?? 0, c.month ?? 1)
    }

    /// `2026-11` → «Noviembre 2026».
    static func nombreMes(_ mes: String) -> String {
        guard let p = partes(mes) else { return mes }
        let nombre = meses[p.numero - 1]
        return "\(nombre.prefix(1).uppercased())\(nombre.dropFirst()) \(p.anio)"
    }

    static func mesAnterior(_ mes: String) -> String {
        guard let p = partes(mes) else { return mes }
        return p.numero == 1 ? String(format: "%04d-12", p.anio - 1) : String(format: "%04d-%02d", p.anio, p.numero - 1)
    }

    static func mesSiguiente(_ mes: String) -> String {
        guard let p = partes(mes) else { return mes }
        return p.numero == 12 ? String(format: "%04d-01", p.anio + 1) : String(format: "%04d-%02d", p.anio, p.numero + 1)
    }

    // MARK: Textos

    /// Dinero en renglones: SIEMPRE con centavos y un solo estilo en toda la pantalla («$2,988.00»).
    /// Sin dato es «—», no cero.
    static func pesos(_ valor: Double?) -> String {
        guard let valor else { return "—" }
        return NxFormat.mxn(valor)
    }

    /// Lo mismo que `pesos` (se conserva el nombre para quien aún lo llama).
    static func pesos2(_ valor: Double?) -> String { pesos(valor) }

    /// Dinero en un resumen: con centavos y la moneda («$5,089.40 MXN»).
    static func pesosResumen(_ valor: Double?) -> String {
        guard let valor else { return "—" }
        return NxFormat.mxnResumen(valor)
    }

    static func km(_ valor: Double?) -> String {
        guard let valor else { return "—" }
        return GasolinaRules.agrupado(String(format: "%.0f", valor)) + " km"
    }

    /// Reestructura 7.5, misma frase que la web: «En los últimos 3 tanques (1,290 km) gastó $3,675.00 de gasolina; al
    /// rendimiento oficial habrían sido $2,654.00: $1,021.00 de más.»
    static func gasolinaContraOficial(_ g: GasolinaContraOficial) -> String {
        let tanques = g.tanques == 1 ? "En el último tanque" : "En los últimos \(g.tanques) tanques"
        let base = "\(tanques) (\(km(g.km))) gastó \(pesos(g.gastoReal)) de gasolina; al rendimiento oficial habrían sido \(pesos(g.gastoEsperado))"
        let diferencia = (g.diferencia * 100).rounded() / 100
        if diferencia > 0 { return base + ": \(pesos(diferencia)) de más." }
        if diferencia < 0 { return base + ": \(pesos(-diferencia)) de menos." }
        return base + ": lo mismo."
    }

    static func kmPorLitro(_ valor: Double?) -> String {
        guard let valor else { return "—" }
        return String(format: "%.1f km/L", valor)
    }

    static func litros(_ valor: Double?) -> String {
        guard let valor else { return "—" }
        return "\(GasolinaRules.textoCrudo(valor)) L"
    }

    /// `2026-10-28…` → «28 oct». No pasa por fecha: un día sin hora se correría en México.
    static func fechaCorta(_ iso: String?) -> String {
        let trozos = (iso ?? "").prefix(10).split(separator: "-")
        guard trozos.count == 3, let mes = Int(trozos[1]), (1...12).contains(mes), let dia = Int(trozos[2]) else {
            return "—"
        }
        return "\(dia) \(mesesCortos[mes - 1])"
    }

    /// «En 7,540 km», «Vencido por 320 km» o la fecha, si solo va por tiempo.
    static func textoServicio(_ p: ProximoServicioFicha?) -> String {
        guard let p else { return "Sin programa" }
        if let faltan = p.faltanKm {
            return faltan < 0 ? "Vencido por \(km(-faltan))" : "En \(km(faltan))"
        }
        if let fecha = p.fecha {
            return "\(p.estado == "VENCIDO" ? "Venció" : "El") \(fechaCorta(fecha))"
        }
        return "Sin programa"
    }

    /// Quién lo trae, y si no, en qué está.
    static func quienLoTrae(_ v: VehiculoFlota, ahora: Date = NxClock.now) -> String {
        if let conductor = v.conductor?.nombre, !conductor.isEmpty {
            guard let regresa = instante(v.proximaDevolucion) else { return "Lo trae \(conductor)" }
            return "Lo trae \(conductor) · \(regresa < ahora ? "debía regresar" : "regresa") \(PrestamosReglas.momento(regresa, ahora: ahora))"
        }
        if let para = v.apartadaPara, !para.isEmpty {
            if let sale = instante(v.apartadaDesde), sale >= ahora || sinRecoger(inicio: sale, ahora: ahora) { return "Apartada para \(para) · \(sale < ahora ? "debía salir" : "sale") \(PrestamosReglas.momento(sale, ahora: ahora))" }
            if let hasta = instante(v.apartadaHasta) { return "Apartada para \(para) · hasta \(PrestamosReglas.momento(hasta, ahora: ahora))" }
            return "Apartada para \(para)"
        }
        if let quien = v.pedidaPor, !quien.isEmpty {
            guard let para = periodoPedido(v, ahora: ahora) else { return "La pidió \(quien)" }
            return "La pidió \(quien) · \(para)"
        }
        if v.disponible { return textoDisponible }
        return v.estatus.isEmpty ? "Sin asignar" : v.estatus
    }

    private static func instante(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        return FechaMexico.leer(iso)?.fecha
    }

    /// Aviso de la unidad que se atrasó: la trae alguien que ya debía regresarla, o quien la apartó no ha pasado por ella.
    static func atraso(_ v: VehiculoFlota, ahora: Date = NxClock.now) -> String? {
        if v.conductor?.nombre.isEmpty == false {
            return instante(v.proximaDevolucion).map { $0 < ahora } == true ? "Sin regresar" : nil
        }
        if v.apartadaPara?.isEmpty == false {
            return sinRecoger(inicio: instante(v.apartadaDesde), ahora: ahora) ? "Sin recoger" : nil
        }
        return nil
    }

    /// Para cuándo la pidieron: «hoy, de 19:34 a 23:28». `nil` si no llegan las fechas (un servidor anterior no las manda en la flotilla).
    private static func periodoPedido(_ v: VehiculoFlota, ahora: Date) -> String? {
        if PrestamosReglas.instante(v.pedidaDesde) == nil, PrestamosReglas.instante(v.pedidaHasta) == nil { return nil }
        return PrestamosReglas.periodo(v.pedidaDesde, v.pedidaHasta, ahora: ahora)
    }

    /// La unidad pedida y sin decidir cuya hora ya pasó: el mismo aviso de su solicitud. `nil` si alguien la trae o está apartada: eso manda.
    static func avisoDePedida(_ v: VehiculoFlota, ahora: Date = NxClock.now) -> String? {
        if v.conductor?.nombre.isEmpty == false || v.apartadaPara?.isEmpty == false { return nil }
        guard v.pedidaPor?.isEmpty == false else { return nil }
        return fechasVencidas(inicio: v.pedidaDesde, fin: v.pedidaHasta, ahora: ahora)
    }

    // MARK: Glosario de Vehículos

    static let textoEnUso = "En uso"
    static let textoDisponible = "Disponible"
    static let textoDevuelto = "Devuelto"
    static let accionRegistrarSalida = "Registrar salida"
    static let accionRegistrarRegreso = "Registrar regreso"

    /// A qué actividad va la unidad que traigo (lo que `GET vehicles/mis-vehiculos` manda en `activa.actividad`):
    /// «NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul», con lo que haya. El API manda el nombre del PROYECTO,
    /// no el del cliente: no se inventa. `nil` si no hay actividad (una salida directa de inventario no la tiene).
    static func actividadDeLaUnidad(_ actividad: ActividadDeViaje?) -> String? {
        guard let actividad else { return nil }
        func limpio(_ texto: String?) -> String? {
            let recortado = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return recortado.isEmpty ? nil : recortado
        }
        let partes = [limpio(actividad.folio), limpio(actividad.titulo), limpio(actividad.proyecto)].compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// La línea que va bajo el nombre de la unidad en uso: «Va a NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul».
    static func destinoDeLaUnidad(_ actividad: ActividadDeViaje?) -> String? {
        actividadDeLaUnidad(actividad).map { "Va a \($0)" }
    }

    /// El chip de una fila de la flotilla de dirección: «En uso» (verde de marca) si alguien la trae; «Disponible» si
    /// está libre; si no, el estado que mande el servidor.
    static func estadoDeFlotilla(_ v: VehiculoFlota, ahora: Date = NxClock.now) -> EstadoMostrado {
        if let atraso = atraso(v, ahora: ahora) { return EstadoMostrado(texto: atraso, tono: .aviso) }
        if let conductor = v.conductor?.nombre, !conductor.isEmpty {
            return EstadoMostrado(texto: textoEnUso, tono: .marca)
        }
        if v.apartadaPara?.isEmpty == false {
            return EstadoMostrado(texto: "Por recoger", tono: .info)
        }
        if v.pedidaPor?.isEmpty == false { return EstadoMostrado(texto: "Por aprobar", tono: .aviso) }
        if v.disponible { return EstadoMostrado(texto: textoDisponible, tono: .neutro) }
        let crudo = v.estatus.trimmingCharacters(in: .whitespacesAndNewlines)
        return EstadoMostrado(texto: crudo.isEmpty ? "Sin asignar" : NxStatusText.label(crudo), tono: .neutro)
    }

    // MARK: Lo que se pinta en las tarjetas de «Vehículos»

    /// Fecha y hora para una tarjeta: «2 dic, 18:41» (24 h, hora de México; con año solo si no es el
    /// actual). `nil` si no hay fecha.
    static func fechaHora(iso: String?, ahora: Date = NxClock.now) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty, texto != "null" else { return nil }
        guard let leida = FechaMexico.leer(texto) else { return texto }
        return leida.soloDia ? NxFormat.day(leida.fecha, now: ahora) : NxFormat.dayTime(leida.fecha, now: ahora)
    }

    /// «Hoy, de 18:41 a 23:10» · «De hoy, 18:41 a mañana, 02:41»: las mismas palabras que la solicitud y que Aprobaciones
    /// (`PrestamosReglas.periodo`; las dos fechas con flecha eran otro formato más). `nil` si no hay ninguna punta.
    static func rango(inicio: String?, fin: String?, ahora: Date = NxClock.now) -> String? {
        guard PrestamosReglas.instante(inicio) != nil || PrestamosReglas.instante(fin) != nil else { return nil }
        let texto = PrestamosReglas.periodo(inicio, fin, ahora: ahora)
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    /// «48,210 km»: miles con coma.
    static func kmEnteros(_ valor: Int) -> String { NxFormat.km(Double(valor)) }

    /// «Salió con 48,210 km · Combustible 75 %»; `nil` si no hay ninguno de los dos datos.
    static func resumenDeSalida(km: Int?, combustiblePct: Int?) -> String? {
        let texto = [
            km.map { "Salió con \(kmEnteros($0))" },
            combustiblePct.map { "Combustible \(NxFormat.percent($0))" },
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
        return texto.isEmpty ? nil : texto
    }

    /// «63,120 km · Combustible 50 %» de una unidad libre; `nil` si no hay ninguno de los dos datos.
    static func resumenDeUnidad(km: Int?, combustiblePct: Int?) -> String? {
        let texto = [
            km.map { kmEnteros($0) },
            combustiblePct.map { "Combustible \(NxFormat.percent($0))" },
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
        return texto.isEmpty ? nil : texto
    }

    /// Nivel del medidor de combustible (paridad Android ronda 7): rojo con 25 % o menos, ámbar hasta 50 %,
    /// verde arriba de eso.
    enum NivelDeCombustible: Equatable { case bajo, medio, bien }

    static func nivelDeCombustible(_ pct: Int) -> NivelDeCombustible {
        if pct <= 25 { return .bajo }
        if pct <= 50 { return .medio }
        return .bien
    }

    /// Lo que lee VoiceOver: «Combustible 75 %» o, si está bajo, «Combustible 20 %, bajo: carga antes de salir».
    static func etiquetaDeCombustible(_ pct: Int) -> String {
        let base = "Combustible \(NxFormat.percent(pct))"
        return nivelDeCombustible(pct) == .bajo ? base + ", bajo: carga antes de salir" : base
    }

    /// Color de un estado, en vocabulario propio (la pantalla lo traduce a `NxTone`).
    enum Tono: Equatable {
        case exito, aviso, info, marca, neutro
    }

    /// Lo que dice el chip de un vehículo: su estado REAL, no de dónde vino. «Solicitud» ya no
    /// sale sobre un vehículo en uso.
    struct EstadoMostrado: Equatable {
        let texto: String
        let tono: Tono
    }

    /// El vehículo que traigo: «En uso» si ya salió y falta regresarlo; «Por recoger» si
    /// todavía falta la salida.
    static func estadoDeAsignacion(requiereSalida: Bool, requiereDevolucion: Bool, sinRecoger: Bool = false) -> EstadoMostrado {
        if requiereDevolucion { return EstadoMostrado(texto: textoEnUso, tono: .marca) }
        if requiereSalida && sinRecoger { return EstadoMostrado(texto: "Sin recoger", tono: .aviso) }
        if requiereSalida { return EstadoMostrado(texto: "Por recoger", tono: .marca) }
        return EstadoMostrado(texto: "Asignado", tono: .neutro)
    }

    /// Ya pasó la hora de salida (con 15 minutos de gracia) y nadie ha registrado que salió.
    static func sinRecoger(inicio: Date?, ahora: Date) -> Bool {
        guard let inicio else { return false }
        return inicio.addingTimeInterval(15 * 60) < ahora
    }

    /// ¿Hay una solicitud MÍA todavía sin decidir para esta unidad? Se cruza por placas (o por
    /// nombre si no hay placas), porque `mis-vehiculos` no manda el id del vehículo en la solicitud.
    static func tieneSolicitudPendiente(_ vehiculo: VehiculoFlota, solicitudes: [SolicitudResumen]) -> Bool {
        func limpio(_ texto: String?) -> String {
            (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        }
        let placas = limpio(vehiculo.placas)
        let nombre = limpio(vehiculo.nombre)
        return solicitudes.contains { solicitud in
            guard !solicitud.aprobada && !solicitud.rechazada && !solicitud.cancelada else { return false }
            let suyas = limpio(solicitud.placasVehiculo)
            if !placas.isEmpty && !suyas.isEmpty { return placas == suyas }
            return !nombre.isEmpty && nombre == limpio(solicitud.nombreVehiculo)
        }
    }

    /// El estado de una unidad de la lista de libres: «Disponible», «En uso», «En mantenimiento»…
    /// y «Solicitud pendiente» solo cuando de verdad hay una solicitud pendiente de esa unidad.
    static func estadoDeUnidad(_ vehiculo: VehiculoFlota, solicitudes: [SolicitudResumen]) -> EstadoMostrado {
        if vehiculo.disponible && tieneSolicitudPendiente(vehiculo, solicitudes: solicitudes) {
            return EstadoMostrado(texto: "Solicitud pendiente", tono: .aviso)
        }
        let crudo = vehiculo.estatus.trimmingCharacters(in: .whitespacesAndNewlines)
        let texto = crudo.isEmpty ? (vehiculo.disponible ? textoDisponible : "Sin estado") : NxStatusText.label(crudo)
        switch texto {
        // «Disponible» va neutro: el verde de marca es de «En uso» (como en Android).
        case "Disponible": return EstadoMostrado(texto: texto, tono: .neutro)
        case "En uso": return EstadoMostrado(texto: texto, tono: .marca)
        case "En mantenimiento": return EstadoMostrado(texto: texto, tono: .aviso)
        default: return EstadoMostrado(texto: texto, tono: .neutro)
        }
    }

    // MARK: Solicitudes y altas

    /// Lo que todavía se puede decidir: el servidor rechaza lo que ya está `Aprobado`, `Rechazado` o `Cancelado`
    /// (quien la pidió pudo retirarla).
    static func porAprobar(_ solicitudes: [SolicitudPorAprobar]) -> [SolicitudPorAprobar] {
        solicitudes.filter { solicitud in
            let estatus = solicitud.estatusAprobacion.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            return !["aprobado", "aprobada", "rechazado", "rechazada", "cancelado", "cancelada"].contains(estatus)
        }
    }

    /// El vehículo pedido, con lo que traiga la solicitud o la unidad ligada.
    static func vehiculoDe(_ solicitud: SolicitudPorAprobar) -> String {
        let nombre = solicitud.vehiculo?.nombre.nilSiVacio ?? solicitud.nombreVehiculo?.nilSiVacio
        let placas = solicitud.vehiculo?.placas?.nilSiVacio ?? solicitud.placasVehiculo?.nilSiVacio
        let partes = [nombre, placas].compactMap { $0 }
        return partes.isEmpty ? "Vehículo sin nombre" : partes.joined(separator: " · ")
    }

    /// El mismo aviso de Aprobaciones (API `salidaVencida`): aprobar una salida que ya pasó deja un préstamo que nadie recoge a tiempo.
    static func fechasVencidas(inicio: String?, fin: String?, ahora: Date) -> String? {
        if let regreso = PrestamosReglas.instante(fin), regreso < ahora { return "Las fechas que pide ya pasaron" }
        if let salida = PrestamosReglas.instante(inicio), salida < ahora { return "La hora de salida que pide ya pasó" }
        return nil
    }

    /// El botón que aprueba una solicitud. Con la hora de salida vencida el servidor empieza el préstamo al aprobarlo, y se dice;
    /// `nil` si ya pasó hasta el regreso: no hay nada que prestar, solo queda rechazarla.
    static func textoAprobar(inicio: String?, fin: String?, ahora: Date, faltaLaFinal: Bool) -> String? {
        if let regreso = PrestamosReglas.instante(fin), regreso < ahora { return nil }
        if faltaLaFinal { return "Dar firma final" }
        return fechasVencidas(inicio: inicio, fin: fin, ahora: ahora) == nil ? "Aprobar" : "Aprobar desde ahora"
    }

    static func quienPide(_ solicitud: SolicitudPorAprobar) -> String {
        solicitud.solicitante?.nombre.nilSiVacio ?? "Sin persona registrada"
    }

    /// «Da de alta unidades»: la gestora de vehículos (Lizeth) y dirección, como en la web. Iván y los mandos de operaciones
    /// solo corrigen las que ya están.
    static func daDeAltaUnidades(esSuperAdmin: Bool, permisos: [String]) -> Bool {
        esSuperAdmin || permisos.contains("vehicles.create")
    }

    /// El vacío de quien usa vehículos, según lo que puede hacer al respecto.
    static func vacioSinVehiculos(daDeAlta: Bool) -> String {
        daDeAlta
            ? "Todavía no hay unidades disponibles. Da de alta la primera y aquí aparece para registrar su salida."
            : "No traes vehículo y ahora no hay unidades disponibles. Cuando haya una, aquí puedes registrar su salida."
    }

    // MARK: A dónde se fue el dinero

    struct RenglonGasto: Identifiable, Hashable {
        var id: String { nombre }
        let nombre: String
        let nota: String
        let km: Double?
        let importe: Double
        var pct: Int = 0
    }

    /// Lo que vale cero no se pinta.
    static func repartoDelMes(_ r: RepartoMes?) -> [RenglonGasto] {
        guard let r else { return [] }
        let crudos = [
            RenglonGasto(nombre: "A proyectos", nota: "Se carga al proyecto", km: r.proyectos?.km, importe: r.proyectos?.importe ?? 0),
            RenglonGasto(nombre: "A cotizaciones sin proyecto", nota: "Se carga al proyecto si se gana; si no, es gasto de venta", km: r.cotizaciones?.km, importe: r.cotizaciones?.importe ?? 0),
            RenglonGasto(nombre: "Oficina", nota: "Trámites y compras: gasto general", km: r.oficina?.km, importe: r.oficina?.importe ?? 0),
            RenglonGasto(nombre: "Sin ligar", nota: "Falta decir a qué trabajo fue", km: r.sinLigar?.km, importe: r.sinLigar?.importe ?? 0),
            RenglonGasto(nombre: "Parado", nota: "Seguro y dinero invertido aunque no salga: gasto general", km: nil, importe: r.parado ?? 0),
        ]
        let total = crudos.reduce(0) { $0 + $1.importe }
        guard total > 0 else { return [] }
        return crudos.filter { $0.importe > 0 }.map { renglon in
            var conPct = renglon
            conPct.pct = Int((renglon.importe / total * 100).rounded())
            return conPct
        }
    }
}
