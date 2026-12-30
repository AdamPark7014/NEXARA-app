import Foundation

// Modelos de NEXARA Core (ERP): Mis actividades, pizarra del equipo, evidencias
// por persona y el flujo de captura del ejecutor. Espejo de
// `apps/web/lib/my-activities-api.ts`, `apps/web/lib/team-board-api.ts` y de lo
// que devuelve `activity-evidence/:id`. Casi todo es opcional a propósito: una
// fila con un campo nulo no debe tumbar la lista entera.

// MARK: - JSON flexible

/// Valor JSON arbitrario (`serviceSheetData`, `rejectedSteps` y demás columnas `Json`).
enum JSONValue: Decodable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case object([String: JSONValue])
    case array([JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let value = try? container.decode([String: JSONValue].self) {
            self = .object(value)
        } else if let value = try? container.decode([JSONValue].self) {
            self = .array(value)
        } else {
            self = .null
        }
    }

    var objectValue: [String: JSONValue]? {
        if case .object(let value) = self { return value }
        return nil
    }

    var arrayValue: [JSONValue]? {
        if case .array(let value) = self { return value }
        return nil
    }

    var stringValue: String? {
        if case .string(let value) = self { return value }
        return nil
    }

    /// Texto legible para mostrar un campo de formulario.
    var displayText: String? {
        switch self {
        case .string(let value):
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        case .number(let value):
            if value.rounded() == value, abs(value) < 1e15 { return String(Int64(value)) }
            return String(value)
        case .bool(let value):
            return value ? "Sí" : "No"
        case .array(let values):
            let parts = values.compactMap { $0.displayText }
            return parts.isEmpty ? nil : parts.joined(separator: ", ")
        case .object, .null:
            return nil
        }
    }
}

/// Número que puede llegar como número o como texto (los `Decimal` de Prisma viajan como texto).
struct FlexDouble: Decodable, Hashable {
    let value: Double?

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let number = try? container.decode(Double.self) {
            value = number
        } else if let text = try? container.decode(String.self) {
            value = Double(text.trimmingCharacters(in: .whitespaces))
        } else {
            value = nil
        }
    }
}

private func coreHasText(_ value: String?) -> Bool {
    !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
}

// MARK: - Reglas de evidencia (espejo de evidence-flow-helpers)

struct CoreFormField: Hashable, Identifiable {
    let key: String
    let label: String
    /// Del formulario del tipo: si es obligatorio (el de antes por clase: todos).
    var required: Bool = true
    var ejemplo: String? = nil
    /// Del formulario del tipo: `true` va en varias líneas; `nil` = formulario viejo.
    var largo: Bool? = nil
    var id: String { key }
}

/// Un campo del paso «Formulario» según el tipo de actividad (API `formulario-por-tipo.ts`, 19-12-2026).
struct CampoFormularioTipo: Decodable, Hashable {
    let clave: String
    let etiqueta: String
    var obligatorio: Bool? = nil
    var ejemplo: String? = nil
    var largo: Bool? = nil
}

enum CoreEvidence {
    static let entryPhoto = "ENTRY_PHOTO"
    static let evidencePhotos = "EVIDENCE_PHOTOS"
    static let serviceSheetPdf = "SERVICE_SHEET_PDF"
    static let serviceSheetData = "SERVICE_SHEET_DATA"
    static let exitPhoto = "EXIT_PHOTO"
    static let completed = "COMPLETED"

    static func requiresServiceSheetPdf(_ coreKind: String?) -> Bool {
        (coreKind ?? "").lowercased() == "servicio"
    }

    /// Pasos en orden, sin el marcador `COMPLETED`.
    static func steps(for coreKind: String?) -> [String] {
        if requiresServiceSheetPdf(coreKind) {
            return [entryPhoto, evidencePhotos, serviceSheetPdf, serviceSheetData, exitPhoto]
        }
        return [entryPhoto, evidencePhotos, serviceSheetData, exitPhoto]
    }

    /// El paso que sigue. Sin señal la pantalla avanza y lo encolado llega después, en orden.
    static func pasoSiguiente(_ step: String?, coreKind: String?) -> String {
        let pasos = steps(for: coreKind)
        guard let step, let i = pasos.firstIndex(of: step), i + 1 < pasos.count else { return completed }
        return pasos[i + 1]
    }

    /// ¿Se ofrece «Regresar a fotos»? La entrada no se repite y lo devuelto se corrige en su paso.
    static func puedeRegresarAFotos(_ step: String?, correccion: Bool) -> Bool {
        !correccion && (step == serviceSheetPdf || step == serviceSheetData || step == exitPhoto)
    }

    static func label(_ step: String) -> String {
        switch step {
        case entryPhoto: return "Foto de entrada"
        case evidencePhotos: return "Fotos en sitio"
        case serviceSheetPdf: return "Hoja de servicio (PDF)"
        case serviceSheetData: return "Formulario"
        case exitPhoto: return "Foto de salida"
        case completed: return "Enviada"
        default: return step
        }
    }

