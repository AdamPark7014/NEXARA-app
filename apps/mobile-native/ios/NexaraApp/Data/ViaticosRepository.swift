import Foundation

/// Viáticos de Core (`apps/api/src/viaticos`): el circuito completo del anticipo
/// —pedir con la foto del ticket, autorizar, repartir entre actividades,
/// comprobar y pagar— desde el teléfono.
///
/// El API ya viene filtrado por persona y por jefe: `GET viatics` devuelve lo
/// propio a quien solo pide viáticos y, a quien los administra, lo de su gente.
/// La app no decide quién ve qué; solo pinta lo que llega.
///
/// Todo campo que el API pueda mandar en `null` se decodifica con valor por
/// omisión: un registro raro deja la tarjeta incompleta, nunca tumba la pantalla.

// MARK: - DTOs

/// Una parte del reparto tal como la devuelve el API.
struct ViaticoReparto: Decodable, Identifiable, Hashable {
    var id: Int = 0
    var actividadId: Int = 0
    var monto: Double = 0
    var nota: String?
    /// Solo en el detalle (`GET viatics/:id`).
    var actividad: ViaticoActividadRef?

    private enum CodingKeys: String, CodingKey { case id, actividadId, monto, nota, actividad }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        actividadId = (try? c.decode(Int.self, forKey: .actividadId)) ?? 0
        monto = c.dineroFlexible(.monto) ?? 0
        nota = try? c.decode(String.self, forKey: .nota)
        actividad = try? c.decode(ViaticoActividadRef.self, forKey: .actividad)
    }

    var centavos: Int { Dinero.deApi(monto) }

    var titulo: String {
        if let actividad {
            let etiqueta = [actividad.anNumber, actividad.titulo]
                .compactMap { $0 }
                .first { !$0.isEmpty }
            if let etiqueta { return etiqueta }
        }
        return "Actividad #\(actividadId)"
    }
}

struct ViaticoActividadRef: Decodable, Hashable {
    var id: Int = 0
    var anNumber: String?
    var titulo: String?

    private enum CodingKeys: String, CodingKey { case id, anNumber, titulo }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        anNumber = try? c.decode(String.self, forKey: .anNumber)
        titulo = try? c.decode(String.self, forKey: .titulo)
    }
}

/// Estado del anticipo (`resumenLiquidacion` del servidor): qué se entregó, qué
/// se comprobó y quién le debe a quién.
struct ViaticoLiquidacion: Decodable, Hashable {
    /// `SIN_COMPROBAR` | `CUADRADO` | `POR_DEVOLVER` | `POR_REEMBOLSAR`.
    enum Estado: String {
        case sinComprobar = "SIN_COMPROBAR"
        case cuadrado = "CUADRADO"
        case porDevolver = "POR_DEVOLVER"
        case porReembolsar = "POR_REEMBOLSAR"
    }

    var entregado: Double = 0
    var comprobado: Double?
    var saldo: Double?
    var estadoRaw: String = ""
    /// Tickets ya subidos que esperan la revisión de la gestora (aún no bajan el saldo). 0 con una API vieja.
    var enRevision: Double = 0
    var ticketsEnRevision: Int = 0
    /// Tickets por el mismo importe que otro: no suman hasta confirmar si son otro gasto. 0 con una API vieja.
    var ticketsSinConfirmar: Int = 0
    /// `FALTA` (por subir) | `EN_REVISION` (falta que administración lo revise) | `COMPLETA`. Nulo con una API vieja.
    var comprobacion: String?
    /// Lo que falta por subir: lo entregado menos lo aprobado y lo que está en revisión.
    var faltaComprobar: Double?
    /// «Comprobado $500.00 de $1,000.00 · En revisión $250.00 · Falta $250.00», ya escrito por la API.
    var desglose: String?

    private enum CodingKeys: String, CodingKey {
        case entregado, comprobado, saldo, enRevision, ticketsEnRevision, ticketsSinConfirmar
        case comprobacion, faltaComprobar, desglose
        case estadoRaw = "estado"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        entregado = c.dineroFlexible(.entregado) ?? 0
        comprobado = c.dineroFlexible(.comprobado)
        saldo = c.dineroFlexible(.saldo)
        estadoRaw = (try? c.decode(String.self, forKey: .estadoRaw)) ?? ""
        enRevision = c.dineroFlexible(.enRevision) ?? 0
        ticketsEnRevision = (try? c.decode(Int.self, forKey: .ticketsEnRevision)) ?? 0
        ticketsSinConfirmar = (try? c.decode(Int.self, forKey: .ticketsSinConfirmar)) ?? 0
        comprobacion = try? c.decode(String.self, forKey: .comprobacion)
        faltaComprobar = c.dineroFlexible(.faltaComprobar)
        desglose = try? c.decode(String.self, forKey: .desglose)
    }

    /// Un viático de antes: su foto suelta espera que administración la revise. No hay nada más que subir.
    var fotoEnRevision: Bool { comprobacion == "EN_REVISION" && ticketsEnRevision == 0 }

    /// Lo que aún falta sin contar los tickets en revisión, en centavos (Android `faltaYEnRevision`).
    /// Antonio (21-12-2026) subió sus tickets y el saldo no bajaba: bajan hasta que la gestora los aprueba.
    var faltaCentavos: Int {
        switch estado {
        case .sinComprobar: return Dinero.deApi(entregado)
        case .porDevolver: return abs(saldoCentavos ?? 0)
        default: return 0
        }
    }

    var enRevisionCentavos: Int { max(0, Dinero.deApi(enRevision)) }

