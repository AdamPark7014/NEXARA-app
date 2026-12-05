import Foundation

// MARK: - «Tus aprobaciones» (dirección v2, punto 6): reglas puras
//
// Lo que `GET workflow/mi-firma` (API v2 §2) dice de lo que decidí, convertido en texto: la frase de esta semana, el
// tiempo de respuesta, las barras por semana, el resumen de las últimas dos semanas y el pie obligatorio. Sin
// pantalla, para probarlo sin ella (`TuFirmaTests`).
//
// Glosario (SISTEMA-APPS): se dice «aprobación», nunca «firma», y el dinero va como `$1,234.50` con dos decimales
// SIEMPRE (nunca «$412 mil» ni pesos sin centavos); la moneda se dice una sola vez («montos en MXN»).
//
// La API declara su alcance: solo cuenta las decisiones del flujo de aprobaciones (`fuentes: ["workflow"]`); lo
// aprobado por las rutas directas (gastos, viáticos, vehículos, cotizaciones, RH) todavía no entra, y el pie lo dice.

/// Cómo va la carga de «Tus aprobaciones». `.oculto` = la API dijo que no aplica (403/404): no se pinta.
enum TuFirmaEstado: Equatable {
    case cargando
    case oculto
    case listo(MiFirma)
    case error(String)
}

enum TuFirmaRules {
    static let titulo = "Tus aprobaciones"
    /// El pie obligatorio: de dónde salen las cifras.
    static let pieBase = "Decisiones del flujo de aprobaciones"
    /// Cuántas semanas llevan barra.
    static let semanasEnGrafica = 8

    // MARK: Quién lo ve

    /// El bloque es de personal que puede aprobar; las cuentas de portal no. (La API contesta ceros a quien no aprueba
    /// y entonces tampoco se pinta: ver `hayActividad`.)
    static func muestraBloque(esCliente: Bool, esSucursal: Bool) -> Bool {
        !esCliente && !esSucursal
    }

    /// ¿Se dibuja? Mientras carga y si falla, solo dirección (el resto no lo espera y no debe ver un esqueleto o un
    /// «Reintentar» de algo que no usa). Ya cargado, solo si hubo alguna decisión en el rango.
    static func seDibuja(_ estado: TuFirmaEstado, esDireccion: Bool) -> Bool {
        switch estado {
        case .cargando, .error: return esDireccion
        case .oculto: return false
        case .listo(let firma): return hayActividad(firma)
        }
    }

    /// 403 (rol sin acceso) o 404 (servidor viejo): no hay nada que contar y no se pinta.
    static func esSinDato(_ error: Error) -> Bool {
        CuandoNoEsteRules.esSinPermiso(error)
    }

    /// Lo que se muestra cuando la carga falla.
    static func estado(trasError error: Error) -> TuFirmaEstado {
        if esSinDato(error) { return .oculto }
        return .error(error.toUserMessage(fallback: "No se pudieron cargar tus aprobaciones"))
    }

    static func decisiones(_ semana: MiFirmaSemana) -> Int {
        semana.aprobadas + semana.rechazadas
    }

    /// Quien no aprueba recibe todo en ceros: sin una sola decisión en el rango el bloque no se pinta.
    static func hayActividad(_ firma: MiFirma) -> Bool {
        if firma.semanas.contains(where: { decisiones($0) > 0 }) { return true }
        if let totales = firma.totales { return decisiones(totales) > 0 }
        return false
    }

    // MARK: Semanas

    /// La más reciente del rango: la semana en curso (la API siempre termina en la semana de «hoy»).
    static func estaSemana(_ firma: MiFirma) -> MiFirmaSemana? {
        firma.semanas.last
    }

    static func semanaAnterior(_ firma: MiFirma) -> MiFirmaSemana? {
        firma.semanas.count >= 2 ? firma.semanas[firma.semanas.count - 2] : nil
    }

    // MARK: Frase y tiempo de respuesta

