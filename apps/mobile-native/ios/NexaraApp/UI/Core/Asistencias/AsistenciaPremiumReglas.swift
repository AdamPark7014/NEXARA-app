import Foundation

// MARK: - Asistencia «Obra» (20-12-2026): reglas puras
//
// Todo lo que las pantallas de Asistencia premium deciden sin pintar nada: cómo se dice la precisión del GPS, el anillo
// de horas trabajadas, la línea del día de 08 a 18 h, el resumen del equipo («9/10 con entrada», «7 con GPS · 1 sin señal»)
// y el historial de la semana. Sin SwiftUI ni MapKit, para probarlo sin pantalla (`AsistenciaPremiumTests`).
//
// La regla de negocio vive en el API: aquí solo se ordena y se dice lo que el API ya trae. Nada de recalcular retardos,
// permisos ni horarios (el «A tiempo / Retardo» de la maqueta necesita un dato por día que `attendance/range` no manda).

enum AsistenciaPremiumReglas {

    // MARK: Precisión de la ubicación

    enum Precision: Equatable {
        case buena
        case aproximada
        case baja
    }

    /// «±12 m». nil sin dato o con algo que no es una medida. Desde 1 000 m se dice en km («±1,2 km»).
    static func precisionTexto(_ metros: Double?) -> String? {
        guard let metros, metros.isFinite, metros >= 0 else { return nil }
        if metros >= 1000 {
            let km = (metros / 100).rounded() / 10
            return "±" + String(format: "%.1f", km).replacingOccurrences(of: ".", with: ",") + " km"
        }
        return "±\(Int(metros.rounded())) m"
    }

    /// Mismos cortes que la nota que sale al registrar (`AttendanceCheckInNota`): hasta 100 m buena, hasta 200 m
    /// aproximada y por encima el servidor la acepta pero la deja «para revisar».
    static func precision(_ metros: Double?) -> Precision? {
        guard let metros, metros.isFinite, metros >= 0 else { return nil }
        if metros > AttendanceCheckInNota.precisionARevisar { return .baja }
        if metros > AttendanceCheckInNota.precisionBaja { return .aproximada }
        return .buena
    }

    /// Lo que dice el chip del mapa antes de registrar.
    struct EstadoUbicacion: Equatable {
        let texto: String
        let tono: NxTone
    }

    static func estadoUbicacion(permiso: Bool, hayPunto: Bool, metros: Double?) -> EstadoUbicacion {
        if !permiso { return EstadoUbicacion(texto: "Ubicación apagada", tono: .warning) }
        if !hayPunto { return EstadoUbicacion(texto: "Buscando ubicación…", tono: .neutral) }
        let nivel = precision(metros)
        if nivel == .baja { return EstadoUbicacion(texto: "Precisión baja", tono: .warning) }
        if nivel == .aproximada { return EstadoUbicacion(texto: "Ubicación aproximada", tono: .warning) }
        return EstadoUbicacion(texto: "Ubicación lista", tono: .success)
    }

    /// Solo con precisión baja: lo que va a pasar con la checada. nil en los demás casos.
    static func avisoPrecision(_ metros: Double?) -> String? {
        guard precision(metros) == .baja, let texto = precisionTexto(metros) else { return nil }
        return "Con \(texto) tu checada quedará para revisar."
    }

    // MARK: Horas trabajadas

    /// El anillo se llena con una jornada de 8 h (la maqueta: 0:49 de 8:00).
    static let jornadaBaseMinutos = 8 * 60

    /// Segundos entre la entrada y la salida (o ahora, si sigue abierta). Sin entrada, cero.
    static func trabajadosSegundos(entrada: Date?, salida: Date?, ahora: Date) -> TimeInterval {
        guard let entrada else { return 0 }
        let fin = salida ?? ahora
        return max(0, fin.timeIntervalSince(entrada))
    }

