import Foundation

/// Correcciones de asistencia del equipo — reglas y textos puros (sin pantalla). Espejo de la web
/// (`apps/web/app/(panels)/erp/asistencias/page.tsx` y `components/asistencias/RegistroAsistido.tsx`); los textos son los
/// mismos. Adam, 20-12-2026: «revisa que luego no pudieron poner entrada o salida, o se les cerró jornada para reabrir…
/// que los más altos mandos puedan hacerlo tanto en web como en móvil».
///
/// QUÉ se puede hacer lo dice el API (`attendance/correccion/permisos`) y la app solo lo enseña; aquí vive CUÁL de las
/// seis acciones aplica a una persona en un día según lo que ya tiene checado. El API vuelve a exigir todo.

/// Las seis cosas que se pueden hacer con la asistencia de una persona en un día.
enum CorreccionAccion: String, CaseIterable, Identifiable, Hashable {
    /// `POST attendance/registro-asistido` con `type: entrada`.
    case ponerEntrada
    /// `POST attendance/registro-asistido` con `type: salida`.
    case ponerSalida
    /// `PATCH attendance/:id/correccion` sobre la entrada.
    case cambiarEntrada
    /// `PATCH attendance/:id/correccion` sobre la salida.
    case cambiarSalida
    /// `POST attendance/:id/deshacer-salida`.
    case deshacerSalida
    /// `POST attendance/:id/quitar-entrada`.
    case quitarEntrada

    var id: String { rawValue }

    /// Pide una hora (poner o cambiar); deshacer y quitar no.
    var pideHora: Bool {
        switch self {
        case .ponerEntrada, .ponerSalida, .cambiarEntrada, .cambiarSalida: return true
        case .deshacerSalida, .quitarEntrada: return false
        }
    }

    /// Cambia una checada que ya existe (necesita su id).
    var esCambiar: Bool { self == .cambiarEntrada || self == .cambiarSalida }

    /// Es «Entrada» o «Salida» lo que se toca (para el texto).
    var esEntrada: Bool { self == .ponerEntrada || self == .cambiarEntrada || self == .quitarEntrada }

    /// «entrada» o «salida» tal como lo espera `registro-asistido`.
    var tipoDeChecada: String { esEntrada ? "entrada" : "salida" }

    /// Quita algo: se pinta con aviso de peligro.
    var esDestructiva: Bool { self == .quitarEntrada || self == .deshacerSalida }
}

/// A quién y a qué día se le corrige, con lo que ya tiene checado ese día.
struct CorreccionObjetivo: Hashable, Identifiable {
    let userId: Int
    let nombre: String
    /// Día que se está viendo (`AAAA-MM-DD`, México).
    let fecha: String
    /// Es la propia persona que mira: nadie corrige lo suyo.
    let soyYo: Bool
    /// Id de la checada de entrada en el API (`attendances[].id`); `nil` si no hay o la versión del API no lo manda.
    let entradaId: Int?
    let entradaIso: String?
    let salidaId: Int?
    let salidaIso: String?

    var id: Int { userId }
    var hayEntrada: Bool { entradaIso != nil }
    var haySalida: Bool { salidaIso != nil }

    init(
        userId: Int,
        nombre: String,
        fecha: String,
        soyYo: Bool = false,
        entradaId: Int? = nil,
        entradaIso: String? = nil,
        salidaId: Int? = nil,
        salidaIso: String? = nil
    ) {
        self.userId = userId
        self.nombre = nombre
        self.fecha = fecha
        self.soyYo = soyYo
        self.entradaId = entradaId
        self.entradaIso = entradaIso
        self.salidaId = salidaId
        self.salidaIso = salidaIso
    }
}

enum CorreccionAsistenciaReglas {
    /// Mínimo y máximo del motivo (igual que `motivoCorreccionValido` del API y el `maxLength` de la web).
    static let motivoMinimo = 10
    static let motivoMaximo = 1000
    /// El API rechaza una hora más de un minuto en el futuro.
    static let toleranciaFuturo: TimeInterval = 60

    // MARK: Qué acciones aplican