    static func isComercial(_ coreKind: String?) -> Bool {
        (coreKind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "comercial"
    }

    /// Lo comercial no es trabajo «en sitio»: su primer y último paso se llaman
    /// «Inicio de actividad» y «Conclusión de actividad» (espejo de
    /// `textosDeInicioYCierre` en la web). Los demás tipos conservan su nombre.
    static func label(_ step: String, coreKind: String?) -> String {
        guard isComercial(coreKind) else { return label(step) }
        switch step {
        case entryPhoto: return "Inicio de actividad"
        case exitPhoto: return "Conclusión de actividad"
        default: return label(step)
        }
    }

    /// De escritorio no hay foto de entrada ni de salida: los pasos se llaman igual que al capturar.
    static func label(_ step: String, coreKind: String?, deEscritorio: Bool) -> String {
        guard deEscritorio else { return label(step, coreKind: coreKind) }
        switch step {
        case entryPhoto: return "Empezar"
        case evidencePhotos: return "Evidencia de lo que hiciste"
        case exitPhoto: return "Terminar"
        default: return label(step, coreKind: coreKind)
        }
    }

    /// Campos del paso «Formulario»: los del tipo de actividad si la API los manda (19-12-2026, web
    /// `DigitalEvidenceForm`); si no, los de antes por clase.
    static func formFields(for coreKind: String?, formulario: [CampoFormularioTipo]?) -> [CoreFormField] {
        let porTipo = (formulario ?? []).filter { !$0.clave.isEmpty }
        guard !porTipo.isEmpty else { return formFields(for: coreKind) }
        return porTipo.map {
            CoreFormField(
                key: $0.clave,
                label: $0.etiqueta.isEmpty ? $0.clave : $0.etiqueta,
                required: $0.obligatorio == true,
                ejemplo: $0.ejemplo,
                largo: $0.largo == true
            )
        }
    }

    /// Etiquetas que guardó el formulario del tipo (`_etiquetas`); nil si es uno viejo.
    static func camposGuardados(_ map: [String: JSONValue]) -> [CoreFormField]? {
        guard case .object(let etiquetas)? = map["_etiquetas"], !etiquetas.isEmpty else { return nil }
        return etiquetas.keys.sorted().compactMap { k in
            guard let label = etiquetas[k]?.displayText else { return nil }
            return CoreFormField(key: k, label: label)
        }
    }

    /// Campos del formulario digital por tipo (espejo de `digitalFormLabels`).
    static func formFields(for coreKind: String?) -> [CoreFormField] {
        switch (coreKind ?? "tarea").lowercased() {
        case "servicio":
            return [
                CoreFormField(key: "sucursal", label: "Sucursal"),
                CoreFormField(key: "gerenteEncargado", label: "Gerente / encargado"),
                CoreFormField(key: "queSeHizo", label: "Qué se hizo"),
                CoreFormField(key: "observaciones", label: "Observaciones"),
            ]
        case "proyecto", "obra":
            return [
                CoreFormField(key: "lugar", label: "Lugar"),
                CoreFormField(key: "encargadoSitio", label: "Encargado en sitio"),
                CoreFormField(key: "queSeHizo", label: "Qué se hizo"),
                CoreFormField(key: "observaciones", label: "Observaciones"),
            ]
        case "comercial":
            return [
                CoreFormField(key: "queHiciste", label: "Qué hiciste"),
                CoreFormField(key: "clienteOProyecto", label: "Cliente o proyecto"),
            ]
        default:
            return [CoreFormField(key: "queHiciste", label: "Qué hiciste")]
        }
    }

    static let ratingLabels = ["", "Deficiente", "Regular", "Buena", "Muy buena", "Excelente"]

    static func ratingLabel(_ value: Int) -> String {
        ratingLabels.indices.contains(value) ? ratingLabels[value] : ""
    }

    // MARK: Evidencia por campos
    //
    // Un «campo» es una cosa concreta que hay que fotografiar («Cámara 1»,
    // «Rack»). Cada campo pide foto en los momentos que diga el API: antes, en
    // progreso, después, en cualquier combinación. La actividad que no trae
    // campos se captura como siempre (fotos libres): esto queda inerte.
    //
    // Los momentos son los del API (`MOMENTOS` de evidence-fields.helpers.ts):
    // ANTES | EN_PROGRESO | DESPUES. Así llegan en `momentos`, así se llaman las
    // claves de `fotos` y así se mandan en el POST de la foto.

    static let momentoAntes = "ANTES"
    static let momentoEnProgreso = "EN_PROGRESO"
    static let momentoDespues = "DESPUES"

    /// Orden en que se piden y se pintan.
    static let momentos = [momentoAntes, momentoEnProgreso, momentoDespues]

    /// Espejo de `normalizarMomento` del API: acepta «ANTES», «antes»,
    /// «EN_PROGRESO», «en progreso», «progreso», «durante», «después»…
    /// Devuelve el momento del API o `nil` si no es un momento.
    static func normMomento(_ raw: String?) -> String? {
        let limpio = (raw ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased()
            .replacingOccurrences(of: "[\\s-]+", with: "_", options: .regularExpression)
        switch limpio {
        case "antes", "before": return momentoAntes
        case "en_progreso", "progreso", "durante", "during": return momentoEnProgreso
        case "despues", "after": return momentoDespues
        default: return nil
        }
    }

    static func momentoLabel(_ raw: String?) -> String {
        guard let momento = normMomento(raw) else {
            return (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        }
        switch momento {
        case momentoAntes: return "Antes"
        case momentoEnProgreso: return "En progreso"
        default: return "Después"
        }
    }

    /// Momentos que pide el campo, sin repetidos y en el orden de `momentos`.
    static func momentosPedidos(of campo: EvidenceCampo) -> [String] {
        let pedidos = Set((campo.momentos ?? []).compactMap { normMomento($0) })
        return momentos.filter { pedidos.contains($0) }
    }

    /// Por `orden`, y a igualdad por id: el API puede mandarlos como sea.
    static func ordered(_ campos: [EvidenceCampo]?) -> [EvidenceCampo] {
        (campos ?? []).sorted {
            let a = ($0.orden ?? Int.max, $0.id ?? Int.max)
            let b = ($1.orden ?? Int.max, $1.id ?? Int.max)
            return a < b
        }
    }

    static func campoName(_ campo: EvidenceCampo) -> String {
        let nombre = (campo.nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !nombre.isEmpty { return nombre }
        if let id = campo.id { return "Campo \(id)" }
        return "Campo"
    }

    /// La foto que el API trae en ese momento (puede venir sin URL).
    private static func foto(in fotos: EvidenceCampoFotos?, momento: String?) -> EvidenceCampoFoto? {
        switch normMomento(momento) {
        case momentoAntes: return fotos?.antes
        case momentoEnProgreso: return fotos?.enProgreso
        case momentoDespues: return fotos?.despues
        default: return nil
        }
    }

    private static func photoUrl(of foto: EvidenceCampoFoto?) -> String? {
        let text = (foto?.photoUrl ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : text
    }

    /// URL ya guardada en ese momento; `nil` si el hueco sigue vacío.
    static func photo(of campo: EvidenceCampo, momento: String) -> String? {
        photoUrl(of: foto(in: campo.fotos, momento: momento))
    }

    static func missingMomentos(of campo: EvidenceCampo) -> [String] {
        momentosPedidos(of: campo).filter { photo(of: campo, momento: $0) == nil }
    }

    static func isCampoDone(_ campo: EvidenceCampo) -> Bool {
        missingMomentos(of: campo).isEmpty
    }

    /// Huecos obligatorios que faltan en toda la actividad.
    static func missingCampoPhotos(_ campos: [EvidenceCampo]?) -> Int {
        (campos ?? []).reduce(0) { $0 + missingMomentos(of: $1).count }
    }

    static func requiredCampoPhotos(_ campos: [EvidenceCampo]?) -> Int {
        (campos ?? []).reduce(0) { $0 + momentosPedidos(of: $1).count }
    }

    /// Sin campos (API de hoy) nada bloquea; con campos, la salida espera.
    static func camposDone(_ campos: [EvidenceCampo]?) -> Bool {
        missingCampoPhotos(campos) == 0
    }

    /// «4 de 6 fotos por campo».
    static func camposSummary(_ campos: [EvidenceCampo]?) -> String {
        let total = requiredCampoPhotos(campos)
        let hechas = total - missingCampoPhotos(campos)
        return "\(hechas) de \(total) fotos por campo"
    }

    /// Por qué la foto de salida está bloqueada; `nil` si ya se puede cerrar.
    static func exitBlockedByCampos(_ campos: [EvidenceCampo]?) -> String? {
        let faltan = missingCampoPhotos(campos)
        if faltan == 0 { return nil }
        if faltan == 1 { return "Falta 1 foto por campo antes de cerrar la actividad." }
        return "Faltan \(faltan) fotos por campo antes de cerrar la actividad."
    }

    /// Fotos ya tomadas por campo, en orden (campo y momento).
    static func campoPhotoUrls(_ campos: [EvidenceCampo]?) -> [String] {
        ordered(campos).flatMap { campo in
            momentosPedidos(of: campo).compactMap { photo(of: campo, momento: $0) }
        }
    }

    /// Solo la que ya está en el servidor: la que espera en la cola todavía no existe allá.
    static func sePuedeQuitarFoto(_ url: String?) -> Bool {
        guard let url, !url.isEmpty else { return false }
        return !url.hasPrefix("data:")
    }

    /// Campos después de mandar la foto de uno. El POST responde con la lista
    /// COMPLETA de campos de la actividad: esa manda y reemplaza la local. Sin
    /// conexión (`respuesta == nil`, quedó en la cola) el hueco se marca con la
    /// copia local para que la persona no vuelva a tomar la misma foto.
    static func camposAfterPhoto(
        _ previos: [EvidenceCampo],
        respuesta: [EvidenceCampo]?,
        campoId: Int,
        momento: String,
        localUrl: String
    ) -> [EvidenceCampo] {
        if let respuesta { return respuesta }
        return previos.map { campo in
            campo.id == campoId ? marking(campo, momento: momento, url: localUrl) : campo
        }
    }

    /// Marca el hueco como tomado aunque el API no devuelva la URL (o no haya red).
    static func marking(_ campo: EvidenceCampo, momento: String, url: String) -> EvidenceCampo {
        guard let momentoApi = normMomento(momento) else { return campo }
        let fotos = campo.fotos ?? EvidenceCampoFotos(antes: nil, enProgreso: nil, despues: nil)
        // Lo que ya venía del servidor manda sobre la copia local.
        let actual = foto(in: fotos, momento: momentoApi)
        let local = EvidenceCampoFoto(
            id: nil,
            momento: momentoApi,
            photoUrl: url,
            latitude: nil,
            longitude: nil,
            capturedAt: nil,
            por: nil
        )
        let nueva: EvidenceCampoFoto? = photoUrl(of: actual) != nil ? actual : local
        var antes = fotos.antes
        var enProgreso = fotos.enProgreso
        var despues = fotos.despues
        switch momentoApi {
        case momentoAntes: antes = nueva
        case momentoEnProgreso: enProgreso = nueva
        default: despues = nueva
        }
        return EvidenceCampo(
            id: campo.id,
            nombre: campo.nombre,
            orden: campo.orden,
            momentos: campo.momentos,
            notas: campo.notas,
            fotos: EvidenceCampoFotos(antes: antes, enProgreso: enProgreso, despues: despues),
            pendientes: campo.pendientes,
            completo: campo.completo
        )
    }
}

// MARK: - Organización (mismas reglas que el API)

enum CoreOrg {
    static let ceoEmail = "gerencia@nexara.com.mx"
    static let serviceCoordinatorEmail = "direccion.operaciones@nexara.com.mx"
    /// Tester: debe tener EXACTAMENTE los mismos permisos que Christian sin
    /// aparecer como empleada. Owner rule (Adam) — ver `isCeo` / `isNonEmployee`.
    static let claudiaTesterEmail = "claudia.bernal@nexara.com.mx"
    /// Cuenta demo de revisión de tiendas (Apple/Google).
    static let playReviewEmail = "play.review@nexara.com.mx"

    /// Christian y su equivalente de permisos (Claudia). Cualquier decisión de
    /// permisos que comparaba contra `ceoEmail` directo debe usar `isCeo(_:)`.
    /// Getzemani (Dirección General) equivale al CEO, como en Android (`PlatformAccounts.CEO_EQUIVALENT_EMAILS`).
    static let ceoEquivalentEmails: Set<String> = [ceoEmail, "getzemani.delvalle@nexara.com.mx", claudiaTesterEmail]

    /// Cuentas de plataforma / pruebas que NUNCA deben listarse como empleados
    /// (equipo, pizarra, pickers de "asignar a", listas de asistencia/comida).
    /// Liz (coordinación administrativa): externa como Tere (Adam 17-12-2026, `COORD_ADMIN_KPI_EMAIL` de la API).
    static let coordAdminExternaEmail = "lizeth.antonio@nexara.com.mx"

    static func esLiz(email: String?) -> Bool { normalized(email) == coordAdminExternaEmail }

    /// Espejo de `esExterna()` de la API (2f23b3c): rol `rh` (Tere) o el correo de Liz. No checan, no registran comida
    /// ni llevan actividades propias. Otro coordinador administrativo sí checa.
    static func esExterna(email: String?, roleKey: String?) -> Bool {
        if (roleKey ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "rh" { return true }
        return normalized(email) == coordAdminExternaEmail
    }

    static var nonEmployeeEmails: Set<String> { [ceoEmail, direccionGeneralEmail, developerEmail, claudiaTesterEmail, playReviewEmail] }

    /// A quién puede pasar cada encargado un despacho (espejo de `DISPATCH_POOLS`).
    static let dispatchPools: [String: [String]] = [
        "direccion.operaciones@nexara.com.mx": ["jose.ramirez@nexara.com.mx"],
        // Roberto también es del soporte de Antonio (`EXTRAS_ASIGNACION_POR_CORREO` del API).
        "jose.ramirez@nexara.com.mx": [
            "soporte@nexara.com.mx",
            "alejandro.gonzalez@nexara.com.mx",
            "roberto.vivanco@nexara.com.mx",
        ],
        "operaciones@nexara.com.mx": [
            "joan.sanchez@nexara.com.mx",
            "israel.ramos@nexara.com.mx",
            "juan.gonzalez@nexara.com.mx",
        ],
        "infraestructura@nexara.com.mx": [
            "joan.sanchez@nexara.com.mx",
            "israel.ramos@nexara.com.mx",
            "juan.gonzalez@nexara.com.mx",
        ],
    ]

    static func normalized(_ email: String?) -> String {
        (email ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    /// Dirección: el rol CEO, además de Christian y Claudia por correo. Adam (04-11-2026) prueba con su
    /// cuenta, que es CEO, y veía otra app. Espejo de `PlatformAccounts.esDireccion`.
    static func esDireccion(email: String?, roleKey: String?) -> Bool {
        if isCeo(email) { return true }
        let rol = (roleKey ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return rol == "ceo" || rol == "super_admin"
    }

    static func isCeo(_ email: String?) -> Bool {
        // Modo demostración: la persona ficticia tiene la vista completa de dirección
        // (pizarra del equipo, Clientes, justificar faltas…) sin exponer ninguna cuenta real.
        // Con `NEXARA_DEMO_ROL` se ve como ese rol, y entonces `esDireccion` también da falso.
        if DemoMode.isActive { return DemoMode.rol == nil }
        return ceoEquivalentEmails.contains(normalized(email))
    }

    /// Getzemani Del Valle (Dirección General).
    static let direccionGeneralEmail = "getzemani.delvalle@nexara.com.mx"

    /// Borrar para siempre (que desaparezca de la base): solo Christian, Getzemani y Adam. Adam, 20-12-2026: «solo
    /// nivel ceo getzy christian o adam deben poder eliminar stock». Claudia (tester) queda fuera a propósito. Ellos
    /// también dan de alta con el escáner en Almacén y Herramientas. Espejo de `BORRADO_DEFINITIVO_EMAILS` del API
    /// (`apps/api/src/common/borrado-definitivo.ts`) y de `PlatformAccounts.puedeBorrarDefinitivo` en Android.
    static var borradoDefinitivoEmails: Set<String> { [ceoEmail, direccionGeneralEmail, developerEmail] }

    static func puedeBorrarDefinitivo(_ email: String?) -> Bool {
        if DemoMode.isActive { return false }
        return borradoDefinitivoEmails.contains(normalized(email))
    }

    /// Cuentas que nunca deben listarse como empleado (equipo/asignar/asistencia).
    static func isNonEmployee(_ email: String?) -> Bool {
        nonEmployeeEmails.contains(normalized(email))
    }

    static func dispatchPool(for email: String?) -> [String] {
        dispatchPools[normalized(email)] ?? []
    }
}

// MARK: - Formato

enum CoreFormat {
    private static let whenFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "es_MX")
        formatter.dateFormat = "EEE d MMM, HH:mm"
        return formatter
    }()

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "es_MX")
        formatter.dateFormat = "HH:mm"
        return formatter
    }()

    static func date(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        return ActivityParse.isoDate(iso)
    }

    /// «lun 14 sep, 10:30».
    static func when(_ iso: String?) -> String? {
        guard let date = date(iso) else { return nil }
        return whenFormatter.string(from: date)
    }

    static func when(_ date: Date) -> String {
        whenFormatter.string(from: date)
    }

    static func time(_ iso: String?) -> String? {
        guard let date = date(iso) else { return nil }
        return timeFormatter.string(from: date)
    }

    static func minutes(_ value: Int?) -> String? {
        guard let value, value > 0 else { return nil }
        let hours = value / 60
        let mins = value % 60
        if hours <= 0 { return "\(mins) min" }
        return mins > 0 ? "\(hours) h \(mins) min" : "\(hours) h"
    }

    /// Nombre y primer apellido.
    static func shortName(_ name: String?) -> String {
        (name ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).joined(separator: " ")
    }

    static func initials(_ name: String) -> String {
        name.split(whereSeparator: { $0.isWhitespace })
            .prefix(2)
            .compactMap { $0.first.map { String($0) } }
            .joined()
            .uppercased()
    }

    static func isoString(_ date: Date) -> String {
        NxFormat.isoString(date)
    }
}

// MARK: - Mis actividades (GET me/activities)

struct MyActivityAssigner: Decodable, Hashable {
    let id: Int?
    let nombre: String?
}

struct MyActivityPassedTo: Decodable, Hashable {
    let nombre: String?
    let rol: String?
    let at: String?
    let por: String?
    let evidenceStatus: String?
}

struct MyActivityReschedule: Decodable, Hashable {
    let at: String?
    let por: String?
    let de: String?
    let a: String?
    let motivo: String?
}

/// Periodo de una actividad de varios días (regla del 18-09): sigue en la lista cada día
/// hasta su fin. La frase («Día 3 de 10 · termina vie 25 sep») la arma la API con el «hoy»
/// de México; la app solo la pinta. Ausente en APIs viejas.
struct ActivityPeriodo: Decodable, Hashable {
    let inicio: String?
    let fin: String?
    let dias: Int?
    let dia: Int?
    /// programada | en_curso | vencida | cerrada
    let estado: String?
    let etiqueta: String?
    let multiDia: Bool?

    /// La frase lista para mostrar, o nil si viene vacía.
    var texto: String? {
        let t = (etiqueta ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    var vencido: Bool { estado == "vencida" }
}

struct MyActivityItem: Decodable, Identifiable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let descripcion: String?
    let estatus: String?
    let prioridad: String?
    let coreKind: String?
    let ticketTypeCustom: String?
    /// Sistema de la actividad (API 96ec38a97); nil en actividades viejas o de tipos que no lo piden.
    let sistema: String?
    let assignmentCharge: String?
    let fechaInicio: String?
    let fechaMaxima: String?
    let fechaAsignacion: String?
    let fechaFinalizacion: String?
    let tiempoEstimadoMin: Int?
    let tiempoMaximoMin: Int?
    let rol: String?
    let indicaciones: String?
    let asignadaPor: MyActivityAssigner?
    let autoAsignada: Bool?
    let proyecto: String?
    let cliente: String?
    let evidenceStatus: String?
    /// De escritorio no se pide foto de inicio ni de salida; `nil` si la API todavía no lo manda.
    let deEscritorio: Bool?
    let orden: Int?
    let ordenJustificacion: String?
    let ordenActualizadoAt: String?
    let despachador: Bool?
    let porRepartir: Bool?
    let pasadaA: [MyActivityPassedTo]?
    let ultimaReprogramacion: MyActivityReschedule?
    /// Contrato B (opcional: la API vieja no lo manda). PENDIENTE | ACEPTADA | RECHAZADA.
    let aceptacion: String?
    /// Hora real en que la inició; nil = sin iniciar.
    let inicioRealAt: String?
    /// Actividad de varios días: «Día 3 de 10 · termina vie 25 sep».
    let periodo: ActivityPeriodo?
    // Sesión de trabajo (reloj real). Opcionales: la API vieja no los manda.
    let enCurso: Bool?
    let enPausa: Bool?
    let pausaTipo: String?
    let pausadaAt: String?
    let pausadaPor: MyActivityAssigner?
    let motivoPausa: String?
    let sesionAbiertaDesde: String?
    // Contrato B: semáforo y tiempos. Opcionales: la API vieja no los manda.
    /// rojo | amarillo | verde (lo calcula el servidor).
    let semaforo: String?
    /// Tiempo planeado en minutos (`horasPlan` × 60).
    let minutosPlan: FlexDouble?
    /// Tiempo real: inicio → fin, o inicio → ahora si sigue en curso.
    let minutosReales: FlexDouble?
    let excedida: Bool?
    let motivoRechazo: String?
    /// Quién se la asignó (nombre del contrato; `asignadaPor` es el campo viejo).
    let asignadoPor: MyActivityAssigner?

    /// El contrato dice `asignadoPor`; las respuestas de hoy traen `asignadaPor`.
    var quienAsigno: MyActivityAssigner? { asignadoPor ?? asignadaPor }

    /// Estado del reloj de esta actividad para quien la tiene.
    var sesion: SesionActividad {
        SesionActividad(
            enCurso: enCurso ?? false, enPausa: enPausa ?? false, pausaTipo: pausaTipo,
            pausadaAt: pausadaAt, pausadaPor: pausadaPor, motivoPausa: motivoPausa,
            sesionAbiertaDesde: sesionAbiertaDesde
        )
    }

    /// Única acción de quien recibe una actividad (regla del dueño, 18-09).
    static let accionIniciar = "Iniciar actividad"

    /// Quien la recibe no la acepta ni la rechaza, únicamente la inicia: se ofrece
    /// mientras no tenga inicio real. No a quien solo reparte un despacho ni a lo
    /// cerrado. Sin `aceptacion` la API es anterior al contrato: no se pinta.
    var puedeIniciar: Bool {
        guard let aceptacion, !aceptacion.isEmpty else { return false }
        if despachador == true { return false }
        let cerrada = (estatus ?? "").range(
            of: "finalizada|completada|cancelada|aprobada|no cumplida|incumplida",
            options: [.regularExpression, .caseInsensitive]
        ) != nil
        if cerrada { return false }
        return (inicioRealAt ?? "").isEmpty
    }

    var displayTitle: String {
        let title = (titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return title.isEmpty ? "Actividad" : title
    }

    var folio: String { anNumber ?? "#\(id)" }
    var passedTo: [MyActivityPassedTo] { pasadaA ?? [] }
}

struct MyActivitiesResponse: Decodable {
    var canReorder: Bool
    var canSelfAssign: Bool
    var open: [MyActivityItem]
    var seguimiento: [MyActivityItem]
    var doneToday: [MyActivityItem]

    private enum CodingKeys: String, CodingKey {
        case canReorder, canSelfAssign, open, seguimiento, doneToday
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        canReorder = (try? container.decode(Bool.self, forKey: .canReorder)) ?? false
        canSelfAssign = (try? container.decode(Bool.self, forKey: .canSelfAssign)) ?? false
        open = try container.decodeIfPresent([MyActivityItem].self, forKey: .open) ?? []
        seguimiento = try container.decodeIfPresent([MyActivityItem].self, forKey: .seguimiento) ?? []
        doneToday = try container.decodeIfPresent([MyActivityItem].self, forKey: .doneToday) ?? []
    }
}

// MARK: - Pizarra del equipo (GET me/board)

struct TeamBoardActivity: Decodable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    let fechaMaxima: String?
    let bucket: String?
}

struct TeamBoardOpenActivity: Decodable, Identifiable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    let evidenceStatus: String?
    let progressPct: Double?
    let coreKind: String?
    let assignmentCharge: String?
    let fechaFinalizacion: String?
    let indicaciones: String?
    let teamEmails: [String]?
    let reparte: Bool?
    let fechaInicio: String?
    /// Actividad de varios días: sigue en la pizarra cada día hasta su fin.
    let periodo: ActivityPeriodo?
    // Sesión de trabajo de esa persona en esta actividad. Opcionales en la API vieja.
    let enCurso: Bool?
    let enPausa: Bool?
    let pausaTipo: String?
    let pausadaAt: String?
    let pausadaPor: MyActivityAssigner?
    let motivoPausa: String?
    let sesionAbiertaDesde: String?
    /// Reestructura 6.2 y 6.3 (`quien-hace-que.ts`): CAMPO | ADMINISTRATIVA, PROYECTO | SERVICIO | OPERATIVO y dónde
    /// vive («Proyecto IPADE», «Servicio de TaskUs», «Operativo»). nil con una API vieja.
    var clase: String? = nil
    var vertiente: String? = nil
    /// PROYECTO | SERVICIO | TRASLADO | TAREA (Adam, 16-12-2026). Un traslado es de campo y vive en su proyecto, pero
    /// se cuenta aparte. nil con una API anterior: se deduce de la vertiente (`ClaseDeActividad.deQueEs`).
    var deQueEs: String? = nil
    var lugar: String? = nil
    /// De qué proyecto o cliente es (API 0f4d2ef «¿De qué es?»). nil con una API anterior.
    var proyectoId: Int? = nil
    var proyecto: String? = nil
    /// 'op:<id>' cliente de servicio, 'cf:<id>' cliente comercial.
    var clienteClave: String? = nil
    var cliente: String? = nil
    /// Ya pasó su hora de entrega (cuenta «van tarde» del cuadro Operativo, 1.3). nil con una API vieja.
    var atrasada: Bool? = nil
    /// Minutos planeados (para la carga del día al sumar equipo). nil con una API vieja.
    var minutosPlan: FlexDouble? = nil

    var sesion: SesionActividad {
        SesionActividad(
            enCurso: enCurso ?? false, enPausa: enPausa ?? false, pausaTipo: pausaTipo,
            pausadaAt: pausadaAt, pausadaPor: pausadaPor, motivoPausa: motivoPausa,
            sesionAbiertaDesde: sesionAbiertaDesde
        )
    }
}

struct TeamBoardUser: Decodable, Identifiable, Hashable {
    let id: Int
    let nombre: String
    let email: String?
    let avatarUrl: String?
    let puesto: String?
    /// Teléfono de la persona (el API lo manda en `me/board` y `me/board/:userId`, tanda 2 de «funciones que faltan»,
    /// 20-12-2026). Sirve para «Llamar» en la ficha de Mi equipo; nil si no tiene o el API es anterior.
    let telefono: String?
    let status: String?
    let currentActivity: TeamBoardActivity?
    let openActivities: [TeamBoardOpenActivity]?
    let clockInAt: String?
    let workedMinutes: Int?
    let activityStartedAt: String?
    let activityElapsedMinutes: Int?
    /// Atrasado: minutos pasados de la fecha máxima de lo que está haciendo.
    let currentLateMinutes: Int?
    /// Atrasado: por qué. `inicio` = no la ha iniciado y ya pasó su hora; `tope` = pasó
    /// su límite; `plan` = pasó su tiempo planeado. nil = el API no lo dice.
    let currentLateReason: String?
    /// Desde cuándo HOY no tiene nada abierto. Libre: desde que terminó; sin
    /// actividad (07-10): la más tardía entre su entrada de hoy y lo último que terminó
    /// hoy. nil si no checó hoy o ya salió.
    let idleSinceAt: String?
    /// Última actividad que terminó: la de hoy en «libre»; desde el 07-10 también en
    /// «sin_actividad», de cualquier día.
    let lastFinished: TeamBoardLastFinished?
    /// Hoy (hora de México), sin importar el rango: primera entrada y última salida.
    /// `salidaHoyAt` nil = sigue en jornada (o no checó).
    let entradaHoyAt: String?
    let salidaHoyAt: String?
    /// El API ya manda la jornada de hoy: la clave `entradaHoyAt` viene, aunque sea nula.
    /// Con la API vieja no viene y no hay cómo separar «sin entrada» de «sin nada
    /// asignado» (web: `entradaHoyAt === undefined`).
    let traeJornadaHoy: Bool
    /// Entregadas que nadie ha aprobado.
    let enEsperaAprobacion: Int?
    /// Con evidencia devuelta que está corrigiendo.
    let enCorreccion: Int?
    /// Solo en `me/board/:userId`: quien consulta puede pausarle el reloj (jefe o CEO).
    let puedePausar: Bool?
    /// Contrato C: cómo le fue en el rango consultado (a tiempo, eficiencia…).
    let kpis: TeamBoardKpis?

    private enum CodingKeys: String, CodingKey {
        case id, nombre, email, avatarUrl, puesto, telefono, status, currentActivity, openActivities
        case clockInAt, workedMinutes, activityStartedAt, activityElapsedMinutes
        case currentLateMinutes, currentLateReason, idleSinceAt, lastFinished
        case entradaHoyAt, salidaHoyAt
        case enEsperaAprobacion, enCorreccion, puedePausar, kpis
    }

    /// A mano para saber si `entradaHoyAt` viene (aunque sea nulo). Todo lo demás es
    /// opcional como antes: un campo raro deja la tarjeta incompleta, no tumba la pizarra.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func opt<T: Decodable>(_ tipo: T.Type, _ key: CodingKeys) -> T? {
            (try? c.decodeIfPresent(tipo, forKey: key)) ?? nil
        }
        id = try c.decode(Int.self, forKey: .id)
        nombre = opt(String.self, .nombre) ?? ""
        email = opt(String.self, .email)
        avatarUrl = opt(String.self, .avatarUrl)
        puesto = opt(String.self, .puesto)
        telefono = opt(String.self, .telefono)
        status = opt(String.self, .status)
        currentActivity = opt(TeamBoardActivity.self, .currentActivity)
        openActivities = opt([TeamBoardOpenActivity].self, .openActivities)
        clockInAt = opt(String.self, .clockInAt)
        workedMinutes = opt(Int.self, .workedMinutes)
        activityStartedAt = opt(String.self, .activityStartedAt)
        activityElapsedMinutes = opt(Int.self, .activityElapsedMinutes)
        currentLateMinutes = opt(Int.self, .currentLateMinutes)
        currentLateReason = opt(String.self, .currentLateReason)
        idleSinceAt = opt(String.self, .idleSinceAt)
        lastFinished = opt(TeamBoardLastFinished.self, .lastFinished)
        entradaHoyAt = opt(String.self, .entradaHoyAt)
        salidaHoyAt = opt(String.self, .salidaHoyAt)
        traeJornadaHoy = c.contains(.entradaHoyAt)
        enEsperaAprobacion = opt(Int.self, .enEsperaAprobacion)
        enCorreccion = opt(Int.self, .enCorreccion)
        puedePausar = opt(Bool.self, .puedePausar)
        kpis = opt(TeamBoardKpis.self, .kpis)
    }
}

/// `lastFinished` del tablero. `lateMinutes` nulo = la actividad no tenía fecha máxima.
struct TeamBoardLastFinished: Decodable, Hashable {
    let id: Int?
    let anNumber: String?
    let titulo: String?
    let finishedAt: String?
    let lateMinutes: Int?
}

struct TeamBoardResponse: Decodable {
    let scope: String?
    let users: [TeamBoardUser]
}

struct TeamBoardHistoryEvidence: Decodable, Hashable {
    let status: String?
    let progressPct: Double?
    let entryPhotoUrl: String?
    let evidencePhotos: [String]?
    let exitPhotoUrl: String?
    let serviceSheetPdfUrl: String?
    let serviceSheetData: JSONValue?
}

struct TeamBoardHistoryItem: Decodable, Identifiable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    let coreKind: String?
    let ticketTypeCustom: String?
    /// Sistema de la actividad (API 96ec38a97); nil en actividades viejas o de tipos que no lo piden.
    let sistema: String?
    let assignmentCharge: String?
    let fechaAsignacion: String?
    let fechaFinalizacion: String?
    let evidence: TeamBoardHistoryEvidence?
    /// Contrato C: la sacaron de la actividad (sigue en su historial, no en sus KPI).
    let retirado: Bool?
    /// rojo | amarillo | verde.
    let semaforo: String?
    let minutosPlan: FlexDouble?
    let minutosReales: FlexDouble?
    let excedida: Bool?
}

// MARK: - Evidencias del equipo (GET me/activities/:id/evidencias)

struct PhotoGeo: Decodable, Hashable {
    let latitude: FlexDouble?
    let longitude: FlexDouble?
    let capturedAt: String?
}

/// Lo que subió una persona. Sirve para la evidencia actual y para la copia
/// guardada al devolverla (`snapshot`), que no trae los campos de revisión.
struct TeamEvidenceData: Decodable, Hashable {
    /// Trabajo de escritorio: sin foto de entrada ni de salida.
    let deEscritorio: Bool?
    let entryPhotoUrl: String?
    let entryLatitude: FlexDouble?
    let entryLongitude: FlexDouble?
    let entryPhotoUploadedAt: String?
    let evidencePhotos: [String]?
    let evidencePhotosGeo: [PhotoGeo?]?
    let evidencePhotosUploadedAt: String?
    let serviceSheetPdfUrl: String?
    let serviceSheetUploadedAt: String?
    let serviceSheetData: JSONValue?
    let serviceSheetCompletedAt: String?
    let exitPhotoUrl: String?
    let exitLatitude: FlexDouble?
    let exitLongitude: FlexDouble?
    let exitPhotoUploadedAt: String?
    let status: String?
    let completedAt: String?
    /// Cuándo reenvió lo que le devolvieron (COMPLETED + PENDING = corrección por revisar).
    let correctionSubmittedAt: String?
    let reviewStatus: String?
    let reviewNotes: String?
    let reviewedAt: String?
    let reviewedBy: String?

    var photos: [String] { evidencePhotos ?? [] }

    func geo(at index: Int) -> PhotoGeo? {
        guard let list = evidencePhotosGeo, list.indices.contains(index) else { return nil }
        return list[index]
    }

    var hasEntry: Bool { coreHasText(entryPhotoUrl) }
    var hasExit: Bool { coreHasText(exitPhotoUrl) }
    var hasPdf: Bool { coreHasText(serviceSheetPdfUrl) }

    /// Hora del paso: `nil` si falta; vacío si se hizo pero no hay hora registrada.
    func stepTime(_ step: String) -> String? {
        switch step {
        case CoreEvidence.entryPhoto:
            // De escritorio empieza y termina con un botón, sin foto: queda la hora.
            return hasEntry || coreHasText(entryPhotoUploadedAt) ? (entryPhotoUploadedAt ?? "") : nil
        case CoreEvidence.evidencePhotos:
            // De escritorio pudo entregar un archivo en vez de foto: queda la hora.
            return photos.isEmpty && !(deEscritorio == true && coreHasText(evidencePhotosUploadedAt)) ? nil : (evidencePhotosUploadedAt ?? "")
        case CoreEvidence.serviceSheetPdf:
            return hasPdf ? (serviceSheetUploadedAt ?? "") : nil
        case CoreEvidence.serviceSheetData:
            return serviceSheetCompletedAt
        case CoreEvidence.exitPhoto:
            return hasExit || coreHasText(exitPhotoUploadedAt) ? (exitPhotoUploadedAt ?? "") : nil
        default:
            return nil
        }
    }
}

struct TeamEvidencePassed: Decodable, Hashable {
    let nombre: String?
    let at: String?
}

struct TeamEvidenceReview: Decodable, Identifiable, Hashable {
    let id: Int
    /// APROBADA | DEVUELTA_PASOS | DEVUELTA_TODO
    let decision: String
    let pasos: [String]
    let observaciones: String
    let calificacion: Int?
    let at: String?
    let revisor: String?
    let snapshot: TeamEvidenceData?

    private enum CodingKeys: String, CodingKey {
        case id, decision, pasos, observaciones, calificacion, at, revisor, snapshot
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        decision = (try? container.decode(String.self, forKey: .decision)) ?? ""
        pasos = (try? container.decode([String].self, forKey: .pasos)) ?? []
        observaciones = (try? container.decode(String.self, forKey: .observaciones)) ?? ""
        calificacion = try? container.decode(Int.self, forKey: .calificacion)
        at = try? container.decode(String.self, forKey: .at)
        revisor = try? container.decode(String.self, forKey: .revisor)
        // La copia es JSON libre guardado en la base: si no cuadra, se ignora en vez de tumbar la vista.
        snapshot = try? container.decode(TeamEvidenceData.self, forKey: .snapshot)
    }
}

struct TeamEvidenceMember: Decodable, Identifiable, Hashable {
    let userId: Int
    let nombre: String
    let puesto: String?
    let avatarUrl: String?
    let rol: String?
    let reparte: Bool?
    let asignadoAt: String?
    let asignadoPor: String?
    let retiradoAt: String?
    let indicaciones: String?
    let pasoA: [TeamEvidencePassed]?
    let progressPct: Double?
    let puedoRevisar: Bool?
    /// Puedo decidirla, pero le toca a este jefe.
    var leTocaA: String? = nil
    let rejectedSteps: [String]?
    let eficienciaScore: Int?
    let revisiones: [TeamEvidenceReview]?
    let evidence: TeamEvidenceData?
    /// Salidas de la zona de 100 m alrededor de su punto de inicio, la más reciente primero.
    let alertasZona: [ActivityGeofenceAlert]?

    var id: Int { userId }
    var splits: Bool { reparte == true }
    var canReview: Bool { puedoRevisar == true }
    var zoneAlerts: [ActivityGeofenceAlert] { alertasZona ?? [] }
}

struct TeamEvidenceActivity: Decodable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    let coreKind: String?
    let assignmentCharge: String?
    let evidencePhotoRequired: Int?
    let fechaFinalizacion: String?
}

struct TeamEvidenceSummary: Decodable, Hashable {
    let ejecutores: Int
    let terminaron: Int
    let aprobadas: Int
    let porRevisarMias: Int
}

struct TeamEvidenceResponse: Decodable {
    let activity: TeamEvidenceActivity
    /// todo · equipo · propio
    let alcance: String?
    let creador: String?
    let responsable: String?
    let soloLectura: Bool?
    let resumen: TeamEvidenceSummary
    let members: [TeamEvidenceMember]
}

struct ReviewEvidenceInput: Encodable {
    /// aprobar | devolver
    let decision: String
    let pasos: [String]?
    let todo: Bool?
    let observaciones: String
    let calificacion: Int
}

// MARK: - Flujo de captura (GET activity-evidence/:id)

struct EvidenceFlowActivityInfo: Decodable, Hashable {
    let id: Int?
    let indicaciones: String?
    let coreKind: String?
    let evidencePhotoRequired: Int?
    let responsableId: Int?
    let estatus: String?
}

// MARK: - Checklist de herramientas (GET me/activities/:id/herramientas)

/// Producto del catálogo que respalda un renglón (material de consumo).
struct HerramientaProducto: Decodable, Hashable {
    let id: Int?
    let sku: String?
    let nombre: String?
}

/// Herramienta concreta del inventario (por número de serie).
struct HerramientaInventario: Decodable, Hashable {
    let id: Int?
    let nombre: String?
    let serie: String?
}

/// Último palomeo de un renglón; nulo = nadie lo ha revisado.
struct HerramientaCheck: Decodable, Hashable {
    let ok: Bool?
    let nota: String?
    let fotoUrl: String?
    let at: String?
    let por: EvidenceCampoFotoAutor?
}

/// Un renglón del checklist: qué hay que llevar y si ya se palomeó.
/// Espejo de `RequisitoConCheck` en
/// apps/api/src/activities/tools/herramientas-checklist.helpers.ts.
struct HerramientaRequisito: Decodable, Hashable, Identifiable {
    let id: Int?
    let descripcion: String?
    let cantidad: Double?
    let productId: Int?
    let producto: HerramientaProducto?
    let toolId: Int?
    let herramienta: HerramientaInventario?
    let check: HerramientaCheck?

