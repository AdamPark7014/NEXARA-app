import SwiftUI

// MARK: - Actividades «Obra» (21-12-2026): reglas puras de la presentación premium
//
// La lista «Mis actividades» con su actividad protagonista, la hoja de Filtros, la Ruta del día y la ficha de actividad
// se pintan en otros archivos (`Actividades…`, `ActividadFicha…`); aquí viven solo las decisiones que no necesitan
// pantalla y que se prueban en `ActividadesPremiumTests`: qué filtros hay y qué actividades dejan pasar, cuál es la
// protagonista, qué paradas lleva la ruta y cómo se dicen la distancia y los textos de la tarjeta.
//
// Nada de esto cambia datos ni acciones: la lista sigue saliendo de `GET me/activities`, el lugar de `GET activities/:id`
// (`destino {direccion, lat, lng}`) y la acción principal de `ActividadesUx.primaryAction`.
enum ActividadesPremiumReglas {
    /// El dibujo de color de una fila (maqueta 21-12, igual que Android): traslado → operativo, con proyecto → barras,
    /// con cliente → servicios; lo demás → actividades.
    static func dibujo(_ a: MyActivityItem) -> String {
        let titulo = (a.titulo ?? "").lowercased()
        if titulo.contains("traslado") { return "operativo" }
        if let p = a.proyecto, !p.trimmingCharacters(in: .whitespaces).isEmpty { return "barras" }
        if let c = a.cliente, !c.trimmingCharacters(in: .whitespaces).isEmpty { return "servicios" }
        return "actividades"
    }


    // MARK: Filtros (hoja «Filtros»)

