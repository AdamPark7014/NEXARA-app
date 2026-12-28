import Foundation

// «Asignar con IA y por voz» (dirección v2, punto 4). Espejo de `AsistenteIaApi.kt` y de
// `apps/web/lib/asistente-ia-api.ts`: la IA solo PROPONE; cada propuesta trae el cuerpo listo para
// `POST activities`, que es quien crea, notifica y revisa permisos como en el alta manual.
//
// Todo pasa por NUESTRA API (que a su vez usa la puerta única a Claude): la app nunca habla con Anthropic.
// Los DTO siguen la regla del resto del árbol: todo opcional, para que un campo que el servidor deje de
// mandar no tumbe la pantalla.

// MARK: - JSON flexible que se puede reenviar

/// Un valor JSON cualquiera, decodificable Y codificable: el `payload` de cada propuesta viaja de ida (lo
/// manda la IA) y de vuelta (con lo que la persona corrigió) sin perder ningún campo que la app no conozca.
enum AsistenteJson: Codable, Hashable {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case array([AsistenteJson])
    case object([String: AsistenteJson])
    case null

    init(from decoder: Decoder) throws {
        let contenedor = try decoder.singleValueContainer()
        if contenedor.decodeNil() {
            self = .null
        } else if let valor = try? contenedor.decode(Bool.self) {
            self = .bool(valor)
        } else if let valor = try? contenedor.decode(Int.self) {
            self = .int(valor)
        } else if let valor = try? contenedor.decode(Double.self) {
            self = .double(valor)
        } else if let valor = try? contenedor.decode(String.self) {
            self = .string(valor)
        } else if let valor = try? contenedor.decode([AsistenteJson].self) {
            self = .array(valor)
        } else if let valor = try? contenedor.decode([String: AsistenteJson].self) {
            self = .object(valor)
        } else {
            self = .null
        }
    }

    func encode(to encoder: Encoder) throws {
        var contenedor = encoder.singleValueContainer()
        switch self {
        case .string(let valor): try contenedor.encode(valor)
        case .int(let valor): try contenedor.encode(valor)
        case .double(let valor): try contenedor.encode(valor)
        case .bool(let valor): try contenedor.encode(valor)
        case .array(let valor): try contenedor.encode(valor)
        case .object(let valor): try contenedor.encode(valor)
        case .null: try contenedor.encodeNil()
        }
    }

    var stringValue: String? {
        if case .string(let valor) = self { return valor }
        return nil
    }

    /// Un entero, venga como número entero, como número con decimales vacíos o como texto («12»).
    var intValue: Int? {
        switch self {
        case .int(let valor):
            return valor
        case .double(let valor):
            return valor.isFinite && abs(valor) < 1e15 && valor.rounded() == valor ? Int(valor) : nil
        case .string(let valor):
            return Int(valor.trimmingCharacters(in: .whitespacesAndNewlines))
        default:
            return nil
        }
    }

    var doubleValue: Double? {
        switch self {
        case .int(let valor):
            return Double(valor)
        case .double(let valor):
            return valor.isFinite ? valor : nil
        case .string(let valor):
            return Double(valor.trimmingCharacters(in: .whitespacesAndNewlines))
        default:
            return nil
        }
    }
}

// MARK: - DTO de la API (`apps/api/src/ai/*`)

/// `GET ai/asistente/estado`. Quien no puede usarlo recibe solo `{ disponible: false }`; a quien sí puede,
/// la API le manda `motivo` y `mensaje` (una frase en español para mostrar tal cual) cuando la IA no está.
struct AsistenteEstadoDto: Decodable, Equatable {
    var disponible: Bool?
    /// Reestructura 3.17: quien no tiene gente a cargo solo se autoasigna (`disponible` sigue en false para que una
    /// app vieja no le enseñe el panel de repartir).
    var paraMi: Bool? = nil
    var modelo: String?
    var motivo: String?
    var mensaje: String?
}

/// `GET ai/voz/estado`: ¿hay transcriptor propio?
struct AsistenteVozEstadoDto: Decodable, Equatable {
    var disponible: Bool?
}

/// `POST ai/voz/transcribir` → `{ texto }`.
struct AsistenteTranscripcionDto: Decodable, Equatable {
    var texto: String?
}

