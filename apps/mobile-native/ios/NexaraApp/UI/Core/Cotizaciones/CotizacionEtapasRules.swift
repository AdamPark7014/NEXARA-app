import Foundation

// MARK: - Ficha de cotización v2: reglas puras
//
// Lo que la ficha (dirección v2) decide sin pintar nada: las etapas reales de la cotización y cuál es la actual,
// qué falta para pasar a la siguiente, qué botones del flujo se ofrecen según el estado y el permiso, los datos
// para decidir (margen, descuento, anticipo, pago, entrega, vigencia), las partidas con su importe y los totales.
// Espejo de `apps/web/lib/cotizaciones-detalle.ts` (`etapasDe`, `planDeAcciones`, `desgloseDeTotal`,
// `renglonesDe`, `indicadoresDe`): la regla de negocio vive en la API; aquí solo se ordena lo que ella manda.
//
// Importe de una partida (el error que la web ya corrigió con «cantidad × precio»): NO sale de `lineTotal`, que
// en la API trae el IVA de la línea (`calculateLine().total`) y por eso no cuadra con lo que se lee debajo del
// concepto. Sale como en la web (`importeDeLinea`): cantidad × precio + horas × tarifa, menos el descuento.
//
// Sin SwiftUI: `CotizacionEtapasTests`.

enum CotizacionEtapasRules {

    // MARK: - Vistas de la ficha

    /// Las tres vistas de la ficha (máximo tres). «Etapas» es la que abre por omisión.
    enum Vista: Int, CaseIterable {
        case etapas
        case partidas
        case historial

        var titulo: String {
            switch self {
            case .etapas: return "Etapas"
            case .partidas: return "Partidas"
            case .historial: return "Historial"
            }
        }

        static var titulos: [String] { allCases.map { $0.titulo } }
    }

    /// Cómo se pinta un aviso o un dato que pide atención: ámbar, o rojo si ya venció.
    enum Tono: Equatable {
        case aviso
        case peligro
    }

    // MARK: - Etapas

    enum EstadoDeEtapa: Equatable {
        case hecha
        /// La que está en curso (una sola).
        case actual
        case pendiente
        /// El final malo: perdida, descartada o vencida.
        case mala
    }

    struct Etapa: Identifiable, Equatable {
        let id: String
        let titulo: String
        let estado: EstadoDeEtapa
        /// Lo que se sabe de esa etapa («Enviada 2 dic · vigente hasta 18 dic»); `nil` si no hay nada que decir.
        let detalle: String?
        /// Solo en el final malo: rojo si se perdió o se descartó, ámbar si venció.
        var tono: Tono? = nil

        func con(estado nuevo: EstadoDeEtapa) -> Etapa {
            Etapa(id: id, titulo: titulo, estado: nuevo, detalle: detalle, tono: tono)
        }
    }

