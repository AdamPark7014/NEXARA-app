import Foundation

/// «Lo que me toca decidir» en la bandeja de Aprobaciones (Adam, 20-12-2026: «que los mandos altos decidan todo sin
/// vueltas, en web y teléfono»). Reglas puras (solo Foundation): qué botones lleva cada elemento, qué ruta y qué cuerpo
/// manda cada decisión, qué se lee en la fila y qué se le dice a quien decidió. Espejo de `apps/web/lib/decisiones.ts`
/// (`ACCION_DECISION`, `rutaDecision`) y de `gruposDeDecision` de `apps/web/lib/bandeja.ts`; el contrato de los datos es
/// `apps/api/src/me/decisiones.service.ts`.
///
/// Desde el 21-12-2026 («cada cosa que se tenga que aprobar salga… en el inicio») la API junta aquí todo lo que se
/// aprueba y dice con qué ruta se decide cada grupo (`decision`): un tipo nuevo aparece y se decide sin publicar otra
/// versión. Lo enseñan la bandeja y «Te toca decidir» del Inicio. Con una API anterior, las rutas de siempre:
///
///  · Gastos y vehículos: `PATCH expenses/:id/approve` y `PATCH vehicles/:id/approve` con `{ action, note }`.
///  · Herramienta: `POST tool-requests/:id/approve` (`{}`) y `POST tool-requests/:id/reject` (`{ adminNotes }`).
///  · Cotizaciones: no se aprueban aquí; «Revisar» abre la cotización.
///
/// Las decisiones son SOLO EN LÍNEA (ver `ApiClient.isNeverQueued`, `ApiClient.esSoloEnLinea` y
/// `AprobacionesRepository.decidirElemento`): una decisión encolada podría llegar cuando otro ya decidió.
enum DecisionesRules {

    // MARK: Textos

    /// Lo mínimo que se acepta como motivo de rechazo, en caracteres (la web pide 5 en el mismo diálogo).
    static let motivoMinimo = 5

    static let textoRechazar = "Rechazar"
    static let textoRevisar = "Revisar"

    static var faltaMotivoTexto: String { "Escribe el motivo del rechazo (al menos \(motivoMinimo) letras)." }
    static let seDecideAbriendola = "Esto se decide abriéndolo."
    /// Lo que dice el renglón mientras se puede deshacer: todavía no ha salido nada.
    static let seMandaEnseguida = "Se manda en 5 segundos"
    /// Pasados los 5 s, cuánto se espera a que termine otra decisión antes de soltar el botón.
    static let esperaTurnoMs = 15_000

    /// El segundo golpe de un doble toque llega antes de esto: no es que alguien quiera deshacer.
    static func yaSePuedeDeshacer(_ transcurrido: TimeInterval) -> Bool { transcurrido >= 0.6 }

    static let sinSenalAlDecidir = "Sin conexión: la decisión no se registró, inténtalo cuando regrese la señal."
    static let otraDecisionEnCamino = "Hay otra decisión en camino. Espera un momento."

    /// El texto del botón principal de cada grupo (`ACCION_DECISION` de la web). Las cotizaciones no se aprueban aquí.
    static func textoAccion(_ clave: ClaveDecision) -> String? {
        switch clave {
        case .gastos, .viaticos, .incidencias: return "Aprobar"
        case .solicitudes, .motivos: return "Aceptar"
        case .vehiculos, .herramientas, .multas, .firmas, .rhSolicitudes, .bajas, .renovaciones, .requisiciones, .materiales, .otra:
            return "Aprobar"
        case .cotizaciones, .evidencias, .cargos: return nil
        }
    }

    /// El verbo del botón de un grupo: el que mandó la API o el de siempre.
    static func textoAccion(_ grupo: GrupoDecision) -> String? {
        guard let propio = textoAccion(grupo.clave) else { return nil }
        return limpio(grupo.accion).map(AprobacionesRules.nombreLegible) ?? propio
    }

