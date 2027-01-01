import SwiftUI

// Reglas de presentación de Actividades, Inicio y la pizarra del equipo, sin
// SwiftUI de por medio (salvo `Color`). Espejo de Android:
// `ActividadesUx.kt`, `ActivitySemaforo.kt`, `BoardRange.kt`, `EquipoEstado.kt`,
// `BoardKpis.kt` y los formatos de `CoreActivityRules.kt`. Si una regla cambia
// allá, cambia aquí.

// MARK: - Formatos y textos

/// Formatos de Actividades (Android `CoreActivityRules`: `formatMinutes`,
/// `formatBoardMinutes`, `formatWhen`, `formatClock`, `boardEstadoTexto`…).
/// Las horas se pintan en hora de México, la misma zona con la que se capturan
/// («Cambiar fecha y hora» y la rejilla 10:00–18:00): un teléfono con otra zona
/// no corre la agenda.
enum ActividadesTexto {
    static let zona = TimeZone(identifier: "America/Mexico_City") ?? .current

    /// De quién es la revisión que alguien de dirección puede decidir en su lugar; `nil` si es de quien mira.
    static func leTocaA(_ jefe: String?) -> String? {
        let nombre = (jefe ?? "").split(whereSeparator: \.isWhitespace).prefix(2).joined(separator: " ")
        return nombre.isEmpty ? nil : "Le toca a \(nombre). Si la apruebas, lo haces en su lugar."
    }