    /// Las acciones que se ofrecen, en el orden en que se enseñan. Vacío = no se pinta «Corregir».
    ///
    /// - Poner entrada: no hay entrada ese día. Poner salida: hay entrada y falta la salida.
    /// - Cambiar la hora: solo de una checada que ya existe (con id) y solo si el API deja (`corregirHora`).
    /// - Deshacer salida: solo la de HOY (el API lo exige); para otro día queda cambiar la hora.
    /// - Quitar entrada: dentro de los `diasAtras` del API.
    /// Nadie pone, deshace ni quita lo suyo (la propia checada se hace desde la app) y de un día futuro no hay nada que
    /// corregir. Cambiar la hora de la propia checada solo lo deja el API a dirección (`corrigeLoPropio`).
    static func acciones(
        permisos: PermisosCorreccion?,
        objetivo: CorreccionObjetivo,
        hoy: String,
        corrigeLoPropio: Bool = false
    ) -> [CorreccionAccion] {
        guard let permisos, permisos.hayAlgo else { return [] }
        guard !objetivo.fecha.isEmpty, objetivo.fecha <= hoy else { return [] }
        let deOtro = !objetivo.soyYo
        var lista: [CorreccionAccion] = []
        if permisos.registrar, deOtro {
            if !objetivo.hayEntrada {
                lista.append(.ponerEntrada)
            } else if !objetivo.haySalida {
                lista.append(.ponerSalida)
            }
        }
        if permisos.corregirHora, deOtro || corrigeLoPropio {
            if objetivo.hayEntrada, objetivo.entradaId != nil { lista.append(.cambiarEntrada) }
            if objetivo.haySalida, objetivo.salidaId != nil { lista.append(.cambiarSalida) }
        }
        if permisos.deshacerSalida, deOtro, objetivo.haySalida, objetivo.salidaId != nil, objetivo.fecha == hoy {
            lista.append(.deshacerSalida)
        }
        if permisos.quitarEntrada, deOtro, objetivo.hayEntrada, objetivo.entradaId != nil,
           dentroDeVentana(fecha: objetivo.fecha, hoy: hoy, diasAtras: permisos.diasAtras) {
            lista.append(.quitarEntrada)
        }
        return lista
    }

    /// El API solo quita entradas de los últimos `diasAtras` días.
    static func dentroDeVentana(fecha: String, hoy: String, diasAtras: Int) -> Bool {
        fecha >= GuardiasReglas.sumar(hoy, -max(1, diasAtras))
    }

    /// Id de la checada que toca la acción (`nil` si no lleva: poner no necesita id).
    static func idDeChecada(_ accion: CorreccionAccion, objetivo: CorreccionObjetivo) -> Int? {
        switch accion {
        case .cambiarEntrada, .quitarEntrada: return objetivo.entradaId
        case .cambiarSalida, .deshacerSalida: return objetivo.salidaId
        case .ponerEntrada, .ponerSalida: return nil
        }
    }

    // MARK: Hora

    /// El instante del día `dia` (`AAAA-MM-DD`) a esa hora y minuto, en la hora de la empresa (segundos en cero).
    static func instante(dia: String, hora: Int, minuto: Int) -> Date? {
        let partes = String(dia.prefix(10)).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        var componentes = DateComponents()
        componentes.year = partes[0]
        componentes.month = partes[1]
        componentes.day = partes[2]
        componentes.hour = hora
        componentes.minute = minuto
        componentes.second = 0
        return AttendanceClock.calendar.date(from: componentes)
    }

    /// Hora y minuto de un instante en la hora de la empresa (lo que dibuja el selector de hora).
    static func horaYMinuto(de date: Date) -> (hora: Int, minuto: Int) {
        let c = AttendanceClock.calendar.dateComponents([.hour, .minute], from: date)
        return (c.hour ?? 0, c.minute ?? 0)
    }

    /// Lo que eligió el selector (solo hora y minuto) puesto en el día que se está viendo.
    static func instanteElegido(dia: String, selector: Date) -> Date? {
        let hm = horaYMinuto(de: selector)
        return instante(dia: dia, hora: hm.hora, minuto: hm.minuto)
    }

    /// Con qué hora abre el selector: la de la checada que se cambia; al poner una de hoy, la de ahora; al poner una de
    /// otro día, la jornada de siempre (entrada 10:00, salida 18:00) para no dejar la de ahora en un día que ya pasó.
    static func horaInicial(_ accion: CorreccionAccion, objetivo: CorreccionObjetivo, hoy: String, ahora: Date) -> Date {
        switch accion {
        case .cambiarEntrada:
            if let fecha = AttendanceClock.parse(objetivo.entradaIso) { return fecha }
        case .cambiarSalida:
            if let fecha = AttendanceClock.parse(objetivo.salidaIso) { return fecha }
        case .ponerEntrada, .ponerSalida:
            if objetivo.fecha == hoy {
                let hm = horaYMinuto(de: ahora)
                if let ahoraRedondeada = instante(dia: hoy, hora: hm.hora, minuto: hm.minuto) { return ahoraRedondeada }
            }
            let hora = accion == .ponerEntrada ? 10 : 18
            if let jornada = instante(dia: objetivo.fecha, hora: hora, minuto: 0) { return jornada }
        case .deshacerSalida, .quitarEntrada:
            break
        }
        return ahora
    }

