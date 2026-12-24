import Foundation

/// Seguir lo que anda fuera: quién trae cada pieza y hasta cuándo, mover la fecha y avisarle a quien va tarde.
/// Los textos son los de la web (`lib/herramientas-api.ts`, `lib/almacen-resumen-api.ts`); gemelo:
/// `SeguimientoHerramientas.kt`.
enum SeguimientoHerramientas {
    typealias Dia = HerramientasReglas.Dia

    private static let dias = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// «hoy», «ayer», «mañana», «lun 14» en la semana, o «14 ene».
    static func diaCercano(_ dia: Dia, hoy: Dia) -> String {
        let faltan = dia.numero - hoy.numero
        switch faltan {
        case 0: return "hoy"
        case -1: return "ayer"
        case 1: return "mañana"
        case -6...6:
            // El 1 de enero de 1970 fue jueves (índice 3).
            let indice = ((dia.numero + 3) % 7 + 7) % 7
            return "\(dias[indice]) \(dia.dia)"
        default:
            return "\(dia.dia) \((1...12).contains(dia.mes) ? meses[dia.mes - 1] : "")"
        }
    }

    /// El mismo día dentro de una frase: «hoy», «mañana» o «el mar 22».
    static func elDia(_ dia: Dia, hoy: Dia) -> String {
        let texto = diaCercano(dia, hoy: hoy)
        return texto.contains(" ") ? "el \(texto)" : texto
    }

    static func diasTarde(_ dias: Int) -> String { dias == 1 ? "1 día tarde" : "\(dias) días tarde" }

    /// «Proyecto: Migración CCTV», «Operativo». `nil` = préstamo suelto.
    static func paraQue(_ para: ParaQueHerramienta?) -> String? {
        let tipo: String
        switch clave(para?.tipo) {
        case "PROYECTO": tipo = "Proyecto"
        case "SERVICIO": tipo = "Servicio"
        case "OPERATIVO": tipo = "Operativo"
        case "ACTIVIDAD": tipo = "Actividad"
        default: return nil
        }
        guard let nombre = para?.nombre?.nilSiVacio else { return tipo }
        return "\(tipo): \(nombre)"
    }

    /// Quién la trae y cuándo vuelve, en una línea. `nil` si nadie la tiene (o el servidor no lo dice).
    static func quienLaTrae(_ poseedor: PoseedorDeHerramienta?, hoy: Dia) -> String? {
        guard let poseedor, let nombre = poseedor.persona?.nombre?.nilSiVacio else { return nil }
        switch clave(poseedor.tipo) {
        case "KIT": return "En el kit de \(nombre)"
        case "APARTADA": return "Reservada para \(nombre)"
        case "PRESTAMO":
            if let tarde = poseedor.tarde, tarde > 0 { return "La trae \(nombre) · \(diasTarde(tarde))" }
            if let vuelve = HerramientasReglas.fecha(poseedor.vuelve) {
                return "La trae \(nombre) · vuelve \(elDia(vuelve, hoy: hoy))"
            }
            return "La trae \(nombre)"
        default: return nil
        }
    }

    /// Nadie se aprueba ni se mueve lo suyo: a quien administra se lo hace dirección.
    static func esMio(_ prestamo: PrestamoHerramienta, miId: Int?) -> Bool {
        miId != nil && prestamo.usuarioId == miId
    }

    /// El servidor solo mueve la fecha de lo que sigue vivo.
    static func puedeMoverFecha(_ prestamo: PrestamoHerramienta, miId: Int?) -> Bool {
        HerramientasReglas.estaAbierto(prestamo) && !esMio(prestamo, miId: miId)
    }

    /// «Avisarle» es para lo que ya anda fuera y no volvió a tiempo.
    static func puedeAvisar(_ prestamo: PrestamoHerramienta, miId: Int?, hoy: Dia) -> Bool {
        clave(prestamo.status) == "IN_USE" && HerramientasReglas.estaVencido(prestamo, hoy: hoy) && !esMio(prestamo, miId: miId)
    }

    /// El servidor acepta un recordatorio por hora.
    static func yaSeLeAviso(_ avisadoEl: String?, ahora: Date) -> Bool {
        guard let momento = HerramientasReglas.instante(avisadoEl) else { return false }
        return ahora.timeIntervalSince(momento) < 3_600
    }

    /// La devolución no puede quedar antes de hoy ni antes del día en que empieza el préstamo.
    static func primerDia(_ prestamo: PrestamoHerramienta, hoy: Dia) -> Dia {
        guard let desde = HerramientasReglas.fecha(prestamo.startDate), desde > hoy else { return hoy }
        return desde
    }

    /// Los plazos de un toque: dos días más es lo de todos los días. Se cuentan desde la fecha vigente, o desde hoy si ya pasó.
    static func atajos(_ prestamo: PrestamoHerramienta, hoy: Dia) -> [HerramientasReglas.OpcionPlazo] {
        let primero = primerDia(prestamo, hoy: hoy)
        var base = primero
        if let vigente = HerramientasReglas.fecha(prestamo.expectedReturnDate), vigente > primero { base = vigente }
        return [2, 7, 15].map { HerramientasReglas.OpcionPlazo(etiqueta: "\($0) días más", fecha: base.sumando(dias: $0)) }
    }

    /// Qué le falta a la fecha nueva; `nil` si ya se puede guardar.
    static func fallaDeFecha(_ dia: Dia?, prestamo: PrestamoHerramienta, hoy: Dia) -> String? {
        guard let dia else { return "Elige qué día la devuelve." }
        if dia < hoy { return "Elige hoy o un día que venga." }
        if dia < primerDia(prestamo, hoy: hoy) { return "No puede ser antes del día en que empieza el préstamo." }
        if dia == HerramientasReglas.fecha(prestamo.expectedReturnDate) { return "Es la fecha que ya tiene." }
        return nil
    }

    static func avisoDeFecha(_ prestamo: PrestamoHerramienta, dia: Dia, hoy: Dia) -> String {
        "\(HerramientasReglas.tituloPrestamo(prestamo)): ahora se devuelve \(elDia(dia, hoy: hoy)). Se le avisó a \(primerNombre(prestamo))."
    }

    static func primerNombre(_ prestamo: PrestamoHerramienta) -> String {
        prestamo.usuario?.nombre?.split(whereSeparator: \.isWhitespace).first.map(String.init) ?? "la persona"
    }

    private static func clave(_ valor: String?) -> String {
        (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }
}