struct AsistenteReferenciaDto: Decodable, Equatable {
    var id: Int?
    var nombre: String?
}

/// El tipo ya casado con su área (27-12-2026): en la tarjeta solo se cambia por otro de la misma área.
struct AsistenteTipoUnicoDto: Decodable, Equatable {
    var clave: String?
    var nombre: String?
    /// `proyectos` · `servicios` · `comercial` · `operativo`.
    var area: String?
    var areaNombre: String?
}

/// Si quien asigna puede crear clientes y proyectos y, si no, a quién se lo pide en cada área.
struct AsistenteAltasDto: Decodable, Equatable {
    var cliente: Bool?
    var proyecto: Bool?
    var a: [String: AsistenteReferenciaDto]?
}

struct AsistenteAgendaDto: Decodable, Equatable {
    /// AAAA-MM-DD en hora de México.
    var dia: String?
    /// HH:MM
    var hora: String?
    var hasta: String?
    var horaDicha: Bool?
    /// La hora es la entrada de quien ejecuta (no se dijo): cambia si cambia la persona.
    var horaPorEntrada: Bool?
    var diaDicho: Bool?
    /// «A más tardar» (HH:MM, el mismo día).
    var compromiso: String?
}

struct AsistenteHerramientaDto: Decodable, Equatable {
    var descripcion: String?
    var cantidad: Int?
}

/// Un punto de foto que propone la IA («Cámara 1» × antes/después): se guarda en la OT al crearla.
struct AsistenteCampoEvidenciaDto: Decodable, Equatable {
    var nombre: String?
    /// `ANTES` · `EN_PROGRESO` · `DESPUES`.
    var momentos: [String]?
    var notas: String?
}

struct AsistenteProyectoOpcionDto: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var clientId: Int?
    var clienteNombre: String?
}

/// Un cliente de la lista, con sus tipos en el padrón (`PROYECTO` · `CORPORATIVO` · `COMERCIAL`).
struct AsistenteClienteOpcionDto: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var sectores: [String]?
}

struct AsistenteSucursalOpcionDto: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var clientId: Int?
    var branchNumber: String?
    var city: String?
    var state: String?
    var address: String?
}

struct AsistenteOpcionesDto: Decodable, Equatable {
    /// Qué tipos (`coreKind`) puede recibir cada persona, por su id. nil con una API anterior.
    var recibe: [String: [String]]?
    var clientes: [AsistenteClienteOpcionDto]?
    var proyectos: [AsistenteProyectoOpcionDto]?
    var sucursales: [AsistenteSucursalOpcionDto]?
}

/// Lo que la IA necesita saber (API del 21-12-2026). `indices` = posiciones en `propuestas`; solo en la lista ya junta.
struct AsistentePreguntaDto: Decodable, Equatable {
    /// `que` · `quien` · `cliente` · `proyecto` · `lugar` · `dias` · `cuando` · `sistema` · `cantidad` · `falla`.
    var clave: String?
    var texto: String?
    var opciones: [String]?
    var obligatoria: Bool?
    var indices: [Int]?
    /// Nombre corto del dato («Sistema»).
    var titulo: String?
    /// `opciones` · `numero` · `texto`.
    var entrada: String?
    var ejemplo: String?
    /// Cómo se dice la respuesta para que se entienda sola; `{r}` es lo contestado.
    var frase: String?
    /// La pregunta sin las opciones, porque ya se ven abajo.
    var corta: String?
}

/// A dónde se trasladan. `minutos` = ida y vuelta desde la oficina.
struct AsistenteTrasladoDto: Decodable, Equatable {
    var lugar: String?
    var direccion: String?
    var lat: Double?
    var lng: Double?
    var minutos: Double?
}

/// Un mensaje del pedido: lo que escribió la persona o lo que se le preguntó. Viaja tal cual en `conversacion`.
struct AsistenteMensaje: Encodable, Equatable {
    enum Autor: String, Encodable {
        case persona, ia
    }

    let de: Autor
    let texto: String
}

