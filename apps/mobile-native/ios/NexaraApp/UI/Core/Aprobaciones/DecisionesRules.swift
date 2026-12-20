import Foundation

/// «Lo que me toca decidir» en la bandeja de Aprobaciones (Adam, 20-12-2026: «que los mandos altos decidan todo sin
/// vueltas, en web y teléfono»). Reglas puras (solo Foundation): qué botones lleva cada elemento, qué ruta y qué cuerpo
/// manda cada decisión, qué se lee en la fila y qué se le dice a quien decidió. Espejo de `apps/web/lib/decisiones.ts`
/// (`ACCION_DECISION`, `rutaDecision`) y de `gruposDeDecision` de `apps/web/lib/bandeja.ts`; el contrato de los datos es
/// `apps/api/src/me/decisiones.service.ts`.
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
    static let sinSenalAlDecidir = "Sin conexión: la decisión no se registró, inténtalo cuando regrese la señal."
    static let otraDecisionEnCamino = "Hay otra decisión en camino. Espera un momento."

    /// El texto del botón principal de cada grupo (`ACCION_DECISION` de la web). Las cotizaciones no se aprueban aquí.
    static func textoAccion(_ clave: ClaveDecision) -> String? {
        switch clave {
        case .gastos: return "Autorizar"
        case .vehiculos, .herramientas: return "Aprobar"
        case .cotizaciones: return nil
        }
    }

    /// Título de la hoja que pide el motivo del rechazo.
    static func tituloHojaRechazo(_ clave: ClaveDecision) -> String {
        switch clave {
        case .gastos: return "Rechazar gasto"
        case .vehiculos: return "Rechazar préstamo"
        case .herramientas: return "Rechazar herramienta"
        case .cotizaciones: return "Rechazar"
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
        /// «Revisar»: abre la cotización.
        var revisar = false
        /// Por qué no se puede aprobar aquí (texto secundario), si el servidor lo dijo.
        var motivoNo: String? = nil

        var hayAccion: Bool { principal != nil || rechazar || revisar }
    }

    /// Cotizaciones: solo «Revisar» (y solo si la app tiene esa pantalla, `abreCotizacion`). Lo demás: si `aprobable`,
    /// el botón principal y «Rechazar»; si no, ningún botón y el `motivoNo` en texto secundario (como la web, que ahí
    /// solo ofrece abrirlo).
    static func botones(clave: ClaveDecision, elemento: ElementoDecision, abreCotizacion: Bool = true) -> Botones {
        if clave == .cotizaciones { return Botones(revisar: abreCotizacion) }
        if elemento.aprobable { return Botones(principal: textoAccion(clave), rechazar: true) }
        return Botones(motivoNo: limpio(elemento.motivoNo))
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

    /// «persona · $monto · detalle», sin las piezas vacías.
    static func lineaSecundaria(_ elemento: ElementoDecision) -> String {
        [limpio(elemento.persona), montoTexto(elemento.montoCentavos), limpio(elemento.detalle)]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// El resumen bajo el título del grupo (`gruposDeDecision` de la web): «2 esperan tu autorización · suman $1,670.50
    /// MXN.», «Uno espera tu respuesta.», «Te pidieron revisar 2 cotizaciones antes de enviarla.»
    static func resumenGrupo(_ grupo: GrupoDecision) -> String {
        let n = grupo.cantidad
        let quien = n == 1 ? "Uno espera" : "\(n) esperan"
        switch grupo.clave {
        case .cotizaciones:
            return n == 1
                ? "Te pidieron revisar una cotización antes de enviarla."
                : "Te pidieron revisar \(n) cotizaciones antes de enviarla."
        case .gastos:
            if let centavos = grupo.importeCentavos, centavos > 0 {
                return "\(quien) tu autorización · suman \(Dinero.resumen(centavos))."
            }
            return "\(quien) tu respuesta."
        case .vehiculos, .herramientas:
            return "\(quien) tu respuesta."
        }
    }

    /// Cuántos del grupo no caben en la lista (el API manda máximo 20 por grupo).
    static func masSinVer(_ grupo: GrupoDecision) -> Int { max(0, grupo.cantidad - grupo.elementos.count) }

    static func textoMasSinVer(_ cuantos: Int) -> String? {
        cuantos > 0 ? "Y \(cuantos) más. Salen aquí cuando decidas estas." : nil
    }

    /// Lo que lee VoiceOver de un elemento.
    static func etiquetaVoz(_ elemento: ElementoDecision) -> String {
        [tituloElemento(elemento), lineaSecundaria(elemento), limpio(elemento.motivoNo)]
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
        let cuerpo: [String: String]
    }

    /// Ruta y cuerpo de la decisión de cada grupo (`rutaDecision` de la web); `nil` en cotizaciones. El motivo solo viaja
    /// al rechazar (`note` en gastos y vehículos, `adminNotes` en herramienta) y va sin espacios en los bordes.
    static func ruta(clave: ClaveDecision, id: Int, aprobar: Bool, motivo: String?) -> RutaDecision? {
        let nota = motivoLimpio(motivo)
        switch clave {
        case .gastos:
            return RutaDecision(metodo: .patch, ruta: "expenses/\(id)/approve", cuerpo: cuerpoDeAccion(aprobar: aprobar, nota: nota))
        case .vehiculos:
            return RutaDecision(metodo: .patch, ruta: "vehicles/\(id)/approve", cuerpo: cuerpoDeAccion(aprobar: aprobar, nota: nota))
        case .herramientas:
            if aprobar { return RutaDecision(metodo: .post, ruta: "tool-requests/\(id)/approve", cuerpo: [:]) }
            return RutaDecision(metodo: .post, ruta: "tool-requests/\(id)/reject", cuerpo: ["adminNotes": nota])
        case .cotizaciones:
            return nil
        }
    }

    private static func cuerpoDeAccion(aprobar: Bool, nota: String) -> [String: String] {
        var cuerpo: [String: String] = ["action": aprobar ? "approve" : "reject"]
        if !aprobar && !nota.isEmpty { cuerpo["note"] = nota }
        return cuerpo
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
        case .gastos: return aprobar ? "Gasto autorizado." : "Gasto rechazado."
        case .vehiculos: return aprobar ? "Préstamo de vehículo aprobado." : "Préstamo de vehículo rechazado."
        case .herramientas: return aprobar ? "Herramienta aprobada." : "Herramienta rechazada."
        case .cotizaciones: return "Listo."
        }
    }

    // MARK: Datos

    /// `me/decisiones` contesta 403 si la persona no puede decidir nada de esto y 404 en un API anterior: en los dos
    /// casos son «cero grupos», sin error.
    static func sinGrupos(codigoHttp: Int) -> Bool { codigoHttp == 403 || codigoHttp == 404 }

    /// Clave única de un elemento entre todos los grupos: marca cuál decisión va en camino.
    static func llave(_ clave: ClaveDecision, _ id: Int) -> String { "\(clave.rawValue)-\(id)" }

    static func total(_ grupos: [GrupoDecision]) -> Int { grupos.reduce(0) { $0 + $1.cantidad } }

    static func tieneGrupo(_ grupos: [GrupoDecision], _ clave: ClaveDecision) -> Bool {
        grupos.contains { $0.clave == clave }
    }

    /// Los grupos sin el elemento ya decidido (el servidor confirmó): baja la cuenta, resta su importe y, si el grupo se
    /// queda sin elementos, desaparece. Mientras llega la recarga, la lista no enseña lo que ya se decidió.
    static func sinElemento(_ grupos: [GrupoDecision], clave: ClaveDecision, id: Int) -> [GrupoDecision] {
        grupos.compactMap { grupo -> GrupoDecision? in
            guard grupo.clave == clave, let indice = grupo.elementos.firstIndex(where: { $0.id == id }) else { return grupo }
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