    /// Hay tickets subidos que esperan revisión y todavía falta comprobar algo.
    private var hayRevisionPendiente: Bool { faltaCentavos > 0 && enRevisionCentavos > 0 }

    var estado: Estado? { Estado(rawValue: estadoRaw.uppercased()) }

    var saldoCentavos: Int? { saldo.map { Dinero.deApi($0) } }

    /// Una línea corta para el chip de la lista.
    var resumenCorto: String? {
        guard let estado else { return nil }
        let saldo = abs(saldoCentavos ?? 0)
        if fotoEnRevision { return "Foto en revisión" }
        if hayRevisionPendiente {
            return enRevisionCentavos >= faltaCentavos
                ? "Tickets en revisión"
                : "Falta comprobar \(Dinero.pesos(faltaCentavos - enRevisionCentavos))"
        }
        switch estado {
        case .sinComprobar: return "Falta comprobar"
        case .cuadrado: return "Cuadrado"
        case .porDevolver: return "Falta comprobar \(Dinero.pesos(saldo))"
        case .porReembolsar: return "Te deben \(Dinero.pesos(saldo))"
        }
    }

    /// La explicación larga, para el detalle, con los tickets que no suman por repetir el importe de otro.
    var explicacion: String? {
        guard let base = explicacionDelSaldo else { return nil }
        if ticketsSinConfirmar <= 0 { return base }
        return base + (ticketsSinConfirmar == 1
            ? " Hay otro ticket que parece repetido y no se suma hasta confirmar si es otro gasto."
            : " Hay otros \(ticketsSinConfirmar) tickets que parecen repetidos y no se suman hasta confirmar si son otros gastos.")
    }

    private var explicacionDelSaldo: String? {
        guard let estado else { return nil }
        let saldo = abs(saldoCentavos ?? 0)
        if fotoEnRevision { return "La foto del gasto espera la revisión de administración." }
        if hayRevisionPendiente {
            let n = ticketsEnRevision
            let cuales = n == 1 ? "1 ticket" : (n > 1 ? "\(n) tickets" : "Tus tickets")
            let espera = n == 1 ? "espera" : "esperan"
            let inicio = "\(cuales) por \(Dinero.pesos(enRevisionCentavos)) \(espera) la revisión de administración. "
            // Lo que pasa de lo entregado se dice aquí: antes solo lo veía quien subía los tickets.
            let deMas = enRevisionCentavos - faltaCentavos
            let aviso = deMas <= 0
                ? ""
                : " Suman \(Dinero.pesos(deMas)) más que lo entregado" + (n > 1 ? ": revisa que ninguno esté repetido." : ".")
            return enRevisionCentavos >= faltaCentavos
                ? inicio + "Con ellos el anticipo queda comprobado: el saldo se actualiza en cuanto se aprueben." + aviso
                : inicio + "Aun con ellos faltarían \(Dinero.pesos(faltaCentavos - enRevisionCentavos)) por comprobar: sube los que te falten con «Comprobar con tickets»."
        }
        switch estado {
        case .sinComprobar: return "Todavía no subes tickets contra este anticipo."
        case .cuadrado: return "Los tickets cuadran con lo entregado y no hay nada pendiente."
        case .porDevolver: return "Quedan \(Dinero.pesos(saldo)) sin comprobar: sube más tickets con «Comprobar con tickets» o, si ya no vas a gastar, devuélvelos."
        case .porReembolsar: return "Gastaste \(Dinero.pesos(saldo)) de más: la empresa te los debe."
        }
    }

    var tono: NxTone {
        if fotoEnRevision { return .info }
        if hayRevisionPendiente { return enRevisionCentavos >= faltaCentavos ? .info : .warning }
        switch estado {
        case .cuadrado: return .success
        case .porDevolver: return .info
        case .porReembolsar: return .brand
        case .sinComprobar, .none: return .warning
        }
    }
}

struct ViaticoPersonaRef: Decodable, Hashable {
    var id: Int = 0
    var nombre: String = ""
    var avatarUrl: String?

    private enum CodingKeys: String, CodingKey { case id, nombre, avatarUrl }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        nombre = (try? c.decode(String.self, forKey: .nombre)) ?? ""
        avatarUrl = try? c.decode(String.self, forKey: .avatarUrl)
    }
}

/// Un viático. `Pendiente` | `Aprobado` | `Rechazado` | `Pagado`.
///
/// `montoAprobado` se sella al autorizar (el jefe puede recortar la cifra) y es
/// contra eso —no contra lo solicitado— que se comprueban los tickets. El
/// **reparto**, en cambio, va contra `montoSolicitado`: es lo que valida
/// `setReparto` del otro lado.
/// Lo que la API dice que quien mira puede hacer con un viático (39e719eab).
struct DecisionViatico: Decodable, Hashable {
    var aprobar: Bool = false
    var rechazar: Bool = false
    var motivo: String?
    /// A quién se espera: «Project manager», «Dirección» o el nombre del arquitecto que lleva el proyecto.
    var espera: String?
}

/// Solo en `GET viatics/:id` (20-12-2026): si quien mira puede regresar la decisión, y si eso reabre un pago.
struct RegresarViatico: Decodable, Hashable {
    var regresar: Bool = false
    var reabrirPago: Bool = false
    var motivo: String?

    private enum CodingKeys: String, CodingKey { case regresar, reabrirPago, motivo }