    /// Un renglón cuenta como listo SOLO con un palomeo en `ok`: marcarlo
    /// «falta o está dañado» es justamente lo que no deja arrancar.
    var listo: Bool { check?.ok == true }

    /// Clave estable para `ForEach` aunque el API no mande id.
    var rowKey: String { "\(id ?? 0)-\(descripcion ?? "")" }
}

/// Estado completo del checklist. Lo devuelven el GET y el POST de palomeo.
struct HerramientasChecklist: Decodable, Hashable {
    let activityId: Int?
    let requisitos: [HerramientaRequisito]?
    let total: Int?
    let listos: Int?
    let pendientes: [String]?
    let completo: Bool?
    /// El responsable lleva su kit personal.
    let usesPersonalKit: Bool?

    var items: [HerramientaRequisito] { requisitos ?? [] }
    var listosCount: Int { listos ?? items.filter(\.listo).count }
    var totalCount: Int { total ?? items.count }
    var estaCompleto: Bool { completo ?? items.allSatisfy(\.listo) }
}

/// Un «campo» que hay que fotografiar («Cámara 1», «Rack») y en qué momentos.
/// Espejo de `CampoDto` en apps/api/src/activities/evidence/activity-evidence-fields.service.ts.
struct EvidenceCampo: Decodable, Hashable {
    let id: Int?
    let nombre: String?
    let orden: Int?
    /// ANTES | EN_PROGRESO | DESPUES (se lee con `CoreEvidence.normMomento`).
    let momentos: [String]?
    let notas: String?
    let fotos: EvidenceCampoFotos?
    /// Momentos que le faltan según el API (la app los recalcula con `fotos`).
    let pendientes: [String]?
    let completo: Bool?