    private static let cuandoFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "EEE d MMM · HH:mm"
        return f
    }()

    private static let horaFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "HH:mm"
        return f
    }()

    private static let fechaCortaFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = zona
        f.dateFormat = "EEE d MMM"
        return f
    }()

    private static var calendarioMx: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    /// Días de calendario (en México) entre dos instantes: hoy 0, ayer 1…
    static func diasEntre(_ desde: Date, _ hasta: Date) -> Int {
        let cal = calendarioMx
        return cal.dateComponents([.day], from: cal.startOfDay(for: desde), to: cal.startOfDay(for: hasta)).day ?? 0
    }

    /// Web `cuandoMx`: «hoy 13:39», «ayer 18:11» o «lun 5 oct 18:11» (con el año solo
    /// si no es el de hoy). Hora de México, 24 h. Vacío sin fecha.
    static func cuandoMx(_ iso: String?, ahora: Date = NxClock.now) -> String {
        guard let fecha = CoreFormat.date(iso) else { return "" }
        let dias = diasEntre(fecha, ahora)
        let h = horaFormatter.string(from: fecha)
        if dias == 0 { return "hoy \(h)" }
        if dias == 1 { return "ayer \(h)" }
        var dia = fechaCortaFormatter.string(from: fecha)
            .replacingOccurrences(of: ".", with: "")
            .lowercased()
        let cal = calendarioMx
        let anio = cal.component(.year, from: fecha)
        if anio != cal.component(.year, from: ahora) { dia += " \(anio)" }
        return "\(dia) \(h)"
    }

    /// Para cuándo se entrega: «hoy 17:00», «mañana 09:00», «vie 2 ene 12:00». El formulario manda la fecha máxima igual a la de
    /// inicio cuando nadie puso hora de entrega (la API la lee como fin de ese día): entonces va solo el día, no la hora en que
    /// empezó. Igual a las 23:59 y en las de varios días. Vacío sin fecha.
    static func entrega(inicio: String?, maxima: String?, conPeriodo: Bool, ahora: Date = NxClock.now) -> String {
        guard let fin = CoreFormat.date(maxima) else { return "" }
        let h = horaFormatter.string(from: fin)
        let despues = CoreFormat.date(inicio).map { fin > $0 } ?? true
        let conHora = !conPeriodo && despues && h != "23:59"
        let dia: String
        switch diasEntre(fin, ahora) {
        case 0: dia = "hoy"
        case 1: dia = "ayer"
        case -1: dia = "mañana"
        default: dia = cuandoMx(maxima, ahora: ahora).split(separator: " ").dropLast().joined(separator: " ")
        }
        return conHora ? "\(dia) \(h)" : dia
    }

    /// «hace 2 h 15 min»; con menos de un minuto, «hace un momento».
    static func hace(_ minutos: Int) -> String {
        minutos < 1 ? "hace un momento" : "hace \(NxFormat.duracion(minutos: minutos))"
    }

    /// Minutos enteros de `iso` a `ahora` (nunca negativos); nil sin fecha válida.
    static func minutosDesde(_ iso: String?, ahora: Date = NxClock.now) -> Int? {
        guard let fecha = CoreFormat.date(iso) else { return nil }
        return max(0, Int(ahora.timeIntervalSince(fecha) / 60))
    }

    /// «hoy» · «hace 1 día» · «hace 3 días» (días de calendario en México); nil sin fecha.
    static func haceDias(_ iso: String?, ahora: Date = NxClock.now) -> String? {
        guard let fecha = CoreFormat.date(iso) else { return nil }
        let dias = diasEntre(fecha, ahora)
        if dias <= 0 { return "hoy" }
        return dias == 1 ? "hace 1 día" : "hace \(dias) días"
    }

    /// Texto recortado con «…» (web `recortar`).
    static func recortar(_ texto: String?, _ maximo: Int = 40) -> String {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.count > maximo else { return t }
        return String(t.prefix(max(maximo - 1, 0))).trimmingCharacters(in: .whitespaces) + "…"
    }

    /// «lun 14 sep · 09:30»; nil sin fecha.
    static func cuando(_ iso: String?) -> String? {
        guard let date = CoreFormat.date(iso) else { return nil }
        return cuando(date)
    }

    static func cuando(_ date: Date) -> String {
        cuandoFormatter.string(from: date).replacingOccurrences(of: ".", with: "")
    }

    /// «09:30» · «—».
    static func hora(_ iso: String?) -> String {
        guard let date = CoreFormat.date(iso) else { return "—" }
        return horaFormatter.string(from: date)
    }

    /// «45 min» · «2 h» · «2 h 5 min»; «—» sin dato (Android `formatMinutes`). Mismo formato
    /// que el resto de la app: `NxFormat.duracion(minutos:)`.
    static func minutos(_ value: Double?) -> String {
        guard let value, value.isFinite, value > 0 else { return "—" }
        return NxFormat.duracion(minutos: Int(value.rounded()))
    }

    /// «5 min» · «2 h 5 min»; «—» sin dato (Android `formatBoardMinutes`). Ya no rellena el
    /// minuto con cero («2 h 05 min»): SISTEMA-APPS pide la duración única de `NxFormat`.
    static func minutosPizarra(_ value: Double?) -> String {
        guard let value, value.isFinite else { return "—" }
        return NxFormat.duracion(minutos: max(0, Int(value)))
    }

    static func minutosPizarra(_ value: Int?) -> String {
        minutosPizarra(value.map { Double($0) })
    }

    /// Primera palabra del nombre: «Fernanda».
    static func primerNombre(_ nombre: String?) -> String {
        (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? ""
    }

    /// Nombre y primer apellido: «Fernanda Cruz».
    static func nombreCorto(_ nombre: String?) -> String {
        (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).joined(separator: " ")
    }

    /// «FC»; «?» sin nombre.
    static func iniciales(_ nombre: String?) -> String {
        let letras = (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap { $0.first }
        let texto = String(letras).uppercased()
        return texto.isEmpty ? "?" : texto
    }

    /// Texto sin espacios de sobra; nil si queda vacío.
    static func limpio(_ texto: String?) -> String? {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    // MARK: Pizarra

    /// `boardStatusLabel`: «Activo», «Atrasado», «Terminó», «Sin actividad».
    static func estadoPizarra(_ status: String?) -> String {
        switch status ?? "" {
        case "activo": return "Activo"
        case "atrasado": return "Atrasada"
        case "libre": return "Terminó"
        case "inactivo": return "Inactivo"
        default: return "Sin actividad"
        }
    }

    /// `boardStatusColor`, en color de TEXTO (AA). Para un punto o un relleno, `puntoPizarra`.
    static func colorPizarra(_ status: String?) -> Color {
        tonoPizarra(status).fg
    }

    /// El mismo estado en relleno fuerte: puntos y aros, nunca letra.
    static func puntoPizarra(_ status: String?) -> Color {
        tonoPizarra(status).solid
    }

    private static func tonoPizarra(_ status: String?) -> NxTone {
        switch status ?? "" {
        case "activo": return .success
        case "atrasado": return .danger
        case "libre": return .info
        default: return .neutral
        }
    }

    /// «Atrasada · 1 h 20 min» · «Sin actividad desde hace 2 h 5 min» · o la etiqueta del estado.
    static func estadoTexto(status: String?, lateMinutes: Int?, idleSinceAt: String?, now: Date = NxClock.now) -> String {
        if status == "atrasado", let late = lateMinutes, late > 0 {
            return "Atrasada · \(minutosPizarra(late))"
        }
        if status == "libre", let idle = CoreFormat.date(idleSinceAt) {
            let mins = max(0, Int(now.timeIntervalSince(idle) / 60))
            return mins < 1
                ? "Sin actividad desde hace un momento"
                : "Sin actividad desde hace \(minutosPizarra(mins))"
        }
        return estadoPizarra(status)
    }

    /// El mismo que en su renglón: con todo entregado, o sin iniciar nada, no está «Activo».
    static func estadoTexto(_ user: TeamBoardUser, now: Date = NxClock.now) -> String {
        if ActividadesListaReglas.esperaRevision(user) { return "En revisión" }
        if ActividadesListaReglas.porEmpezar(user) { return "Por empezar" }
        return estadoTexto(status: user.status, lateMinutes: user.currentLateMinutes, idleSinceAt: user.idleSinceAt, now: now)
    }

    /// «Finalizó a las 10:49 con 1 h 20 min de atraso» · «…, a tiempo» · sin fecha máxima.
    static func terminoTexto(finishedAt: String?, lateMinutes: Int?) -> String {
        let h = hora(finishedAt)
        guard let late = lateMinutes else { return "Finalizó a las \(h)" }
        if late <= 0 { return "Finalizó a las \(h), a tiempo" }
        return "Finalizó a las \(h) con \(minutosPizarra(late)) de atraso"
    }

    /// «En espera de aprobación» · «3 en espera de aprobación».
    static func enEsperaTexto(_ count: Int) -> String {
        count > 1 ? "\(count) en espera de aprobación" : "En espera de aprobación"
    }

    // MARK: Formulario capturado

    /// Campos capturados con su etiqueta (Android `formEntries`): primero los del
    /// tipo, luego cualquier clave vieja que traiga; una firma se nombra, no se pinta.
    static func formEntries(_ data: JSONValue?, coreKind: String?) -> [(label: String, value: String)] {
        guard let map = data?.objectValue else { return [] }
        // Formulario del tipo (19-12): trae sus etiquetas en `_etiquetas`; las llaves con «_» no se enseñan.
        let campos = CoreEvidence.camposGuardados(map) ?? CoreEvidence.formFields(for: coreKind)
        let conocidas = Set(campos.map(\.key)).union(map.keys.filter { $0.hasPrefix("_") })
        var out: [(label: String, value: String)] = campos.compactMap { campo in
            guard let valor = map[campo.key]?.displayText else { return nil }
            return (label: campo.label, value: valor)
        }
        for key in map.keys.sorted() where !conocidas.contains(key) {
            guard let value = map[key] else { continue }
            switch value {
            case .object, .array, .null:
                continue
            default:
                guard let texto = value.displayText else { continue }
                if texto.lowercased().hasPrefix("data:image") {
                    out.append((label: humanizar(key), value: "Firma capturada"))
                } else {
                    out.append((label: humanizar(key), value: texto))
                }
            }
        }
        return out
    }

    /// `gerenteEncargado` → «Gerente encargado».
    static func humanizar(_ key: String) -> String {
        var spaced = ""
        var anterior: Character?
        for ch in key {
            if ch.isUppercase, let a = anterior, a.isLowercase || a.isNumber {
                spaced.append(" ")
            }
            spaced.append(ch == "_" || ch == "-" ? " " : ch)
            anterior = ch
        }
        let limpio = spaced
            .split(separator: " ", omittingEmptySubsequences: true)
            .joined(separator: " ")
            .lowercased()
        return limpio.prefix(1).uppercased() + limpio.dropFirst()
    }
}

// MARK: - Semáforo, plan contra real e inicio (Android `ActivitySemaforo`)

enum ActividadesSemaforo {
    static let rojo = "rojo"
    static let amarillo = "amarillo"
    static let verde = "verde"

    /// Regla del dueño (18-09): quien recibe una actividad no la acepta ni la
    /// rechaza, únicamente la inicia. Marca la hora real de inicio.
    static let accionIniciar = "Iniciar actividad"
    /// Chip mientras no la ha iniciado.
    static let chipSinIniciar = "Sin iniciar"

    struct Luz: Hashable {
        let clave: String
        let etiqueta: String
        /// Color de TEXTO del semáforo (AA).
        let color: Color

        /// Tono del chip: rojo = alarma, ámbar = por vencer, verde = va bien.
        var tono: NxTone {
            switch clave {
            case ActividadesSemaforo.rojo: return .danger
            case ActividadesSemaforo.amarillo: return .warning
            default: return .success
            }
        }

        /// ¿Pide que alguien haga algo? El verde («En tiempo») es el estado normal.
        var pideAccion: Bool { clave != ActividadesSemaforo.verde }
    }

    /// nil cuando el API no manda semáforo.
    static func luz(_ semaforo: String?) -> Luz? {
        switch (semaforo ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case rojo: return Luz(clave: rojo, etiqueta: "Atrasada", color: NxColors.dangerText)
        case amarillo: return Luz(clave: amarillo, etiqueta: "Por vencer", color: NxColors.warningText)
        case verde: return Luz(clave: verde, etiqueta: "En tiempo", color: NxColors.successText)
        default: return nil
        }
    }

    /// Como `luz(_:)`, pero «En tiempo» solo se dice si el plazo no ha pasado: una entrega de ayer o de
    /// antes con la luz verde se contradice (ronda 2), así que en ese caso no se pinta nada. Las luces
    /// ámbar y roja salen siempre. Sin plazo conocido se respeta la luz.
    static func luz(_ semaforo: String?, fechaMaxima: String?, ahora: Date = NxClock.now) -> Luz? {
        guard let base = luz(semaforo) else { return nil }
        guard base.clave == verde, let limite = CoreFormat.date(fechaMaxima) else { return base }
        return ActividadesTexto.diasEntre(limite, ahora) > 0 ? nil : base
    }

    /// «Plan 2 h · real 2 h 30 min»; nil sin plan ni tiempo real.
    static func planRealTexto(plan: Double?, real: Double?) -> String? {
        let p: Double? = (plan ?? 0) > 0 ? plan : nil
        let r: Double? = (real ?? 0) > 0 ? real : nil
        if let p, let r {
            return "Plan \(ActividadesTexto.minutos(p)) · real \(ActividadesTexto.minutos(r))"
        }
        if let p { return "Plan \(ActividadesTexto.minutos(p))" }
        if let r { return "Real \(ActividadesTexto.minutos(r))" }
        return nil
    }

    /// Rojo cuando ya pasó del plan; si no, el gris de siempre.
    static func planRealColor(excedida: Bool?) -> Color {
        excedida == true ? NxColors.dangerText : NxColors.neutralText
    }

    /// ¿Se ofrece «Iniciar actividad»? Mientras no tenga hora real de inicio. No a
    /// quien solo reparte un despacho ni a lo cerrado. Sin `aceptacion` la API es
    /// anterior al contrato: no se sabe, y la foto de entrada marca el inicio.
    static func puedeIniciar(aceptacion: String?, inicioRealAt: String?, despachador: Bool?, estatus: String?) -> Bool {
        guard let aceptacion, !aceptacion.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        if despachador == true { return false }
        if cerrada(estatus) { return false }
        return (inicioRealAt ?? "").trimmingCharacters(in: .whitespaces).isEmpty
    }

    /// Para quien asignó: todavía no la inicia.
    static func sinIniciar(aceptacion: String?, inicioRealAt: String?, estatus: String?) -> Bool {
        puedeIniciar(aceptacion: aceptacion, inicioRealAt: inicioRealAt, despachador: false, estatus: estatus)
    }

    /// Histórico: rechazos de antes de la regla del 18-09.
    static func fueRechazada(_ aceptacion: String?) -> Bool {
        (aceptacion ?? "").trimmingCharacters(in: .whitespaces).uppercased() == "RECHAZADA"
    }

    /// «Rechazada: no tengo la llave del site».
    static func rechazadaTexto(_ motivo: String?) -> String {
        guard let m = ActividadesTexto.limpio(motivo) else { return "Rechazada" }
        return "Rechazada: \(m)"
    }

    /// «Asignada por Luis Torres»; nil si nadie la asignó.
    static func asignadaPorTexto(_ nombre: String?) -> String? {
        guard let n = ActividadesTexto.limpio(nombre) else { return nil }
        return "Asignada por \(ActividadesTexto.nombreCorto(n))"
    }

    static func cerrada(_ estatus: String?) -> Bool {
        (estatus ?? "").range(of: "finalizada|completada|cancelada|aprobada|no cumplida|incumplida", options: [.regularExpression, .caseInsensitive]) != nil
    }
}

// MARK: - Botón principal, colores y cifras de «Mis actividades» (Android `ActividadesUx`)

enum ActividadesUx {
    static let tabEvidencias = "evidencias"

    enum PrimaryKind: Equatable {
        /// Despachador que aún no la pasa a nadie.
        case repartir
        /// Sin iniciar: marca la hora real y abre Evidencias.
        case iniciar
        /// Ya empezó: le faltan pasos de evidencia.
        case continuar
        /// Se la regresaron para corregir.
        case corregir
        /// Evidencia enviada o en revisión: solo consultar.
        case ver
        /// Solo reparte (no captura).
        case abrir
    }

    struct PrimaryAction: Equatable {
        let kind: PrimaryKind
        let label: String
        /// Pestaña del detalle que abre (`evidencias`) o nil para Detalle.
        let tab: String?
        /// Antes de abrir guarda la hora real de inicio (`me/activities/:id/iniciar`).
        var marcaInicio: Bool = false
    }

    /// Botón principal de una actividad propia. Todo lleva a Evidencias; aquí solo
    /// se elige la palabra del siguiente paso. Sin inicio real: «Iniciar actividad».
    static func primaryAction(_ a: MyActivityItem) -> PrimaryAction {
        if a.porRepartir == true { return PrimaryAction(kind: .repartir, label: "Repartir", tab: nil) }
        if a.despachador == true { return PrimaryAction(kind: .abrir, label: "Abrir", tab: nil) }
        let estatus = (a.estatus ?? "").lowercased()
        let step = a.evidenceStatus
        if estatus.contains("rechazada") {
            return PrimaryAction(kind: .corregir, label: "Corregir evidencias", tab: tabEvidencias)
        }
        if step == CoreEvidence.completed || estatus.contains("validar") {
            return PrimaryAction(kind: .ver, label: "Ver evidencias", tab: tabEvidencias)
        }
        // Aunque un compañero ya la tenga «En Proceso», cada quien marca su propio inicio.
        if (step == nil || step == CoreEvidence.entryPhoto)
            && ActividadesSemaforo.puedeIniciar(
                aceptacion: a.aceptacion,
                inicioRealAt: a.inicioRealAt,
                despachador: a.despachador,
                estatus: a.estatus
            ) {
            return PrimaryAction(kind: .iniciar, label: ActividadesSemaforo.accionIniciar, tab: tabEvidencias, marcaInicio: true)
        }
        if (step != nil && step != CoreEvidence.entryPhoto) || estatus.contains("proceso") {
            return PrimaryAction(kind: .continuar, label: etiquetaContinuar(step, deEscritorio: a.deEscritorio == true, comercial: CoreEvidence.isComercial(a.coreKind)), tab: tabEvidencias)
        }
        return PrimaryAction(kind: .iniciar, label: ActividadesSemaforo.accionIniciar, tab: tabEvidencias)
    }

    /// Lo que dice el botón de una actividad que ya empezó, según el paso en que va. La MISMA palabra en Inicio
    /// (`InicioRules.accion`) y en la lista (antes la lista decía «Continuar evidencias» y Inicio «Tomar fotos» para
    /// el mismo botón): fotos en sitio → «Tomar fotos»; formulario o foto de salida → «Terminar actividad»; sin
    /// foto de entrada todavía → «Tomar foto de entrada» (en las comerciales, «de inicio»), como la cámara y el detalle.
    static func etiquetaContinuar(_ paso: String?, deEscritorio: Bool = false, comercial: Bool = false) -> String {
        if paso == CoreEvidence.serviceSheetData || paso == CoreEvidence.exitPhoto { return "Terminar actividad" }
        // De escritorio la evidencia puede ser un archivo y no hay foto de inicio.
        if paso == CoreEvidence.evidencePhotos { return deEscritorio ? "Adjuntar evidencia" : "Tomar fotos" }
        if paso == nil || paso == CoreEvidence.entryPhoto { return deEscritorio ? "Continuar" : comercial ? "Tomar foto de inicio" : "Tomar foto de entrada" }
        return "Continuar evidencia"
    }

    static let accionTerminar = "Terminar actividad"

    /// Cómo se llama cada paso de evidencia dentro de una frase.
    private static func pasoEnFrase(_ paso: String, deEscritorio: Bool, comercial: Bool) -> String? {
        switch paso {
        // De escritorio no hay foto de inicio ni de salida.
        case CoreEvidence.entryPhoto where deEscritorio: return "empezar"
        case CoreEvidence.evidencePhotos where deEscritorio: return "evidencia de lo que hiciste"
        case CoreEvidence.exitPhoto where deEscritorio: return "terminar"
        case CoreEvidence.entryPhoto: return comercial ? "foto de inicio" : "foto de entrada"
        case CoreEvidence.evidencePhotos: return "fotos en sitio"
        case CoreEvidence.serviceSheetPdf: return "hoja de servicio"
        case CoreEvidence.serviceSheetData: return "formulario"
        case CoreEvidence.exitPhoto: return "foto de salida"
        default: return nil
        }
    }

    /// (pasos hechos, pasos en total) de la evidencia; `nil` si no se sabe en cuál va.
    static func avancePasos(_ a: MyActivityItem) -> (hechos: Int, total: Int)? {
        let pasos = CoreEvidence.steps(for: a.coreKind)
        guard let paso = a.evidenceStatus else { return nil }
        if paso == CoreEvidence.completed { return (pasos.count, pasos.count) }
        guard let indice = pasos.firstIndex(of: paso) else { return nil }
        return (indice, pasos.count)
    }

    /// Los pasos que faltan, empezando por el que está en curso, ya como frase corta («fotos en sitio»…).
    static func pasosQueFaltan(_ a: MyActivityItem) -> [String] {
        let pasos = CoreEvidence.steps(for: a.coreKind)
        guard let paso = a.evidenceStatus, let indice = pasos.firstIndex(of: paso) else { return [] }
        return pasos[indice...].compactMap { pasoEnFrase($0, deEscritorio: a.deEscritorio == true, comercial: CoreEvidence.isComercial(a.coreKind)) }
    }

    /// Por qué «Terminar actividad» todavía no se puede y cuánto falta: «Faltan 3 de 4 pasos: fotos en sitio,
    /// formulario y foto de salida.». `nil` = no falta nada (o no se sabe en qué paso va).
    static func motivoNoTerminar(_ a: MyActivityItem) -> String? {
        guard let avance = avancePasos(a) else { return nil }
        let pasos = pasosQueFaltan(a)
        guard !pasos.isEmpty, avance.hechos < avance.total else { return nil }
        let lista: String
        if pasos.count == 1 {
            lista = pasos[0]
        } else {
            lista = "\(pasos.dropLast().joined(separator: ", ")) y \(pasos[pasos.count - 1])"
        }
        let faltan = avance.total - avance.hechos
        let cuantos = faltan == 1 ? "Falta 1 de \(avance.total) pasos" : "Faltan \(faltan) de \(avance.total) pasos"
        return "\(cuantos): \(lista)."
    }

    /// «Terminar actividad» a la vista (apagada, con su motivo) aunque la acción principal sea otra: cuando ya pasó la
    /// foto de inicio y todavía faltan las fotos en sitio o la hoja de servicio. Cuando la principal YA es terminar no
    /// se repite (un solo primario por pantalla) y antes de la foto de inicio no hay nada que terminar.
    static func terminarAparte(_ a: MyActivityItem) -> Bool {
        let accion = primaryAction(a)
        return accion.kind == .continuar && accion.label != accionTerminar
            && (a.evidenceStatus == CoreEvidence.evidencePhotos || a.evidenceStatus == CoreEvidence.serviceSheetPdf)
    }

    /// Rojo si urge, ámbar si va justa; en verde no se tiñe nada.
    static func colorSemaforo(_ semaforo: String?) -> Color? {
        switch (semaforo ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case ActividadesSemaforo.rojo: return NxColors.dangerText
        case ActividadesSemaforo.amarillo: return NxColors.warningText
        default: return nil
        }
    }

    /// «Te la regresaron» y «No cumplida» en rojo, «Terminada» en verde; el flujo normal va en gris.
    static func colorEstatus(_ estatus: String?) -> Color? {
        let label = CoreStatusUI.estatus(estatus).label
        if label == "Te la regresaron" || label == "No cumplida" { return NxColors.dangerText }
        if label == "Terminada" { return NxColors.successText }
        return nil
    }

    /// Solo lo urgente se pinta.
    static func colorPrioridad(_ prioridad: String?) -> Color? {
        esUrgente(prioridad) ? NxColors.dangerText : nil
    }

    /// Tono del chip de estado, con el vocabulario único: «En curso» (el verde de marca, siempre: Inicio, lista,
    /// detalle y pizarra), «En revisión» (ámbar), «Terminada» (verde), «Te la regresaron» y «No cumplida» (rojo),
    /// lo demás neutro.
    static func tonoEstatus(_ estatus: String?) -> NxTone {
        switch CoreStatusUI.estatus(estatus).label {
        case "Te la regresaron", "No cumplida": return .danger
        case "Terminada": return .success
        case "En revisión": return .warning
        case "En curso": return .brand
        default: return .neutral
        }
    }

    /// Tono del chip de prioridad: solo lo urgente pide acción; lo demás va neutro.
    static func tonoPrioridad(_ prioridad: String?) -> NxTone {
        esUrgente(prioridad) ? .danger : .neutral
    }

    static func esUrgente(_ prioridad: String?) -> Bool {
        CoreStatusUI.priority(prioridad).label == "Urgente"
    }

    /// Lo que dice el encabezado bajo el saludo: qué hacer ahora. Dice «por atender» (glosario) y
    /// concuerda en singular y plural.
    static func instruccionDia(porHacer: Int, cargando: Bool) -> String {
        if cargando { return "Cargando tus actividades…" }
        if porHacer <= 0 { return "Nada por atender por ahora." }
        if porHacer == 1 { return "Empieza por la que tienes." }
        return "Empieza por la primera de la lista."
    }

    /// «Tomar actividad» del encabezado: siempre que se pueda, aunque haya cola.
    static func muestraAutoasignar(_ puede: Bool) -> Bool { puede }

    /// Botón lleno «Tomar una actividad»: solo con la cola vacía.
    static func autoasignarProminente(_ puede: Bool, porHacer: Int) -> Bool { puede && porHacer <= 0 }

    static let metricaPorHacer = "por_hacer"
    static let metricaHechas = "hechas_hoy"
    static let metricaSeguimiento = "seguimiento"

    /// La tira de cifras: por hacer, hechas hoy y —solo si las hay— en seguimiento.
    /// Un día sin nada no pinta ceros.
    static func metricas(porHacer: Int, urgentes: Int, hechasHoy: Int, seguimiento: Int) -> [NxMetric] {
        if porHacer == 0 && hechasHoy == 0 && seguimiento == 0 { return [] }
        let pista: String
        if urgentes == 1 {
            pista = "1 urgente"
        } else if urgentes > 1 {
            pista = "\(urgentes) urgentes"
        } else if porHacer == 0 {
            pista = "nada en tu cola"
        } else {
            pista = "en tu cola"
        }
        var out: [NxMetric] = [
            // Los conteos van neutros en `fg`: el rojo es solo la alarma, y la alarma de cada
            // actividad urgente ya vive en su propia tarjeta (chip «Urgente»).
            NxMetric(
                clave: metricaPorHacer,
                etiqueta: "Por atender",
                valor: "\(porHacer)",
                pista: pista
            ),
            NxMetric(
                clave: metricaHechas,
                etiqueta: "Hechas hoy",
                valor: "\(hechasHoy)",
                pista: hechasHoy == 0 ? "aún ninguna" : "hasta ahora"
            ),
        ]
        if seguimiento > 0 {
            out.append(NxMetric(
                clave: metricaSeguimiento,
                etiqueta: "En seguimiento",
                valor: "\(seguimiento)",
                pista: seguimiento == 1 ? "la repartiste tú" : "las repartiste tú"
            ))
        }
        return out
    }
}

// MARK: - Estado de pantalla (Android `nxEstadoPantalla`)

/// Los cuatro estados son excluyentes: nunca se pintan dos a la vez. Con datos
/// manda el contenido aunque el último refresco haya fallado.
enum ActividadesPantalla: Equatable {
    case cargando, error, vacio, contenido

    static func de(cargando: Bool, error: String?, hayDatos: Bool) -> ActividadesPantalla {
        if hayDatos { return .contenido }
        if cargando { return .cargando }
        if let error, !error.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return .error }
        return .vacio
    }
}

// MARK: - Rango Hoy · Semana · Mes (Android `BoardRange`)

/// La semana empieza en lunes y ningún rango pasa de hoy. Fechas en hora de México.
enum ActividadesRango: String, CaseIterable, Identifiable, Hashable {
    case hoy, semana, mes

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .hoy: return "Hoy"
        case .semana: return "Semana"
        case .mes: return "Mes"
        }
    }

    private static let zona = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static var calendario: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        c.firstWeekday = 2
        return c
    }

    private static let isoDia: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = zona
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let diaMes: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "d 'de' MMMM"
        return f
    }()

    /// `desde` a `hasta` en `AAAA-MM-DD`.
    static func fechas(_ rango: ActividadesRango, hoy: Date = NxClock.now) -> (desde: String, hasta: String) {
        let cal = calendario
        let inicio: Date
        switch rango {
        case .hoy:
            inicio = hoy
        case .semana:
            // domingo = 1 … sábado = 7: días desde el lunes.
            let weekday = cal.component(.weekday, from: hoy)
            let desdeLunes = (weekday + 5) % 7
            inicio = cal.date(byAdding: .day, value: -desdeLunes, to: hoy) ?? hoy
        case .mes:
            inicio = cal.date(from: cal.dateComponents([.year, .month], from: hoy)) ?? hoy
        }
        return (isoDia.string(from: inicio), isoDia.string(from: hoy))
    }

    /// «Hoy» · «Del 14 al 17 de septiembre» — lo que se lee bajo los botones.
    static func descripcion(_ rango: ActividadesRango, hoy: Date = NxClock.now) -> String {
        if rango == .hoy { return "Hoy" }
        let (desde, hasta) = fechas(rango, hoy: hoy)
        if desde == hasta { return "Hoy" }
        guard let inicio = isoDia.date(from: desde) else { return "Hoy" }
        let cal = calendario
        let mismoMes = cal.component(.month, from: inicio) == cal.component(.month, from: hoy)
            && cal.component(.year, from: inicio) == cal.component(.year, from: hoy)
        let inicioTexto = mismoMes ? "\(cal.component(.day, from: inicio))" : diaMes.string(from: inicio)
        return "Del \(inicioTexto) al \(diaMes.string(from: hoy))"
    }
}

