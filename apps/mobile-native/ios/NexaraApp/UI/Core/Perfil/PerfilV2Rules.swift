import Foundation

// MARK: - Perfil v2 (dirección v2, punto 6): reglas puras
//
// Todo lo que el Perfil decide sin pintar nada: la semana L–V en barras, la frase de impacto de dirección, el
// tamaño de letra propio y los textos de los estados. Sin SwiftUI, para probarlo sin pantalla
// (`PerfilV2Tests`). Espejo de `PerfilV2Rules` de Android (`PerfilV2.kt`), con tres diferencias hechas a propósito:
//  - La frase de impacto no dice «firma» ni «autorizados» (glosario de la crítica 04-12): habla de lo que
//    DESTRABÓ y dinero con coma, «$412,000», nunca «$412 mil».
//  - El tamaño de letra no multiplica un factor: SUMA pasos de Dynamic Type al tamaño del teléfono, que es la
//    forma nativa de iOS (`TamanoDeLetra`).
//  - Las horas del tooltip de VoiceOver usan los días completos («Lunes 8 h»), no la inicial.

enum PerfilV2Rules {

    // MARK: La semana L–V

    /// Un día de `attendance/range` (lo propio): la fecha `AAAA-MM-DD` y los minutos que checó.
    struct DiaAsistencia: Equatable {
        let fecha: String
        let minutos: Int
    }

    /// Una barra de la semana.
    struct DiaSemana: Equatable {
        /// `AAAA-MM-DD` (zona de México).
        let clave: String
        let letra: String
        let nombre: String
        let minutos: Int
        let esHoy: Bool
        let futuro: Bool
    }

    static let letras = ["L", "M", "M", "J", "V"]
    static let nombresDeDias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"]

    /// Lunes (a las 00:00, zona de México) de la semana de `hoy`. Sábado y domingo cuentan para la semana que
    /// termina, no para la que viene.
    static func lunesDe(_ hoy: Date, calendario: Calendar = NxFormat.calendar) -> Date {
        let inicio = calendario.startOfDay(for: hoy)
        // 1 = domingo … 7 = sábado → lunes 0, martes 1 … domingo 6.
        let weekday = calendario.component(.weekday, from: inicio)
        let atras = (weekday + 5) % 7
        return calendario.date(byAdding: .day, value: -atras, to: inicio) ?? inicio
    }

    /// `AAAA-MM-DD` del día de `fecha` en el calendario dado.
    static func claveDeDia(_ fecha: Date, calendario: Calendar = NxFormat.calendar) -> String {
        let c = calendario.dateComponents([.year, .month, .day], from: fecha)
        return "\(c.year ?? 1970)-\(dosDigitos(c.month ?? 1))-\(dosDigitos(c.day ?? 1))"
    }

    private static func dosDigitos(_ n: Int) -> String {
        n < 10 ? "0\(n)" : "\(n)"
    }

    /// Las cinco barras: lo que checó cada día de la semana en curso, con hoy marcado y lo que viene vacío.
    static func semana(
        dias: [DiaAsistencia],
        hoy: Date,
        calendario: Calendar = NxFormat.calendar
    ) -> [DiaSemana] {
        let lunes = lunesDe(hoy, calendario: calendario)
        let claveHoy = claveDeDia(hoy, calendario: calendario)
        var porFecha: [String: Int] = [:]
        for dia in dias {
            porFecha[String(dia.fecha.prefix(10))] = dia.minutos
        }
        var resultado: [DiaSemana] = []
        for indice in 0..<letras.count {
            let fecha = calendario.date(byAdding: .day, value: indice, to: lunes) ?? lunes
            let clave = claveDeDia(fecha, calendario: calendario)
            resultado.append(
                DiaSemana(
                    clave: clave,
                    letra: letras[indice],
                    nombre: nombresDeDias[indice],
                    minutos: max(0, porFecha[clave] ?? 0),
                    esHoy: clave == claveHoy,
                    futuro: clave > claveHoy
                )
            )
        }
        return resultado
    }