    /// De 0 a 1; nunca pasa de 1 aunque la jornada se alargue.
    static func avanceHoras(_ segundos: TimeInterval, baseMinutos: Int = jornadaBaseMinutos) -> Double {
        guard segundos.isFinite, segundos > 0, baseMinutos > 0 else { return 0 }
        return min(1, segundos / Double(baseMinutos * 60))
    }

    /// «0:49», «8:05». Sin segundos.
    static func horasTexto(_ segundos: TimeInterval) -> String {
        let minutos = segundos.isFinite ? max(0, Int(segundos / 60)) : 0
        return String(format: "%d:%02d", minutos / 60, minutos % 60)
    }

    // MARK: Línea del día

    /// Un tramo de la línea, en horas del día (8,5 = 08:30).
    struct Bloque: Equatable {
        let desde: Double
        let hasta: Double
    }

    struct Comida: Equatable {
        let desde: Date
        /// nil = sigue en comida.
        let hasta: Date?
    }

    /// Una actividad con hora de inicio de hoy. `minutos` es el plan; sin plan queda una marca corta.
    struct ActividadPlan: Equatable {
        let inicio: Date
        let minutos: Double?
    }

    struct Linea: Equatable {
        let ejeDesde: Int
        let ejeHasta: Int
        let jornada: Bloque?
        let comida: Bloque?
        let actividades: [Bloque]
        /// La hora de ahora, si cae dentro del eje.
        let ahora: Double?
        /// Las horas que se rotulan («8 h», «12 h», «16 h», «18 h»).
        let marcas: [Int]
    }

    /// Lo mínimo que se ve de una actividad sin plan: un cuarto de hora.
    static let marcaMinimaActividadH = 0.25

    /// La línea de 08 a 18 h; si la jornada empezó antes de las 8 o sigue después de las 18, el eje se abre hasta ahí
    /// (turnos de noche) y nunca pasa de 00–24.
    static func lineaDelDia(
        entrada: Date?,
        salida: Date?,
        comida: Comida?,
        actividades: [ActividadPlan],
        ahora: Date,
        calendario: Calendar = AttendanceClock.calendar
    ) -> Linea {
        let inicioDia = calendario.startOfDay(for: ahora)
        let horaAhora = ahora.timeIntervalSince(inicioDia) / 3600
        let horaEntrada: Double? = entrada.map { $0.timeIntervalSince(inicioDia) / 3600 }
        var horaFin: Double?
        if let horaEntrada {
            if let salida {
                horaFin = salida.timeIntervalSince(inicioDia) / 3600
            } else {
                horaFin = max(horaAhora, horaEntrada)
            }
        }

        var ejeDesde = 8
        var ejeHasta = 18
        if let horaEntrada, let horaFin {
            ejeDesde = Int(max(0, min(8, horaEntrada.rounded(.down))))
            ejeHasta = Int(min(24, max(18, horaFin.rounded(.up))))
        }
        let desdeEje = Double(ejeDesde)
        let hastaEje = Double(ejeHasta)

        func recortar(_ a: Double, _ b: Double) -> Bloque? {
            let desde = max(a, desdeEje)
            let hasta = min(b, hastaEje)
            guard hasta > desde else { return nil }
            return Bloque(desde: desde, hasta: hasta)
        }

        var jornada: Bloque?
        if let horaEntrada, let horaFin { jornada = recortar(horaEntrada, horaFin) }

        var bloqueComida: Bloque?
        if let comida {
            let desde = comida.desde.timeIntervalSince(inicioDia) / 3600
            let hasta = comida.hasta.map { $0.timeIntervalSince(inicioDia) / 3600 } ?? horaAhora
            bloqueComida = recortar(desde, max(desde, hasta))
        }

        var bloquesActividad: [Bloque] = []
        for actividad in actividades.sorted(by: { $0.inicio < $1.inicio }) {
            let desde = actividad.inicio.timeIntervalSince(inicioDia) / 3600
            if desde < 0 || desde >= 24 { continue }
            let duracion = max(marcaMinimaActividadH, (actividad.minutos ?? 0) / 60)
            if let bloque = recortar(desde, desde + duracion) { bloquesActividad.append(bloque) }
        }

        var marcas: [Int] = []
        var marca = ejeDesde
        while marca < ejeHasta {
            marcas.append(marca)
            marca += 4
        }
        marcas.append(ejeHasta)

        let ahoraEnEje: Double? = (horaAhora >= desdeEje && horaAhora <= hastaEje) ? horaAhora : nil
        return Linea(
            ejeDesde: ejeDesde,
            ejeHasta: ejeHasta,
            jornada: jornada,
            comida: bloqueComida,
            actividades: bloquesActividad,
            ahora: ahoraEnEje,
            marcas: marcas
        )
    }