    /// Título de la hoja que pide el motivo del rechazo.
    static func tituloHojaRechazo(_ clave: ClaveDecision) -> String {
        switch clave {
        case .gastos: return "Rechazar gasto"
        case .vehiculos: return "Rechazar préstamo"
        case .herramientas: return "Rechazar herramienta"
        case .materiales: return "Rechazar material"
        case .viaticos: return "Rechazar viático"
        case .multas: return "Rechazar multa"
        case .bajas: return "Rechazar baja"
        case .renovaciones: return "Rechazar renovación"
        case .requisiciones: return "Rechazar requisición"
        case .solicitudes: return "Rechazar petición"
        case .motivos: return "Rechazar motivo"
        case .incidencias: return "Rechazar descuento"
        case .rhSolicitudes: return "Rechazar solicitud"
        case .cotizaciones, .firmas, .evidencias, .cargos, .otra: return "Rechazar"
        }
    }

    /// «Diego Ramírez verá este motivo.» / «Quien lo pidió verá este motivo.»
    static func avisoDelMotivo(persona: String?) -> String {
        guard let quien = limpio(persona) else { return "Quien lo pidió verá este motivo." }
        return "\(quien) verá este motivo."
    }

    // MARK: Qué botones lleva un elemento

    /// Lo que se pinta debajo de un elemento.
    struct Botones: Equatable {
        /// «Autorizar» / «Aprobar»; `nil` si no se decide aquí.
        var principal: String? = nil
        /// «Rechazar» (pide motivo).
        var rechazar = false
        /// «Revisar»: lo abre (la cotización, las fotos de la evidencia, la firma).
        var revisar = false
        /// Por qué no se puede aprobar aquí (texto secundario), si el servidor lo dijo.
        var motivoNo: String? = nil

        var hayAccion: Bool { principal != nil || rechazar || revisar }
    }

    /// A dónde lleva «Revisar» lo que no se decide en la fila. `incidencia` es lo que se abre en una hoja dentro de
    /// Aprobaciones: una incidencia o un cargo por pérdida.
    enum Destino: Hashable { case cotizacion, evidencia, firmas, incidencia }

    /// `nil`: la app no tiene dónde abrirlo.
    static func destino(_ clave: ClaveDecision) -> Destino? {
        switch clave {
        case .cotizaciones: return .cotizacion
        case .evidencias: return .evidencia
        case .firmas: return .firmas
        case .incidencias, .cargos: return .incidencia
        default: return nil
        }
    }

    /// Cotizaciones: solo «Revisar» (y solo si la app tiene esa pantalla, `abreCotizacion`). Lo demás: si `aprobable`,
    /// el botón principal y «Rechazar»; si no, ningún botón y el `motivoNo` en texto secundario (como la web, que ahí
    /// solo ofrece abrirlo).
    static func botones(clave: ClaveDecision, elemento: ElementoDecision, abreCotizacion: Bool = true) -> Botones {
        botones(grupo: GrupoDecision(clave: clave), elemento: elemento, abre: abreCotizacion ? [.cotizacion] : [])
    }

    /// Una incidencia o un cargo no los pide nadie: son de esa persona.
    static func rotuloDePersona(_ clave: ClaveDecision) -> String { clave == .incidencias || clave == .cargos ? "De" : "Lo pide" }

    /// Lo mismo con todo lo que quien mira puede abrir desde donde está (`abre`).
    static func botones(grupo: GrupoDecision, elemento: ElementoDecision, abre: Set<Destino>) -> Botones {
        let revisar = destino(grupo.clave).map { abre.contains($0) } ?? false
        if grupo.clave == .cotizaciones { return Botones(revisar: revisar) }
        if seDecideAqui(grupo, elemento) { return Botones(principal: textoAccion(grupo), rechazar: true) }
        var motivo = limpio(elemento.motivoNo)
        if grupo.clave == .incidencias, !revisar { motivo = motivo ?? "Se decide en Usuarios, en Incidencias." }
        return Botones(revisar: revisar, motivoNo: motivo)
    }

    /// Se decide en la fila: el servidor lo permite y se sabe con qué ruta.
    static func seDecideAqui(_ grupo: GrupoDecision, _ elemento: ElementoDecision) -> Bool {
        elemento.aprobable && ruta(grupo: grupo, id: elemento.id, aprobar: true, motivo: nil) != nil
    }

