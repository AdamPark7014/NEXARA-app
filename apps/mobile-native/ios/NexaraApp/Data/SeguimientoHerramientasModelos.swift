import Foundation

/// Lo que el servidor cuenta de lo que anda fuera: quién trae cada pieza, para qué y a quién ya se le avisó
/// (`GET tool-requests/resumen` y el `poseedor` del inventario). Todo opcional: un dato raro no tumba la pantalla.

/// Para qué se pidió: `PROYECTO` | `SERVICIO` | `OPERATIVO` | `ACTIVIDAD`, con el nombre de lo suyo.
struct ParaQueHerramienta: Decodable, Hashable {
    var tipo: String?
    var nombre: String?
}

/// Quién trae una pieza. `tipo`: `PRESTAMO` | `KIT` | `APARTADA`. `vuelve` es un día de México, `AAAA-MM-DD`.
struct PoseedorDeHerramienta: Decodable, Hashable {
    struct Persona: Decodable, Hashable {
        var id: Int?
        var nombre: String?
    }

    var persona: Persona?
    var tipo: String?
    var prestamoId: Int?
    var vuelve: String?
    var tarde: Int?
    var para: ParaQueHerramienta?
}

struct ResumenDeHerramientas: Decodable {
    struct Solicitud: Decodable {
        var id: Int?
        var para: ParaQueHerramienta?
        /// Por qué no se podría entregar hoy («La trae Israel hasta el 18 dic»).
        var estorbo: String?
    }

    struct Tarde: Decodable {
        var id: Int?
        var para: ParaQueHerramienta?
        var avisadoEl: String?
    }

    struct Puede: Decodable { var administrar: Bool? }

    var porAprobar: [Solicitud]?
    var tarde: [Tarde]?
    var puede: Puede?
}