    /// Dónde cae una hora en la línea: de 0 a 1.
    static func fraccion(_ hora: Double, ejeDesde: Int, ejeHasta: Int) -> Double {
        let ancho = Double(ejeHasta - ejeDesde)
        guard ancho > 0 else { return 0 }
        return min(1, max(0, (hora - Double(ejeDesde)) / ancho))
    }

    // MARK: Hoy (actividades)

    struct ResumenActividades: Equatable {
        let titulo: String
        let pie: String?
    }

    /// «4 actividades» y «La primera, a las 09:00». Con cero: «Sin actividades» y sin pie.
    static func resumenActividades(total: Int, primeraHora: String?) -> ResumenActividades {
        if total <= 0 { return ResumenActividades(titulo: "Sin actividades", pie: nil) }
        let titulo = total == 1 ? "1 actividad" : "\(total) actividades"
        let pie = primeraHora.map { "La primera, a las \($0)" }
        return ResumenActividades(titulo: titulo, pie: pie)
    }

    /// La hora («09:00») de la que empieza más temprano entre las que son de `hoy` (`AAAA-MM-DD`, México).
    static func primeraHora(_ inicios: [Date], hoy: String) -> String? {
        let deHoy = inicios.filter { AttendanceClock.dayString($0) == hoy }
        guard let primera = deHoy.min() else { return nil }
        return AttendanceClock.shortTime(primera)
    }

    /// De 0 a 1 (el anillo fino de la jornada). nil sin actividades.
    static func avanceActividades(hechas: Int, total: Int) -> Double? {
        guard total > 0 else { return nil }
        return min(1, max(0, Double(hechas) / Double(total)))
    }

    /// «1 de 4 hechas».
    static func hechasTexto(hechas: Int, total: Int) -> String {
        "\(min(max(0, hechas), total)) de \(total) hechas"
    }

    /// Una actividad abierta de «Mis actividades», ya reducida a lo que la Asistencia necesita.
    struct ActividadDeHoy: Equatable {
        let titulo: String
        let inicio: Date?
        let minutos: Double?
    }

    /// Lo que la Asistencia dice de las actividades de hoy.
    struct ActividadesHoy: Equatable {
        /// Abiertas + hechas hoy.
        let total: Int
        let hechas: Int
        let primeraHora: String?
        let plan: [ActividadPlan]
        /// «Sigue: visita a las 11:15». nil si la que sigue no trae hora.
        let sigue: String?
    }

    /// `abiertas` son las que el API lista como pendientes; `hechas`, las que ya cerró hoy. Solo cuentan para la línea del
    /// día y para «la primera» las que traen hora de hoy.
    static func actividadesHoy(abiertas: [ActividadDeHoy], hechas: Int, hoy: String) -> ActividadesHoy {
        let deHoy = abiertas
            .filter { actividad in
                guard let inicio = actividad.inicio else { return false }
                return AttendanceClock.dayString(inicio) == hoy
            }
            .sorted { ($0.inicio ?? .distantFuture) < ($1.inicio ?? .distantFuture) }
        let plan = deHoy.compactMap { actividad -> ActividadPlan? in
            guard let inicio = actividad.inicio else { return nil }
            return ActividadPlan(inicio: inicio, minutos: actividad.minutos)
        }
        var sigue: String?
        if let primera = deHoy.first, let inicio = primera.inicio {
            let hora = AttendanceClock.shortTime(inicio)
            sigue = primera.titulo.isEmpty ? "Sigue: una actividad a las \(hora)" : "Sigue: \(primera.titulo) a las \(hora)"
        }
        return ActividadesHoy(
            total: abiertas.count + max(0, hechas),
            hechas: max(0, hechas),
            primeraHora: primeraHora(abiertas.compactMap { $0.inicio }, hoy: hoy),
            plan: plan,
            sigue: sigue
        )
    }