    // MARK: Lo que se lee

    /// El título del elemento: «Cable THW y conectores», «Nissan NP300 · DEM-456-B».
    static func tituloElemento(_ elemento: ElementoDecision) -> String {
        limpio(elemento.titulo) ?? "Solicitud \(elemento.id)"
    }

    /// «$1,284.50» (formato único de dinero); `nil` si el elemento no trae importe.
    static func montoTexto(_ centavos: Int?) -> String? {
        centavos.map { Dinero.pesos($0) }
    }

    /// Quién lo pide, salvo que el título ya lo diga («Permiso · Pablo Nieto»).
    private static func personaSiFalta(_ e: ElementoDecision) -> String? {
        limpio(e.persona).flatMap { e.titulo.localizedCaseInsensitiveContains($0) ? nil : $0 }
    }

    /// «persona · $monto · detalle», sin las piezas vacías.
    static func lineaSecundaria(_ elemento: ElementoDecision) -> String {
        [personaSiFalta(elemento), montoTexto(elemento.montoCentavos), limpio(elemento.detalle)]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// Bajo el título del grupo, solo lo que no dicen sus renglones: cuánto suman, o por qué te llegó una cotización.
    static func resumenGrupo(_ grupo: GrupoDecision) -> String? {
        switch grupo.clave {
        case .cotizaciones:
            return grupo.cantidad == 1 ? "Te pidieron revisarla antes de enviarla" : "Te pidieron revisarlas antes de enviarlas"
        case .gastos, .viaticos:
            // Con una sola, su importe ya va en el renglón.
            guard grupo.cantidad > 1, let centavos = grupo.importeCentavos, centavos > 0 else { return nil }
            return "Suman \(Dinero.resumen(centavos))"
        default:
            return nil
        }
    }

    /// «Viáticos por autorizar · 2»; con una sola el número sobra: seis títulos seguidos terminaban en «· 1».
    static func tituloDeGrupo(_ grupo: GrupoDecision) -> String {
        grupo.cantidad > 1 ? "\(grupo.titulo) · \(grupo.cantidad)" : grupo.titulo
    }

    /// Cuántos del grupo no caben en la lista (el API manda máximo 20 por grupo).
    static func masSinVer(_ grupo: GrupoDecision) -> Int { max(0, grupo.cantidad - grupo.elementos.count) }

    static func textoMasSinVer(_ cuantos: Int) -> String? {
        cuantos > 0 ? "Y \(cuantos) más. Salen aquí cuando decidas estas." : nil
    }

    /// Lo que lee VoiceOver de un elemento.
    static func etiquetaVoz(_ elemento: ElementoDecision) -> String {
        [tituloElemento(elemento), limpio(elemento.alerta), lineaSecundaria(elemento), limpio(elemento.motivoNo)]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: ". ")
    }

    // MARK: Decidir

    enum Metodo: String, Equatable {
        case patch = "PATCH"
        case post = "POST"
    }

    /// La petición de una decisión: método, ruta (sin el prefijo `/api`) y cuerpo.
    struct RutaDecision: Equatable {
        let metodo: Metodo
        let ruta: String
        let cuerpo: [String: ValorDecision]
    }

    /// Solo rutas de la propia API: relativas, sin salirse de ella y con el lugar del id (la misma regla de la web).
    private static let rutaValida = "^[a-z][a-z0-9-]*(/[a-z0-9-]+)*/\\{id\\}(/[a-z0-9-]+)*$"

    static func sirve(_ como: ComoSeDecide) -> Bool { sirve(como.aprobar) && sirve(como.rechazar) }

    private static func sirve(_ r: RutaDeGrupo) -> Bool {
        Metodo(rawValue: r.metodo) != nil && r.ruta.range(of: rutaValida, options: .regularExpression) != nil
    }