    /// Las etapas reales del flujo de hoy: Borrador › Enviada › Ganada › Proyecto › Facturada. Una perdida, una
    /// descartada o una vencida se queda en tres (no tiene proyecto ni factura) y la última es la «mala». Un
    /// estado que la app no conoce no inventa etapas: lista vacía.
    static func etapas(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> [Etapa] {
        let estado = CotizacionesRules.estado(detalle.estado)
        if estado == .desconocido { return [] }
        let salio = limpio(detalle.sentAt) != nil

        let borrador = Etapa(
            id: "borrador",
            titulo: "Borrador",
            estado: estado == .borrador ? .actual : .hecha,
            detalle: detalleDeBorrador(detalle, hoy: hoy)
        )

        let estadoDeEnviada: EstadoDeEtapa
        if estado == .enviada {
            estadoDeEnviada = .actual
        } else if estado == .borrador {
            estadoDeEnviada = .pendiente
        } else {
            estadoDeEnviada = salio ? .hecha : .pendiente
        }
        let enviada = Etapa(
            id: "enviada",
            titulo: "Enviada",
            estado: estadoDeEnviada,
            detalle: detalleDeEnviada(detalle, estado: estado, hoy: hoy)
        )

        if estado == .rechazada {
            let cierre = Etapa(
                id: "final",
                titulo: salio ? "Perdida" : "Descartada",
                estado: .mala,
                detalle: CotizacionesRules.rechazoTexto(detalle),
                tono: .peligro
            )
            return [borrador, enviada, cierre]
        }
        if estado == .vencida {
            let cierre = Etapa(
                id: "final",
                titulo: "Vencida",
                estado: .mala,
                detalle: CotizacionesRules.fechaCorta(detalle.validUntil, hoy: hoy).map { "Venció el \($0)" },
                tono: .aviso
            )
            return [borrador, enviada, cierre]
        }

        let proyecto = detalle.hilo?.proyecto
        let proyectoTerminado = mayusculas(proyecto?.status) == "COMPLETED"
        let estadoDeProyecto: EstadoDeEtapa
        if proyecto == nil {
            estadoDeProyecto = .pendiente
        } else {
            estadoDeProyecto = proyectoTerminado ? .hecha : .actual
        }
        let facturada = mayusculas(detalle.hilo?.factura?.estado) == "FACTURADA"

        var lista: [Etapa] = [
            borrador,
            enviada,
            Etapa(
                id: "ganada",
                titulo: "Ganada",
                estado: estado == .aprobada ? .hecha : .pendiente,
                detalle: estado == .aprobada ? detalleDeGanada(detalle, hoy: hoy) : nil
            ),
            Etapa(
                id: "proyecto",
                titulo: "Proyecto",
                estado: estadoDeProyecto,
                detalle: detalleDeProyecto(detalle, estado: estado)
            ),
            Etapa(
                id: "factura",
                titulo: "Facturada",
                estado: facturada ? .hecha : .pendiente,
                detalle: detalleDeFactura(detalle)
            ),
        ]
        // Un solo paso «en curso»: el primero que falta, si nadie lo marcó ya.
        if !lista.contains(where: { $0.estado == .actual }),
           let primera = lista.firstIndex(where: { $0.estado == .pendiente }) {
            lista[primera] = lista[primera].con(estado: .actual)
        }
        return lista
    }

    /// La etapa en curso (la que se marca en la línea); `nil` si todo está hecho o es un final malo.
    static func etapaActual(_ etapas: [Etapa]) -> Etapa? {
        etapas.first { $0.estado == .actual }
    }

    /// Lo que lee VoiceOver de una etapa: «Etapa 2 de 5: Enviada, etapa actual. Enviada 2 dic».
    static func hablado(_ etapa: Etapa, posicion: Int, de total: Int) -> String {
        let situacion: String
        switch etapa.estado {
        case .hecha: situacion = "hecha"
        case .actual: situacion = "etapa actual"
        case .pendiente: situacion = "pendiente"
        case .mala: situacion = "cerrada sin ganar"
        }
        var texto = "Etapa \(posicion) de \(total): \(etapa.titulo), \(situacion)."
        if let detalle = etapa.detalle { texto += " \(detalle)" }
        return texto
    }

    private static func detalleDeBorrador(_ d: CotizacionDetalle, hoy: CotizacionesRules.Dia) -> String? {
        var partes: [String] = []
        if let nombre = limpio(d.elaboro?.nombre) { partes.append("Elaboró \(nombre)") }
        if let fecha = CotizacionesRules.fechaCorta(d.issueDate, hoy: hoy) { partes.append(fecha) }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    private static func detalleDeEnviada(
        _ d: CotizacionDetalle,
        estado: CotizacionesRules.Estado,
        hoy: CotizacionesRules.Dia
    ) -> String? {
        var partes: [String] = []
        if let fecha = CotizacionesRules.fechaCorta(d.sentAt, hoy: hoy) {
            if let correo = limpio(d.sentToEmail) {
                partes.append("Enviada \(fecha) a \(correo)")
            } else {
                partes.append("Enviada \(fecha)")
            }
        }
        if estado == .enviada, let vigencia = CotizacionesRules.fechaCorta(d.validUntil, hoy: hoy) {
            partes.append("vigente hasta \(vigencia)")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    private static func detalleDeGanada(_ d: CotizacionDetalle, hoy: CotizacionesRules.Dia) -> String? {
        let quien = (d.participantes ?? []).first { mayusculas($0.rol) == "APROBO" }
        var partes: [String] = []
        if let nombre = limpio(quien?.nombre) { partes.append("Aprobó \(nombre)") }
        if let fecha = CotizacionesRules.fechaCorta(limpio(quien?.at) ?? d.aceptadaAt, hoy: hoy) {
            partes.append(fecha)
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    private static func detalleDeProyecto(_ d: CotizacionDetalle, estado: CotizacionesRules.Estado) -> String? {
        if let proyecto = d.hilo?.proyecto {
            let estadoDelProyecto = ProyectoDetalleRules.etiquetaEstado(proyecto.status)
            if let titulo = limpio(proyecto.title) { return "\(titulo) · \(estadoDelProyecto)" }
            return estadoDelProyecto
        }
        return estado == .aprobada ? "Aún sin proyecto" : nil
    }

    private static func detalleDeFactura(_ d: CotizacionDetalle) -> String? {
        let estado = mayusculas(d.hilo?.factura?.estado)
        if estado == "FACTURADA" {
            var partes: [String] = []
            if let folio = limpio(d.hilo?.factura?.folio) { partes.append("Factura \(folio)") } else { partes.append("Facturada") }
            if let cobro = etiquetaDeCobro(d.hilo?.cobro?.estado) { partes.append(cobro) }
            return partes.joined(separator: " · ")
        }
        if estado == "BORRADOR" { return "Factura en borrador" }
        return nil
    }

    /// «por cobrar», «cobro parcial», «cobrada»; `nil` si el servidor no dijo.
    static func etiquetaDeCobro(_ estado: String?) -> String? {
        switch mayusculas(estado) {
        case "PENDIENTE": return "por cobrar"
        case "PARCIAL": return "cobro parcial"
        case "PAGADA": return "cobrada"
        default: return nil
        }
    }

    // MARK: - Vigencia («Vence en N días»)

    /// El aviso de vigencia con las mismas palabras que la lista (`CotizacionesRules.vigenciaTexto`): solo desde 7 días
    /// antes de que venza. `nil` si todavía hay tiempo.
    static func vigenciaTexto(dias: Int) -> String? {
        if dias < -1 { return "Venció hace \(-dias) días" }
        if dias == -1 { return "Venció ayer" }
        if dias == 0 { return "Vence hoy" }
        if dias == 1 { return "Vence mañana" }
        if dias <= CotizacionesRules.avisoVigenciaDias { return "Vence en \(dias) días" }
        return nil
    }

    /// El aviso de vigencia de una cotización **enviada**; las demás no tienen nada que vencer pronto.
    static func vigencia(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> (texto: String, tono: Tono)? {
        guard CotizacionesRules.estado(detalle.estado) == .enviada,
              let dias = CotizacionesRules.diasParaVencer(detalle.validUntil, hoy: hoy),
              let texto = vigenciaTexto(dias: dias) else { return nil }
        let tono: Tono = dias <= 0 ? .peligro : .aviso
        return (texto, tono)
    }

    /// Los avisos de la cabecera: la vigencia que se acaba y, en una ganada, que falta crear el proyecto.
    struct AvisoDeCabecera: Identifiable, Equatable {
        let id: String
        let texto: String
        let tono: Tono
        let icono: String
    }

    static func avisosDeCabecera(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> [AvisoDeCabecera] {
        var avisos: [AvisoDeCabecera] = []
        if let vence = vigencia(detalle, hoy: hoy) {
            avisos.append(
                AvisoDeCabecera(id: "vigencia", texto: vence.texto, tono: vence.tono, icono: "clock.badge.exclamationmark")
            )
        }
        if CotizacionesRules.estado(detalle.estado) == .aprobada, detalle.hilo?.proyecto == nil {
            avisos.append(
                AvisoDeCabecera(
                    id: "sin-proyecto",
                    texto: "Falta crear el proyecto",
                    tono: .aviso,
                    icono: "exclamationmark.triangle"
                )
            )
        }
        return avisos
    }

    // MARK: - Qué falta para pasar a la siguiente etapa

    struct SiguientePaso: Equatable {
        let titulo: String
        let texto: String
        /// Pide algo hoy (vence pronto, falta el proyecto): se pinta como aviso.
        let urgente: Bool
    }

    /// Lo que falta para que la cotización avance, según su estado. `nil` con un estado desconocido.
    static func siguientePaso(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> SiguientePaso? {
        let estado = CotizacionesRules.estado(detalle.estado)
        switch estado {
        case .desconocido:
            return nil
        case .borrador:
            let faltas = CotizacionesRules.faltasParaEnviar(detalle)
            if !faltas.isEmpty {
                return SiguientePaso(
                    titulo: "Para enviarla",
                    texto: "Falta \(faltas.joined(separator: " y ")): \(CotizacionesRules.dondeSeCompleta(detalle)).",
                    urgente: false
                )
            }
            return SiguientePaso(
                titulo: "Lista para enviar",
                texto: "Cuando se la mandes al cliente, márcala como enviada y dinos cómo salió: con eso le damos "
                    + "seguimiento y te avisamos antes de que venza.",
                urgente: false
            )
        case .enviada:
            let vence = vigencia(detalle, hoy: hoy)
            let base = "Cuando el cliente responda, marca si la ganamos o la perdimos."
            let texto = vence.map { "\(base) \($0.texto)." } ?? base
            return SiguientePaso(
                titulo: "Esperando al cliente",
                texto: texto,
                urgente: vence != nil
            )
        case .aprobada:
            return siguientePasoDeGanada(detalle)
        case .rechazada:
            let salio = limpio(detalle.sentAt) != nil
            return SiguientePaso(
                titulo: salio ? "Se perdió" : "Se descartó",
                texto: "Si el cliente vuelve, retómala como borrador en «Otras acciones».",
                urgente: false
            )
        case .vencida:
            return SiguientePaso(
                titulo: "Venció sin respuesta",
                texto: "Si el cliente sigue interesado, retómala como borrador en «Otras acciones».",
                urgente: false
            )
        }
    }

    private static func siguientePasoDeGanada(_ d: CotizacionDetalle) -> SiguientePaso {
        guard let proyecto = d.hilo?.proyecto else {
            return SiguientePaso(
                titulo: "Falta crear el proyecto",
                texto: "Ya se ganó. Créalo en «Otras acciones»: de él sale la factura.",
                urgente: true
            )
        }
        if mayusculas(proyecto.status) != "COMPLETED" {
            var texto = ProyectoDetalleRules.etiquetaEstado(proyecto.status)
            if let titulo = limpio(proyecto.title) { texto = "\(titulo) · \(texto)" }
            return SiguientePaso(
                titulo: "Proyecto en curso",
                texto: "\(texto). Cuando termine, falta facturar.",
                urgente: false
            )
        }
        if mayusculas(d.hilo?.factura?.estado) != "FACTURADA" {
            return SiguientePaso(
                titulo: "Falta facturar",
                texto: "El proyecto ya terminó. La factura se hace en Facturas.",
                urgente: false
            )
        }
        if mayusculas(d.hilo?.cobro?.estado) != "PAGADA" {
            let folio = limpio(d.hilo?.factura?.folio).map { "Factura \($0)" } ?? "La factura"
            let cobro = etiquetaDeCobro(d.hilo?.cobro?.estado) ?? "sin cobrar"
            return SiguientePaso(titulo: "Falta el cobro", texto: "\(folio): \(cobro).", urgente: false)
        }
        return SiguientePaso(
            titulo: "Todo cerrado",
            texto: "Ganada, entregada, facturada y cobrada.",
            urgente: false
        )
    }

    // MARK: - Botones del flujo

    /// Lo que el flujo ofrece con la cotización: marcarla como enviada (un borrador) o «La ganamos» (dirección, una
    /// enviada; con «La perdimos» al lado). «Aprobar» es del módulo Aprobaciones, no de una cotización.
    enum AccionDeFlujo: Equatable {
        case marcarEnviada
        case ganar
    }

    struct BotonesDeFlujo: Equatable {
        /// Lo que se puede decidir ahora; `nil` = nada (el PDF pasa a ser el botón principal).
        let accion: AccionDeFlujo?
        /// `false` = la acción existe pero todavía no se puede tocar: a un borrador le falta algo y solo se dice qué.
        let mostrarBoton: Bool
        /// UNO solo lleno por pantalla: sin nada que decidir, el PDF final es el principal.
        let pdfEsPrincipal: Bool
        /// «La perdimos» (secundaria, con motivo) junto a «La ganamos».
        var puedePerder: Bool = false
    }

    /// Los mismos permisos de siempre (`CotizacionesRules.puedeMarcarEnviada` / `puedeGanar` / `puedePerder`): lo que
    /// el servidor no permitiría en ese estado no se ofrece. La API decide en última instancia.
    static func botones(_ detalle: CotizacionDetalle) -> BotonesDeFlujo {
        if CotizacionesRules.puedeMarcarEnviada(detalle) {
            return BotonesDeFlujo(
                accion: .marcarEnviada,
                mostrarBoton: CotizacionesRules.faltasParaEnviar(detalle).isEmpty,
                pdfEsPrincipal: false
            )
        }
        if CotizacionesRules.puedeGanar(detalle) {
            return BotonesDeFlujo(
                accion: .ganar,
                mostrarBoton: true,
                pdfEsPrincipal: false,
                puedePerder: CotizacionesRules.puedePerder(detalle)
            )
        }
        return BotonesDeFlujo(accion: nil, mostrarBoton: false, pdfEsPrincipal: true)
    }

    // MARK: - Cabecera

    /// A quién se le cotizó: la empresa; si no hay, el contacto.
    static func clienteTexto(_ detalle: CotizacionDetalle) -> String {
        limpio(detalle.clientCompany) ?? limpio(detalle.clientName) ?? "Sin cliente"
    }

    /// «NEX-VM75100126-0012 · revisión 2» (la revisión solo si no es la primera).
    static func folioTexto(_ detalle: CotizacionDetalle) -> String {
        var partes: [String] = [limpio(detalle.folio) ?? "Sin folio"]
        if let revision = detalle.revision, revision > 1 { partes.append("revisión \(revision)") }
        return partes.joined(separator: " · ")
    }

    /// Moneda en mayúsculas; sin dato, peso mexicano.
    static func moneda(_ detalle: CotizacionDetalle) -> String {
        limpio(detalle.currency)?.uppercased() ?? "MXN"
    }

    /// El total en centavos, o `nil` si el servidor no mandó una cifra legible (nunca un cero fingido).
    static func totalCentavos(_ detalle: CotizacionDetalle) -> Int? {
        CotizacionesRules.centavos(detalle.total)
    }

    /// Lo que va bajo el monto: «MXN · IVA incluido ($7,042.20)» o «MXN · Sin IVA».
    static func notaDelMonto(_ detalle: CotizacionDetalle) -> String {
        let codigo = moneda(detalle)
        guard detalle.conIva != false else { return "\(codigo) · Sin IVA" }
        guard let iva = CotizacionesRules.centavos(detalle.taxTotal) else { return "\(codigo) · IVA incluido" }
        return "\(codigo) · IVA incluido (\(Dinero.pesos(iva)))"
    }

    /// La cabecera completa para VoiceOver: cliente, folio, monto, estado y avisos.
    static func cabeceraHablada(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> String {
        var partes: [String] = [clienteTexto(detalle), "folio \(folioTexto(detalle))"]
        if let total = totalCentavos(detalle) {
            partes.append("total \(Dinero.pesos(total)) \(moneda(detalle))")
        }
        partes.append(CotizacionesRules.etiquetaEstado(detalle))
        for aviso in avisosDeCabecera(detalle, hoy: hoy) { partes.append(aviso.texto) }
        return partes.joined(separator: ", ")
    }

    // MARK: - Datos para decidir

    /// Una pareja «etiqueta — valor», con una nota opcional debajo y un tono si pide atención.
    struct Dato: Identifiable, Equatable {
        let etiqueta: String
        let valor: String
        var nota: String? = nil
        var tono: Tono? = nil

        var id: String { etiqueta }
    }

    /// Lo que ayuda a decidir si se aprueba o se sigue esperando: margen, descuento, anticipo, forma de pago, entrega
    /// y vigencia. Solo lo que el servidor manda; lo que no trae (cliente al corriente, meta de margen) no se pinta.
    static func datosParaDecidir(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> [Dato] {
        var datos: [Dato] = []

        // Un 0 % no es un dato: se calla.
        if let margen = decimal(detalle.marginPercent), margen != 0, let texto = CotizacionesRules.numeroTexto(detalle.marginPercent) {
            datos.append(Dato(etiqueta: "Margen", valor: "\(texto) %", nota: detalle.modoMargen.notaDelDato))
        }
        if let descuento = CotizacionesRules.centavos(detalle.discountTotal), descuento > 0 {
            datos.append(Dato(etiqueta: "Descuento", valor: Dinero.pesos(descuento), nota: "Antes de IVA"))
        }
        if let anticipo = decimal(detalle.depositPercent), anticipo > 0,
           let texto = CotizacionesRules.numeroTexto(detalle.depositPercent) {
            datos.append(Dato(etiqueta: "Anticipo", valor: "\(texto) %"))
        }
        if let pago = formaDePago(detalle) {
            datos.append(Dato(etiqueta: "Forma de pago", valor: pago))
        }
        if let entrega = tiempoDeEntrega(detalle) {
            datos.append(Dato(etiqueta: "Entrega", valor: entrega))
        }
        if let hasta = CotizacionesRules.fechaCorta(detalle.validUntil, hoy: hoy) {
            let vence = vigencia(detalle, hoy: hoy)
            datos.append(Dato(etiqueta: "Vigencia", valor: "Hasta el \(hasta)", nota: vence?.texto, tono: vence?.tono))
        }
        return datos
    }

    /// La forma de pago: la de las condiciones comerciales y, si no hay, el término «Forma de pago».
    static func formaDePago(_ detalle: CotizacionDetalle) -> String? {
        if let propia = limpio(detalle.opciones?.condiciones?.formaPago) { return propia }
        return textoDeTermino(detalle, clave: "pago")
    }

    /// El tiempo de entrega: el de las condiciones comerciales, el de siempre (`deliveryTime`) o el término «Entrega».
    static func tiempoDeEntrega(_ detalle: CotizacionDetalle) -> String? {
        if let propio = limpio(detalle.opciones?.condiciones?.tiempoEntrega) { return propio }
        if let antiguo = limpio(detalle.deliveryTime) { return antiguo }
        return textoDeTermino(detalle, clave: "entrega")
    }

    private static func textoDeTermino(_ d: CotizacionDetalle, clave: String) -> String? {
        let parte = (d.terminos?.partes ?? []).first { ($0.clave ?? "").trimmingCharacters(in: .whitespaces).lowercased() == clave }
        return limpio(parte?.texto)
    }

    // MARK: - Datos de la cotización

    /// El resto de lo que la ficha sabe: a quién le toca, contacto, proyecto, segmento, fechas y correo.
    /// Lo vacío no sale.
    static func datosDeLaCotizacion(
        _ detalle: CotizacionDetalle,
        hoy: CotizacionesRules.Dia = CotizacionesRules.hoyEnMexico()
    ) -> [Dato] {
        var datos: [Dato] = []

        if let nombre = limpio(detalle.asignadoA?.nombre) {
            var quien = nombre
            if let puesto = limpio(detalle.asignadoA?.puesto) { quien += " (\(puesto))" }
            var nota: [String] = []
            if let dePor = limpio(detalle.asignadoPor?.nombre) { nota.append("Se la pasó \(dePor)") }
            if let texto = limpio(detalle.asignadoNota) { nota.append("«\(texto)»") }
            datos.append(Dato(etiqueta: "Le toca a", valor: quien, nota: nota.isEmpty ? nil : nota.joined(separator: " · ")))
        }
        // El contacto solo si hay empresa: si no, ya es el título de la cabecera.
        if limpio(detalle.clientCompany) != nil, let contacto = limpio(detalle.clientName) {
            datos.append(Dato(etiqueta: "Contacto", valor: contacto))
        }
        if let atencion = limpio(detalle.atencion) {
            datos.append(Dato(etiqueta: "Atención", valor: atencion))
        }
        if let proyecto = limpio(detalle.projectName) {
            datos.append(Dato(etiqueta: "Proyecto", valor: proyecto))
        }
        if let segmento = limpio(detalle.segmentoEtiqueta) {
            datos.append(Dato(etiqueta: "Segmento", valor: segmento))
        }
        if let emision = CotizacionesRules.fechaCorta(detalle.issueDate, hoy: hoy) {
            datos.append(Dato(etiqueta: "Emisión", valor: emision))
        }
        if let enviada = CotizacionesRules.fechaCorta(detalle.sentAt, hoy: hoy) {
            datos.append(Dato(etiqueta: "Enviada", valor: enviada))
        }
        if let correo = limpio(detalle.sentToEmail) {
            datos.append(Dato(etiqueta: "Al correo", valor: correo))
        } else if let correo = limpio(detalle.clientEmail) {
            datos.append(Dato(etiqueta: "Correo", valor: correo))
        }
        if let elaboro = limpio(detalle.elaboro?.nombre) {
            datos.append(Dato(etiqueta: "Elaboró", valor: elaboro))
        }
        return datos
    }

    // MARK: - Partidas

    /// Una partida lista para pintar: concepto, marca y modelo, «cantidad × precio» debajo y el importe a la derecha.
    struct RenglonDePartida: Identifiable, Equatable {
        let id: String
        let concepto: String
        /// «Hikvision · DS-2CD2143»; `nil` si no trae marca ni modelo.
        let detalle: String?
        let descripcion: String?
        /// «6 pza × $14,850.00».
        let cantidadTexto: String?
        /// «Mano de obra: 2 h × $350.00», solo si la partida lleva horas.
        let manoDeObraTexto: String?
        /// «Descuento 10 %», solo si lo lleva.
        let descuentoTexto: String?
        let importeCentavos: Int?

        /// El importe, o «—» si el servidor no mandó con qué calcularlo.
        var importeTexto: String {
            importeCentavos.map { Dinero.pesos($0) } ?? "—"
        }

        /// Todo lo anterior en una frase para VoiceOver.
        var hablado: String {
            var partes: [String] = [concepto]
            if let detalle { partes.append(detalle) }
            if let cantidadTexto { partes.append(cantidadTexto) }
            if let manoDeObraTexto { partes.append(manoDeObraTexto) }
            if let descuentoTexto { partes.append(descuentoTexto) }
            partes.append("importe \(importeTexto)")
            return partes.joined(separator: ", ")
        }
    }

    /// Qué trae el importe de cada partida: el servidor lo guarda con sus impuestos y sin el margen general. Sin decirlo,
    /// «4 pza × $1,890.00» con importe $8,769.60 y un subtotal distinto parecían una suma mal hecha.
    static func notaDeImportes(_ d: Desglose) -> String? {
        let conIva = d.conIva && (d.ivaCentavos ?? 0) != 0
        switch (conIva, d.margenTexto != nil) {
        case (true, true): return "Cada importe lleva IVA; el margen se suma en el total."
        case (true, false): return "Cada importe lleva IVA."
        case (false, true): return "El margen se suma en el total, no en cada importe."
        case (false, false): return nil
        }
    }

    struct GrupoDeRenglones: Identifiable, Equatable {
        let id: String
        let titulo: String
        let renglones: [RenglonDePartida]
        /// La suma de los importes de sus renglones (los que no se pudieron calcular no suman).
        let subtotalCentavos: Int

        var subtotalTexto: String { Dinero.pesos(subtotalCentavos) }

        var conceptosTexto: String {
            renglones.count == 1 ? "1 concepto" : "\(renglones.count) conceptos"
        }
    }

    /// Cuántas partidas tiene la cotización (las de los grupos o, si el servidor no mandó grupos, las capturadas).
    static func totalDePartidas(_ detalle: CotizacionDetalle) -> Int {
        gruposDeRenglones(detalle).reduce(0) { $0 + $1.renglones.count }
    }

    /// Las partidas agrupadas como en la propuesta (Equipos, Materiales, Mano de obra), con el importe de cada una
    /// calculado como en la web. Si el servidor no mandó grupos, van todas juntas en «Partidas».
    static func gruposDeRenglones(_ detalle: CotizacionDetalle) -> [GrupoDeRenglones] {
        // Las capturadas (`items`) traen descuento, marca y modelo; las de los grupos, no.
        var capturadas: [Int: CotizacionPartida] = [:]
        for item in detalle.items ?? [] {
            if let id = item.id, capturadas[id] == nil { capturadas[id] = item }
        }

        let origen = CotizacionesRules.gruposConPartidas(detalle)
        var grupos: [GrupoDeRenglones] = []
        if origen.isEmpty {
            let propias = detalle.items ?? []
            if !propias.isEmpty {
                grupos.append(grupo(id: "0-partidas", titulo: "Partidas", partidas: propias, capturadas: capturadas))
            }
            return grupos
        }
        for (indice, grupoOrigen) in origen.enumerated() {
            let id = "\(indice)-\(limpio(grupoOrigen.grupo) ?? "")"
            let titulo = CotizacionesRules.etiquetaGrupo(grupoOrigen)
            grupos.append(grupo(id: id, titulo: titulo, partidas: grupoOrigen.partidas ?? [], capturadas: capturadas))
        }
        return grupos
    }

    private static func grupo(
        id: String,
        titulo: String,
        partidas: [CotizacionPartida],
        capturadas: [Int: CotizacionPartida]
    ) -> GrupoDeRenglones {
        var renglones: [RenglonDePartida] = []
        for (indice, partida) in partidas.enumerated() {
            var fuente = partida
            if let idPartida = partida.id, let capturada = capturadas[idPartida] { fuente = capturada }
            renglones.append(renglon(fuente, id: "\(id)-\(indice)"))
        }
        let subtotal = renglones.reduce(0) { $0 + ($1.importeCentavos ?? 0) }
        return GrupoDeRenglones(id: id, titulo: titulo, renglones: renglones, subtotalCentavos: subtotal)
    }

    static func renglon(_ partida: CotizacionPartida, id: String) -> RenglonDePartida {
        let marcaYModelo = [limpio(partida.brand), limpio(partida.model)].compactMap { $0 }
        return RenglonDePartida(
            id: id,
            concepto: CotizacionesRules.partidaTitulo(partida),
            detalle: marcaYModelo.isEmpty ? nil : marcaYModelo.joined(separator: " · "),
            descripcion: limpio(partida.description),
            cantidadTexto: CotizacionesRules.partidaCantidadTexto(partida),
            manoDeObraTexto: manoDeObraTexto(partida),
            descuentoTexto: descuentoTexto(partida),
            importeCentavos: importeCentavos(partida)
        )
    }

    /// «Mano de obra: 2 h × $350.00»; `nil` si no lleva horas y tarifa.
    static func manoDeObraTexto(_ partida: CotizacionPartida) -> String? {
        guard let horas = decimal(partida.laborHours), horas > 0,
              let tarifa = decimal(partida.laborRate), tarifa > 0,
              let horasTexto = CotizacionesRules.numeroTexto(partida.laborHours),
              let tarifaCentavos = CotizacionesRules.centavos(partida.laborRate) else { return nil }
        return "Mano de obra: \(horasTexto) h × \(Dinero.pesos(tarifaCentavos))"
    }

    /// «Descuento 10 %»; `nil` si no lleva.
    static func descuentoTexto(_ partida: CotizacionPartida) -> String? {
        guard let descuento = decimal(partida.discount), descuento > 0,
              let texto = CotizacionesRules.numeroTexto(partida.discount) else { return nil }
        return "Descuento \(texto) %"
    }

    /// El importe de la partida en centavos, como la web (`importeDeLinea`): cantidad × precio + horas × tarifa, menos
    /// el descuento. `nil` si no hay con qué calcularlo: nunca un cero fingido. NO usa `lineTotal` (ya trae el IVA).
    ///
    /// 3 pza × $1,200.00 con 10 % de descuento → $3,240.00 (324,000 centavos).
    static func importeCentavos(_ partida: CotizacionPartida) -> Int? {
        let cantidad = decimal(partida.qty)
        let precio = decimal(partida.unitPrice)
        let horas = decimal(partida.laborHours)
        let tarifa = decimal(partida.laborRate)
        let hayProducto = cantidad != nil && precio != nil
        let hayObra = horas != nil && tarifa != nil
        guard hayProducto || hayObra else { return nil }

        var producto: Decimal = 0
        if let cantidad, let precio { producto = cantidad * precio }
        var obra: Decimal = 0
        if let horas, let tarifa { obra = horas * tarifa }
        let base: Decimal = producto + obra
        let porcentaje: Decimal = decimal(partida.discount) ?? 0
        let descuento: Decimal = base * porcentaje / 100
        let neto: Decimal = base - descuento
        return aCentavos(neto)
    }

    // MARK: - Totales

    /// Una fila del desglose de totales, lista para pintar.
    struct FilaDeTotales: Equatable {
        let etiqueta: String
        let valor: String
        /// El total, que va grande al final.
        var destacada: Bool = false
    }

    struct Desglose: Equatable {
        let subtotalCentavos: Int?
        let ivaCentavos: Int?
        /// «16» si todas las partidas llevan la misma tasa; `nil` si no (o si no hay partidas capturadas).
        let tasaIva: String?
        /// Lo que sobra entre lo que se ve y el total. Después del IVA: total − subtotal − IVA (descuento o margen).
        /// Antes del IVA el margen ya está en el subtotal y en el IVA, así que solo sobra lo que no explican el
        /// descuento, el IEPS y las retenciones (en una cotización bien guardada, nada). `nil` si cuadra.
        let ajusteCentavos: Int?
        let totalCentavos: Int?
        let conIva: Bool
        let moneda: String
        /// Dónde se aplicó el margen general; sin `marginMode`, después del IVA (la forma de siempre).
        let modoMargen: CotizacionMargenModo
        /// «12» o «12.5» si la cotización lleva margen general; `nil` si no (un 0 % no es un dato).
        let margenTexto: String?
        /// Lo que el margen suma al subtotal antes de impuestos (`marginSubtotalAmount`); `nil` si el servidor no lo manda.
        let margenIncluidoCentavos: Int?
        let descuentoCentavos: Int?
        let iepsCentavos: Int?
        let retencionCentavos: Int?

        var ivaEtiqueta: String {
            if let tasaIva { return "IVA \(tasaIva) %" }
            return "IVA"
        }

        /// Antes del IVA el subtotal ya trae el margen y lo dice; después del IVA, o sin margen, es el de siempre.
        var subtotalEtiqueta: String {
            if modoMargen == .antesIva, let margenTexto { return "Subtotal (con margen \(margenTexto) %)" }
            return "Subtotal"
        }

        /// La línea tenue bajo los totales de una cotización con margen antes del IVA: «Incluye margen 12 %: $1,200.00».
        /// Sin la cifra del servidor, solo «Incluye margen 12 %». Después del IVA no hay nota: el margen es un renglón.
        var notaDeMargen: String? {
            guard modoMargen == .antesIva, let margenTexto else { return nil }
            if let incluido = margenIncluidoCentavos, incluido != 0 {
                return "Incluye margen \(margenTexto) %: \(Dinero.pesos(incluido))"
            }
            return "Incluye margen \(margenTexto) %"
        }

        /// El total con sus dos decimales. «MXN» ya se dijo UNA vez en la cabecera de la ficha: solo otra moneda se
        /// nombra aquí («$1,200.00 USD»).
        var totalTexto: String {
            let cifra = textoDe(totalCentavos)
            return moneda == "MXN" ? cifra : "\(cifra) \(moneda)"
        }

        /// Las filas que se enseñan, en orden. Después del IVA: Subtotal, IVA, Ajuste (si lo hay) y Total, como siempre.
        /// Antes del IVA: Subtotal (con margen), Descuento, IVA, IEPS, Retenciones y Total; cada cifra sale de la API
        /// y las que valen cero no se enseñan. Nunca suma un margen aparte: ya está dentro del subtotal.
        var filas: [FilaDeTotales] {
            let antes = modoMargen == .antesIva
            var salida: [FilaDeTotales] = []
            salida.append(FilaDeTotales(etiqueta: subtotalEtiqueta, valor: textoDe(subtotalCentavos)))
            if antes, let descuento = descuentoCentavos, descuento > 0 {
                salida.append(FilaDeTotales(etiqueta: "Descuento", valor: Dinero.pesos(-descuento)))
            }
            if conIva {
                salida.append(FilaDeTotales(etiqueta: ivaEtiqueta, valor: textoDe(ivaCentavos)))
            } else {
                salida.append(FilaDeTotales(etiqueta: "IVA", valor: "Sin IVA (sin factura)"))
            }
            if antes, let ieps = iepsCentavos, ieps > 0 {
                salida.append(FilaDeTotales(etiqueta: "IEPS", valor: Dinero.pesos(ieps)))
            }
            if antes, let retencion = retencionCentavos, retencion > 0 {
                salida.append(FilaDeTotales(etiqueta: "Retenciones", valor: Dinero.pesos(-retencion)))
            }
            if let ajuste = ajusteCentavos {
                salida.append(FilaDeTotales(etiqueta: "Ajuste", valor: Dinero.pesos(ajuste)))
            }
            salida.append(FilaDeTotales(etiqueta: conIva ? "Total con IVA" : "Total", valor: totalTexto, destacada: true))
            return salida
        }

        private func textoDe(_ centavos: Int?) -> String {
            centavos.map { Dinero.pesos($0) } ?? "—"
        }
    }

    /// Subtotal, IVA, ajuste y total como la web (`desgloseDeTotal`), a partir de lo que ya calculó el servidor. Con el
    /// margen antes del IVA (`marginMode` = `ANTES_IVA`) el subtotal, el descuento, el IVA, el IEPS y las retenciones ya
    /// traen el margen: se enseñan tal cual y no se vuelve a sumar nada.
    static func desglose(_ detalle: CotizacionDetalle) -> Desglose {
        let subtotal = CotizacionesRules.centavos(detalle.subtotal)
        let conIva = detalle.conIva != false
        let iva = CotizacionesRules.centavos(detalle.taxTotal)
        let total = CotizacionesRules.centavos(detalle.total)
        let modo = detalle.modoMargen
        let descuento = CotizacionesRules.centavos(detalle.discountTotal)
        let ieps = CotizacionesRules.centavos(detalle.iepsTotal)
        let retencion = CotizacionesRules.centavos(detalle.retentionTotal)

        var ajuste: Int?
        if let subtotal, let total {
            var resto: Int = total - subtotal
            switch modo {
            case .despuesIva:
                resto -= iva ?? 0
            case .antesIva:
                resto += descuento ?? 0
                resto -= iva ?? 0
                resto -= ieps ?? 0
                resto += retencion ?? 0
            }
            // Menos de un centavo de diferencia es redondeo, no un ajuste.
            if abs(resto) > 1 { ajuste = resto }
        }

        var margenTexto: String?
        if let margen = decimal(detalle.marginPercent), margen != 0 {
            margenTexto = CotizacionesRules.numeroTexto(detalle.marginPercent)
        }

        var tasa: String?
        let capturadas = detalle.items ?? []
        if !capturadas.isEmpty {
            var tasas: Set<String> = []
            for partida in capturadas {
                tasas.insert(CotizacionesRules.numeroTexto(partida.tax) ?? "16")
            }
            if tasas.count == 1 { tasa = tasas.first }
        }

        return Desglose(
            subtotalCentavos: subtotal,
            ivaCentavos: iva,
            tasaIva: tasa,
            ajusteCentavos: ajuste,
            totalCentavos: total,
            conIva: conIva,
            moneda: moneda(detalle),
            modoMargen: modo,
            margenTexto: margenTexto,
            margenIncluidoCentavos: CotizacionesRules.centavos(detalle.marginSubtotalAmount),
            descuentoCentavos: descuento,
            iepsCentavos: ieps,
            retencionCentavos: retencion
        )
    }

    // MARK: - Historial compacto

    /// Las últimas `maximo` filas del historial, conservando sus encabezados de día. Lo que sobra se ve en la
    /// pantalla completa del Historial.
    static func recortar(_ secciones: [HistorialSeccion], maximo: Int) -> [HistorialSeccion] {
        var restantes = max(maximo, 0)
        var salida: [HistorialSeccion] = []
        for seccion in secciones {
            if restantes <= 0 { break }
            let filas = Array(seccion.filas.prefix(restantes))
            if filas.isEmpty { continue }
            restantes -= filas.count
            salida.append(HistorialSeccion(id: seccion.id, titulo: seccion.titulo, filas: filas))
        }
        return salida
    }

    // MARK: - Utilidades

    static func limpio(_ valor: String?) -> String? {
        guard let texto = valor?.trimmingCharacters(in: .whitespacesAndNewlines), !texto.isEmpty else { return nil }
        return texto
    }

    private static func mayusculas(_ valor: String?) -> String {
        (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }

    /// Número decimal escrito como lo manda el API (`14500.5`, `-3`, `1e9`); `nil` si no es un número.
    static let patronNumero = "^[+-]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][+-]?[0-9]+)?$"

    static func decimal(_ valor: String?) -> Decimal? {
        guard let texto = valor?.trimmingCharacters(in: .whitespacesAndNewlines),
              !texto.isEmpty, texto != "null",
              texto.range(of: patronNumero, options: .regularExpression) != nil else { return nil }
        if let leido = Decimal(string: texto, locale: Locale(identifier: "en_US_POSIX")) { return leido }
        if let doble = Double(texto), doble.isFinite { return Decimal(doble) }
        return nil
    }

    /// Pesos → centavos, a centavo «hacia arriba en el medio» (`HALF_UP`), como el servidor.
    private static func aCentavos(_ pesos: Decimal) -> Int {
        var porCien: Decimal = pesos * 100
        var redondeado = Decimal()
        NSDecimalRound(&redondeado, &porCien, 0, .plain)
        return NSDecimalNumber(decimal: redondeado).intValue
    }
}