    /// Los días de la respuesta de `attendance/range`. Lo propio llega plano (`days` en la raíz); la
    /// versión de jerarquía trae `users[].days`, y entonces vale la primera persona.
    static func diasDeRango(_ raw: [String: Any]) -> [DiaAsistencia] {
        var filas = raw["days"] as? [[String: Any]] ?? []
        if filas.isEmpty, let personas = raw["users"] as? [[String: Any]], let primera = personas.first {
            filas = primera["days"] as? [[String: Any]] ?? []
        }
        var dias: [DiaAsistencia] = []
        for fila in filas {
            let fecha = StockParse.str(fila["date"])
            guard fecha.count >= 10 else { continue }
            dias.append(DiaAsistencia(fecha: String(fecha.prefix(10)), minutos: StockParse.int(fila["totalMinutes"]) ?? 0))
        }
        return dias
    }

    static func totalMinutos(_ semana: [DiaSemana]) -> Int {
        semana.reduce(0) { $0 + $1.minutos }
    }

    /// «32 h esta semana» · «5 h 30 min esta semana» · «Aún sin horas esta semana».
    static func textoTotal(_ minutos: Int) -> String {
        if minutos <= 0 { return "Aún sin horas esta semana" }
        return "\(NxFormat.duracion(minutos: minutos)) esta semana"
    }

    /// «8 h», «7 h 45», «45 min», «—»: las horas de un día para ponerlas bajo su barra.
    static func horasCorto(_ minutos: Int) -> String {
        if minutos <= 0 { return "—" }
        if minutos < 60 { return "\(minutos) min" }
        if minutos % 60 == 0 { return "\(minutos / 60) h" }
        return "\(minutos / 60) h \(minutos % 60)"
    }

    /// Altura de una barra (0…1) respecto al día más largo; un día con horas nunca queda invisible.
    static func alturaBarra(_ minutos: Int, maximo: Int) -> Double {
        if minutos <= 0 || maximo <= 0 { return 0 }
        return min(max(Double(minutos) / Double(maximo), 0.08), 1)
    }

    /// Lo que lee VoiceOver de toda la gráfica: «Esta semana: 32 h. Lunes 8 h, Martes sin horas…». Los días
    /// que todavía no llegan no se nombran.
    static func descripcionSemana(_ semana: [DiaSemana]) -> String {
        let total = textoTotal(totalMinutos(semana))
        let dias = semana
            .filter { !$0.futuro }
            .map { dia -> String in
                dia.minutos > 0 ? "\(dia.nombre) \(NxFormat.duracion(minutos: dia.minutos))" : "\(dia.nombre) sin horas"
            }
        if dias.isEmpty { return "\(total)." }
        return "\(total). \(dias.joined(separator: ", "))."
    }

    // MARK: Quién ve qué

    /// La semana en barras es de quien checa: ni dirección (sin expediente de RH ni checador) ni las cuentas de
    /// portal.
    static func muestraSemana(cuentaDireccion: Bool, esCliente: Bool, esSucursal: Bool) -> Bool {
        !cuentaDireccion && !esCliente && !esSucursal
    }

    /// El impacto de la semana es de dirección. Aun así solo se pinta cuando la API trae el dato.
    static func muestraImpacto(esDireccion: Bool, esCliente: Bool, esSucursal: Bool) -> Bool {
        esDireccion && !esCliente && !esSucursal
    }

    // MARK: Cabecera