// MARK: - Cómo se lee la pizarra (Android `EquipoEstado`)

/// Los cinco estados del API en cuatro aros, uno por concepto (antes «Con retraso» mezclaba
/// atrasados, sin nada asignado, sin entrada y ya salieron): trabaja, va tarde, no tiene nada
/// abierto, o terminó hace poco.
enum ActividadesAro: String, CaseIterable, Hashable {
    case trabajando, atrasado, sinActividad, libre

    var clave: String { rawValue }

    var etiqueta: String {
        switch self {
        case .trabajando: return "Trabajando"
        case .atrasado: return "Atrasados"
        case .sinActividad: return "Sin actividad"
        case .libre: return "Libres"
        }
    }

    var tono: NxTone {
        switch self {
        case .trabajando: return .success
        case .atrasado: return .danger
        case .sinActividad: return .warning
        case .libre: return .info
        }
    }

    /// Relleno fuerte: punto del filtro y aro de la foto. Nunca letra.
    var color: Color { tono.solid }

    /// Color de TEXTO (AA) para cuando el aro tiñe una letra.
    var colorTexto: Color { tono.fg }
}

enum ActividadesEquipo {
    /// Marca corta bajo el nombre: por qué esa persona necesita atención ahora.
    struct Marca: Hashable {
        let texto: String
        /// Color de TEXTO (AA).
        let color: Color
    }