    // MARK: Equipo

    struct ResumenEquipo: Equatable {
        let total: Int
        /// Entró hoy: en jornada, completó o se le quedó la salida.
        let conEntrada: Int
        let enJornada: Int
        let completaron: Int
        let sinEntrada: Int

        /// De 0 a 1.
        var avance: Double { total > 0 ? Double(conEntrada) / Double(total) : 0 }
        /// «9/10».
        var cifra: String { "\(conEntrada)/\(total)" }
    }

    static func resumenEquipo(_ estados: [AttendanceEstado]) -> ResumenEquipo {
        var presentes = 0
        var completos = 0
        var sinSalida = 0
        var ausentes = 0
        for estado in estados {
            switch estado {
            case .presente: presentes += 1
            case .completo: completos += 1
            case .sinSalida: sinSalida += 1
            case .ausente: ausentes += 1
            case .justificada: break
            }
        }
        return ResumenEquipo(
            total: estados.count,
            conEntrada: presentes + completos + sinSalida,
            enJornada: presentes,
            completaron: completos,
            sinEntrada: ausentes
        )
    }

    struct SenalGps: Equatable {
        let conGps: Int
        let sinSenal: Int
    }

    /// De quienes están en jornada, cuántos tienen un punto de GPS (`gps/team`) y cuántos no.
    static func senalGps(enJornada: [Int], conPunto: Set<Int>) -> SenalGps {
        let unicos = Set(enJornada)
        let con = unicos.filter { conPunto.contains($0) }.count
        return SenalGps(conGps: con, sinSenal: unicos.count - con)
    }

    /// «7 con GPS · 1 sin señal»; sin nadie sin señal, solo «7 con GPS».
    static func senalTexto(_ senal: SenalGps) -> String {
        let con = "\(senal.conGps) con GPS"
        return senal.sinSenal > 0 ? "\(con) · \(senal.sinSenal) sin señal" : con
    }

    /// «1 persona» · «3 personas».
    static func personasTexto(_ cantidad: Int) -> String {
        cantidad == 1 ? "1 persona" : "\(cantidad) personas"
    }

    /// «Ricardo Hernández» · «Ana y Luis» · «Ana, Luis y 2 más». nil sin nombres.
    static func nombresTexto(_ nombres: [String]) -> String? {
        let limpios = nombres.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        switch limpios.count {
        case 0: return nil
        case 1: return limpios[0]
        case 2: return "\(limpios[0]) y \(limpios[1])"
        default: return "\(limpios[0]), \(limpios[1]) y \(limpios.count - 2) más"
        }
    }