    init(regresar: Bool = false, reabrirPago: Bool = false, motivo: String? = nil) {
        self.regresar = regresar
        self.reabrirPago = reabrirPago
        self.motivo = motivo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        regresar = (try? c.decode(Bool.self, forKey: .regresar)) ?? false
        reabrirPago = (try? c.decode(Bool.self, forKey: .reabrirPago)) ?? false
        motivo = try? c.decode(String.self, forKey: .motivo)
    }
}

/// `PROYECTO`, `SERVICIO` u `OPERATIVO`, y cómo se llama.
struct CargoViatico: Decodable, Hashable {
    var destino: String?
    var nombre: String?
}

struct Viatico: Decodable, Identifiable, Hashable {
    var id: Int = 0
    var usuarioId: Int?
    var estatus: String = ""
    var categoria: String = ""
    var motivo: String = ""
    var montoSolicitado: Double = 0
    var montoAprobado: Double?
    var montoComprobado: Double?
    var fechaSolicitud: String?
    var fechaComprobacion: String?
    var ticketEvidenciaUrl: String?
    /// Comprobante (archivo) subido; con él o con el ticket cuenta como comprobado (bandeja, tanda 4).
    var comprobante: String?
    /// Cadena de aprobación (web `viatico-cadena.ts`): en qué paso se rechazó (0 project manager, 1 dirección) y el
    /// primer nombre de quien aprobó cada paso, en orden, sacado de `approvalTrail`.
    var approvalStep: Int?
    var firmas: [String] = []
    var contabilidadRef: String?
    var actividadId: Int?
    var actividad: ViaticoActividadRef?
    var usuario: ViaticoPersonaRef?
    var repartos: [ViaticoReparto] = []
    var liquidacion: ViaticoLiquidacion?
    /// Tope de la política (18-12-2026): 80 la comida por día, 600 el hotel por noche; nil en lo demás.
    var topePorUnidad: Double?
    /// `SOLICITUD` o `ASIGNACION`; con `asignadoPorId`, quien lo asignó no lo aprueba (18-12-2026).
    var origen: String?
    var asignadoPorId: Int?
    /// Solo en `GET viatics` (39e719eab): lo que quien mira puede hacer con este viático. Manda sobre la regla local.
    var puedeDecidir: DecisionViatico?
    /// Solo en el detalle: si quien mira puede regresar la decisión. Sin el dato, el botón no aparece.
    var puedeRegresar: RegresarViatico?
    /// A qué se carga, con su nombre ya resuelto (24-12-2026). Nil con una API vieja.
    var cargo: CargoViatico?
    /// Lo que la nómina ya le devolvió, y lo que falta depositar después de eso. Solo vienen si hubo algo.
    var pagadoPorNomina: Double?
    var porDepositar: Double?

    private enum CodingKeys: String, CodingKey {
        case id, usuarioId, estatus, categoria, motivo
        case montoSolicitado, montoAprobado, montoComprobado
        case fechaSolicitud, fechaComprobacion, ticketEvidenciaUrl, comprobante, contabilidadRef
        case approvalStep, approvalTrail
        case actividadId, actividad, usuario, repartos, liquidacion, topePorUnidad, origen, asignadoPorId
        case puedeDecidir, puedeRegresar, cargo, pagadoPorNomina, porDepositar
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        usuarioId = try? c.decode(Int.self, forKey: .usuarioId)
        estatus = (try? c.decode(String.self, forKey: .estatus)) ?? ""
        categoria = (try? c.decode(String.self, forKey: .categoria)) ?? ""
        motivo = (try? c.decode(String.self, forKey: .motivo)) ?? ""
        montoSolicitado = c.dineroFlexible(.montoSolicitado) ?? 0
        montoAprobado = c.dineroFlexible(.montoAprobado)
        montoComprobado = c.dineroFlexible(.montoComprobado)
        fechaSolicitud = try? c.decode(String.self, forKey: .fechaSolicitud)
        fechaComprobacion = try? c.decode(String.self, forKey: .fechaComprobacion)
        ticketEvidenciaUrl = try? c.decode(String.self, forKey: .ticketEvidenciaUrl)
        comprobante = try? c.decode(String.self, forKey: .comprobante)
        approvalStep = try? c.decode(Int.self, forKey: .approvalStep)
        let rastro = (try? c.decode([ViaticoFirma].self, forKey: .approvalTrail)) ?? []
        // Una decisión regresada empieza de cero: lo firmado antes ya no cuenta.
        let desde = (rastro.lastIndex { $0.action == "revert" } ?? -1) + 1
        firmas = rastro[desde...].filter { ($0.action ?? "").range(of: "aprob|approve", options: [.regularExpression, .caseInsensitive]) != nil }
            .map { ($0.userName ?? "").trimmingCharacters(in: .whitespaces) }
        contabilidadRef = try? c.decode(String.self, forKey: .contabilidadRef)
        actividadId = try? c.decode(Int.self, forKey: .actividadId)
        actividad = try? c.decode(ViaticoActividadRef.self, forKey: .actividad)
        usuario = try? c.decode(ViaticoPersonaRef.self, forKey: .usuario)
        repartos = (try? c.decode([ViaticoReparto].self, forKey: .repartos)) ?? []
        liquidacion = try? c.decode(ViaticoLiquidacion.self, forKey: .liquidacion)
        topePorUnidad = c.dineroFlexible(.topePorUnidad)
        origen = try? c.decode(String.self, forKey: .origen)
        asignadoPorId = try? c.decode(Int.self, forKey: .asignadoPorId)
        puedeDecidir = try? c.decode(DecisionViatico.self, forKey: .puedeDecidir)
        puedeRegresar = try? c.decode(RegresarViatico.self, forKey: .puedeRegresar)
        cargo = try? c.decode(CargoViatico.self, forKey: .cargo)
        pagadoPorNomina = c.dineroFlexible(.pagadoPorNomina)
        porDepositar = c.dineroFlexible(.porDepositar)
    }