    /// La frase protagonista: «Esta semana aprobaste 12 y rechazaste 2. Destrabaste a 7 personas.»
    static func fraseSemana(_ semana: MiFirmaSemana?) -> String {
        guard let semana, decisiones(semana) > 0 else { return "Esta semana aún no has decidido ninguna aprobación." }
        let aprobadas = NxFormat.integer(semana.aprobadas)
        let rechazadas = NxFormat.integer(semana.rechazadas)
        var frase: String
        if semana.aprobadas > 0 && semana.rechazadas > 0 {
            frase = "Esta semana aprobaste \(aprobadas) y rechazaste \(rechazadas)."
        } else if semana.aprobadas > 0 {
            frase = "Esta semana aprobaste \(aprobadas)."
        } else {
            frase = "Esta semana rechazaste \(rechazadas)."
        }
        if semana.personasDestrabadas > 0 {
            let personas = semana.personasDestrabadas == 1
                ? "1 persona"
                : "\(NxFormat.integer(semana.personasDestrabadas)) personas"
            frase += " Destrabaste a \(personas)."
        }
        return frase
    }

    /// «Tu respuesta tarda 5 h en promedio» (5.2 h → «5 h 12 min»). `nil` si no hubo decisiones.
    static func lineaRespuesta(horas: Double?) -> String? {
        guard let horas, horas.isFinite, horas >= 0 else { return nil }
        let minutos = Int((horas * 60).rounded())
        if minutos < 1 { return "Tu respuesta tarda menos de 1 min en promedio" }
        return "Tu respuesta tarda \(NxFormat.duracion(minutos: minutos)) en promedio"
    }

    // MARK: Resumen de esta semana y la anterior

    /// Las cifras de esta semana y la anterior, sumadas.
    struct Resumen: Equatable {
        var semanasContadas: Int
        var aprobadas: Int
        var montoAprobado: Double
        var sinMonto: Int
        var otraMoneda: Int
        var enNombreDe: Int
    }

    static func resumenDeDosSemanas(_ firma: MiFirma) -> Resumen {
        let ultimas = Array(firma.semanas.suffix(2))
        var resumen = Resumen(semanasContadas: ultimas.count, aprobadas: 0, montoAprobado: 0, sinMonto: 0, otraMoneda: 0, enNombreDe: 0)
        for semana in ultimas {
            resumen.aprobadas += semana.aprobadas
            resumen.montoAprobado += semana.montoAprobado
            resumen.sinMonto += semana.sinMonto
            resumen.otraMoneda += semana.otraMoneda
            resumen.enNombreDe += semana.enNombreDe
        }
        return resumen
    }

    /// «24 aprobaciones · $184,500.50». Sin importe, solo la cuenta; sin aprobaciones, `nil`.
    static func lineaAprobaciones(_ resumen: Resumen) -> String? {
        guard resumen.aprobadas > 0 else { return nil }
        let cuenta = resumen.aprobadas == 1 ? "1 aprobación" : "\(NxFormat.integer(resumen.aprobadas)) aprobaciones"
        guard resumen.montoAprobado > 0 else { return cuenta }
        return "\(cuenta) · \(NxFormat.mxn(resumen.montoAprobado))"
    }

    /// Lo que dice qué periodo es y la moneda, UNA vez: «Esta semana y la anterior · montos en MXN».
    static func leyendaDeResumen(_ resumen: Resumen) -> String {
        let periodo = resumen.semanasContadas >= 2 ? "Esta semana y la anterior" : "Esta semana"
        return resumen.montoAprobado > 0 ? "\(periodo) · montos en MXN" : periodo
    }