    /// «Hace 5 min · en movimiento (28 km/h)» o «Hace 5 min · sin moverse» (la fila de «GPS del equipo»). Sin hora ni
    /// velocidad, nil.
    static func gpsDetalle(cuando: Date?, velocidadKmh: Double?, ahora: Date = NxClock.now) -> String? {
        var partes: [String] = []
        if let cuando {
            let texto = AttendanceClock.haceCuanto(cuando, ahora: ahora)
            partes.append(texto.prefix(1).uppercased() + texto.dropFirst())
        }
        if let kmh = velocidadKmh, kmh.isFinite {
            partes.append(kmh >= 5 ? "en movimiento (\(Int(kmh.rounded())) km/h)" : "sin moverse")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    // MARK: Guardias

    /// «Este fin de semana»: el primero que no ha pasado y cuyo sábado cae en los próximos 7 días (o ya empezó). Los demás
    /// son «Próximos fines de semana». Las fechas son `AAAA-MM-DD`, que se comparan como texto.
    static func esEsteFinDeSemana(sabado: String, pasado: Bool, hoy: String) -> Bool {
        !pasado && sabado <= GuardiasReglas.sumar(hoy, 6)
    }

    // MARK: Historial de la semana

    /// 40 h: la jornada semanal de la LFT 2026. Solo es el denominador del anillo; el API no manda una meta por persona.
    static let metaSemanalMinutos = 40 * 60

    enum EstadoDia: Equatable {
        case enJornada
        case completa
        case sinSalida
        case justificada
        case sinRegistro
        case porVenir

        var etiqueta: String {
            switch self {
            case .enJornada: return "En jornada"
            case .completa: return "Completa"
            case .sinSalida: return "Sin salida"
            case .justificada: return FaltasJustificadas.etiqueta
            case .sinRegistro: return "Sin registro"
            case .porVenir: return "Por venir"
            }
        }
    }

    /// Lo que `attendance/range` dice de un día, ya leído.
    struct Registro: Equatable {
        let minutos: Int
        let abierta: Bool
        let entrada: Date?
        let salida: Date?
        let justificada: Bool
    }

    struct DiaHistorial: Equatable {
        /// `AAAA-MM-DD`.
        let clave: String
        /// «Lunes».
        let nombre: String
        /// «Vie 18».
        let corto: String
        let entrada: Date?
        let salida: Date?
        let minutos: Int
        let estado: EstadoDia
        let esHoy: Bool
    }

    static let nombresDeDias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
    private static let abreviadosDeDias = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

    /// Los días de la semana (lunes a viernes, como el Perfil) con lo que checó cada uno.
    static func semana(
        lunes: Date,
        hoy: Date,
        registros: [String: Registro],
        dias: Int = 5,
        calendario: Calendar = AttendanceClock.calendar
    ) -> [DiaHistorial] {
        let claveHoy = AttendanceClock.dayString(hoy)
        var salida: [DiaHistorial] = []
        for indice in 0..<dias {
            guard let fecha = calendario.date(byAdding: .day, value: indice, to: lunes) else { continue }
            let clave = AttendanceClock.dayString(fecha)
            let registro = registros[clave]
            let dia = calendario.component(.day, from: fecha)
            let posicion = min(indice, nombresDeDias.count - 1)
            salida.append(
                DiaHistorial(
                    clave: clave,
                    nombre: nombresDeDias[posicion],
                    corto: "\(abreviadosDeDias[posicion]) \(dia)",
                    entrada: registro?.entrada,
                    salida: registro?.salida,
                    minutos: max(0, registro?.minutos ?? 0),
                    estado: estadoDelDia(clave: clave, hoy: claveHoy, registro: registro),
                    esHoy: clave == claveHoy
                )
            )
        }
        return salida
    }

    static func estadoDelDia(clave: String, hoy: String, registro: Registro?) -> EstadoDia {
        if clave > hoy { return .porVenir }
        guard let registro else { return .sinRegistro }
        let hayEntrada = registro.entrada != nil || registro.minutos > 0 || registro.abierta
        if hayEntrada {
            if registro.abierta || (registro.entrada != nil && registro.salida == nil) {
                return clave == hoy ? .enJornada : .sinSalida
            }
            return .completa
        }
        return registro.justificada ? .justificada : .sinRegistro
    }

    struct ResumenSemana: Equatable {
        let minutos: Int
        let metaMinutos: Int
        /// Días que ya pasaron (con hoy) y en los que checó algo.
        let diasConJornada: Int
        /// Días de la semana que ya pasaron, contando hoy.
        let diasTranscurridos: Int
        /// «08:54»: el promedio de sus entradas. nil sin entradas.
        let entradaMedia: String?

        var avance: Double {
            guard metaMinutos > 0 else { return 0 }
            return min(1, Double(minutos) / Double(metaMinutos))
        }
    }

    static func resumenSemana(_ dias: [DiaHistorial], metaMinutos: Int = metaSemanalMinutos) -> ResumenSemana {
        let pasados = dias.filter { $0.estado != .porVenir }
        let conJornada = pasados.filter {
            $0.estado == .enJornada || $0.estado == .completa || $0.estado == .sinSalida
        }
        return ResumenSemana(
            minutos: dias.reduce(0) { $0 + $1.minutos },
            metaMinutos: metaMinutos,
            diasConJornada: conJornada.count,
            diasTranscurridos: pasados.count,
            entradaMedia: entradaMedia(dias.compactMap { $0.entrada })
        )
    }

    /// El promedio de las horas de entrada, «08:54».
    static func entradaMedia(_ entradas: [Date], calendario: Calendar = AttendanceClock.calendar) -> String? {
        guard !entradas.isEmpty else { return nil }
        let minutos = entradas.map { fecha -> Int in
            let partes = calendario.dateComponents([.hour, .minute], from: fecha)
            return (partes.hour ?? 0) * 60 + (partes.minute ?? 0)
        }
        let media = Int((Double(minutos.reduce(0, +)) / Double(minutos.count)).rounded())
        return String(format: "%02d:%02d", media / 60, media % 60)
    }

    /// «32,2 h»: horas con un decimal y coma, para el centro del anillo semanal.
    static func horasDecimalesTexto(_ minutos: Int) -> String {
        let horas = Double(max(0, minutos)) / 60
        let redondeado = (horas * 10).rounded() / 10
        if redondeado == redondeado.rounded() { return "\(Int(redondeado)) h" }
        return String(format: "%.1f", redondeado).replacingOccurrences(of: ".", with: ",") + " h"
    }

    private static let meses = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    private static func nombreDeMes(_ fecha: Date, calendario: Calendar) -> String {
        let indice = (calendario.component(.month, from: fecha) - 1)
        return meses.indices.contains(indice) ? meses[indice] : ""
    }

    /// «14 – 18 de diciembre»; si la semana cruza de mes, «29 dic – 2 ene».
    static func etiquetaSemana(lunes: Date, dias: Int = 5, calendario: Calendar = AttendanceClock.calendar) -> String {
        guard let fin = calendario.date(byAdding: .day, value: max(0, dias - 1), to: lunes) else { return "" }
        let diaInicio = calendario.component(.day, from: lunes)
        let diaFin = calendario.component(.day, from: fin)
        let mesInicio = nombreDeMes(lunes, calendario: calendario)
        let mesFin = nombreDeMes(fin, calendario: calendario)
        if mesInicio == mesFin { return "\(diaInicio) – \(diaFin) de \(mesFin)" }
        return "\(diaInicio) \(mesInicio.prefix(3)) – \(diaFin) \(mesFin.prefix(3))"
    }

    /// Lo que se dice de un día sin horas que contar.
    static func detalleVacio(_ estado: EstadoDia) -> String {
        switch estado {
        case .sinRegistro: return "Sin checadas"
        case .justificada: return "Día justificado"
        case .enJornada, .completa, .sinSalida, .porVenir: return ""
        }
    }

    /// «08:52 a 18:04», «Entrada 08:52» o nil si no checó.
    static func tramoDelDia(_ dia: DiaHistorial) -> String? {
        guard let entrada = dia.entrada else { return nil }
        guard let salida = dia.salida else { return "Entrada \(AttendanceClock.shortTime(entrada))" }
        return "\(AttendanceClock.shortTime(entrada)) a \(AttendanceClock.shortTime(salida))"
    }

    /// El historial de la semana en texto plano, para compartir («Exportar»).
    static func textoExportable(etiqueta: String, dias: [DiaHistorial], resumen: ResumenSemana) -> String {
        var lineas = ["Mi historial de asistencia · \(etiqueta)"]
        for dia in dias {
            let horas = lineaDelDiaHistorial(dia)
            lineas.append(horas.isEmpty ? "\(dia.corto) · \(dia.estado.etiqueta)" : "\(dia.corto) · \(horas) · \(dia.estado.etiqueta)")
        }
        lineas.append("Total: \(NxFormat.duracion(minutos: resumen.minutos))")
        return lineas.joined(separator: "\n")
    }

    /// «Vie 18 · 08:52 → en curso · 0 h 49».
    static func lineaDelDiaHistorial(_ dia: DiaHistorial) -> String {
        var partes: [String] = []
        if let entrada = dia.entrada {
            var tramo = AttendanceClock.shortTime(entrada)
            if let salida = dia.salida {
                tramo += " → " + AttendanceClock.shortTime(salida)
            } else if dia.estado == .enJornada {
                tramo += " → en curso"
            }
            partes.append(tramo)
        }
        if dia.minutos > 0 { partes.append(NxFormat.duracion(minutos: dia.minutos)) }
        return partes.joined(separator: " · ")
    }

    /// Lee la respuesta de `GET attendance/range` (lo propio): `days` (minutos y si sigue abierta), `attendances`
    /// (entradas y salidas con su hora) y `justificaciones`. Lo propio llega plano (en la raíz); si el API manda la versión
    /// de jerarquía, vale la primera persona (`users[0]`), igual que `PerfilV2Rules.diasDeRango`. Un día sin nada no sale
    /// en el diccionario.
    static func registros(desde raw: [String: Any]) -> [String: Registro] {
        let primeraPersona = (raw["users"] as? [[String: Any]])?.first
        func filas(_ clave: String) -> [[String: Any]] {
            let raiz = raw[clave] as? [[String: Any]] ?? []
            if !raiz.isEmpty { return raiz }
            return primeraPersona?[clave] as? [[String: Any]] ?? []
        }
        var minutos: [String: Int] = [:]
        var abiertas = Set<String>()
        for fila in filas("days") {
            let fecha = String(StockParse.str(fila["date"]).prefix(10))
            guard fecha.count == 10 else { continue }
            minutos[fecha] = StockParse.int(fila["totalMinutes"]) ?? 0
            if (fila["isOpen"] as? Bool) == true { abiertas.insert(fecha) }
        }

        var entradas: [String: Date] = [:]
        var salidas: [String: Date] = [:]
        for fila in filas("attendances") {
            guard let momento = AttendanceClock.parse(StockParse.str(fila["timestamp"], fila["createdAt"])) else { continue }
            let dia = AttendanceClock.dayString(momento)
            let tipo = StockParse.str(fila["type"], fila["tipo"]).lowercased()
            if tipo.hasPrefix("entrada") {
                if let previa = entradas[dia], previa <= momento { continue }
                entradas[dia] = momento
            } else if tipo.hasPrefix("salida") {
                if let previa = salidas[dia], previa >= momento { continue }
                salidas[dia] = momento
            }
        }

        let faltas = AttendanceJustification.list(filas("justificaciones"))
        var claves = Set(minutos.keys)
        claves.formUnion(abiertas)
        claves.formUnion(entradas.keys)
        claves.formUnion(salidas.keys)
        for falta in faltas { claves.insert(String(falta.fecha.prefix(10))) }

        var resultado: [String: Registro] = [:]
        for clave in claves {
            resultado[clave] = Registro(
                minutos: minutos[clave] ?? 0,
                abierta: abiertas.contains(clave),
                entrada: entradas[clave],
                salida: salidas[clave],
                justificada: FaltasJustificadas.delDia(faltas, fecha: clave) != nil
            )
        }
        return resultado
    }

    // MARK: Listas «Hoy» y «Esta semana» (maqueta v4, 21-12)

    struct FilaLista: Equatable, Identifiable {
        enum Tono: Equatable { case marca, normal, apagado }
        let id: String
        let dibujo: String
        let titulo: String
        let subtitulo: String
        let valor: String
        let tono: Tono
    }

    /// Entrada, Comida y Salida de hoy, con la hora a la derecha. Solo lo que ya trae la asistencia: nada se inventa.
    static func filasHoy(
        entrada: Date?,
        comida: Comida?,
        salida: Date?,
        ahora: Date,
        ventanaComida: String? = nil,
        finComida: Date? = nil
    ) -> [FilaLista] {
        var filas: [FilaLista] = []
        if let entrada {
            filas.append(FilaLista(id: "entrada", dibujo: "asistencia", titulo: "Entrada",
                                   subtitulo: "Registrada",
                                   valor: AttendanceClock.shortTime(entrada), tono: .marca))
        } else {
            filas.append(FilaLista(id: "entrada", dibujo: "asistencia", titulo: "Entrada",
                                   subtitulo: "Aún sin registrar", valor: "—", tono: .apagado))
        }
        if let comida {
            if let hasta = comida.hasta {
                let minutos = max(0, Int(hasta.timeIntervalSince(comida.desde) / 60))
                filas.append(FilaLista(id: "comida", dibujo: "comida", titulo: "Comida",
                                       subtitulo: "De \(AttendanceClock.shortTime(comida.desde)) a \(AttendanceClock.shortTime(hasta))",
                                       valor: "\(minutos) min", tono: .normal))
            } else {
                let minutos = max(0, Int(ahora.timeIntervalSince(comida.desde) / 60))
                filas.append(FilaLista(id: "comida", dibujo: "comida", titulo: "Comida",
                                       subtitulo: "En comida desde las \(AttendanceClock.shortTime(comida.desde)) · \(minutos) min",
                                       valor: AttendanceClock.shortTime(comida.desde), tono: .marca))
            }
        } else {
            // «Te toca de 15:00 a 16:00» seguía saliendo a las seis de la tarde.
            let yaPaso = finComida.map { ahora > $0 } ?? false
            filas.append(FilaLista(id: "comida", dibujo: "comida", titulo: "Comida",
                                   subtitulo: ventanaComida.map { yaPaso ? "Era de \($0) · sin registrar" : "Te toca de \($0)" }
                                       ?? "Sin registrar todavía",
                                   valor: "—", tono: .apagado))
        }
        if let salida {
            filas.append(FilaLista(id: "salida", dibujo: "salida", titulo: "Salida",
                                   subtitulo: "Registrada",
                                   valor: AttendanceClock.shortTime(salida), tono: .normal))
        } else {
            filas.append(FilaLista(id: "salida", dibujo: "salida", titulo: "Salida",
                                   subtitulo: entrada == nil ? "Después de tu entrada" : "Al terminar tu jornada",
                                   valor: "—", tono: .apagado))
        }
        return filas
    }

    /// «37 h 12 min», igual que Android (`minutosTexto`): «1.3 h» se leía como una hora y tres minutos.
    static func horasYMinutos(_ minutos: Int) -> String {
        let m = max(0, minutos)
        if m < 60 { return "\(m) min" }
        if m % 60 == 0 { return "\(m / 60) h" }
        return String(format: "%d h %02d min", m / 60, m % 60)
    }

    /// Horas, días con jornada y entrada media de la semana.
    static func filasSemana(_ r: ResumenSemana) -> [FilaLista] {
        var filas: [FilaLista] = [
            FilaLista(id: "horas", dibujo: "asistencia", titulo: "Horas trabajadas",
                      subtitulo: "De \(horasYMinutos(r.metaMinutos)) de la semana",
                      valor: horasYMinutos(r.minutos), tono: .normal),
            FilaLista(id: "dias", dibujo: "desempeno", titulo: "Días con jornada",
                      subtitulo: r.diasTranscurridos == 1 ? "De 1 día que va" : "De \(r.diasTranscurridos) días que van",
                      valor: "\(r.diasConJornada) de \(r.diasTranscurridos)",
                      tono: r.diasTranscurridos > 0 && r.diasConJornada == r.diasTranscurridos ? .marca : .normal),
        ]
        if let media = r.entradaMedia {
            filas.append(FilaLista(id: "media", dibujo: "actividades", titulo: "Entrada promedio",
                                   subtitulo: "Tu hora media de llegada", valor: media, tono: .normal))
        }
        return filas
    }
}