    /// «Tope · $600.00 por noche» (hospedaje) o «… por día», como la web; nil sin tope o con una API anterior.
    var textoTope: String? {
        guard let topePorUnidad, !categoria.isEmpty else { return nil }
        let unidad = categoria.caseInsensitiveCompare("HOSPEDAJE") == .orderedSame ? "por noche" : "por día"
        return "Tope · \(Dinero.pesos(Dinero.deApi(topePorUnidad))) \(unidad)"
    }

    // MARK: Estado

    var estaPendiente: Bool { estatus.caseInsensitiveCompare("Pendiente") == .orderedSame }
    var estaAprobado: Bool { estatus.caseInsensitiveCompare("Aprobado") == .orderedSame }
    var estaRechazado: Bool { estatus.caseInsensitiveCompare("Rechazado") == .orderedSame }
    var estaPagado: Bool { estatus.caseInsensitiveCompare("Pagado") == .orderedSame }

    var tonoEstatus: NxTone {
        if estaAprobado { return .success }
        if estaPagado { return .brand }
        if estaRechazado { return .danger }
        if estaPendiente { return .warning }
        return .neutral
    }

    // MARK: Importes, en centavos

    var solicitadoCentavos: Int { Dinero.deApi(montoSolicitado) }
    var aprobadoCentavos: Int? { montoAprobado.map { Dinero.deApi($0) } }
    var comprobadoCentavos: Int? { montoComprobado.map { Dinero.deApi($0) } }

    /// Lo entregado: lo autorizado si ya lo hay; si no, lo solicitado.
    var vigenteCentavos: Int { aprobadoCentavos ?? solicitadoCentavos }

    /// El jefe recortó la cifra respecto de lo pedido.
    var fueRecortado: Bool {
        guard let aprobado = aprobadoCentavos else { return false }
        return aprobado != solicitadoCentavos
    }

    var titulo: String {
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        return limpio.isEmpty ? Self.etiquetaCategoria(categoria) : limpio
    }

    /// Categorías que acepta el servidor (`VIATIC_CATEGORIES`), con su nombre en pantalla.
    static let categorias: [(clave: String, etiqueta: String)] = [
        ("COMBUSTIBLE", "Gasolina"),
        ("CASETA", "Casetas"),
        ("ALIMENTACION", "Comidas"),
        ("HOSPEDAJE", "Hospedaje"),
        ("TRANSPORTE", "Transporte"),
        ("HERRAMIENTA", "Herramienta y material"),
        ("OTROS", "Otro"),
    ]

    static func etiquetaCategoria(_ categoria: String) -> String {
        let clave = categoria.trimmingCharacters(in: .whitespaces).uppercased()
        if let match = categorias.first(where: { $0.clave == clave }) { return match.etiqueta }
        guard !clave.isEmpty else { return "Viático" }
        return clave.lowercased().prefix(1).uppercased() + clave.lowercased().dropFirst()
    }
}

// MARK: - Repositorio

final class ViaticosRepository {
    static let shared = ViaticosRepository()
    private let api = ApiClient.shared
    private init() {}

