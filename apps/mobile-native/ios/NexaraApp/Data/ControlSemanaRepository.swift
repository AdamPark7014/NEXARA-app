import Foundation

struct SemanaControl: Decodable {
    struct Persona: Decodable { var nombre: String? }

    var inicio: String?
    /// `BORRADOR` · `REVISADO` · `CERRADA`.
    var estado: String?
    var cerradaPor: Persona?
    var reabiertaPor: Persona?
    var reabiertaMotivo: String?
}

struct PermisosControl: Decodable {
    var verMontos: Bool?
    var editar: Bool?
    var cerrar: Bool?
    var reabrir: Bool?
}

struct DiaControl: Decodable {
    struct Ajuste: Decodable { var por: String? }
    struct Festivo: Decodable { var nombre: String? }

    var fecha: String?
    var entrada: String?
    var salida: String?
    var horas: Double?
    var lugar: String?
    /// `auto` · `manual`.
    var lugarOrigen: String?
    var falta: Bool?
    var ajuste: Ajuste?
    var festivo: Festivo?
    /// La falta está en Incidencias y RH todavía no dice qué procede.
    var porDecidir: Bool?
}

/// Una sugerencia sin aceptar trae id de texto (`sugerido-AAAA-MM-DD`): no resta ni existe todavía en el servidor.
struct DescuentoControl: Decodable {
    var id: String?
    var concepto: String?
    var monto: Double?
    var sugerido: Bool?
    var aceptado: Bool?

    init(id: String? = nil, concepto: String? = nil, monto: Double? = nil, sugerido: Bool? = nil, aceptado: Bool? = nil) {
        self.id = id
        self.concepto = concepto
        self.monto = monto
        self.sugerido = sugerido
        self.aceptado = aceptado
    }

    private enum Llave: String, CodingKey { case id, concepto, monto, sugerido, aceptado }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Llave.self)
        if let numero = try? c.decode(Int.self, forKey: .id) {
            id = String(numero)
        } else {
            id = try? c.decode(String.self, forKey: .id)
        }
        concepto = try c.decodeIfPresent(String.self, forKey: .concepto)
        monto = try c.decodeIfPresent(Double.self, forKey: .monto)
        sugerido = try c.decodeIfPresent(Bool.self, forKey: .sugerido)
        aceptado = try c.decodeIfPresent(Bool.self, forKey: .aceptado)
    }
}

struct FilaControl: Decodable {
    struct Pago: Decodable { var id: Int? }

    var userId: Int?
    var nombre: String?
    var dias: [DiaControl]?
    var horasTotales: Double?
    var faltas: Int?
    var extrasMinutosPendientes: Int?
    var descuentos: [DescuentoControl]?
    var total: Double?
    var notaFila: String?
    var avisos: [String]?
    var pago: Pago?
    /// No checa entrada: su semana se da por trabajada y «Sin faltas» diría algo que nadie midió.
    var noRegistraEntrada: Bool?
}

struct ControlSemana: Decodable {
    var semana: SemanaControl?
    var filas: [FilaControl]?
    var permisos: PermisosControl?
}

struct CierreSemana: Decodable {
    var creados: Int?
    var actualizados: Int?
    var omitidos: Int?
    var errores: Int?
}

/// Días, descuentos, ajustes y cierre de la semana de nómina. Mueve dinero: solo con señal, también para leer. Lo que contesta cada
/// escritura no se usa: la pantalla vuelve a leer, porque la lectura sí esconde montos según el rol.
enum ControlSemanaRepository {
    private static let base = "employee-payments/control-semanal"

    static func semana(_ lunes: String) async throws -> ControlSemana {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get(base, query: ["semana": lunes])
        return try JSONDecoder().decode(ControlSemana.self, from: data)
    }

    /// `lugar` nil = automático: el servidor espera el nulo escrito, no la llave ausente.
    static func cambiarDia(_ lunes: String, userId: Int, fecha: String, lugar: String?) async throws {
        struct Cuerpo: Encodable {
            let semana: String
            let userId: Int
            let fecha: String
            let lugar: String?

            enum Llave: String, CodingKey { case semana, userId, fecha, lugar }

            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: Llave.self)
                try c.encode(semana, forKey: .semana)
                try c.encode(userId, forKey: .userId)
                try c.encode(fecha, forKey: .fecha)
                try c.encode(lugar, forKey: .lugar)
            }
        }
        let cuerpo = Cuerpo(semana: lunes, userId: userId, fecha: fecha, lugar: lugar)
        _ = try await ApiClient.shared.patchJSON(base + "/dia", body: cuerpo, soloEnLinea: true)
    }

    static func guardarNota(_ lunes: String, userId: Int, nota: String) async throws {
        struct Cuerpo: Encodable { let semana: String; let userId: Int; let notaFila: String }
        _ = try await ApiClient.shared.patchJSON(base + "/fila", body: Cuerpo(semana: lunes, userId: userId, notaFila: nota), soloEnLinea: true)
    }

    static func agregarDescuento(_ lunes: String, userId: Int, concepto: String, centavos: Int) async throws {
        struct Cuerpo: Encodable { let semana: String; let userId: Int; let concepto: String; let monto: Double }
        let cuerpo = Cuerpo(semana: lunes, userId: userId, concepto: concepto, monto: Double(centavos) / 100)
        _ = try await ApiClient.shared.postJSON(base + "/descuentos", body: cuerpo, soloEnLinea: true)
    }

    static func quitarDescuento(_ id: String) async throws {
        try await CoreRepository.requireOnline()
        try await ApiClient.shared.delete(base + "/descuentos/\(id)")
    }

    static func aceptarSugeridos(_ lunes: String, userId: Int) async throws {
        struct Cuerpo: Encodable { let semana: String; let userId: Int }
        _ = try await ApiClient.shared.postJSON(base + "/descuentos/sugeridos/aceptar", body: Cuerpo(semana: lunes, userId: userId), soloEnLinea: true)
    }

    /// `centavos` negativo = le resta.
    static func ajustarPago(_ lunes: String, userId: Int, centavos: Int, motivo: String) async throws {
        struct Cuerpo: Encodable { let semana: String; let userId: Int; let monto: Double; let motivo: String }
        let cuerpo = Cuerpo(semana: lunes, userId: userId, monto: Double(centavos) / 100, motivo: motivo)
        _ = try await ApiClient.shared.patchJSON(base + "/pago", body: cuerpo, soloEnLinea: true)
    }

    static func cerrar(_ lunes: String) async throws -> CierreSemana {
        struct Cuerpo: Encodable { let semana: String }
        let data = try await ApiClient.shared.postJSON(base + "/cerrar", body: Cuerpo(semana: lunes), soloEnLinea: true)
        return try JSONDecoder().decode(CierreSemana.self, from: data)
    }

    /// Devuelve los avisos del servidor (pagos que ya se hicieron).
    static func reabrir(_ lunes: String, motivo: String) async throws -> [String] {
        struct Cuerpo: Encodable { let semana: String; let motivo: String }
        struct Respuesta: Decodable { var avisos: [String]? }
        let data = try await ApiClient.shared.postJSON(base + "/reabrir", body: Cuerpo(semana: lunes, motivo: motivo), soloEnLinea: true)
        return (try? JSONDecoder().decode(Respuesta.self, from: data))?.avisos ?? []
    }
}