/// Una actividad que la IA propone (`PropuestaActividad` de la API).
struct AsistentePropuestaDto: Decodable, Equatable {
    /// `tarea` · `servicio` · `obra` · `proyecto` · `comercial` · `administrativa`.
    var tipo: String?
    var tipoEtiqueta: String?
    var razonTipo: String?
    var resumen: String?
    var titulo: String?
    var textoResponsable: String?
    var responsable: AsistenteReferenciaDto?
    var responsableCandidatos: [AsistenteReferenciaDto]?
    var textoCliente: String?
    var cliente: AsistenteReferenciaDto?
    var clienteCandidatos: [AsistenteReferenciaDto]?
    var sucursal: AsistenteReferenciaDto?
    var proyecto: AsistenteReferenciaDto?
    var proyectoCandidatos: [AsistenteReferenciaDto]?
    var fechaInicio: String?
    var agenda: AsistenteAgendaDto?
    var duracionMin: Double?
    /// `Alta` · `Media` · `Baja`.
    var prioridad: String?
    /// `ejecucion` · `despacho`.
    var encargo: String?
    var indicaciones: String?
    var responsableOrigen: String?
    var clienteNuevo: String?
    /// Proyecto que se abre al confirmar; `proyectoNuevoCliente` = el cliente comercial al que se le abre.
    var proyectoNuevo: String?
    var proyectoNuevoCliente: AsistenteReferenciaDto?
    /// nil con una API anterior al 27-12-2026: ahí el tipo se elige como antes.
    var tipoUnico: AsistenteTipoUnicoDto?
    /// `dicha` · `estimada`.
    var duracionOrigen: String?
    var duracionDetalle: String?
    /// `BASICA` · `ESTANDAR` · `COMPLEJA` · `CRITICA`.
    var complejidad: String?
    var ayudantes: [AsistenteReferenciaDto]?
    var herramientas: [AsistenteHerramientaDto]?
    /// Qué fotografiar por elemento (Cámara 1 × antes/después…): se guarda al crear, como en la web.
    var camposEvidencia: [AsistenteCampoEvidenciaDto]?
    var cupo: Double?
    var notaResponsable: String?
    var notaCliente: String?
    var faltantes: [String]?
    var avisos: [String]?
    /// Pregunta cuando la actividad es ambigua (API del 18-12-2026); nil en una API anterior.
    var duda: String?
    /// Cliente comercial (cliente final, área Comercial): se liga al crear.
    var clienteComercial: AsistenteReferenciaDto?
    /// `PROYECTO` · `SERVICIO` · `COMERCIAL` · `INTERNO` (las cuatro áreas de Nexara).
    var destino: String?
    /// Tipo del catálogo que le toca por el cliente («proyectos.instalacion» y «Proyectos · Instalación»).
    var tipoClave: String?
    var tipoNombre: String?
    /// Sobre qué sistema es («Cámaras (CCTV)»).
    var sistema: String?
    var traslado: AsistenteTrasladoDto?
    var preguntas: [AsistentePreguntaDto]?
    /// Cuerpo listo para `POST activities`; se reenvía con lo que la persona corrigió.
    var payload: [String: AsistenteJson]?
}

/// `POST ai/asistente/interpretar`.
struct AsistenteRespuestaDto: Decodable, Equatable {
    var propuestas: [AsistentePropuestaDto]?
    var aclaracion: String?
    /// Lo que falta de todo el pedido, junto y sin repetir. nil = API anterior (pregunta por tarjeta, con `duda`).
    var preguntas: [AsistentePreguntaDto]?
    /// Las mismas preguntas en un solo mensaje.
    var mensaje: String?
    var opciones: AsistenteOpcionesDto?
    var altas: AsistenteAltasDto? = nil
    /// Solo al autoasignarse (3.17): quien escribe, para la tarjeta («Para ti») y su hora de entrada.
    var yo: AsistenteYoDto? = nil
}

struct AsistenteYoDto: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var email: String?
    var horaEntrada: String?
}

/// Persona a la que se le puede asignar, con lo que hace falta para las reglas de la tarjeta
/// (`GET users/assignable`). No es `PersonaAsignable` (ese lleva solo id y nombre).
struct AsistentePersona: Identifiable, Equatable, Hashable {
    let id: Int
    let nombre: String
    let email: String?
    /// `HH:MM` de su entrada (10:00 la oficina, 08:00 la cuadrilla); nil = sin horario.
    let horaEntrada: String?
    /// Foto (`avatarUrl` de `users/assignable`); nil si no tiene.
    var avatarUrl: String? = nil
}

