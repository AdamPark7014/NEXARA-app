import Foundation

// Lo que Recursos Humanos y dirección hacen con el personal (24-12-2026): los datos de `/erp/perfiles`, `/erp/users` y
// `/erp/hr/{incidencias,medidas,cargos-perdida}`. Android `PersonalApi.kt`. Todo lo leído es opcional.

struct TipoPersona: Decodable, Equatable {
    var roleKey: String
    var etiqueta: String
    /// Lo que ese puesto trae y se le puede quitar a una persona (solo en el formulario completo).
    var partes: [String]?
}

/// Una parte del menú que se le puede quitar a una persona sin cambiarle el puesto.
struct ParteDelPerfil: Decodable, Equatable, Identifiable {
    var id: String
    var etiqueta: String
    var ayuda: String?
}

/// El formulario como está, para corregirlo con otra frase.
struct PerfilActual: Encodable, Equatable {
    var roleKey: String
    var puesto: String
    var departmentId: Int?
    var managerId: Int?
    var ocultas: [String]
}

/// El formulario de alta que salió de una frase. `roleKey` nulo: no se entendió qué perfil se necesita.
struct PerfilPropuesto: Decodable, Equatable {
    var origen: String?
    var roleKey: String?
    var puesto: String?
    var departmentId: Int?
    var managerId: Int?
    var nombre: String?
    var email: String?
    var telefono: String?
    var ocultas: [String]?
    var resumen: String?
    var avisos: [String]?
}

struct EmpleadoRef: Decodable, Equatable, Identifiable {
    var id: Int
    var nombre: String?
    var avatarUrl: String?
    var isActive: Bool?
}

/// Una persona del organigrama con su gente dentro (`users/orgchart`).
struct PersonaOrg: Decodable, Equatable, Identifiable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
    var managerId: Int?
    /// Se dibuja al lado de esa persona. No es mando: su jefe sigue siendo `managerId`.
    var lateralDeId: Int?
    var department: EmpleadoRef?
    var children: [PersonaOrg]?
}

struct PersonaDeEquipo: Decodable, Equatable, Identifiable {
    var id: Int
    var nombre: String?
    var avatarUrl: String?
    var telefono: String?
    var roleKey: String?
    var departmentId: Int?
    var managerId: Int?
    var employeeNumber: String?
    var activo: Bool?
    /// Partes de su perfil que no ve.
    var ocultas: [String]?
}

/// `formulario` completo = dirección y RH; básico = quien solo da de alta a su gente.
struct ContextoPersonal: Decodable, Equatable {
    var formulario: String?
    var tipos: [TipoPersona]?
    var telefonoObligatorio: Bool?
    var puede: Bool?
    var departamentos: [EmpleadoRef]?
    var jefes: [EmpleadoRef]?
    var equipo: [PersonaDeEquipo]?
    /// Nombre de cada parte. Una API vieja no las manda: la sección no aparece.
    var partes: [ParteDelPerfil]?

    var completo: Bool { formulario == "completo" }
}

struct PersonaCreada: Decodable, Equatable {
    var id: Int
    var nombre: String?
    var email: String?
}

struct BajaPersonal: Decodable, Equatable {
    var id: Int
    var userId: Int
    var estado: String?
}

struct SolicitarBajaBody: Encodable {
    var userId: Int
    var motivo: String
    var fechaBaja: String
    var comentario: String?
    var yaAutorizadoPorDireccion: Bool?
    var justificacion: String?
}

/// `cantidad` y `monto` son `Decimal` en la API: llegan como texto.
struct IncidenciaPersonal: Decodable, Equatable, Identifiable {
    var id: Int
    var userId: Int
    var fecha: String?
    var tipo: String?
    var concepto: String?
    var cantidad: String?
    var monto: String?
    var estado: String?
    var user: EmpleadoRef?
}

struct IncidenciaPersonalBody: Encodable {
    var userId: Int
    var fecha: String
    var tipo: String
    var concepto: String
    var cantidad: String?
    var monto: String?
    var semanaNomina: String
    /// Espera a que alguien la decida antes de contar. Solo lo conoce el servidor con el tablero de incidencias.
    var porDecidir: Bool?
}

/// Vacío (`""`) borra la cantidad o el monto.
struct IncidenciaCambioBody: Encodable {
    var concepto: String?
    var cantidad: String?
    var monto: String?
    var estado: String?
}

struct MedidaPersonal: Decodable, Equatable, Identifiable {
    var id: Int
    var tipo: String?
    var estado: String?
    var hechos: String?
    var testigos: String?
    var descargo: String?
    var diasSuspension: Int?
    var avisoReglamento: String?
    var pdfUrl: String?
    var createdAt: String?
    var user: EmpleadoRef?
}

struct MedidaPersonalBody: Encodable {
    var userId: Int
    var tipo: String
    var hechos: String
    var testigos: String?
    var descargo: String?
    var diasSuspension: Int?
}

struct PlanCargo: Decodable, Equatable {
    struct Cuota: Decodable, Equatable {
        var semanaIso: String?
        var monto: Double?
    }

    var cuotas: [Cuota]?
}

struct CargoPerdida: Decodable, Equatable, Identifiable {
    var id: Int
    var montoTotal: String?
    var hechos: String?
    var descargo: String?
    var estado: String?
    var evidenciaUrl: String?
    var conformidadPdfUrl: String?
    var motivoRechazo: String?
    var planCuotasJson: PlanCargo?
    var createdAt: String?
    var user: EmpleadoRef?
}

struct CargoPerdidaBody: Encodable {
    var userId: Int
    var montoTotal: Double
    var hechos: String
    var actividadId: Int
    var descargo: String
    var evidenciaUrl: String
}

// MARK: - Expediente laboral (`/erp/hr/:id`)

struct DatosLaborales: Decodable, Equatable {
    var puesto: String?
    var area: String?
    var tipoContrato: String?
    var estadoRRHH: String?
    var fechaIngreso: String?
    var contratoVenceAt: String?
    var manager: EmpleadoRef?
}

struct DocumentoLaboral: Decodable, Equatable, Identifiable {
    var id: Int
    var tipo: String?
    var archivoUrl: String?
    var expiresAt: String?
}

/// Un cambio de sueldo, puesto o jefe que espera a dirección.
struct CambioLaboral: Decodable, Equatable, Identifiable {
    var id: Int
    var tipo: String?
    var estado: String?
    var payload: JSONValue?
}

struct EventoLaboral: Decodable, Equatable, Identifiable {
    var id: Int
    var tipo: String?
    var detalle: JSONValue?
    var createdAt: String?
    var actor: EmpleadoRef?
}

struct PermisosDeFicha: Decodable, Equatable {
    var sensibles: Bool?
    var puedeEditar: Bool?
}

/// `sensibles` llega vacío a quien no es de RH ni de dirección.
struct FichaLaboral: Decodable, Equatable {
    var laborales: DatosLaborales?
    var sensibles: [String: JSONValue]?
    var documentos: [DocumentoLaboral]?
    var timeline: [EventoLaboral]?
    var solicitudesPendientes: [CambioLaboral]?
    var permisosVista: PermisosDeFicha?
}

struct ContratoBody: Encodable {
    var tipoContrato: String
    var estadoRRHH: String
    var fechaIngreso: String?
}

struct CambioLaboralBody: Encodable {
    var userId: Int
    var tipo: String
    var valor: String
    var comentario: String?
}

struct DocumentoLaboralBody: Encodable {
    var userId: Int
    var tipo: String
    var archivoUrl: String
    var expiresAt: String?
}