    /// Las rutas de una API que todavía no manda `decision`.
    private static func comoAntes(_ clave: ClaveDecision) -> ComoSeDecide? {
        func porAccion(_ ruta: String) -> ComoSeDecide {
            ComoSeDecide(
                aprobar: RutaDeGrupo(metodo: "PATCH", ruta: ruta, cuerpo: ["action": "approve"]),
                rechazar: RutaDeGrupo(metodo: "PATCH", ruta: ruta, cuerpo: ["action": "reject"], campoMotivo: "note")
            )
        }
        switch clave {
        case .gastos: return porAccion("expenses/{id}/approve")
        case .vehiculos: return porAccion("vehicles/{id}/approve")
        case .herramientas:
            return ComoSeDecide(
                aprobar: RutaDeGrupo(metodo: "POST", ruta: "tool-requests/{id}/approve"),
                rechazar: RutaDeGrupo(metodo: "POST", ruta: "tool-requests/{id}/reject", campoMotivo: "adminNotes")
            )
        default: return nil
        }
    }

    /// Ruta y cuerpo de la decisión de un grupo (`rutaDecision` de la web): los que mandó la API o, si no mandó, los de
    /// siempre; `nil` si se decide abriéndolo. El motivo solo viaja al rechazar y va sin espacios en los bordes.
    static func ruta(grupo: GrupoDecision, id: Int, aprobar: Bool, motivo: String?) -> RutaDecision? {
        guard id > 0, textoAccion(grupo.clave) != nil, let como = grupo.decision ?? comoAntes(grupo.clave), sirve(como) else { return nil }
        let r = aprobar ? como.aprobar : como.rechazar
        guard let metodo = Metodo(rawValue: r.metodo) else { return nil }
        var cuerpo = r.cuerpo
        if !aprobar, let campo = r.campoMotivo { cuerpo[campo] = .texto(motivoLimpio(motivo)) }
        return RutaDecision(metodo: metodo, ruta: r.ruta.replacingOccurrences(of: "{id}", with: String(id)), cuerpo: cuerpo)
    }

    static func ruta(clave: ClaveDecision, id: Int, aprobar: Bool, motivo: String?) -> RutaDecision? {
        ruta(grupo: GrupoDecision(clave: clave), id: id, aprobar: aprobar, motivo: motivo)
    }