    /// Una opción de la barra de filtros.
    struct Filtro: Hashable {
        let aro: ActividadesAro?
        let etiqueta: String
        let conteo: Int
        let color: Color?
    }

    /// Lo desconocido cae en «Sin actividad» a propósito: es lo que hay que ir a mirar.
    static func aro(_ status: String?) -> ActividadesAro {
        switch (status ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case "activo": return .trabajando
        case "atrasado": return .atrasado
        case "libre": return .libre
        default: return .sinActividad
        }
    }

    /// Un renglón por dato → una sola línea con « · » (para filas compactas).
    static func enUnaLinea(_ texto: String) -> String {
        texto
            .split(separator: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    /// Ya la mandó completa y espera a su jefe.
    static func entregada(_ a: TeamBoardOpenActivity) -> Bool {
        a.enCurso != true && a.enPausa != true && ((a.estatus ?? "").lowercased().contains("validar") || (a.progressPct ?? 0) >= 100)
    }

    /// En lo que está: la primera que no ha entregado; si ya entregó todas, la primera.
    static func vigente(_ user: TeamBoardUser) -> TeamBoardOpenActivity? {
        let abiertas = user.openActivities ?? []
        return abiertas.first { !entregada($0) } ?? abiertas.first
    }

    /// Primer renglón de la tarjeta: qué está haciendo esa persona.
    static func queHace(_ user: TeamBoardUser) -> String {
        if let t = ActividadesTexto.limpio(vigente(user)?.titulo) { return t }
        if let t = ActividadesTexto.limpio(user.currentActivity?.titulo) { return t }
        if let t = ActividadesTexto.limpio(user.lastFinished?.titulo) { return "Última: \(t)" }
        return "Sin actividad asignada"
    }

    /// Android `EquipoEstado.contexto`: folio, encargo y atraso, cada uno en su renglón
    /// («AN-1042», «Despacho», «Atrasado 1 h 20 min»). Sin nada abierto (07-10), su
    /// jornada de hoy: «Entró 10:05» y, abajo, «sin nada hace 2 h 15 min»; o «Salió 18:02»
    /// o «Sin entrada hoy»; con la API vieja (sin `entradaHoyAt`) se queda el rótulo del estado.
    static func contexto(_ user: TeamBoardUser, now: Date = NxClock.now) -> String {
        let abierta = user.openActivities?.first
        var partes: [String] = []
        if let folio = ActividadesTexto.limpio(abierta?.anNumber) { partes.append(folio) }
        if let carga = cargaTexto(abierta?.assignmentCharge) { partes.append(carga) }
        let s = estado(user)
        if (s == "sin_actividad" || s == "inactivo") && user.traeJornadaHoy {
            partes.append(jornadaSinNada(user, ahora: now))
        } else {
            partes.append(ActividadesTexto.estadoTexto(user, now: now))
        }
        return renglones(partes)
    }

    /// Web `jornadaSinNada`: «Entró 10:05» y, en el renglón de abajo, «sin nada hace
    /// 2 h 15 min»; «Salió 18:02» o «Sin entrada hoy».
    static func jornadaSinNada(_ user: TeamBoardUser, ahora: Date = NxClock.now) -> String {
        guard CoreFormat.date(user.entradaHoyAt) != nil else { return "Sin entrada hoy" }
        if CoreFormat.date(user.salidaHoyAt) != nil { return "Salió \(ActividadesTexto.hora(user.salidaHoyAt))" }
        let entro = "Entró \(ActividadesTexto.hora(user.entradaHoyAt))"
        if let minutos = ActividadesTexto.minutosDesde(user.idleSinceAt, ahora: ahora), minutos >= 1 {
            return renglones([entro, "sin actividad hace \(ActividadesTexto.minutosPizarra(minutos))"])
        }
        return entro
    }

    /// Extra de la tarjeta sin nada abierto: folio y hora aparte («Última: AN-0091» y
    /// «ayer 18:11»). En «libre» no: el contexto ya dice cuándo terminó.
    static func ultimaEnTarjeta(_ user: TeamBoardUser, ahora: Date = NxClock.now) -> String? {
        guard (user.openActivities ?? []).isEmpty, user.currentActivity == nil, estado(user) != "libre" else {
            return nil
        }
        return ultimaActividadCorta(user, ahora: ahora)
    }

    /// Un dato por renglón (Android `EquipoEstado.renglones`). Lo vacío no ocupa línea.
    static func renglones(_ partes: [String?]) -> String {
        partes
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: "\n")
    }

    /// El estado del API, sin espacios y en minúsculas.
    private static func estado(_ user: TeamBoardUser) -> String {
        (user.status ?? "").trimmingCharacters(in: .whitespaces).lowercased()
    }

    /// `despacho` / `ejecucion` en palabras; lo demás no se nombra.
    static func cargaTexto(_ charge: String?) -> String? {
        switch (charge ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case "despacho": return "Despacho"
        case "ejecucion": return "Ejecución"
        default: return nil
        }
    }

    /// «Tú», quién corrige evidencia devuelta y cuántas entregas esperan aprobación.
    static func marcas(_ user: TeamBoardUser, meId: Int?) -> [Marca] {
        var out: [Marca] = []
        if let meId, user.id == meId { out.append(Marca(texto: "Tú", color: NxColors.infoText)) }
        if (user.enCorreccion ?? 0) > 0 { out.append(Marca(texto: "Corrigiendo", color: NxColors.warningText)) }
        let enEspera = user.enEsperaAprobacion ?? 0
        if enEspera > 0 {
            out.append(Marca(texto: enEspera == 1 ? "1 en espera de aprobación" : "\(enEspera) en espera de aprobación", color: NxColors.infoText))
        }
        return out
    }

    private static func conteo(_ users: [TeamBoardUser]) -> [ActividadesAro: Int] {
        var out: [ActividadesAro: Int] = [:]
        for user in users { out[aro(user.status), default: 0] += 1 }
        return out
    }

    // MARK: Jornada de hoy y quién pide atención (web `equipo-estado.ts`, 07-10)

    /// Por qué alguien no tiene nada abierto: está en jornada, no ha llegado o ya se fue.
    enum MotivoSinActividad: Equatable {
        /// Checó hoy, sigue en jornada y no tiene nada abierto.
        case sinNada
        /// Hoy no ha checado entrada.
        case sinEntrada
        /// Ya checó su salida.
        case yaSalio
    }

    /// Separa a quien no tiene nada abierto («sin_actividad» / «inactivo») por su jornada
    /// de hoy; nil para los demás estados. Con la API vieja no viene `entradaHoyAt` y no
    /// hay cómo separarlos: todo cuenta como «sin nada», como antes.
    static func motivoSinActividad(_ user: TeamBoardUser) -> MotivoSinActividad? {
        let s = estado(user)
        guard s == "sin_actividad" || s == "inactivo" else { return nil }
        guard user.traeJornadaHoy else { return .sinNada }
        guard ActividadesTexto.limpio(user.entradaHoyAt) != nil else { return .sinEntrada }
        if ActividadesTexto.limpio(user.salidaHoyAt) != nil { return .yaSalio }
        return .sinNada
    }

    /// El equipo en los cuatro aros y, dentro de «sin actividad», por qué no tiene nada abierto.
    struct Resumen: Equatable {
        /// Con trabajo abierto, iniciado o no (`porEmpezar` son los que no).
        var trabajando = 0
        /// Tienen actividad asignada y nadie la ha iniciado.
        var porEmpezar = 0
        /// Va tarde en lo que está haciendo.
        var atrasados = 0
        /// Sin nada abierto, por el motivo que sea (`sinNada` + `sinEntrada` + `yaSalieron`).
        var sinActividad = 0
        var libres = 0
        var total = 0
        /// Checó hoy, sigue en jornada y no tiene nada abierto.
        var sinNada = 0
        /// Hoy no ha checado entrada.
        var sinEntrada = 0
        /// Ya checó su salida y no tiene nada abierto.
        var yaSalieron = 0

        /// Todo lo que no es «trabajando» ni «libre» (el aro ámbar de antes).
        var retraso: Int { atrasados + sinActividad }
    }

    static func resumen(_ users: [TeamBoardUser]) -> Resumen {
        var r = Resumen()
        r.total = users.count
        for user in users {
            if ActividadesListaReglas.porEmpezar(user) { r.porEmpezar += 1 }
            switch aro(user.status) {
            case .trabajando: r.trabajando += 1
            case .libre: r.libres += 1
            case .atrasado: r.atrasados += 1
            case .sinActividad: r.sinActividad += 1
            }
            switch motivoSinActividad(user) {
            case .sinNada?: r.sinNada += 1
            case .sinEntrada?: r.sinEntrada += 1
            case .yaSalio?: r.yaSalieron += 1
            case nil: break
            }
        }
        return r
    }

    /// Qué dice la cifra de «Atrasados»: nadie, o que su actividad ya venció.
    static func pistaAtrasados(_ n: Int) -> String {
        n == 0 ? "nadie va tarde" : "con actividad atrasada"
    }

    /// Qué dice la cifra de «Sin actividad»: si todos están en jornada sin nada abierto, eso; si no,
    /// cuántos están en jornada y cuántos fuera (sin entrada o ya salieron). Así la cifra cuadra con
    /// la lista de «Por atender hoy», que solo muestra a quien está en jornada.
    static func pistaSinActividad(_ r: Resumen) -> String {
        if r.sinActividad == 0 { return "nadie sin actividad" }
        let fuera = r.sinActividad - r.sinNada
        if fuera <= 0 { return "con jornada abierta" }
        return "\(r.sinNada) en jornada · \(fuera) fuera"
    }

    /// Qué dice la cifra de «Libres»: quien acaba de terminar y no tiene nada abierto. Con
    /// concordancia («terminó» / «terminaron»).
    static func pistaLibres(_ n: Int) -> String {
        switch n {
        case 0: return "nadie por ahora"
        case 1: return "terminó hace poco"
        default: return "terminaron hace poco"
        }
    }

    /// Quienes tienen actividad y no la han iniciado no están en ninguna celda: sin decirlo, las cifras no suman el equipo.
    static func pieDeCifras(_ users: [TeamBoardUser]) -> String? {
        let n = resumen(users).porEmpezar
        if n == 0 { return nil }
        return n == 1 ? "1 persona más por empezar su actividad" : "\(n) personas más por empezar su actividad"
    }

    /// Tira de cifras del equipo en cuatro celdas, una por aro y con el mismo nombre que su
    /// filtro; con la pizarra vacía no se pinta nada. Las cifras van en color de TEXTO y solo
    /// cuando piden acción (atrasados en rojo; sin actividad en ámbar si alguien está en
    /// jornada sin nada que hacer o no ha checado).
    static func metricas(_ users: [TeamBoardUser]) -> [NxMetric] {
        if users.isEmpty { return [] }
        let r = resumen(users)
        return [
            NxMetric(
                clave: ActividadesAro.trabajando.clave,
                etiqueta: ActividadesAro.trabajando.etiqueta,
                valor: "\(r.trabajando - r.porEmpezar)",
                pista: r.porEmpezar > 0 ? "y \(r.porEmpezar) por empezar" : "de \(r.total) en el equipo",
                pistaLineas: 2
            ),
            NxMetric(
                clave: ActividadesAro.atrasado.clave,
                etiqueta: ActividadesAro.atrasado.etiqueta,
                valor: "\(r.atrasados)",
                pista: pistaAtrasados(r.atrasados),
                color: r.atrasados > 0 ? NxColors.dangerText : nil,
                pistaLineas: 2
            ),
            NxMetric(
                clave: ActividadesAro.sinActividad.clave,
                etiqueta: ActividadesAro.sinActividad.etiqueta,
                valor: "\(r.sinActividad)",
                pista: pistaSinActividad(r),
                color: (r.sinNada + r.sinEntrada) > 0 ? NxColors.warningText : nil,
                pistaLineas: 2
            ),
            NxMetric(
                clave: ActividadesAro.libre.clave,
                etiqueta: ActividadesAro.libre.etiqueta,
                valor: "\(r.libres)",
                pista: pistaLibres(r.libres),
                pistaLineas: 2
            ),
        ]
    }

    /// El motivo del atraso, en palabras (`currentLateReason`).
    static func motivoAtraso(_ reason: String?) -> String? {
        switch (reason ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case "inicio": return "no la ha iniciado"
        case "tope": return "pasó su hora límite"
        case "plan": return "pasó su tiempo planeado"
        default: return nil
        }
    }

    /// Sin límite cuenta a tiempo (lo mismo que los KPI de entregas).
    private static func comoEntrego(_ lateMinutes: Int?) -> String {
        if let late = lateMinutes, late > 0 { return "con \(ActividadesTexto.minutosPizarra(late)) de atraso" }
        return "a tiempo"
    }

    /// Lo último que terminó, por su folio (o el título recortado si no tiene).
    private static func ultimaCabeza(_ f: TeamBoardLastFinished) -> String {
        let que = ActividadesTexto.limpio(f.anNumber) ?? ActividadesTexto.recortar(f.titulo, 24)
        return que.isEmpty ? "Última" : "Última: \(que)"
    }

    /// «Última: AN-0085» y, abajo, «ayer 17:15, a tiempo» (o «…, con 40 min de atraso»);
    /// «Sin actividades terminadas».
    static func ultimaActividad(_ user: TeamBoardUser, ahora: Date = NxClock.now) -> String {
        guard let corta = ultimaActividadCorta(user, ahora: ahora) else { return "Sin actividades terminadas" }
        return "\(corta), \(comoEntrego(user.lastFinished?.lateMinutes))"
    }

    /// «Última: AN-0080» y «lun 5 oct 18:38», cada uno en su renglón; nil sin nada terminado.
    static func ultimaActividadCorta(_ user: TeamBoardUser, ahora: Date = NxClock.now) -> String? {
        guard let f = user.lastFinished else { return nil }
        let cuando = ActividadesTexto.cuandoMx(f.finishedAt, ahora: ahora)
        return renglones([ultimaCabeza(f), cuando])
    }

    /// Un atrasado en «Para atender hoy».
    struct Atrasado: Identifiable {
        let persona: TeamBoardUser
        /// Folio y título, cada uno en su renglón; vacío si no hay ni folio ni título.
        let actividad: String
        let minutosAtraso: Int?
        /// «no la ha iniciado», «pasó su hora límite»… nil si el API no dice por qué.
        let motivo: String?
        /// «Atrasada · 45 min · pasó su hora límite».
        let detalle: String

        var id: Int { persona.id }
    }

    /// Alguien en jornada sin nada asignado.
    struct SinNada: Identifiable {
        let persona: TeamBoardUser
        /// Minutos sin nada abierto; nil si el API no dice desde cuándo (API vieja).
        let minutosSinNada: Int?
        /// Lo dejaron sin nada desde que llegó (`idleSinceAt` = `entradaHoyAt`).
        let desdeQueEntro: Bool
        /// «Entró 10:05»; nil sin entrada conocida.
        let entrada: String?
        /// «sin nada desde hace 25 min» · «sin nada desde que entró (hace 2 h 15 min)».
        let sinNadaDesde: String?
        /// Ver `ultimaActividad`.
        let ultima: String

        /// El renglón ámbar: «Entró 08:57» y, abajo, «sin nada desde que entró (hace 1 h 50 min)».
        /// nil con la API vieja: entonces el renglón principal es `ultima`.
        var jornada: String? {
            let texto = ActividadesEquipo.renglones([entrada, sinNadaDesde])
            return texto.isEmpty ? nil : texto
        }

        var id: Int { persona.id }
    }

    /// El renglón ámbar de «Sin nada asignado» en una sola línea: «Entró 18:51 · lleva 2 h 50 min
    /// sin nada». Sin saber desde cuándo (API vieja) queda solo la entrada; nil si no hay ni eso.
    static func lineaSinNada(_ x: SinNada) -> String? {
        var partes: [String] = []
        if let entrada = x.entrada { partes.append(entrada) }
        if let minutos = x.minutosSinNada {
            partes.append(minutos < 1 ? "acaba de quedar sin actividad" : "lleva \(NxFormat.duracion(minutos: minutos)) sin actividad")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// Alguien que hoy no ha registrado entrada.
    struct SinEntrada: Identifiable {
        let persona: TeamBoardUser
        /// «Última: AN-0080» y «lun 5 oct 18:38» · «Sin actividades terminadas».
        let ultima: String
        /// «hace 2 días» desde lo último que terminó; nil si nunca terminó nada.
        let haceCuanto: String?

        var id: Int { persona.id }
    }

    /// «Para atender hoy»: quién va tarde y con qué, a quién dejaron sin nada (desde
    /// cuándo y qué fue lo último que hizo) y quién no ha checado. Quien ya salió y los
    /// libres no piden nada.
    struct Atencion {
        /// Más atraso primero.
        var atrasados: [Atrasado] = []
        /// Más tiempo sin nada primero.
        var sinNada: [SinNada] = []
        /// Lo último que terminaron, de lo más viejo a lo más reciente; sin nada al final.
        var sinEntrada: [SinEntrada] = []

        var vacia: Bool { atrasados.isEmpty && sinNada.isEmpty && sinEntrada.isEmpty }
    }

    /// Web `atencionEquipo`.
    static func atencion(_ users: [TeamBoardUser], ahora: Date = NxClock.now) -> Atencion {
        var a = Atencion()
        for user in users {
            if estado(user) == "atrasado" {
                a.atrasados.append(atrasado(user))
                continue
            }
            switch motivoSinActividad(user) {
            case .sinNada?:
                a.sinNada.append(sinNada(user, ahora: ahora))
            case .sinEntrada?:
                a.sinEntrada.append(SinEntrada(
                    persona: user,
                    ultima: ultimaActividadCorta(user, ahora: ahora) ?? "Sin actividades terminadas",
                    haceCuanto: ActividadesTexto.haceDias(user.lastFinished?.finishedAt, ahora: ahora)
                ))
            default:
                break
            }
        }
        a.atrasados.sort { x, y in
            mayorPrimero(x.minutosAtraso, y.minutosAtraso) ?? antesPorNombre(x.persona, y.persona)
        }
        a.sinNada.sort { x, y in
            mayorPrimero(x.minutosSinNada, y.minutosSinNada) ?? antesPorNombre(x.persona, y.persona)
        }
        func terminoHace(_ s: SinEntrada) -> Double? {
            CoreFormat.date(s.persona.lastFinished?.finishedAt).map { ahora.timeIntervalSince($0) }
        }
        a.sinEntrada.sort { x, y in
            mayorPrimero(terminoHace(x), terminoHace(y)) ?? antesPorNombre(x.persona, y.persona)
        }
        return a
    }

    private static func atrasado(_ user: TeamBoardUser) -> Atrasado {
        // La API manda la que está haciendo en `currentActivity` (y su atraso en
        // `currentLateMinutes`); si no viene, la primera abierta.
        let folio: String?
        let titulo: String?
        if let actual = user.currentActivity {
            folio = ActividadesTexto.limpio(actual.anNumber)
            titulo = ActividadesTexto.limpio(actual.titulo)
        } else {
            let abierta = user.openActivities?.first
            folio = ActividadesTexto.limpio(abierta?.anNumber)
            titulo = ActividadesTexto.limpio(abierta?.titulo)
        }
        let minutos = user.currentLateMinutes
        let motivo = motivoAtraso(user.currentLateReason)
        let base = (minutos ?? 0) > 0 ? "Atrasada · \(ActividadesTexto.minutosPizarra(minutos))" : "Atrasada"
        return Atrasado(
            persona: user,
            actividad: renglones([folio, titulo]),
            minutosAtraso: minutos,
            motivo: motivo,
            detalle: [base, motivo].compactMap { $0 }.joined(separator: " · ")
        )
    }

    private static func sinNada(_ user: TeamBoardUser, ahora: Date) -> SinNada {
        let entrada = CoreFormat.date(user.entradaHoyAt)
        let idle = CoreFormat.date(user.idleSinceAt)
        let minutos = ActividadesTexto.minutosDesde(user.idleSinceAt, ahora: ahora)
        var desdeQueEntro = false
        if let entrada, let idle { desdeQueEntro = abs(idle.timeIntervalSince(entrada)) < 1 }
        var sinNadaDesde: String?
        if let minutos {
            sinNadaDesde = desdeQueEntro
                ? "sin actividad desde que entró (\(ActividadesTexto.hace(minutos)))"
                : "sin actividad desde \(ActividadesTexto.hace(minutos))"
        }
        return SinNada(
            persona: user,
            minutosSinNada: minutos,
            desdeQueEntro: desdeQueEntro,
            entrada: entrada == nil ? nil : "Entró \(ActividadesTexto.hora(user.entradaHoyAt))",
            sinNadaDesde: sinNadaDesde,
            ultima: ultimaActividad(user, ahora: ahora)
        )
    }

    /// `true` si `a` va antes, `false` si va después, nil si empatan. Sin dato, al final.
    private static func mayorPrimero<T: Comparable>(_ a: T?, _ b: T?) -> Bool? {
        switch (a, b) {
        case (nil, nil): return nil
        case (nil, _): return false
        case (_, nil): return true
        case let (x?, y?): return x == y ? nil : x > y
        }
    }

    /// Por nombre como lo ordena una persona: «Ángel» va con la A, no después de la Z.
    private static func antesPorNombre(_ a: TeamBoardUser, _ b: TeamBoardUser) -> Bool {
        let na = a.nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let nb = b.nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        return na.compare(nb, options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            == .orderedAscending
    }

    /// «Todos 8 · Trabajando 3 · Con retraso 2 · Libres 3».
    static func filtros(_ users: [TeamBoardUser]) -> [Filtro] {
        if users.isEmpty { return [] }
        let porAro = conteo(users)
        var out = [Filtro(aro: nil, etiqueta: "Todos", conteo: users.count, color: nil)]
        for aro in ActividadesAro.allCases {
            out.append(Filtro(aro: aro, etiqueta: aro.etiqueta, conteo: porAro[aro] ?? 0, color: aro.color))
        }
        return out
    }

    /// nil = todos.
    static func filtrar(_ users: [TeamBoardUser], _ aro: ActividadesAro?) -> [TeamBoardUser] {
        guard let aro else { return users }
        return users.filter { self.aro($0.status) == aro }
    }

    /// Reestructura 6.2 y 6.3: «Qué actividades ver», el mismo selector que la web (Todas, De campo, Administrativas,
    /// y de qué es: Proyecto, Servicio, Traslado, Tarea). Deja a las personas con al menos una actividad abierta de esa clase.
    static func filtrar(_ users: [TeamBoardUser], clase: ClaseDeActividad) -> [TeamBoardUser] {
        guard clase != .todas else { return users }
        return users.filter { ($0.openActivities ?? []).contains(where: clase.coincide) }
    }

    /// Cuántas actividades abiertas hay de cada clase; vacío si la API aún no manda `clase` (el selector no sale).
    static func cuentasPorClase(_ users: [TeamBoardUser]) -> [(clase: ClaseDeActividad, cuantas: Int)] {
        let abiertas = users.flatMap { $0.openActivities ?? [] }
        guard abiertas.contains(where: { $0.clase != nil || $0.vertiente != nil || $0.deQueEs != nil }) else { return [] }
        return ClaseDeActividad.allCases.map { c in (c, abiertas.filter(c.coincide).count) }
    }

    /// Las dos etiquetas de la actividad de la tarjeta, como la web: «De campo» o «Administrativa», y de qué es.
    static func etiquetas(_ user: TeamBoardUser) -> [String] {
        guard let a = user.openActivities?.first else { return [] }
        var out: [String] = []
        switch a.clase?.uppercased() {
        case "CAMPO": out.append("De campo")
        case "ADMINISTRATIVA": out.append("Administrativa")
        default: break
        }
        if let de = ClaseDeActividad.deQueEs(a) { out.append(de.etiqueta) }
        return out
    }

    /// Dónde vive la actividad que se ve en la tarjeta («Proyecto IPADE»); nil si no lo dice.
    static func lugar(_ user: TeamBoardUser) -> String? {
        ActividadesTexto.limpio(user.openActivities?.first?.lugar)
    }
}

/// Las maneras de ver las actividades del equipo (web `VER_ACTIVIDADES`): tipo de trabajo y de qué es.
enum ClaseDeActividad: String, CaseIterable, Identifiable {
    case todas, campo, administrativas, proyecto, servicio, comercial, traslado, tarea

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .todas: return "Todas"
        case .campo: return "De campo"
        case .administrativas: return "Administrativas"
        case .proyecto: return "Proyecto"
        case .servicio: return "Servicio"
        case .comercial: return "Comercial"
        case .traslado: return "Traslado"
        case .tarea: return "Interna"
        }
    }

    /// De qué es: lo que dice la API o, con una API anterior, lo que sale de la vertiente (Operativo = Tarea).
    static func deQueEs(_ a: TeamBoardOpenActivity) -> ClaseDeActividad? {
        switch (a.deQueEs ?? a.vertiente)?.uppercased() {
        case "PROYECTO": return .proyecto
        case "SERVICIO": return .servicio
        case "COMERCIAL": return .comercial
        case "TRASLADO": return .traslado
        case "TAREA", "INTERNO", "NINGUNO", "OPERATIVO": return .tarea
        default: return nil
        }
    }

    func coincide(_ a: TeamBoardOpenActivity) -> Bool {
        switch self {
        case .todas: return true
        case .campo: return a.clase?.uppercased() == "CAMPO"
        case .administrativas: return a.clase?.uppercased() == "ADMINISTRATIVA"
        case .proyecto, .servicio, .comercial, .traslado, .tarea: return Self.deQueEs(a) == self
        }
    }
}

// MARK: - KPI de una persona (Android `BoardKpis`)

enum ActividadesKpis {
    struct Tile: Hashable {
        let etiqueta: String
        let valor: String
        let pie: String
        let color: Color
    }

    /// Debajo de esto el número dice algo: rojo. Arriba de `pctBueno`, verde.
    static let pctMalo = 60.0
    static let pctBueno = 85.0

    static func pct(_ value: Double?) -> String {
        guard let value, value.isFinite else { return "—" }
        return NxFormat.percent(Int(value.rounded()))
    }

    static func colorPct(_ value: Double?) -> Color {
        guard let value, value.isFinite else { return NxColors.neutralText }
        if value >= pctBueno { return NxColors.successText }
        if value >= pctMalo { return NxColors.warningText }
        return NxColors.dangerText
    }

    /// «4/6» · «—» cuando no hay nada que contar.
    static func razon(_ hechas: Int?, _ total: Int?) -> String {
        if hechas == nil && total == nil { return "—" }
        return "\(hechas ?? 0)/\(total ?? 0)"
    }

    /// Solo las que dicen algo: siete tarjetas con «—» empujaban «Asignar actividad» fuera de la pantalla.
    static func conDato(_ tiles: [Tile]) -> [Tile] {
        tiles.filter { $0.valor != "—" && $0.valor != "0/0" }
    }

    static func rechazadasTexto(_ rechazadas: Int?) -> String {
        guard let rechazadas else { return "de lo asignado" }
        if rechazadas <= 0 { return "ninguna rechazada" }
        return rechazadas == 1 ? "1 rechazada" : "\(rechazadas) rechazadas"
    }

    /// Con menos de una hora de jornada el porcentaje no dice nada: «7 min de 7 min» salía como 100 % en verde.
    static let minutosParaMedir = 60.0

    static func productividad(_ pct: Double?, asistidos: Double?) -> Double? {
        if let asistidos, asistidos < minutosParaMedir { return nil }
        return pct
    }

    /// Vacío cuando el API todavía no manda KPI: la rejilla no se pinta.
    static func tiles(_ kpis: TeamBoardKpis?) -> [Tile] {
        guard let k = kpis else { return [] }
        return [
            Tile(
                etiqueta: "A tiempo",
                valor: pct(k.aTiempoPct?.value),
                pie: razon(k.aTiempo, k.cerradas) + " cerradas",
                color: colorPct(k.aTiempoPct?.value)
            ),
            Tile(
                etiqueta: "Eficiencia",
                valor: pct(k.eficienciaPct?.value),
                pie: "plan \(ActividadesTexto.minutosPizarra(k.minutosPlan?.value)) · "
                    + "real \(ActividadesTexto.minutosPizarra(k.minutosReales?.value))",
                color: colorPct(k.eficienciaPct?.value)
            ),
            Tile(
                etiqueta: "Productividad",
                valor: pct(productividad(k.productividadPct?.value, asistidos: k.minutosAsistidos?.value)),
                pie: "\(ActividadesTexto.minutosPizarra(k.minutosEnActividad?.value)) de "
                    + ActividadesTexto.minutosPizarra(k.minutosAsistidos?.value),
                color: colorPct(productividad(k.productividadPct?.value, asistidos: k.minutosAsistidos?.value))
            ),
            Tile(
                etiqueta: "Cerradas",
                valor: razon(k.cerradas, k.asignadas),
                pie: rechazadasTexto(k.rechazadas),
                color: NxColors.infoText
            ),
        ]
    }
}