    /// El equipo es el departamento; si dice lo mismo que el puesto, no se repite.
    static func equipo(departamento: String?, puesto: String) -> String? {
        let texto = (departamento ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty, texto.caseInsensitiveCompare(puesto) != .orderedSame else { return nil }
        return texto
    }

    /// Lo que lee VoiceOver de la cabecera: nombre, puesto y equipo, una sola vez.
    static func descripcionHero(nombre: String, puesto: String, equipo: String?) -> String {
        let quien = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let partes = [quien.isEmpty ? "Usuario" : quien, puesto, equipo ?? ""].filter { !$0.isEmpty }
        return partes.joined(separator: ", ")
    }

    // MARK: Impacto de dirección

    /// Lo que dirección destrabó esta semana. La API todavía no lo cuenta (anotado como «API»): sin dato no se
    /// inventa una frase, y por eso lo trae `PerfilV2Repository` como opcional.
    struct ImpactoSemana: Equatable {
        /// Personas a las que se les destrabó algo (esperaban una aprobación).
        var destrabo: Int
        /// El que más esperó, en horas enteras; `nil` si no se sabe.
        var maxEsperaHoras: Int? = nil
        var aprobaciones: Int
        /// Suma de lo aprobado, en pesos; `nil` si no aplica.
        var importe: Double? = nil
        /// Minutos que tardó en responder, en promedio.
        var minutosPromedio: Int? = nil
        /// La meta de respuesta en minutos, si la empresa tiene una.
        var metaMinutos: Int? = nil
    }

    /// La frase protagonista: «Esta semana destrabaste a 11 personas. Nadie esperó más de 2 h.»
    static func fraseImpacto(_ impacto: ImpactoSemana) -> String {
        guard impacto.destrabo > 0 else { return "Esta semana nadie esperó tu aprobación." }
        let personas = impacto.destrabo == 1 ? "1 persona" : "\(impacto.destrabo) personas"
        var frase = "Esta semana destrabaste a \(personas)."
        if let horas = impacto.maxEsperaHoras, horas > 0 {
            frase += " Nadie esperó más de \(NxFormat.duracion(minutos: horas * 60))."
        }
        return frase
    }

    /// «24 aprobaciones · $412,000». `nil` si no hubo aprobaciones.
    static func lineaAprobaciones(_ impacto: ImpactoSemana) -> String? {
        guard impacto.aprobaciones > 0 else { return nil }
        let cuenta = impacto.aprobaciones == 1 ? "1 aprobación" : "\(impacto.aprobaciones) aprobaciones"
        guard let importe = impacto.importe, importe > 0 else { return cuenta }
        return "\(cuenta) · \(NxFormat.mxnWhole(importe))"
    }

    /// «18 min promedio, meta 1 h». `nil` si no se sabe el promedio.
    static func lineaRespuesta(_ impacto: ImpactoSemana) -> String? {
        guard let minutos = impacto.minutosPromedio, minutos >= 0 else { return nil }
        var linea = "\(NxFormat.duracion(minutos: minutos)) promedio"
        if let meta = impacto.metaMinutos, meta > 0 {
            linea += ", meta \(NxFormat.duracion(minutos: meta))"
        }
        return linea
    }

    // MARK: Tamaño de letra

    /// Los pasos del deslizador. «Normal» es lo que el teléfono ya trae.
    static let etiquetasEscala = ["Pequeña", "Normal", "Grande", "Muy grande", "Enorme"]
    /// Cuántos escalones de Dynamic Type suma (o resta) cada paso al tamaño del teléfono.
    static let desplazamientos = [-1, 0, 1, 2, 3]
    static let pasoNormal = 1
    /// Índices de `DynamicTypeSize.allCases`: de `xSmall` (0) a `accessibility2` (8). Más allá ninguna
    /// pantalla se sostiene (en Android el tope es 2×).
    static let indiceMinimoDeLetra = 0
    static let indiceMaximoDeLetra = 8

    /// El paso guardado, dentro del rango; lo raro vuelve a «Normal».
    static func pasoValido(_ valor: Int) -> Int {
        (0..<etiquetasEscala.count).contains(valor) ? valor : pasoNormal
    }

    static func etiquetaDeEscala(_ paso: Int) -> String {
        etiquetasEscala[pasoValido(paso)]
    }

    /// El escalón final de Dynamic Type: el del teléfono más el desplazamiento del paso, con tope. Si el
    /// teléfono ya está por encima del tope no se baja a la fuerza: se respeta y solo se deja de subir.
    static func indiceFinal(sistema: Int, paso: Int) -> Int {
        let desplazamiento = desplazamientos[pasoValido(paso)]
        let destino = sistema + desplazamiento
        if desplazamiento <= 0 { return max(indiceMinimoDeLetra, destino) }
        return min(destino, max(indiceMaximoDeLetra, sistema))
    }

    // MARK: Textos de los ajustes

    /// El renglón «Cambios por enviar»: lo que hay en la cola, dicho con palabras.
    static func textoCola(pendientes: Int) -> String {
        if pendientes <= 0 { return "Lo que hiciste sin señal y aún no se manda" }
        return pendientes == 1 ? "1 cambio por enviar" : "\(pendientes) cambios por enviar"
    }
}

// MARK: - Sin conexión

/// Distingue «no llegué al servidor» de cualquier otro error, para pintarlo con su propio icono y título.
enum NxEstadoDeRed {
    static func esSinConexion(_ mensaje: String?) -> Bool {
        guard let texto = mensaje?.lowercased(), !texto.isEmpty else { return false }
        return texto.contains("sin conexión")
            || texto.contains("sin conexion")
            || texto.contains("not connected to the internet")
            || texto.contains("offline")
    }
}