    /// `GET viatics` — sin `limit`, el API devuelve el arreglo completo (tope de
    /// 200 del lado del servidor). Trae ya los repartos y la liquidación.
    ///
    /// A una o varias personas. No lleva ticket: se comprueba después. Es todo o nada: si una persona o actividad no vale, no se crea
    /// ninguno y el error dice cuál. Solo con señal: encolado, alguien podría asignarlo otra vez creyendo que no quedó.
    func asignar(_ a: AsignacionDeViatico) async throws -> (ids: [Int], estatus: [String?], totalCentavos: Int?) {
        struct Cuerpo: Encodable {
            let usuarioIds: [Int]
            let actividadIds: [Int]?
            let vehicleId: Int?
            let categoria: String
            let montoPorPersona: Double
            let motivo: String?
            let desde: String?
            let hasta: String?
            let destino: String?
            let proyectoId: Int?
            let servicioClienteId: Int?
            let foraneo: Bool?
        }
        struct Creado: Decodable {
            let id: Int?
            let estatus: String?
        }
        struct Respuesta: Decodable {
            let montoTotal: Double?
            let viaticos: [Creado]?
        }
        try await CoreRepository.requireOnline()
        let motivo = a.motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await api.postJSON(
            "viatics/assign/lote",
            body: Cuerpo(
                usuarioIds: a.personas,
                actividadIds: a.actividades.isEmpty ? nil : a.actividades,
                vehicleId: a.vehiculoId,
                categoria: a.categoria,
                montoPorPersona: Dinero.aApi(a.centavos),
                motivo: motivo.isEmpty ? nil : motivo,
                desde: a.desde.isEmpty ? nil : a.desde,
                hasta: a.hasta.isEmpty ? nil : a.hasta,
                destino: a.destino?.destino.rawValue,
                proyectoId: a.destino?.proyectoId,
                servicioClienteId: a.destino?.servicioClienteId,
                foraneo: a.destino?.foraneo
            )
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        // Ya se guardó: una respuesta rara solo quita el «Deshacer», no se cuenta como error.
        let r = try? JSONDecoder().decode(Respuesta.self, from: data)
        let creados = r?.viaticos ?? []
        return (creados.compactMap(\.id), creados.map(\.estatus), r?.montoTotal.map { Dinero.deApi($0) })
    }

    /// Vehículos y actividades para «Más datos». Son opcionales; `nil` si no se pudieron leer.
    func vehiculosParaAsignar() async -> [OpcionDestino]? {
        struct Fila: Decodable {
            let id: Int
            let nombre: String?
            let placas: String?
        }
        let filas = await leerDeApoyo { try JSONDecoder().decode([Fila].self, from: try await self.api.get("vehicles/inventory")) }
        return filas?.map { f in
            OpcionDestino(id: f.id, nombre: Self.unir(f.nombre ?? "Vehículo \(f.id)", f.placas))
        }
    }

    func actividadesParaAsignar() async -> [OpcionDestino]? {
        struct Fila: Decodable {
            let id: Int
            let anNumber: String?
            let titulo: String?
        }
        let filas = await leerDeApoyo { try JSONDecoder().decode([Fila].self, from: try await self.api.get("activities")) }
        return filas?.map { f in
            let texto = Self.unir(f.anNumber, f.titulo)
            return OpcionDestino(id: f.id, nombre: texto.isEmpty ? "Actividad \(f.id)" : texto)
        }
    }

    private static func unir(_ partes: String?...) -> String {
        partes.compactMap { $0?.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// `GET gestion-viaticos/por-facturar` — tickets aprobados sin factura. 403 a quien no lleva la mesa.
    func porFacturar() async throws -> PorFacturar {
        try JSONDecoder().decode(PorFacturar.self, from: try await api.get("gestion-viaticos/por-facturar"))
    }

    /// `POST gestion-viaticos/tickets/:id/facturar` — con el XML, el PDF o los dos; sin archivos, «no facturable». Solo con señal.
    func facturar(id: Int, archivos: [ActivityAdjuntoArchivo]) async throws {
        try await CoreRepository.requireOnline()
        let data = try await api.uploadMultipartFiles(
            "gestion-viaticos/tickets/\(id)/facturar",
            fields: ["accion": archivos.isEmpty ? "no_facturable" : "facturado"],
            files: archivos.map { a in
                (field: FacturarTicketRules.campo(a.nombre), data: a.data, fileName: a.nombre, mimeType: FacturarTicketRules.mime(a.nombre))
            }
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// Proyectos activos (`viatics/panel/destinos`) y clientes de servicio (`servicios/opciones`) para elegir a qué
    /// se carga. Lo que falle llega vacío y dicho en `noCargaron`: el formulario sigue sirviendo para «Operativo».
    func opcionesDestino() async -> OpcionesDestino {
        struct Proyectos: Decodable {
            struct P: Decodable { let id: Int; let title: String? }
            struct Persona: Decodable { let id: Int; let nombre: String? }
            let proyectos: [P]?
            let personas: [Persona]?
        }
        struct Clientes: Decodable {
            struct C: Decodable { let id: Int; let nombre: String? }
            let clientes: [C]?
        }
        let p = Task {
            await leerDeApoyo(vacio: Proyectos(proyectos: nil, personas: nil)) {
                try JSONDecoder().decode(Proyectos.self, from: try await self.api.get("viatics/panel/destinos"))
            }
        }
        let c = Task {
            await leerDeApoyo(vacio: Clientes(clientes: nil)) {
                try JSONDecoder().decode(Clientes.self, from: try await self.api.get("servicios/opciones"))
            }
        }
        let (proyectos, clientes) = await (p.value, c.value)
        return OpcionesDestino(
            proyectos: (proyectos?.proyectos ?? []).map { OpcionDestino(id: $0.id, nombre: $0.title?.nilSiVacio ?? "Proyecto \($0.id)") },
            clientes: (clientes?.clientes ?? []).map { OpcionDestino(id: $0.id, nombre: $0.nombre?.nilSiVacio ?? "Cliente \($0.id)") },
            personas: (proyectos?.personas ?? []).map { OpcionDestino(id: $0.id, nombre: $0.nombre?.nilSiVacio ?? "Persona \($0.id)") },
            noCargaron: (proyectos == nil ? [ListaDeApoyoRules.proyectos] : []) + (clientes == nil ? [ListaDeApoyoRules.clientesDeServicio] : [])
        )
    }

    /// Reestructura 7.3: «Tu saldo de viáticos» de `GET viatics/panel/mio`. nil si no se pudo leer (la pantalla sigue
    /// igual que antes).
    func miSaldo() async -> SaldoViaticos? {
        struct Panel: Decodable { let saldo: SaldoViaticos? }
        return await leer(Panel.self, "viatics/panel/mio")?.saldo
    }

    private func leer<T: Decodable>(_ tipo: T.Type, _ ruta: String) async -> T? {
        guard let data = try? await api.get(ruta) else { return nil }
        return try? JSONDecoder().decode(tipo, from: data)
    }

    /// Los rubros que da la API; sin red, los de siempre con la misma regla de foráneo.
    func rubros(foraneo: Bool) async -> [(clave: String, etiqueta: String)] {
        struct Rubros: Decodable {
            struct R: Decodable { let clave: String; let etiqueta: String? }
            let rubros: [R]?
        }
        if let data = try? await api.get("viatics/panel/rubros", query: ["foraneo": foraneo ? "true" : "false"]),
           let r = try? JSONDecoder().decode(Rubros.self, from: data),
           let lista = r.rubros, !lista.isEmpty {
            return lista.map { ($0.clave, $0.etiqueta ?? $0.clave) }
        }
        return DestinoGastoRules.rubros(foraneo: foraneo)
    }

    /// `GET gestion-viaticos/bandeja` — la mesa de la gestora, primero lo que vence hoy. 403 a quien no la lleva.
    func mesa() async throws -> [FilaMesa] {
        let data = try await api.get("gestion-viaticos/bandeja")
        do {
            return try JSONDecoder().decode(BandejaMesa.self, from: data).items
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// `POST gestion-viaticos/tickets/:id/revisar` — la gestora aprueba (pasa a la contadora) o rechaza un ticket.
    /// Exige señal, como autorizar: es una decisión que el servidor todavía puede rechazar.
    /// `distinto`: «son dos gastos», se aprueba aunque haya otro ticket aprobado por el mismo importe.
    func revisarTicket(id: Int, aprobar: Bool, motivo: String?, distinto: Bool = false) async throws {
        struct Cuerpo: Encodable {
            let accion: String
            let motivo: String?
            let distinto: Bool?
        }
        try await CoreRepository.requireOnline()
        let limpio = motivo?.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await api.postJSON(
            "gestion-viaticos/tickets/\(id)/revisar",
            body: Cuerpo(accion: aprobar ? "aprobar" : "rechazar", motivo: (limpio?.isEmpty ?? true) ? nil : limpio, distinto: distinto ? true : nil)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    func lista() async throws -> [Viatico] {
        let data = try await api.get("viatics")
        do {
            return try JSONDecoder().decode([Viatico].self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// `GET viatics/:id` — el detalle trae además el nombre de cada actividad del reparto.
    func detalle(id: Int) async throws -> Viatico {
        let data = try await api.get("viatics/\(id)")
        do {
            return try JSONDecoder().decode(Viatico.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// `POST viatics` — alta con la foto del ticket.
    ///
    /// El servidor exige evidencia: sin `ticketEvidencia` contesta 400 («Debes
    /// adjuntar el ticket o comprobante»). El reparto no viaja aquí —un
    /// multipart no lleva listas anidadas—: se guarda después desde el detalle.
    ///
    /// `encolado`: se quedó en la cola sin conexión, para decirlo con esas palabras
    /// en vez de fingir que se envió. `id`: el viático creado, para «Deshacer».
    func crear(
        centavos: Int,
        motivo: String,
        categoria: String,
        destino: DestinoElegido,
        /// Opcional (24-12-2026): se pide antes de gastar; el ticket se sube al comprobar.
        ticket: CapturedGeoPhoto?
    ) async throws -> (encolado: Bool, id: Int?) {
        var campos: [String: String] = [
            "montoSolicitado": Dinero.textoApi(centavos),
            "motivo": motivo.trimmingCharacters(in: .whitespacesAndNewlines),
            "categoria": categoria,
        ]
        // Proyecto, servicio u operativo (reestructura 14-12); la liga vacía no viaja.
        campos.merge(destino.campos) { _, nuevo in nuevo }
        var archivos: [(field: String, data: Data, fileName: String, mimeType: String)] = []
        if let ticket {
            archivos.append((field: "ticketEvidencia", data: ticket.jpeg, fileName: "ticket.jpg", mimeType: "image/jpeg"))
        }
        let data = try await api.uploadMultipartFiles(
            "viatics",
            fields: campos,
            files: archivos
        )
        if CoreRepository.isQueuedOffline(data) { return (true, nil) }
        let id = ConsoleHelpers.mapInt(ConsoleHelpers.decodeMap(data), "id")
        return (false, id > 0 ? id : nil)
    }

    /// `PUT viatics/:id/reparto` — la suma tiene que ser el total, al centavo.
    ///
    /// El cuadre ya se comprobó en pantalla (`RepartoViatico`), pero el servidor
    /// lo vuelve a validar en centavos y contesta 400 con el desglose («faltan
    /// $12.30») si el monto cambió mientras tanto.
    func guardarReparto(id: Int, partes: [ParteReparto]) async throws -> Bool {
        struct ParteBody: Encodable {
            let actividadId: Int
            let monto: Double
            let nota: String?
        }
        struct Body: Encodable { let partes: [ParteBody] }

        let body = Body(partes: partes.map { parte in
            let nota = parte.nota?.trimmingCharacters(in: .whitespacesAndNewlines)
            return ParteBody(
                actividadId: parte.actividadId,
                monto: Dinero.aApi(parte.centavos),
                nota: (nota?.isEmpty ?? true) ? nil : nota
            )
        })
        let data = try await api.putJSON("viatics/\(id)/reparto", body: body)
        return CoreRepository.isQueuedOffline(data)
    }

    /// `PATCH viatics/:id/approve` con `action: approve`.
    ///
    /// `centavosAprobados` recorta la cifra («te doy 800, no 1,200»); `nil`
    /// autoriza lo solicitado. El servidor no admite subirla.
    ///
    /// Autorizar, rechazar y marcar pagado exigen señal: son decisiones que el
    /// API todavía puede rechazar, y encoladas darían por hecho un dinero que
    /// nadie autorizó.
    func aprobar(id: Int, centavosAprobados: Int?, nota: String?) async throws {
        try await resolver(id: id, accion: "approve", centavos: centavosAprobados, nota: nota)
    }

    func rechazar(id: Int, nota: String?) async throws {
        try await resolver(id: id, accion: "reject", centavos: nil, nota: nota)
    }

    private func resolver(id: Int, accion: String, centavos: Int?, nota: String?) async throws {
        struct Body: Encodable {
            let action: String
            let note: String?
            let montoAprobado: Double?
        }
        try await CoreRepository.requireOnline()
        let limpia = nota?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = Body(
            action: accion,
            note: (limpia?.isEmpty ?? true) ? nil : limpia,
            montoAprobado: (centavos.map { $0 > 0 } ?? false) ? Dinero.aApi(centavos!) : nil
        )
        let data = try await api.patchJSON("viatics/\(id)/approve", body: body)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST viatics/:id/revertir` (20-12-2026) — regresa la decisión (o reabre el pago, solo el dueño) con motivo de
    /// al menos 10 letras. Solo con señal: el servidor puede negarlo y encolado nadie se enteraría.
    func revertir(id: Int, motivo: String) async throws {
        struct Body: Encodable { let motivo: String }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "viatics/\(id)/revertir",
            body: Body(motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST viatics/:id/cancelar` (tanda 2, 20-12-2026) — quien pidió el viático lo retira mientras siga pendiente, sin
    /// firmas y sin póliza. Borrado lógico: queda «Cancelado» en el historial. Contesta 400 si ya lo revisaron y 403 si lo
    /// asignaron o no es suyo. Solo con señal: encolado, llegaría cuando ya pudieron autorizarlo.
    func cancelar(id: Int, motivo: String?) async throws {
        struct Body: Encodable { let motivo: String? }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "viatics/\(id)/cancelar",
            body: Body(motivo: SolicitudPropiaRules.motivoLimpio(motivo))
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `PATCH viatics/:id` — quien lo pidió corrige categoría, concepto, importe y, con una foto nueva, el comprobante,
    /// mientras siga pendiente y sin firmas. Solo viaja lo que cambió (`nil` = no se manda). Sin foto va como JSON; con
    /// foto, como multipart. Nunca se encola: el servidor decide si todavía se puede.
    func editar(
        id: Int,
        centavos: Int?,
        motivo: String?,
        categoria: String?,
        ticket: CapturedGeoPhoto?
    ) async throws {
        try await CoreRepository.requireOnline()
        let data: Data
        if let ticket {
            var campos: [String: String] = [:]
            if let centavos { campos["montoSolicitado"] = Dinero.textoApi(centavos) }
            if let motivo { campos["motivo"] = motivo }
            if let categoria { campos["categoria"] = categoria }
            data = try await api.uploadMultipartFiles(
                "viatics/\(id)",
                method: "PATCH",
                fields: campos,
                files: [(field: "ticketEvidencia", data: ticket.jpeg, fileName: "ticket.jpg", mimeType: "image/jpeg")]
            )
        } else {
            struct Body: Encodable {
                let montoSolicitado: Double?
                let motivo: String?
                let categoria: String?
            }
            data = try await api.patchJSON(
                "viatics/\(id)",
                body: Body(montoSolicitado: centavos.map { Dinero.aApi($0) }, motivo: motivo, categoria: categoria)
            )
        }
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST viatics/panel/:id/pagar` con la evidencia de la transferencia (campo `comprobante`), como la mesa de la
    /// web. Quien paga solo sube eso; los tickets los sube quien gastó (Adam, 18-12-2026). Nunca se encola: levanta
    /// la póliza. Sin `comprobante` solo cuando la nómina ya lo devolvió todo; la API compara `centavos` con lo que falta para
    /// no pagar dos veces.
    func pagarConComprobante(id: Int, comprobante: CapturedGeoPhoto?, centavos: Int) async throws {
        try await CoreRepository.requireOnline()
        var archivos: [(field: String, data: Data, fileName: String, mimeType: String)] = []
        if let comprobante {
            archivos.append((field: "comprobante", data: comprobante.jpeg, fileName: "comprobante-pago.jpg", mimeType: "image/jpeg"))
        }
        let data = try await api.uploadMultipartFiles(
            "viatics/panel/\(id)/pagar",
            method: "POST",
            fields: ["monto": Dinero.textoApi(centavos)],
            files: archivos
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}

/// Una fila de la mesa de la gestora (`GET gestion-viaticos/bandeja`). Tolerante: un campo raro no tumba la lista.
struct FilaMesa: Decodable, Identifiable, Hashable {
    var clave: String = ""
    /// `ticket_hoy` · `comprobacion` · `viatico` · `vehiculo` · `multa` · `mantenimiento` · `sin_responsable`.
    var urgencia: String = ""
    var titulo: String = ""
    var resumen: String = ""
    /// El botón que la web pone («Autorizar», «Enviar a Christian»…).
    var accion: String = ""
    var entidadId: Int = 0
    var venceHoy: Bool = false
    var monto: Double?
    var puedeRevisar: Bool = false
    /// Los papeles del ticket (voucher, nota, PDF): se abren desde la mesa.
    var archivos: [String] = []
    /// El viático del ticket, para abrirlo.
    var viaticoId: Int?

    var id: String { clave }

    private enum CodingKeys: String, CodingKey {
        case clave, urgencia, titulo, resumen, accion, entidadId, venceHoy, monto, puedeRevisar, archivos, viaticoId
    }

    init(clave: String, urgencia: String, entidadId: Int, accion: String = "", venceHoy: Bool = false, puedeRevisar: Bool = false) {
        self.clave = clave
        self.urgencia = urgencia
        self.entidadId = entidadId
        self.accion = accion
        self.venceHoy = venceHoy
        self.puedeRevisar = puedeRevisar
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        clave = (try? c.decode(String.self, forKey: .clave)) ?? ""
        urgencia = (try? c.decode(String.self, forKey: .urgencia)) ?? ""
        titulo = (try? c.decode(String.self, forKey: .titulo)) ?? ""
        resumen = (try? c.decode(String.self, forKey: .resumen)) ?? ""
        accion = (try? c.decode(String.self, forKey: .accion)) ?? ""
        entidadId = (try? c.decode(Int.self, forKey: .entidadId)) ?? 0
        venceHoy = (try? c.decode(Bool.self, forKey: .venceHoy)) ?? false
        monto = c.dineroFlexible(.monto)
        puedeRevisar = (try? c.decode(Bool.self, forKey: .puedeRevisar)) ?? false
        archivos = ((try? c.decode([String].self, forKey: .archivos)) ?? []).filter { !$0.isEmpty }
        viaticoId = try? c.decode(Int.self, forKey: .viaticoId)
    }
}

struct BandejaMesa: Decodable {
    var items: [FilaMesa] = []

    private enum CodingKeys: String, CodingKey { case items }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        items = (try? c.decode([FilaMesa].self, forKey: .items)) ?? []
    }
}


/// `saldo` de `viatics/panel/mio` (reestructura 7.3), en pesos. Lo que tiene para gastar es lo ya entregado que aún no
/// comprueba; lo aprobado sin entregar y lo pedido sin aprobar van aparte porque todavía no se puede gastar.
struct SaldoViaticos: Decodable, Equatable {
    var paraGastar: Double = 0
    var porComprobar: Int = 0
    var porRecibir: Double = 0
    var porRecibirCuantos: Int = 0
    var porAprobar: Double = 0
    var porAprobarCuantos: Int = 0

    init(paraGastar: Double = 0, porComprobar: Int = 0, porRecibir: Double = 0, porRecibirCuantos: Int = 0,
         porAprobar: Double = 0, porAprobarCuantos: Int = 0) {
        self.paraGastar = paraGastar
        self.porComprobar = porComprobar
        self.porRecibir = porRecibir
        self.porRecibirCuantos = porRecibirCuantos
        self.porAprobar = porAprobar
        self.porAprobarCuantos = porAprobarCuantos
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        paraGastar = c.dineroFlexible(.paraGastar) ?? 0
        porComprobar = (try? c.decode(Int.self, forKey: .porComprobar)) ?? 0
        porRecibir = c.dineroFlexible(.porRecibir) ?? 0
        porRecibirCuantos = (try? c.decode(Int.self, forKey: .porRecibirCuantos)) ?? 0
        porAprobar = c.dineroFlexible(.porAprobar) ?? 0
        porAprobarCuantos = (try? c.decode(Int.self, forKey: .porAprobarCuantos)) ?? 0
    }

    private enum CodingKeys: String, CodingKey {
        case paraGastar, porComprobar, porRecibir, porRecibirCuantos, porAprobar, porAprobarCuantos
    }
}

/// Las tres cifras de la tira «Tu saldo de viáticos» (espejo de `cifrasDeMiSaldo` de la web).
enum SaldoViaticosRules {
    struct Cifra: Equatable {
        let titulo: String
        let monto: String
        let detalle: String?
    }

    static func cifras(_ s: SaldoViaticos) -> [Cifra] {
        [
            Cifra(
                titulo: "Tienes para gastar",
                monto: Dinero.pesos(Dinero.deApi(s.paraGastar)),
                detalle: s.porComprobar > 0 ? cuantos(s.porComprobar, "por comprobar") : nil
            ),
            Cifra(
                titulo: "Por recibir",
                monto: Dinero.pesos(Dinero.deApi(s.porRecibir)),
                detalle: s.porRecibirCuantos > 0 ? cuantos(s.porRecibirCuantos, "aprobado", "aprobados") : nil
            ),
            Cifra(
                titulo: "Por aprobar",
                monto: Dinero.pesos(Dinero.deApi(s.porAprobar)),
                detalle: s.porAprobarCuantos > 0 ? cuantos(s.porAprobarCuantos, "pedido", "pedidos") : nil
            ),
        ]
    }

    private static func cuantos(_ n: Int, _ uno: String, _ varios: String? = nil) -> String {
        "\(n) \(n == 1 ? uno : (varios ?? uno))"
    }
}


/// Una entrada de `approvalTrail`: solo lo que la cadena necesita. Lo que no se entienda se ignora.
private struct ViaticoFirma: Decodable {
    var action: String?
    var userName: String?

    private enum CodingKeys: String, CodingKey { case action, userName }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        action = try? c.decode(String.self, forKey: .action)
        userName = try? c.decode(String.self, forKey: .userName)
    }
}

/// Número o texto: Prisma `Decimal` puede salir como «1000.00» y un `decode(Double)` a secas lo volvía $0.00 en el
/// iPhone (18-12-2026). Se aceptan los dos, para que un cambio de la API no vuelva a dejar los montos en cero.
fileprivate extension KeyedDecodingContainer {
    func dineroFlexible(_ key: Key) -> Double? {
        if let d = try? decode(Double.self, forKey: key) { return d }
        if let s = try? decode(String.self, forKey: key) { return ViaticoNumero.deTexto(s) }
        return nil
    }
}

/// Texto del servidor → número («1000.00», «1,000.50»). nil si no es número.
enum ViaticoNumero {
    static func deTexto(_ s: String) -> Double? {
        let limpio = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "")
        guard !limpio.isEmpty, let d = Double(limpio), d.isFinite else { return nil }
        return d
    }
}