    /// Clave estable para `ForEach` aunque el API no mande id.
    var rowKey: String { "\(id ?? 0)-\(nombre ?? "")" }
}

/// Lo ya guardado en cada momento; el hueco que falta viene nulo. El API usa
/// las claves en mayúsculas del enum de momentos.
struct EvidenceCampoFotos: Decodable, Hashable {
    let antes: EvidenceCampoFoto?
    let enProgreso: EvidenceCampoFoto?
    let despues: EvidenceCampoFoto?

    private enum CodingKeys: String, CodingKey {
        case antes = "ANTES"
        case enProgreso = "EN_PROGRESO"
        case despues = "DESPUES"
    }
}

/// Una foto de campo (`FotoDeCampoDto` del API).
struct EvidenceCampoFoto: Decodable, Hashable {
    let id: Int?
    let momento: String?
    let photoUrl: String?
    let latitude: FlexDouble?
    let longitude: FlexDouble?
    let capturedAt: String?
    /// Quién la tomó.
    let por: EvidenceCampoFotoAutor?
}

struct EvidenceCampoFotoAutor: Decodable, Hashable {
    let id: Int?
    let nombre: String?
}

struct EvidenceFlowState: Decodable, Hashable {
    let id: Int?
    let activityId: Int?
    let userId: Int?
    let status: String?
    let reviewStatus: String?
    let rejectedStep: String?
    let rejectedSteps: JSONValue?
    let reviewNotes: String?
    let entryPhotoUrl: String?
    let entryLatitude: FlexDouble?
    let entryLongitude: FlexDouble?
    let entryPhotoUploadedAt: String?
    let evidencePhotos: [String]?
    /// Ubicación de cada foto en sitio (`[{latitude, longitude, capturedAt} | null]`).
    /// Como `JSONValue` para que una entrada rara nunca tumbe el flujo entero.
    let evidencePhotosGeo: JSONValue?
    let evidencePhotosUploadedAt: String?
    let serviceSheetPdfUrl: String?
    let serviceSheetUploadedAt: String?
    let serviceSheetData: JSONValue?
    let serviceSheetCompletedAt: String?
    let exitPhotoUrl: String?
    let exitLatitude: FlexDouble?
    let exitLongitude: FlexDouble?
    let exitPhotoUploadedAt: String?
    let completedAt: String?
    let activity: EvidenceFlowActivityInfo?
    let assigneeIndicaciones: String?
    let progressPct: Double?
    /// Lo que dejaron quienes la tuvieron antes (si se la pasaron a esta persona).
    let avancesAnteriores: ActivityPreviousProgressList?
    /// Evidencia por campos. Vacío cuando la actividad no pide campos: entonces
    /// la captura sigue siendo la de siempre (fotos libres). Solo en el GET; el
    /// `camposProgreso` que lo acompaña no se lee: se recalcula de `campos`.
    let campos: [EvidenceCampo]?
    /// De escritorio (Adam, 18-12-2026): la evidencia puede ser un archivo (PDF, Excel, Word) o una foto.
    let deEscritorio: Bool?
    /// Archivos ya adjuntos a la actividad.
    let archivos: Int?
    /// Campos del paso «Formulario» de su tipo; sin ellos, el formulario de antes por clase.
    let formulario: [CampoFormularioTipo]?
    let tipoClave: String?