    /// «3 sin importe · 1 en otra moneda»: lo que no entra en el total de dinero. `nil` si no hay nada de eso.
    static func lineaDeSinImporte(_ resumen: Resumen) -> String? {
        var partes: [String] = []
        if resumen.sinMonto > 0 { partes.append("\(NxFormat.integer(resumen.sinMonto)) sin importe") }
        if resumen.otraMoneda > 0 { partes.append("\(NxFormat.integer(resumen.otraMoneda)) en otra moneda") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// «4 en nombre de otra persona»: las que decidí por quien delegó. `nil` si ninguna.
    static func lineaEnNombreDe(_ resumen: Resumen) -> String? {
        resumen.enNombreDe > 0 ? "\(NxFormat.integer(resumen.enNombreDe)) en nombre de otra persona" : nil
    }

    // MARK: Barras por semana

    /// Una barra: las aprobaciones de una semana.
    struct Barra: Equatable {
        /// El lunes, `AAAA-MM-DD`.
        let semana: String
        /// El día del mes del lunes («30»), lo que va bajo la barra.
        let etiqueta: String
        /// «Semana del 30 nov al 6 dic»: el nombre de la semana para listas y VoiceOver.
        let rotulo: String
        let valor: Int
        /// La semana en curso (la última).
        let esActual: Bool
        /// 0…1 respecto a la semana con más aprobaciones; una semana con aprobaciones nunca queda invisible.
        let altura: Double
        /// Lo que lee VoiceOver: «Semana del 30 nov al 6 dic: 12 aprobadas y 2 rechazadas».
        let descripcion: String
    }

    static func barras(_ semanas: [MiFirmaSemana]) -> [Barra] {
        let recientes = Array(semanas.suffix(semanasEnGrafica))
        let maximo = recientes.map { $0.aprobadas }.max() ?? 0
        var resultado: [Barra] = []
        for (indice, semana) in recientes.enumerated() {
            let etiqueta = DiaMx.analizar(semana.semana).map { String($0.dia) } ?? ""
            resultado.append(
                Barra(
                    semana: semana.semana,
                    etiqueta: etiqueta,
                    rotulo: rotuloDeSemana(semana),
                    valor: semana.aprobadas,
                    esActual: indice == recientes.count - 1,
                    altura: PerfilV2Rules.alturaBarra(semana.aprobadas, maximo: maximo),
                    descripcion: descripcionDeSemana(semana)
                )
            )
        }
        return resultado
    }

    /// «Semana del 30 nov al 6 dic».
    static func rotuloDeSemana(_ semana: MiFirmaSemana) -> String {
        "Semana \(DiaMx.rango(semana.semana, semana.hasta))"
    }

    /// «Semana del 30 nov al 6 dic: 12 aprobadas y 2 rechazadas» · «… sin decisiones».
    static func descripcionDeSemana(_ semana: MiFirmaSemana) -> String {
        let rotulo = rotuloDeSemana(semana)
        if decisiones(semana) == 0 { return "\(rotulo): sin decisiones" }
        let aprobadas = semana.aprobadas == 1 ? "1 aprobada" : "\(NxFormat.integer(semana.aprobadas)) aprobadas"
        if semana.rechazadas == 0 { return "\(rotulo): \(aprobadas)" }
        let rechazadas = semana.rechazadas == 1 ? "1 rechazada" : "\(NxFormat.integer(semana.rechazadas)) rechazadas"
        return "\(rotulo): \(aprobadas) y \(rechazadas)"
    }

    /// «Aprobaciones por semana · del 12 oct al 6 dic»; `nil` sin barras.
    static func leyendaDeGrafica(_ barras: [Barra], firma: MiFirma) -> String? {
        let recientes = Array(firma.semanas.suffix(semanasEnGrafica))
        guard let primera = recientes.first, let ultima = recientes.last, !barras.isEmpty else { return nil }
        return "Aprobaciones por semana · \(DiaMx.rango(primera.semana, ultima.hasta))"
    }

    // MARK: Pie y VoiceOver

    /// El pie obligatorio. Si la API dejó fuera lo más antiguo (más de 5,000 decisiones), lo dice.
    static func pie(truncado: Bool) -> String {
        truncado ? "\(pieBase). Hay más de 5,000; se cuentan las más recientes." : pieBase
    }

    /// Todo el bloque en un solo texto para VoiceOver.
    static func descripcion(_ firma: MiFirma) -> String {
        let actual = estaSemana(firma)
        let resumen = resumenDeDosSemanas(firma)
        var partes: [String] = [titulo, fraseSemana(actual)]
        if let respuesta = lineaRespuesta(horas: actual?.esperaPromedioHoras) { partes.append(respuesta) }
        let porSemana = barras(firma.semanas).map { $0.descripcion }
        if !porSemana.isEmpty { partes.append("Aprobaciones por semana: " + porSemana.joined(separator: ", ")) }
        if let linea = lineaAprobaciones(resumen) { partes.append("\(linea), \(leyendaDeResumen(resumen))") }
        if let linea = lineaDeSinImporte(resumen) { partes.append(linea) }
        if let linea = lineaEnNombreDe(resumen) { partes.append(linea) }
        partes.append(pie(truncado: firma.truncado))
        // Cada frase ya puede traer su punto: se quitan para que VoiceOver no lea «personas.. Tu respuesta».
        let limpias = partes.map { $0.trimmingCharacters(in: CharacterSet(charactersIn: ". ")) }
        return limpias.joined(separator: ". ")
    }
}