    /// Estado de la actividad: sale del reloj de quien la tiene (`enCurso`, `enPausa`) y de la lista donde vive.
    enum Estado: String, CaseIterable, Equatable {
        case todas, enCurso, pendientes, enPausa, hechas

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .enCurso: return "En curso"
            case .pendientes: return "Pendientes"
            case .enPausa: return "En pausa"
            case .hechas: return "Hechas"
            }
        }
    }

    enum Prioridad: String, CaseIterable, Equatable {
        case todas, urgente, normal

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .urgente: return "Urgente"
            case .normal: return "Normal"
            }
        }
    }

    /// Cuándo toca la actividad: sin filtro, hoy o esta semana (lunes a domingo, hora de México).
    enum Fecha: String, CaseIterable, Equatable {
        case cualquiera, hoy, estaSemana

        var etiqueta: String {
            switch self {
            case .cualquiera: return "Cualquier día"
            case .hoy: return "Hoy"
            case .estaSemana: return "Esta semana"
            }
        }
    }

    /// De cuál de las tres listas de `GET me/activities` viene la actividad.
    enum Lista: Equatable {
        case cola, seguimiento, hechas
    }

    struct Filtros: Equatable {
        var estado: Estado = .todas
        var prioridad: Prioridad = .todas
        /// El tipo tal como se lee en la lista («Servicio», «Obra»…); nil = cualquiera.
        var tipo: String? = nil
        /// Lo escrito en «Buscar cliente».
        var cliente: String = ""
        var fecha: Fecha = .cualquiera

        var clienteLimpio: String { cliente.trimmingCharacters(in: .whitespacesAndNewlines) }

        /// Cuántos criterios están puestos (el punto del botón de filtros y «Limpiar»).
        var cantidad: Int {
            var total = 0
            if estado != .todas { total += 1 }
            if prioridad != .todas { total += 1 }
            if tipo != nil { total += 1 }
            if !clienteLimpio.isEmpty { total += 1 }
            if fecha != .cualquiera { total += 1 }
            return total
        }

        var hayFiltros: Bool { cantidad > 0 }
    }

    /// El tipo de la actividad en palabras (sin el nombre propio de las tareas: «Tarea», no «Tarea · Pintar rack»).
    static func tipoDe(_ a: MyActivityItem) -> String {
        CoreStatusUI.kind(a.coreKind)
    }

    /// Los tipos que de verdad hay en la lista cargada, en orden alfabético: la hoja no ofrece lo que no existe.
    static func tipos(en actividades: [MyActivityItem]) -> [String] {
        var vistos: [String] = []
        for a in actividades {
            let tipo = tipoDe(a)
            if !vistos.contains(tipo) { vistos.append(tipo) }
        }
        return vistos.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    private static func pasaEstado(_ a: MyActivityItem, de origen: Lista, _ estado: Estado) -> Bool {
        switch estado {
        case .todas:
            return true
        case .hechas:
            return origen == .hechas
        case .enCurso:
            return origen == .cola && a.enCurso == true && a.enPausa != true
        case .enPausa:
            return origen == .cola && a.enPausa == true
        case .pendientes:
            return origen == .cola && a.enCurso != true && a.enPausa != true
        }
    }

    private static func pasaPrioridad(_ a: MyActivityItem, _ prioridad: Prioridad) -> Bool {
        switch prioridad {
        case .todas: return true
        case .urgente: return ActividadesUx.esUrgente(a.prioridad)
        case .normal: return !ActividadesUx.esUrgente(a.prioridad)
        }
    }

    /// El día que cuenta para el filtro de fecha: las hechas, cuando se cerraron; las demás, cuando empiezan (o su plazo).
    static func fechaBase(_ a: MyActivityItem, de origen: Lista) -> Date? {
        if origen == .hechas {
            return ActivityDetailFormat.parse(a.fechaFinalizacion ?? a.fechaInicio)
        }
        return ActivityDetailFormat.parse(a.fechaInicio ?? a.fechaMaxima)
    }

    private static var calendarioMx: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = ActivityDetailFormat.mexico
        c.firstWeekday = 2
        c.minimumDaysInFirstWeek = 4
        return c
    }

    static func esHoy(_ fecha: Date, ahora: Date) -> Bool {
        calendarioMx.isDate(fecha, inSameDayAs: ahora)
    }

    /// De lunes a domingo de la semana de `ahora`, en México.
    static func esDeEstaSemana(_ fecha: Date, ahora: Date) -> Bool {
        guard let semana = calendarioMx.dateInterval(of: .weekOfYear, for: ahora) else { return false }
        return fecha >= semana.start && fecha < semana.end
    }

    private static func pasaFecha(_ a: MyActivityItem, de origen: Lista, _ fecha: Fecha, ahora: Date) -> Bool {
        if fecha == .cualquiera { return true }
        // Las de varios días siguen vivas todos los días de su periodo.
        if origen != .hechas, a.periodo != nil { return true }
        guard let dia = fechaBase(a, de: origen) else { return false }
        return fecha == .hoy ? esHoy(dia, ahora: ahora) : esDeEstaSemana(dia, ahora: ahora)
    }

    /// ¿Esta actividad pasa todos los filtros? (Se suma a la búsqueda de texto, que se aplica aparte.)
    static func coincide(
        _ a: MyActivityItem,
        de origen: Lista,
        filtros: Filtros,
        ahora: Date = NxClock.now
    ) -> Bool {
        if !pasaEstado(a, de: origen, filtros.estado) { return false }
        if !pasaPrioridad(a, filtros.prioridad) { return false }
        if let tipo = filtros.tipo, tipoDe(a) != tipo { return false }
        if !filtros.clienteLimpio.isEmpty,
           !ActividadesFiltro.coincide([a.cliente, a.proyecto], consulta: filtros.clienteLimpio) {
            return false
        }
        return pasaFecha(a, de: origen, filtros.fecha, ahora: ahora)
    }

    static func filtrar(
        _ actividades: [MyActivityItem],
        de origen: Lista,
        filtros: Filtros,
        ahora: Date = NxClock.now
    ) -> [MyActivityItem] {
        guard filtros.hayFiltros else { return actividades }
        return actividades.filter { coincide($0, de: origen, filtros: filtros, ahora: ahora) }
    }

    /// El número del botón «Ver N actividades»: lo que dejan pasar los filtros entre las tres listas.
    static func contar(
        cola: [MyActivityItem],
        seguimiento: [MyActivityItem],
        hechas: [MyActivityItem],
        filtros: Filtros,
        ahora: Date = NxClock.now
    ) -> Int {
        filtrar(cola, de: .cola, filtros: filtros, ahora: ahora).count
            + filtrar(seguimiento, de: .seguimiento, filtros: filtros, ahora: ahora).count
            + filtrar(hechas, de: .hechas, filtros: filtros, ahora: ahora).count
    }

    static func textoVerActividades(_ cantidad: Int) -> String {
        cantidad == 1 ? "Ver 1 actividad" : "Ver \(cantidad) actividades"
    }

    static let tituloFiltros = "Filtros"
    static let textoLimpiar = "Limpiar"

    /// Cuando los filtros no dejan nada: qué decir y que un toque los quita.
    static let vacioDeFiltros = (
        titulo: "Ninguna actividad coincide",
        detalle: "Cambia los filtros o quítalos para ver todo."
    )

    // MARK: La actividad protagonista

    /// La protagonista de la lista es la «de ahora» de Inicio (`InicioRules.actual`: la que tiene el reloj corriendo; si no,
    /// la pausada; si no, la primera empezada; si no, la #1), siempre que siga a la vista con la búsqueda y los filtros
    /// puestos. Si no, la lista va solo con filas.
    static func protagonista(cola: [MyActivityItem], visibles: [MyActivityItem]) -> MyActivityItem? {
        guard let actual = InicioRules.actual(cola) else { return nil }
        return visibles.contains(where: { $0.id == actual.id }) ? actual : nil
    }

    /// La acción llena de la cola siempre estuvo en la #1. Con la protagonista (la que va corriendo) puede no ser la #1:
    /// entonces la #1 conserva su botón en su fila. Solo en la primera de la cola y solo si no es la protagonista.
    static func muestraAccionEnFila(index: Int, id: Int, protagonistaId: Int?) -> Bool {
        index == 0 && id != protagonistaId
    }

    // MARK: Textos de la tarjeta y de las filas

    /// El cliente o, si no hay, el proyecto: dónde es el trabajo.
    static func lugar(_ a: MyActivityItem) -> String? {
        ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
    }

    /// «Clínica Santa Elena · AN-0156»: el folio va después del cliente, secundario.
    static func clienteYFolio(_ a: MyActivityItem) -> String {
        [lugar(a), ActividadesTexto.limpio(a.anNumber)].compactMap { $0 }.joined(separator: " · ")
    }

    /// Varios días: «Día 3 de 10 · termina vie 25 sep»; si no, cuándo empieza en palabras de hoy y ayer.
    static func cuando(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String {
        if let periodo = a.periodo?.texto { return periodo }
        let inicio = ActividadesTexto.cuandoMx(a.fechaInicio, ahora: ahora)
        if !inicio.isEmpty { return "Inicia \(inicio)" }
        let limite = ActividadesTexto.cuandoMx(a.fechaMaxima, ahora: ahora)
        return limite.isEmpty ? "Sin fecha" : "Entrega \(limite)"
    }

    /// «Plan 2 h · real 27 min»; sin tiempo real, el estimado con su tope.
    static func tiempo(_ a: MyActivityItem) -> String? {
        if let planReal = ActividadesSemaforo.planRealTexto(plan: a.minutosPlan?.value, real: a.minutosReales?.value) {
            return planReal
        }
        guard let estimado = a.tiempoEstimadoMin, estimado > 0 else { return nil }
        var tope = ""
        if let maximo = a.tiempoMaximoMin, maximo > 0 {
            tope = " · tope \(ActividadesTexto.minutos(Double(maximo)))"
        }
        return ActividadesTexto.minutos(Double(estimado)) + tope
    }

    /// «Inicia hoy 11:15 · Plan 1 h 30 min».
    static func cuandoYTiempo(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String {
        [cuando(a, ahora: ahora), tiempo(a)].compactMap { $0 }.joined(separator: " · ")
    }

    /// La línea TIEMPO de la protagonista. Corriendo (o ya con tiempo): el plan y el compromiso («Plan 2 h · entrega antes de
    /// las 17:00»). Sin empezar: CUÁNDO toca en palabras («Inicia hoy 10:30», «Inicia mar 22 dic 10:30»; nunca «hoy» a ciegas)
    /// y, de apoyo, el plan.
    static func lineaTiempo(
        _ a: MyActivityItem,
        corre: Bool,
        ahora: Date = NxClock.now
    ) -> (valor: String, apoyo: String?) {
        let plan = InicioRules.pieBanda(a)
        if corre { return (plan ?? "Sin plan", nil) }
        return (cuando(a, ahora: ahora), plan)
    }

    enum Gravedad: Equatable { case peligro, aviso, bien }

    /// La única palabra de color de una fila.
    struct Alerta: Equatable {
        let texto: String
        let gravedad: Gravedad
    }

    /// Lo único que merece una palabra de color: primero un estado malo, luego por repartir, el semáforo y la urgencia.
    static func alerta(_ a: MyActivityItem) -> Alerta? {
        if ActividadesUx.colorEstatus(a.estatus) != nil {
            let etiqueta = CoreStatusUI.estatus(a.estatus).label
            return Alerta(texto: etiqueta, gravedad: etiqueta == "Terminada" ? .bien : .peligro)
        }
        if a.porRepartir == true { return Alerta(texto: "Por repartir", gravedad: .aviso) }
        if let luz = ActividadesSemaforo.luz(a.semaforo), luz.pideAccion {
            return Alerta(texto: luz.etiqueta, gravedad: luz.clave == ActividadesSemaforo.rojo ? .peligro : .aviso)
        }
        if ActividadesUx.esUrgente(a.prioridad) {
            return Alerta(texto: CoreStatusUI.priority(a.prioridad).label, gravedad: .peligro)
        }
        return nil
    }

    /// El icono del botón principal según la acción (los mismos de Inicio: ▶ iniciar, cámara, avión, información).
    static func iconoDeAccion(_ tipo: ActividadesUx.PrimaryKind, etiqueta: String = "") -> String {
        switch tipo {
        case .iniciar: return "play.fill"
        case .continuar: return iconoDeContinuar(etiqueta)
        case .corregir: return "camera"
        case .repartir: return "paperplane"
        case .ver, .abrir: return "info.circle"
        }
    }

    /// En trabajo de escritorio no hay foto de inicio y la evidencia puede ser un archivo: sin cámara en el botón.
    static func iconoDeContinuar(_ etiqueta: String) -> String {
        switch etiqueta {
        case "Continuar": return "play.fill"
        case "Terminar": return "checkmark.circle"
        case "Adjuntar evidencia": return "paperclip"
        default: return "camera"
        }
    }

    /// ¿Hay a dónde mover la actividad de este lugar de la cola? Sin «Subir» en la primera ni «Bajar» en la última.
    static func hayMovimientos(index: Int, total: Int) -> Bool {
        index > 0 || index < total - 1
    }

    /// «1 de 5 pasos» (los pasos de evidencia que ya hizo); nil si todavía no empieza a capturar.
    static func evidenciaTexto(_ a: MyActivityItem) -> String? {
        guard let avance = InicioRules.avance(a), avance.total > 0 else { return nil }
        let listos = min(max(avance.hechos, 0), avance.total)
        return "\(listos) de \(avance.total) pasos"
    }

    /// «Sigue: fotos en sitio»; nil si ya se envió o todavía no empieza.
    static func sigueTexto(_ a: MyActivityItem) -> String? {
        InicioTecnicoV2Rules.siguientePaso(a).map { "Sigue: \($0)" }
    }

    /// Cuánto avanzó el plan (0 a 1) y cuánto la evidencia, para los dos anillos.
    static func avanceEvidencia(_ a: MyActivityItem) -> Double? {
        guard let avance = InicioRules.avance(a), avance.total > 0 else { return nil }
        return min(1, max(0, Double(avance.hechos) / Double(avance.total)))
    }

    // MARK: Tarjeta «Ahora» compacta (maqueta v4, 21-12)

    /// El color de esa línea: «Atrasada» y «por vencer» en verde se contradecían.
    static func tintaAhora(semaforo: String?, avisa: Bool) -> Color {
        switch ActividadesSemaforo.luz(semaforo)?.clave {
        case ActividadesSemaforo.rojo: return NxColors.dangerText
        case ActividadesSemaforo.amarillo: return NxColors.warningText
        default: return avisa ? NxColors.warningText : NxColors.brandText
        }
    }

    /// La línea verde de arriba del título: «Ahora · 37 min · en tiempo», «En pausa · 37 min», «Pendiente · 10:30».
    static func lineaAhora(_ a: MyActivityItem, segundos: Int?) -> String {
        var partes: [String] = []
        if a.enPausa == true {
            partes.append("En pausa")
        } else if a.enCurso == true {
            partes.append("Ahora")
        } else {
            partes.append(InicioRules.estado(a).label)
        }
        if let segundos {
            partes.append(InicioTecnicoV2Rules.tiempoPrincipal(a, segundos: segundos))
        } else if let hora = InicioRules.horaDe(a.fechaInicio) {
            partes.append(hora)
        }
        if let luz = ActividadesSemaforo.luz(a.semaforo) {
            partes.append(luz.etiqueta.prefix(1).lowercased() + luz.etiqueta.dropFirst())
        }
        return partes.joined(separator: " · ")
    }

    /// «Evidencia: 1 de 5 pasos»; sin pasos todavía, nil (la tarjeta no pinta barra).
    static func evidenciaLinea(_ a: MyActivityItem) -> String? {
        evidenciaTexto(a).map { "Evidencia: \($0)" }
    }

    /// «Pausar» en la tarjeta: solo mi reloj corriendo, no el repartidor, no cerrada (igual que la ficha).
    static func pausaEnTarjeta(_ a: MyActivityItem) -> Bool {
        a.enCurso == true && a.enPausa != true && a.despachador != true && !SesionActividad.cerrada(a.estatus)
    }

    // MARK: Ruta del día

    /// Cuántas actividades abiertas se consultan para pintar la ruta (una petición del detalle por cada una).
    static let maximoParadas = 8

    struct Parada: Equatable, Identifiable {
        /// El lugar de la actividad en la cola (1 = la primera): el mismo número de la lista.
        let numero: Int
        let id: Int
        let punto: InicioMapaReglas.Punto
        let direccion: String?
    }

    /// Las actividades de las que se pide el lugar: las primeras `maximoParadas` de la cola, en su orden.
    static func idsParaDestino(_ cola: [MyActivityItem]) -> [Int] {
        Array(cola.prefix(maximoParadas)).map { $0.id }
    }

    /// Las paradas del mapa: solo las que SÍ tienen coordenadas (las del destino del detalle), en el orden de la cola.
    /// Una actividad sin lugar no se inventa: va aparte en `sinUbicacion`.
    static func paradas(cola: [MyActivityItem], destinos: [Int: InicioMapaReglas.Destino]) -> [Parada] {
        var salida: [Parada] = []
        for (indice, actividad) in cola.prefix(maximoParadas).enumerated() {
            guard let destino = destinos[actividad.id] else { continue }
            salida.append(Parada(numero: indice + 1, id: actividad.id, punto: destino.punto, direccion: destino.direccion))
        }
        return salida
    }

    /// Las consultadas que no tienen lugar en el mapa: se listan como «Sin ubicación».
    static func sinUbicacion(
        cola: [MyActivityItem],
        destinos: [Int: InicioMapaReglas.Destino],
        consultadas: Set<Int>
    ) -> [MyActivityItem] {
        cola.prefix(maximoParadas).filter { destinos[$0.id] == nil && consultadas.contains($0.id) }
    }

    /// Lo mismo, pero con la consulta ya terminada: lo que no quedó con lugar (porque no lo tiene o porque no se pudo preguntar
    /// todavía) también se lista aparte. Nada desaparece sin aviso.
    static func sinUbicacion(
        cola: [MyActivityItem],
        destinos: [Int: InicioMapaReglas.Destino],
        consultadas: Set<Int>,
        consultaTerminada: Bool
    ) -> [MyActivityItem] {
        let vistas = consultaTerminada ? Set(idsParaDestino(cola)) : consultadas
        return sinUbicacion(cola: cola, destinos: destinos, consultadas: vistas)
    }

    /// «1 parada» · «4 paradas».
    static func textoParadas(_ cantidad: Int) -> String {
        cantidad == 1 ? "1 parada" : "\(cantidad) paradas"
    }

    static let tituloRuta = "Ruta del día"
    static let tituloSinUbicacion = "Sin ubicación"

    static func textoSinUbicacion(_ cantidad: Int) -> String {
        "\(tituloSinUbicacion) · \(cantidad)"
    }

    /// Ninguna actividad tiene lugar con mapa.
    static let vacioDeRuta = (
        titulo: "Ninguna actividad tiene ubicación",
        detalle: "Cuando el lugar de una actividad tenga mapa, aparecerá aquí con su número."
    )

    /// Lo que lee VoiceOver de una parada: «Parada 2: Cableado de nodos, Clínica Santa Elena».
    static func vozParada(_ parada: Parada, cola: [MyActivityItem]) -> String {
        guard let a = cola.first(where: { $0.id == parada.id }) else { return "Parada \(parada.numero)" }
        let titulo = ActividadesTexto.limpio(a.titulo) ?? "Actividad"
        if let lugar = lugar(a) { return "Parada \(parada.numero): \(titulo), \(lugar)" }
        return "Parada \(parada.numero): \(titulo)"
    }

    /// El encuadre que deja ver todas las paradas (y, si se sabe, dónde está quien mira). nil sin paradas.
    static func encuadreRuta(
        _ paradas: [Parada],
        propia: InicioMapaReglas.Punto?
    ) -> InicioMapaReglas.Encuadre? {
        var puntos = paradas.map { $0.punto }
        if let propia { puntos.append(propia) }
        return InicioMapaReglas.encuadre(puntos, minimoMetros: InicioMapaReglas.Medidas.metrosSoloLugar)
    }

    // MARK: Distancia

    /// «A 350 m» · «A 1,2 km» (coma decimal de México; de 10 en 10 m, y un decimal desde el kilómetro).
    static func textoDistancia(metros: Double) -> String {
        guard metros.isFinite, metros >= 0 else { return "" }
        // Hasta 994 m va en metros; de ahí en adelante en kilómetros (995 m ya se redondearía a 1000 m).
        if metros < 995 {
            let redondeado = Int((metros / 10).rounded()) * 10
            return "A \(max(redondeado, 10)) m"
        }
        let km = (metros / 100).rounded() / 10
        let texto = String(format: "%.1f", km).replacingOccurrences(of: ".", with: ",")
        return "A \(texto) km"
    }

    /// Lo que dice el mapa de la ficha sobre qué tan lejos está quien mira: «Ya estás en el sitio» a menos de 80 m; nil si
    /// no se sabe dónde está.
    static func textoCercania(lugar: InicioMapaReglas.Punto, propia: InicioMapaReglas.Punto?) -> String? {
        guard let propia else { return nil }
        if InicioMapaReglas.enElSitio(lugar: lugar, propia: propia) { return "Ya estás en el sitio" }
        return textoDistancia(metros: InicioMapaReglas.distanciaM(lugar, propia))
    }
}