    static func motivoLimpio(_ motivo: String?) -> String {
        (motivo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func motivoValido(_ motivo: String?) -> Bool {
        motivoLimpio(motivo).count >= motivoMinimo
    }

    /// Por qué «Rechazar» está apagado en la hoja; `nil` si ya se puede.
    static func faltaMotivo(_ motivo: String?) -> String? {
        motivoValido(motivo) ? nil : faltaMotivoTexto
    }

    /// Lo que se le dice a quien acaba de decidir.
    static func mensajeListo(clave: ClaveDecision, aprobar: Bool) -> String {
        switch clave {
        case .gastos: return aprobar ? "Gasto aprobado." : "Gasto rechazado."
        case .vehiculos: return aprobar ? "Préstamo de vehículo aprobado." : "Préstamo de vehículo rechazado."
        case .herramientas: return aprobar ? "Herramienta aprobada." : "Herramienta rechazada."
        case .materiales: return aprobar ? "Material aprobado y apartado." : "Material rechazado."
        case .incidencias: return aprobar ? "Ya está en su nómina." : "No se descuenta. Quedó otra vez por decidir."
        default: return "Listo."
        }
    }

    /// Lo que avisa el servidor si aquello ya estaba decidido así («Ya lo había autorizado Luis.»): pasa cuando la respuesta se
    /// perdió y se volvió a tocar, o cuando alguien se adelantó. `nil` si la decisión es esta. Gemelo de Android.
    static func avisoDelServidor(_ respuesta: Data) -> String? {
        let dato = (try? JSONSerialization.jsonObject(with: respuesta)) as? [String: Any]
        guard let aviso = dato?["avisoDecision"] as? String, !aviso.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        return aviso
    }

    /// Lo mismo para un elemento, diciendo cuál fue: «Aprobaste «Casetas».» con el verbo de su botón.
    static func mensajeListo(grupo: GrupoDecision, elemento: ElementoDecision, aprobar: Bool) -> String {
        switch grupo.clave {
        case .incidencias: return mensajeListo(clave: grupo.clave, aprobar: aprobar)
        default: break
        }
        let verbo: String
        if !aprobar {
            verbo = "Rechazaste"
        } else {
            switch textoAccion(grupo) {
            case "Aceptar": verbo = "Aceptaste"
            default: verbo = "Aprobaste"
            }
        }
        let apartado = grupo.clave == .materiales && aprobar ? " Quedó apartado." : ""
        return "\(verbo) «\(tituloElemento(elemento))».\(apartado)"
    }

    // MARK: «Te toca decidir» del Inicio

    /// Un elemento con su grupo: en Inicio van todos juntos.
    struct Fila: Identifiable, Hashable {
        let grupo: GrupoDecision
        let elemento: ElementoDecision
        var id: String { DecisionesRules.llave(grupo, elemento.id) }
    }

    /// Cuántas caben en Inicio sin tocar «Ver las N», igual que la web.
    static let enInicio = 3

    /// «dom 28 dic» y «28 dic 22:42» no se parten en dos renglones («28 / dic»).
    static func sinPartirFechas(_ texto: String) -> String {
        let mes = "(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)"
        let diaDeSemana = "(lun|mar|mié|jue|vie|sáb|dom)"
        return texto
            .replacingOccurrences(of: #"(\d{1,2}) "# + mes + #"\b"#, with: "$1\u{00A0}$2", options: .regularExpression)
            .replacingOccurrences(of: mes + #" (\d{1,2}:\d{2})"#, with: "$1\u{00A0}$2", options: .regularExpression)
            .replacingOccurrences(of: diaDeSemana + #" (\d{1,2})"#, with: "$1\u{00A0}$2", options: .regularExpression)
    }

    /// Todas las decisiones en una sola fila: primero lo que se decide ahí mismo y, dentro de eso, lo de más dinero (como
    /// `ordenarDecisiones` de la web). `sin`: lo que ese Inicio ya enseña en otra parte.
    static func paraInicio(_ grupos: [GrupoDecision], sin: Set<ClaveDecision> = []) -> [Fila] {
        let todas = grupos.filter { !sin.contains($0.clave) }.flatMap { g in g.elementos.map { Fila(grupo: g, elemento: $0) } }
        // `sorted` no promete conservar el orden de los empates: se desempata con el de llegada.
        return todas.enumerated().sorted { a, b in
            let (da, db) = (seDecideAqui(a.element.grupo, a.element.elemento), seDecideAqui(b.element.grupo, b.element.elemento))
            if da != db { return da }
            let (ma, mb) = (a.element.elemento.montoCentavos ?? 0, b.element.elemento.montoCentavos ?? 0)
            return ma != mb ? ma > mb : a.offset < b.offset
        }.map(\.element)
    }

    /// Cuántas esperan de verdad: la API manda hasta 20 por grupo, pero dice cuántas son.
    static func cuantas(_ grupos: [GrupoDecision], sin: Set<ClaveDecision> = []) -> Int {
        total(grupos.filter { !sin.contains($0.clave) })
    }

    /// «Viáticos por autorizar · Ana · $1,250.00 · Transporte»: en Inicio la fila dice además de qué se trata.
    /// Con tres datos o más en el detalle (fechas, quién falta, cuántos días le tocan), uno por renglón: de corrido era un
    /// párrafo gris que nadie leía.
    static func lineaEnInicio(_ fila: Fila, conGrupo: Bool = true) -> String {
        let e = fila.elemento
        // Con el nombre de cada dato si la API lo manda: «Motivo: viaje familiar» se lee; el valor suelto, no.
        let sueltos: [String] = (limpio(e.detalle) ?? "").components(separatedBy: " · ").compactMap { limpio($0) }
        let partes: [String] = e.datos.isEmpty ? sueltos : e.datos.map { "\($0.nombre): \($0.valor)" }
        guard !e.datos.isEmpty || partes.count >= 3 else {
            return [conGrupo ? limpio(fila.grupo.titulo) : nil, limpio(lineaSecundaria(e))].compactMap { $0 }.joined(separator: " · ")
        }
        let cabeza = [conGrupo ? limpio(fila.grupo.titulo) : nil, personaSiFalta(e), montoTexto(e.montoCentavos)].compactMap { $0 }.joined(separator: " · ")
        return ([cabeza] + partes).filter { !$0.isEmpty }.joined(separator: "\n")
    }

    /// Lo mismo en un renglón: quién y cuánto; sin importe, los dos primeros datos del detalle (cuándo y cuánto tiempo o para qué).
    /// El detalle completo sale al abrirlo.
    static func lineaCorta(_ fila: Fila) -> String {
        let e = fila.elemento
        let partes = [personaSiFalta(e), montoTexto(e.montoCentavos)].compactMap { $0 }
        let clave = e.montoCentavos == nil ? limpio(e.detalle)?.components(separatedBy: " · ").prefix(2).joined(separator: " · ") : nil
        return (partes + [clave ?? limpio(fila.grupo.titulo).map(grupoCorto)])
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// El renglón cerrado de la bandeja, bajo el título de su grupo: quién, cuánto y los dos primeros datos. De corrido eran
    /// seis renglones de letra gris; lo demás sale al tocarlo.
    static func lineaDeBandeja(_ elemento: ElementoDecision) -> String {
        var corto = elemento
        corto.detalle = elemento.detalle.components(separatedBy: " · ").filter { !$0.isEmpty }.prefix(2).joined(separator: " · ")
        return lineaSecundaria(corto)
    }

    /// «Gastos por autorizar» → «Gastos»: el botón de la fila ya dice qué falta y el título entero no cabía («Gastos por…»).
    static func grupoCorto(_ titulo: String) -> String {
        for cola in [" por autorizar", " por aprobar", " por revisar", " por decidir", " pendientes"] where titulo.hasSuffix(cola) {
            return String(titulo.dropLast(cola.count))
        }
        return titulo
    }

    // MARK: Datos

    /// `me/decisiones` contesta 403 si la persona no puede decidir nada de esto y 404 en un API anterior: en los dos
    /// casos son «cero grupos», sin error.
    static func sinGrupos(codigoHttp: Int) -> Bool { codigoHttp == 403 || codigoHttp == 404 }

    /// Clave única de un elemento entre todos los grupos: marca cuál decisión va en camino.
    /// Su id en el panel derecho del iPad: muy negativo, para no marcar el renglón de una firma o una actividad con el mismo número.
    static func idEnPanel(_ llave: String) -> Int {
        let suma = llave.unicodeScalars.reduce(7) { ($0 &* 31 &+ Int($1.value)) & 0xffff_ffff }
        return -(1 << 40) - suma
    }

    static func buscar(_ grupos: [GrupoDecision], llave buscada: String) -> (GrupoDecision, ElementoDecision)? {
        for grupo in grupos {
            if let elemento = grupo.elementos.first(where: { llave(grupo, $0.id) == buscada }) { return (grupo, elemento) }
        }
        return nil
    }

    static func primeraLlave(_ grupos: [GrupoDecision]) -> String? {
        grupos.first { !$0.elementos.isEmpty }.flatMap { grupo in grupo.elementos.first.map { llave(grupo, $0.id) } }
    }

    /// Lo que se ve al abrir el renglón, dicho en él: con foto, que se vea la foto antes de aprobar.
    static func invitacion(_ e: ElementoDecision) -> String { e.comprobante == nil ? "Ver o rechazar" : "Ver comprobante" }

    /// Ancho del panel desde el que la foto del comprobante cabe junto a los datos (Android `ANCHO_FOTO_AL_LADO`).
    static let anchoFotoAlLado: CGFloat = 640

    /// En el panel ancho del iPad la foto va junto a los datos: debajo, los botones la tapaban.
    static func fotoAlLado(conComprobante: Bool, ancho: CGFloat) -> Bool { conComprobante && ancho >= anchoFotoAlLado }

    /// Lo que mide esa foto: lo que deja el panel sin título ni botones, para que quepa entera sin bajar.
    static func altoDeFotoAlLado(altoDelPanel: CGFloat) -> CGFloat { min(440, max(200, altoDelPanel - 230)) }

    static func llave(_ clave: ClaveDecision, _ id: Int) -> String { "\(clave.rawValue)-\(id)" }
    static func llave(_ grupo: GrupoDecision, _ id: Int) -> String { "\(grupo.claveApi)-\(id)" }

    /// Lo que enseña la bandeja de Aprobaciones: las firmas del flujo y las evidencias ya tienen ahí su propia sección (con
    /// su detalle y su lote); repetirlas las contaría dos veces.
    static func paraBandeja(_ grupos: [GrupoDecision]) -> [GrupoDecision] {
        grupos.filter { $0.clave != .firmas && $0.clave != .evidencias }
    }

    /// El número de Aprobaciones (el módulo y el Inicio), igual al de la web. La API nueva ya trae las firmas y las evidencias, sin
    /// repetir la firma de un gasto que también espera autorización; con una anterior se suman las del flujo. `nil` = no se pudo leer nada.
    static func cuenta(_ respuesta: DecisionesRespuesta?, firmas: Int?) -> Int? {
        guard let respuesta else { return firmas }
        if cubreFirmas(respuesta) { return total(respuesta.grupos) }
        return (firmas ?? 0) + total(paraBandeja(respuesta.grupos))
    }

    static func cubreFirmas(_ respuesta: DecisionesRespuesta?) -> Bool {
        respuesta?.cubre.contains(ClaveDecision.firmas.rawValue) ?? false
    }

    /// Los ids de las firmas del flujo que son de un gasto que ya sale en «Gastos por autorizar»: es la misma decisión.
    static func firmasRepetidas(_ firmas: [AprobacionPendiente], _ grupos: [GrupoDecision]) -> Set<Int> {
        let gastos: Set<Int> = Set(grupos.filter { $0.clave == .gastos }.flatMap { grupo in grupo.elementos.map { $0.id } })
        var repetidas: Set<Int> = []
        for firma in firmas {
            guard let instancia = firma.instance, let gasto = instancia.entityId else { continue }
            if instancia.entityType?.uppercased() == "EXPENSE", gastos.contains(gasto) { repetidas.insert(firma.id) }
        }
        return repetidas
    }

    /// La API ya junta aquí los viáticos (aunque hoy no haya): la bandeja no los cuenta otra vez de su módulo.
    static func cubreViaticos(_ respuesta: DecisionesRespuesta) -> Bool {
        respuesta.cubre.contains(ClaveDecision.viaticos.rawValue)
    }

    static func total(_ grupos: [GrupoDecision]) -> Int { grupos.reduce(0) { $0 + $1.cantidad } }

    static func tieneGrupo(_ grupos: [GrupoDecision], _ clave: ClaveDecision) -> Bool {
        grupos.contains { $0.clave == clave }
    }

    /// Los grupos sin el elemento ya decidido (el servidor confirmó): baja la cuenta, resta su importe y, si el grupo se
    /// queda sin elementos, desaparece. Mientras llega la recarga, la lista no enseña lo que ya se decidió.
    static func sinElemento(_ grupos: [GrupoDecision], clave: ClaveDecision, id: Int) -> [GrupoDecision] {
        sinElemento(grupos, llave: llave(clave, id))
    }

    static func sinElemento(_ grupos: [GrupoDecision], llave quitada: String) -> [GrupoDecision] {
        grupos.compactMap { grupo -> GrupoDecision? in
            guard let indice = grupo.elementos.firstIndex(where: { llave(grupo, $0.id) == quitada }) else { return grupo }
            var nuevo = grupo
            let quitado = nuevo.elementos.remove(at: indice)
            nuevo.cantidad = max(0, nuevo.cantidad - 1)
            if let importe = nuevo.importeCentavos {
                nuevo.importeCentavos = max(0, importe - (quitado.montoCentavos ?? 0))
            }
            return nuevo.elementos.isEmpty ? nil : nuevo
        }
    }

    // MARK: Utilidades

    private static func limpio(_ texto: String?) -> String? {
        guard let recortado = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !recortado.isEmpty else { return nil }
        return recortado
    }
}