/// Lo que puede salir mal antes de llegar al servidor.
enum AsistenteIaError: Error, Equatable {
    /// Sin señal: ni se interpreta ni se transcribe «cuando vuelva» (no tiene sentido).
    case sinConexion
    case respuestaInvalida
}

enum AsistenteCreacionResultado: Equatable {
    case creada(Int)
    /// Sin señal: la actividad quedó en la cola y se manda al volver.
    case enCola
}

// MARK: - Repositorio

/// «Asignar con IA y por voz». Interpretar y transcribir NO van a la cola sin conexión (la IA no tiene sentido
/// «cuando vuelva la señal» y el audio no debe quedarse guardado en el teléfono): se revisa la red antes de
/// mandarlos. Crear la actividad sí usa el cliente normal: sin señal queda en la cola y se manda al volver.
final class AsistenteIaRepository {
    static let shared = AsistenteIaRepository()
    private let api = ApiClient.shared
    private init() {}

    /// El API decide quién lo usa. 403 o 404 = no (la API vieja no tiene la ruta). Cualquier otro fallo
    /// (sin señal, 500) se relanza: quien llama lo lee como «todavía no se sabe».
    func estado() async throws -> AsistenteEstadoDto {
        do {
            let data = try await api.get("ai/asistente/estado")
            return try JSONDecoder().decode(AsistenteEstadoDto.self, from: data)
        } catch let error as ApiError {
            if case .http(let codigo, _) = error, codigo == 403 || codigo == 404 {
                return AsistenteEstadoDto(disponible: false)
            }
            throw error
        }
    }

    /// ¿Hay transcriptor? Si no se puede saber se da por hecho que sí (el dictado dirá el motivo si falla).
    func vozDisponible() async -> Bool {
        guard let data = try? await api.get("ai/voz/estado"),
              let estado = try? JSONDecoder().decode(AsistenteVozEstadoDto.self, from: data) else { return true }
        return estado.disponible ?? true
    }