    private static let formatoIso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        f.timeZone = TimeZone(identifier: "UTC") ?? .current
        return f
    }()

    /// «2026-12-20T14:05:00.000Z»: lo que mandan `registro-asistido` y `correccion`.
    static func timestampIso(_ date: Date) -> String {
        formatoIso.string(from: date)
    }

    // MARK: Motivo

    /// El motivo que se manda: sin espacios ni saltos en los bordes (el API también los recorta).
    static func motivoLimpio(_ motivo: String) -> String {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func motivoOk(_ motivo: String) -> Bool {
        motivoLimpio(motivo).count >= motivoMinimo
    }

    // MARK: Qué falta para guardar

    /// Por qué todavía no se puede guardar (se pinta bajo la barra de la hoja); `nil` = se puede.
    /// - `instante`: la hora elegida, solo si la acción pide hora.
    /// - `pideConfirmarSalida` / `confirmaSalida`: quitar una entrada con salida pide marcar «También quitar su salida».
    static func falta(
        accion: CorreccionAccion,
        motivo: String,
        instante: Date?,
        ahora: Date,
        pideConfirmarSalida: Bool = false,
        confirmaSalida: Bool = false,
        horaSalida: String? = nil
    ) -> String? {
        if accion.pideHora {
            guard let instante else { return "Elige la hora." }
            if instante.timeIntervalSince(ahora) > toleranciaFuturo { return "La hora no puede estar en el futuro." }
        }
        if accion == .quitarEntrada, pideConfirmarSalida, !confirmaSalida {
            let hora = (horaSalida ?? "").isEmpty ? "" : " de las \(horaSalida ?? "")"
            return "Confirma que también se quita su salida\(hora)."
        }
        if !motivoOk(motivo) { return "Escribe el motivo: mínimo \(motivoMinimo) caracteres." }
        return nil
    }

    // MARK: Textos (los de la web)

    /// «Poner entrada», «Cambiar la hora de la salida»…: el renglón de la lista de acciones.
    static func titulo(_ accion: CorreccionAccion) -> String {
        switch accion {
        case .ponerEntrada: return "Poner entrada"
        case .ponerSalida: return "Poner salida"
        case .cambiarEntrada: return "Cambiar hora de la entrada"
        case .cambiarSalida: return "Cambiar hora de la salida"
        case .deshacerSalida: return "Deshacer salida"
        case .quitarEntrada: return "Quitar entrada"
        }
    }

    /// Una línea bajo el título que dice qué pasa con esa acción.
    static func detalle(_ accion: CorreccionAccion, objetivo: CorreccionObjetivo) -> String {
        switch accion {
        case .ponerEntrada: return "No pudo checar desde su teléfono"
        case .ponerSalida: return "No checó su salida"
        case .cambiarEntrada: return "Ahora dice \(AttendanceClock.shortTime(objetivo.entradaIso))"
        case .cambiarSalida: return "Ahora dice \(AttendanceClock.shortTime(objetivo.salidaIso))"
        case .deshacerSalida: return "Su jornada vuelve a quedar abierta"
        case .quitarEntrada: return "Ese día queda sin jornada"
        }
    }

    /// Título de la hoja ya con la acción elegida.
    static func tituloHoja(_ accion: CorreccionAccion) -> String {
        switch accion {
        case .ponerEntrada: return "Registrar entrada"
        case .ponerSalida: return "Registrar salida"
        case .cambiarEntrada, .cambiarSalida: return "Corregir hora de la checada"
        case .deshacerSalida: return "Deshacer la salida"
        case .quitarEntrada: return "Quitar la entrada"
        }
    }

    /// El botón que guarda. `conSalida`: al quitar una entrada, también se quita la salida de esa jornada.
    static func textoBoton(_ accion: CorreccionAccion, conSalida: Bool = false) -> String {
        switch accion {
        case .ponerEntrada: return "Registrar entrada"
        case .ponerSalida: return "Registrar salida"
        case .cambiarEntrada, .cambiarSalida: return "Guardar corrección"
        case .deshacerSalida: return "Deshacer salida"
        case .quitarEntrada: return conSalida ? "Quitar entrada y salida" : "Quitar entrada"
        }
    }

    /// El texto largo de cada acción, el de la web.
    static func nota(_ accion: CorreccionAccion, objetivo: CorreccionObjetivo) -> String {
        switch accion {
        case .ponerEntrada, .ponerSalida:
            return "Úsalo solo cuando la persona no pudo checar desde su teléfono. Queda registrado con tu nombre y el motivo, y la checada sale marcada para revisión: nadie midió su ubicación."
        case .cambiarEntrada:
            return "Entrada de las \(AttendanceClock.shortTime(objetivo.entradaIso)). La checada original no se borra: queda el antes, el después, tu motivo y tu nombre. Se avisa a la persona y a sus jefes."
        case .cambiarSalida:
            return "Salida de las \(AttendanceClock.shortTime(objetivo.salidaIso)). La checada original no se borra: queda el antes, el después, tu motivo y tu nombre. Se avisa a la persona y a sus jefes."
        case .deshacerSalida:
            return "Salida de las \(AttendanceClock.shortTime(objetivo.salidaIso)). Su jornada vuelve a quedar abierta y regresa lo que quedó «No cumplida» por esta salida. Sus relojes no se reabren: los reanuda en su actividad. Queda tu nombre y tu motivo, y se avisa a la persona y a sus jefes."
        case .quitarEntrada:
            return "Entrada de las \(AttendanceClock.shortTime(objetivo.entradaIso)). Ese día queda sin jornada y deja de contar para la nómina. Queda tu nombre y tu motivo, y se avisa a la persona."
        }
    }

    /// Etiqueta del selector de hora: «Hora de la entrada», «Hora correcta».
    static func etiquetaHora(_ accion: CorreccionAccion) -> String {
        switch accion {
        case .ponerEntrada, .ponerSalida: return "Hora"
        case .cambiarEntrada, .cambiarSalida: return "Hora correcta"
        case .deshacerSalida, .quitarEntrada: return ""
        }
    }

    /// Ejemplo de motivo (el mismo de la web) bajo el campo.
    static func ejemploMotivo(_ accion: CorreccionAccion) -> String {
        switch accion {
        case .ponerEntrada, .ponerSalida: return "Ej. Se le descompuso el teléfono en la obra."
        case .cambiarEntrada, .cambiarSalida: return "Ej. Entró a la planta a las 8:05 y el teléfono no tenía señal."
        case .deshacerSalida: return "Ej. Marcó su salida por error y siguió en la obra."
        case .quitarEntrada: return "Ej. Checó en su día de descanso por error."
        }
    }

    /// «También quitar su salida de las 18:00».
    static func textoQuitarSalida(horaSalida: String?) -> String {
        let hora = (horaSalida ?? "").isEmpty ? "" : " de las \(horaSalida ?? "")"
        return "También quitar su salida\(hora)"
    }

    static let ayudaQuitarSalida = "Una jornada no se queda con salida y sin entrada."

    /// «Listo: …» que se dice al terminar (snackbar). `hora` = la hora puesta («08:05»), si la acción tiene.
    static func mensajeListo(_ accion: CorreccionAccion, nombre: String, hora: String?, conSalida: Bool = false) -> String {
        let a = (hora ?? "").isEmpty ? "" : " a las \(hora ?? "")"
        switch accion {
        case .ponerEntrada: return "Listo: entrada de \(nombre) puesta\(a)."
        case .ponerSalida: return "Listo: salida de \(nombre) puesta\(a)."
        case .cambiarEntrada: return "Listo: entrada de \(nombre) corregida\(a)."
        case .cambiarSalida: return "Listo: salida de \(nombre) corregida\(a)."
        case .deshacerSalida: return "Listo: salida de \(nombre) deshecha, su jornada sigue abierta."
        case .quitarEntrada:
            return conSalida ? "Listo: entrada y salida de \(nombre) quitadas." : "Listo: entrada de \(nombre) quitada."
        }
    }

    /// El API contesta 409 «Esa jornada ya tiene salida…» a quitar una entrada sin `conSalida`: aparece una salida que
    /// la pantalla no había visto (alguien la puso mientras tanto) y hay que pedir la confirmación.
    static func esConflictoDeSalida(codigoHttp: Int?) -> Bool {
        codigoHttp == 409
    }
}