    var previousProgress: [ActivityPreviousProgress] { avancesAnteriores?.items ?? [] }
    var isCorrection: Bool { reviewStatus == "REJECTED" }
    /// Enviada y esperando revisión (o aprobada): ya no se toca.
    var isLocked: Bool { !isCorrection && status == CoreEvidence.completed }
    var photoList: [String] { evidencePhotos ?? [] }

    /// Pasos devueltos (espejo de `rejectedStepsList`).
    var rejectedList: [String] {
        if let values = rejectedSteps?.arrayValue {
            let list = values.compactMap { $0.stringValue }
            if !list.isEmpty { return list }
        }
        if let single = rejectedStep, !single.isEmpty { return [single] }
        return []
    }

    /// Entrada y salida: con foto, o con su hora (trabajo de escritorio, que empieza y termina con un botón).
    /// Solo sirve para pintar el paso; la geocerca sigue la foto.
    func isDone(_ step: String) -> Bool {
        switch step {
        case CoreEvidence.entryPhoto: return coreHasText(entryPhotoUrl) || coreHasText(entryPhotoUploadedAt)
        case CoreEvidence.evidencePhotos: return !photoList.isEmpty
        case CoreEvidence.serviceSheetPdf: return coreHasText(serviceSheetPdfUrl)
        case CoreEvidence.serviceSheetData: return serviceSheetCompletedAt != nil || serviceSheetData != nil
        case CoreEvidence.exitPhoto: return coreHasText(exitPhotoUrl) || coreHasText(exitPhotoUploadedAt)
        default: return false
        }
    }
}

// MARK: - Historial (GET activities/:id/timeline)

struct ActivityTimelineEvent: Decodable, Identifiable, Hashable {
    let id: String
    let at: String?
    let kind: String?
    let title: String?
    let subtitle: String?
    let icon: String?

    private enum CodingKeys: String, CodingKey {
        case id, at, kind, title, subtitle, icon
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        if let text = try? container.decode(String.self, forKey: .id) {
            id = text
        } else if let number = try? container.decode(Int.self, forKey: .id) {
            id = String(number)
        } else {
            id = UUID().uuidString
        }
        at = try? container.decode(String.self, forKey: .at)
        kind = try? container.decode(String.self, forKey: .kind)
        title = try? container.decode(String.self, forKey: .title)
        subtitle = try? container.decode(String.self, forKey: .subtitle)
        icon = try? container.decode(String.self, forKey: .icon)
    }
}

struct ActivityTimelineResponse: Decodable {
    let events: [ActivityTimelineEvent]?
}