    /// No crea nada: devuelve propuestas. `conversacion` = lo que ya se dijo en este pedido, sin contar `texto`: la API
    /// lo interpreta todo junto y devuelve TODAS las propuestas otra vez.
    func interpretar(_ texto: String, conversacion: [AsistenteMensaje] = []) async throws -> AsistenteRespuestaDto {
        try await exigirConexion()
        let dicho = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            return try await pedirInterpretacion(CuerpoInterpretar(texto: dicho, conversacion: conversacion, version: 4))
        } catch {
            // Una API anterior rechaza los campos que no conoce: se le pide como antes (sin chat).
            guard conversacion.isEmpty, AsistenteIaRules.esApiSinChat(error) else { throw error }
            return try await pedirInterpretacion(CuerpoInterpretar(texto: dicho, conversacion: nil, version: nil))
        }
    }

    /// Lo que no aplica va en nil y no se escribe en el JSON.
    private struct CuerpoInterpretar: Encodable {
        let texto: String
        let conversacion: [AsistenteMensaje]?
        /// 3 = contesta las preguntas una por una (`ModulosIaRules`). 4 = el área va fija, abre proyectos y sabe «Solicitar».
        let version: Int?
    }

    private func pedirInterpretacion(_ cuerpo: CuerpoInterpretar) async throws -> AsistenteRespuestaDto {
        let data = try await api.postJSON("ai/asistente/interpretar", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw AsistenteIaError.sinConexion }
        return try AsistenteIaRules.decodificarRespuesta(data)
    }

    /// «Un arquitecto, pero sin diseño de cámaras» → el formulario de alta lleno. No crea nada.
    func proponerPerfil(_ texto: String, actual: PerfilActual?) async throws -> PerfilPropuesto {
        struct Cuerpo: Encodable {
            let texto: String
            let actual: PerfilActual?
        }
        try await exigirConexion()
        return try ApiClient.decodeOne(try await api.postJSON("ai/perfil/proponer", body: Cuerpo(texto: texto, actual: actual), soloEnLinea: true))
    }

    /// Sube el audio grabado (multipart `audio`) y devuelve el texto. El archivo temporal se borra siempre:
    /// el audio no se guarda en el servidor ni en el teléfono.
    func transcribir(archivo: URL) async throws -> String {
        var sirve = false
        defer { if !sirve { try? FileManager.default.removeItem(at: archivo) } }
        do {
            return try await subirDictado(archivo)
        } catch let ApiError.http(codigo, cuerpo) {
            sirve = AsistenteIaRules.sirveOtroIntento(codigo)
            throw ApiError.http(codigo, cuerpo)
        } catch {
            // Sin respuesta (señal, tiempo): el audio se queda para mandarlo otra vez sin volver a hablar.
            sirve = !Task.isCancelled
            throw error
        }
    }

    private func subirDictado(_ archivo: URL) async throws -> String {
        try await exigirConexion()
        let datos = try Data(contentsOf: archivo)
        let data = try await api.uploadMultipart(
            "ai/voz/transcribir",
            fields: [:],
            fileField: "audio",
            fileData: datos,
            fileName: "dictado.m4a",
            mimeType: "audio/mp4"
        )
        if CoreRepository.isQueuedOffline(data) { throw AsistenteIaError.sinConexion }
        let dto = try JSONDecoder().decode(AsistenteTranscripcionDto.self, from: data)
        return (dto.texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// `GET users/assignable` con correo y hora de entrada. Sin las cuentas que no son de personal.
    func personas() async throws -> [AsistentePersona] {
        let data = try await api.get("users/assignable")
        var lista: [AsistentePersona] = []
        for fila in ApiClient.decodeMapList(data) {
            guard let id = ActivityParse.int(fila["id"]) else { continue }
            let nombre = ActivityParse.str(fila["nombre"]).trimmingCharacters(in: .whitespacesAndNewlines)
            let correo = ActivityParse.str(fila["email"]).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !nombre.isEmpty, !CoreOrg.isNonEmployee(correo) else { continue }
            let entrada = ActivityParse.str(fila["horaEntrada"]).trimmingCharacters(in: .whitespacesAndNewlines)
            let foto = ActivityParse.str(fila["avatarUrl"]).trimmingCharacters(in: .whitespacesAndNewlines)
            lista.append(AsistentePersona(
                id: id,
                nombre: nombre,
                email: correo.isEmpty ? nil : correo,
                horaEntrada: entrada.isEmpty ? nil : entrada,
                avatarUrl: foto.isEmpty ? nil : foto
            ))
        }
        return lista
    }

    /// `POST activities` con el cuerpo de la propuesta ya corregido. Sin señal queda en la cola (`.enCola`).
    /// `paraMi` (3.17): `POST me/activities`; la API pone responsable y creador = quien la pide y fija el tiempo.
    func crear(_ payload: [String: AsistenteJson], paraMi: Bool = false) async throws -> AsistenteCreacionResultado {
        let data = try await api.postJSON(paraMi ? "me/activities" : "activities", body: payload)
        if CoreRepository.isQueuedOffline(data) { return .enCola }
        let id = ConsoleHelpers.mapInt(ConsoleHelpers.decodeMap(data), "id")
        guard id > 0 else { throw CoreError.message("El servidor no devolvió la actividad creada") }
        return .creada(id)
    }

    /// «Solicitar a David»: no crea nada; manda la actividad completa a quien da de alta. Sin señal falla (no se encola).
    func solicitarAlta(_ actividad: [String: AsistenteJson], extras: AsistenteExtras) async throws -> String {
        struct Cuerpo: Encodable {
            let actividades: [[String: AsistenteJson]]
            let extras: [AsistenteExtras]
        }
        struct Respuesta: Decodable { var mensaje: String? }
        let data = try await api.postJSON("correcciones/altas", body: Cuerpo(actividades: [actividad], extras: [extras]), soloEnLinea: true)
        let mensaje = AsistenteIaRules.limpio((try? JSONDecoder().decode(Respuesta.self, from: data))?.mensaje)
        return mensaje.isEmpty ? "Se mandó la solicitud." : mensaje
    }

    /// Área Comercial: `POST activities/:id/ligar` con su cliente final (el alta no acepta `clienteFinalId`).
    func ligarComercial(actividad: Int, clienteFinalId: Int) async throws {
        _ = try await api.postJSON("activities/\(actividad)/ligar", body: [
            "destino": AsistenteJson.string("COMERCIAL"),
            "clienteFinalId": AsistenteJson.int(clienteFinalId),
        ])
    }

    /// `PUT activities/:id/evidencia-campos`: los puntos de foto que propuso la IA (nombre × momentos y, si los hay, sus
    /// notas). Mismo cuerpo que la web y Android; reemplaza la lista de la actividad (recién creada, vacía).
    func definirCamposEvidencia(actividad: Int, campos: [AsistenteCampoEvidencia]) async throws {
        struct Campo: Encodable {
            let nombre: String
            let momentos: [String]
            let notas: String?
        }
        struct Cuerpo: Encodable {
            let campos: [Campo]
        }
        let cuerpo = Cuerpo(campos: campos.map { Campo(nombre: $0.nombre, momentos: $0.momentos, notas: $0.notas) })
        _ = try await api.putJSON("activities/\(actividad)/evidencia-campos", body: cuerpo)
    }

    /// `PUT activities/:id/herramientas`: lo que la OT pide llevar. `kit` = el responsable y su equipo (sus kits valen
    /// para esta OT); el responsable no lleva kit personal por omisión (`usePersonalKit: false`, como la web).
    func definirHerramientas(actividad: Int, herramientas: [AsistenteHerramienta], kit: [Int]) async throws {
        struct Requisito: Encodable {
            let descripcion: String
            let cantidad: Int
        }
        struct Cuerpo: Encodable {
            let requisitos: [Requisito]
            let allowedKitUserIds: [Int]?
            let usePersonalKit: Bool
        }
        let cuerpo = Cuerpo(
            requisitos: herramientas.map { Requisito(descripcion: $0.descripcion, cantidad: $0.cantidad) },
            allowedKitUserIds: kit.isEmpty ? nil : kit,
            usePersonalKit: false
        )
        _ = try await api.putJSON("activities/\(actividad)/herramientas", body: cuerpo)
    }

    /// Lo que «Asignar con IA» deja en la actividad recién creada (no al autoasignarse): los puntos de foto, las
    /// herramientas y el equipo (responsable de LEAD con su tiempo y cada ayudante de TECNICO), en el orden de la web.
    /// La actividad ya existe: si algo falla no se deshace nada, se devuelve la frase para decirlo (nil = todo quedó).
    func completarActividad(
        _ actividad: Int,
        propuesta: AsistentePropuesta,
        cuerpo: [String: AsistenteJson],
        destinoEmail: String?
    ) async -> String? {
        var sinPuntos = false
        var sinHerramientas = false
        var sinEquipo: String?
        if !propuesta.camposEvidencia.isEmpty {
            do {
                try await definirCamposEvidencia(actividad: actividad, campos: propuesta.camposEvidencia)
            } catch {
                sinPuntos = true
            }
        }
        if !propuesta.herramientasRef.isEmpty {
            do {
                try await definirHerramientas(
                    actividad: actividad,
                    herramientas: propuesta.herramientasRef,
                    kit: AsistenteIaRules.usuariosDelKit(propuesta, payload: cuerpo)
                )
            } catch {
                sinHerramientas = true
            }
        }
        for paso in AsistenteIaRules.pasosEquipo(propuesta, payload: cuerpo, destinoEmail: destinoEmail) {
            do {
                try await CoreRepository.shared.addTeamMember(
                    activityId: actividad,
                    userId: paso.userId,
                    rol: paso.rol,
                    indicaciones: paso.indicaciones,
                    horasPlan: paso.horasPlan
                )
            } catch {
                sinEquipo = error.toUserMessage()
                break
            }
        }
        return AsistenteIaRules.avisoPosterior(sinPuntos: sinPuntos, sinHerramientas: sinHerramientas, equipo: sinEquipo)
    }

    // MARK: Privado

    private func exigirConexion() async throws {
        // Modo demostración: todo es local, siempre «hay señal».
        if DemoMode.isActive { return }
        let enLinea = await NetworkMonitor.shared.isOnline
        if !enLinea { throw AsistenteIaError.sinConexion }
    }
}
