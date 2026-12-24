import Foundation

// Incidencias y sanciones (`/erp/hr/incidencias` y `/erp/mis-incidencias` de la web) — espejo de `IncidenciasRhApi.kt`. Qué
// procede y qué puede hacer cada quien lo contesta el servidor. Siempre en línea.

struct TableroIncidencias: Decodable {
    struct Acceso: Decodable {
        var autoriza: Bool?
        var yo: Int?
    }

    var acceso: Acceso?
    var incidencias: [IncidenciaFila]?
}

struct MisIncidencias: Decodable {
    var tieneGente: Bool?
    var mias: [IncidenciaFila]?
    var equipo: [IncidenciaFila]?
}

struct PersonaIncidencia: Decodable, Equatable {
    var id: Int?
    var nombre: String?
    var avatarUrl: String?
    var jefe: String?
}

struct SituacionIncidencia: Decodable, Equatable {
    var clave: String?
    var texto: String?
    var tono: String?
}

struct IncidenciaFila: Decodable, Equatable, Identifiable {
    var id: Int
    var titulo: String?
    /// `AAAA-MM-DD`.
    var fecha: String?
    var persona: PersonaIncidencia?
    var situacion: SituacionIncidencia?
    var versionPedida: Bool?
    var conVersion: Bool?
}

struct OpcionIncidencia: Decodable, Equatable {
    var clave: String?
    var titulo: String?
    var texto: String?
    /// Por qué aquí no procede; nil = sí procede.
    var noProcede: String?
    var causa: String?
}

struct IncidenciaDetalle: Decodable, Equatable {
    struct Hecho: Decodable, Equatable {
        var at: String?
        var dia: String?
        var titulo: String?
        var texto: String?
    }

    struct Version: Decodable, Equatable {
        var pedidaAt: String?
        var texto: String?
    }

    struct Direccion: Decodable, Equatable { var por: String? }

    struct Decision: Decodable, Equatable {
        var clave: String?
        var nota: String?
        var por: String?
        var at: String?
        var causa: String?
        var montoPropuesto: Double?
        var direccion: Direccion?
    }

    struct Medida: Decodable, Equatable { var estado: String? }

    struct Puede: Decodable, Equatable {
        var decidir: Bool?
        var pedirVersion: Bool?
        var autorizar: Bool?
        var reabrir: Bool?
        var cargoPorPerdida: Bool?
        var escribirVersion: Bool?
    }

    var id: Int
    var titulo: String?
    var fecha: String?
    /// «la levantó Almacén».
    var levanto: String?
    var monto: Double?
    var persona: PersonaIncidencia?
    var situacion: SituacionIncidencia?
    var hechos: [Hecho]?
    var en90Dias: Int?
    var delMismoTipo: Int?
    var versionPedida: Bool?
    var version: Version?
    var decision: Decision?
    /// Lo que escribió Dirección cuando no autorizó y la regresó.
    var notaAnterior: String?
    var justificanteUrl: String?
    var medida: Medida?
    var laVen: [String]?
    var puede: Puede?
    /// Quien la abre es Dirección: el descuento que decide ya queda autorizado.
    var autoriza: Bool?
    var opciones: [OpcionIncidencia]?
}

struct DecidirIncidenciaBody: Encodable, Equatable {
    var medida: String
    var nota: String?
    var monto: Double?
    var causa: String?
}
