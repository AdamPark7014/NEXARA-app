import Foundation

/// Textos y candados de «Control de la semana». El dinero lo calcula el servidor. Espejo de `ControlSemanaRules.kt`.
enum ControlSemanaReglas {
    /// Los mismos que acepta el servidor.
    static let lugares = ["Oficina", "Foráneo", "Descanso", "Guardia", "Vacaciones", "Permiso", "Falta justificada", "Falta"]

    static func centavos(_ v: Double?) -> Int { Int(((v ?? 0) * 100).rounded()) }

    static func cerrada(_ c: ControlSemana) -> Bool { (c.semana?.estado ?? "").uppercased().hasPrefix("CERRAD") }

    static func estado(_ c: ControlSemana) -> String {
        if cerrada(c) { return c.semana?.cerradaPor?.nombre.map { "Cerrada por \($0)" } ?? "Semana cerrada" }
        guard let quien = c.semana?.reabiertaPor?.nombre else { return "Abierta: todavía se puede corregir" }
        let motivo = c.semana?.reabiertaMotivo ?? ""
        return motivo.isEmpty ? "Reabierta por \(quien)" : "Reabierta por \(quien): \(motivo)"
    }

    static func tiempo(_ horas: Double?) -> String {
        let min = Int(((horas ?? 0) * 60).rounded())
        let h = min / 60
        let m = min % 60
        if h == 0 { return "\(m) min" }
        return m == 0 ? "\(h) h" : "\(h) h \(m) min"
    }

    static func detalleDia(_ d: DiaControl) -> String {
        let entrada = d.entrada ?? ""
        let salida = d.salida ?? ""
        let base: String
        if entrada.isEmpty, d.lugar == "Descanso", d.falta != true {
            // «Sin registro» en su descanso sonaba a que le faltaba algo.
            if let festivo = d.festivo {
                let nombre = limpio(festivo.nombre ?? "")
                base = nombre.isEmpty ? "Festivo" : "Festivo: \(nombre)"
            } else {
                base = "No le tocaba trabajar"
            }
        } else if entrada.isEmpty, d.porDecidir == true {
            base = "Sin checada · RH decide si es falta"
        } else if entrada.isEmpty {
            base = "Sin registro"
        } else if salida.isEmpty {
            base = "Entró \(entrada), sin salida"
        } else {
            base = "\(entrada) a \(salida) · \(tiempo(d.horas))"
        }
        guard d.lugarOrigen == "manual" else { return base }
        let quien = d.ajuste?.por ?? ""
        return "\(base) · Lo cambió \(quien.isEmpty ? "alguien del equipo" : quien)"
    }

    static func porAceptar(_ f: FilaControl) -> [DescuentoControl] {
        (f.descuentos ?? []).filter { $0.sugerido == true && $0.aceptado != true }
    }

    static func detalleDescuento(_ d: DescuentoControl) -> String {
        if d.sugerido != true { return "Agregado a mano" }
        return d.aceptado == true ? "Sugerido, ya aceptado" : "Sugerido: no resta hasta aceptarlo"
    }

    /// La semana en una línea: «9 personas · 28 faltas · 320 h trabajadas · 2 descuentos por aceptar».
    static func resumenEquipo(_ filas: [FilaControl]) -> String {
        let porDecidir = filas.reduce(0) { $0 + sinDecidir($1) }
        let faltas = filas.reduce(0) { $0 + ($1.faltas ?? 0) } - porDecidir
        let horas = filas.filter { !($0.dias ?? []).isEmpty }.reduce(0.0) { $0 + ($1.horasTotales ?? 0) }
        let pendientes = filas.reduce(0) { $0 + porAceptar($1).count }
        var partes = [filas.count == 1 ? "1 persona" : "\(filas.count) personas"]
        if faltas > 0 || porDecidir == 0 { partes.append(faltas == 0 ? "sin faltas" : faltas == 1 ? "1 falta" : "\(faltas) faltas") }
        if porDecidir > 0 { partes.append("\(porDecidir) por decidir") }
        if horas > 0 { partes.append("\(tiempo(horas)) trabajadas") }
        if pendientes > 0 { partes.append(pendientes == 1 ? "1 descuento por aceptar" : "\(pendientes) descuentos por aceptar") }
        return partes.joined(separator: " · ")
    }

    /// Días sin registro que nadie ha decidido: todavía no son faltas.
    private static func sinDecidir(_ f: FilaControl) -> Int {
        let dias = (f.dias ?? []).filter { $0.falta == true && $0.porDecidir == true }.count
        return min(dias, f.faltas ?? 0)
    }

    static func faltaDecidir(_ f: FilaControl) -> Bool { sinDecidir(f) > 0 }

    /// Para cerrar la semana: primero la gente con algo por decidir; el resto, en el orden del servidor.
    static func porDecidirPrimero(_ filas: [FilaControl]) -> [FilaControl] {
        filas.filter { faltaDecidir($0) } + filas.filter { !faltaDecidir($0) }
    }

    /// Quien faltó va primero, luego lo que falta decidir: es lo que RH viene a revisar. Sin los vacíos.
    static func porFaltas(_ filas: [FilaControl]) -> [(titulo: String, filas: [FilaControl])] {
        let conFalta = filas.filter { ($0.faltas ?? 0) > sinDecidir($0) }
        let resto = filas.filter { ($0.faltas ?? 0) <= sinDecidir($0) }
        let porDecidir = resto.filter { sinDecidir($0) > 0 }
        // Quien no checa entrada no «cumplió sin faltas»: no hay con qué saberlo.
        let sinFalta = resto.filter { sinDecidir($0) == 0 && $0.noRegistraEntrada != true }
        let noChecan = resto.filter { sinDecidir($0) == 0 && $0.noRegistraEntrada == true }
        let todos: [(titulo: String, filas: [FilaControl])] = [("Con faltas", conFalta), ("Por decidir", porDecidir), ("Sin faltas", sinFalta), ("No checan entrada", noChecan)]
        return todos.filter { !$0.filas.isEmpty }
    }

    /// Lo que se lee a la derecha del día. Una falta sin decidir todavía no es falta.
    static func lugar(_ d: DiaControl) -> String {
        if d.porDecidir == true { return "Por decidir" }
        if d.festivo != nil, d.lugar == "Descanso" { return "Festivo" }
        return d.lugar ?? "Sin dato"
    }

    /// «Faltó lun y mié · sin checada mar, por decidir»: qué días, que es lo que RH corrige. nil si no vienen los días o son más de cinco.
    static func diasDeFalta(_ f: FilaControl) -> String? {
        let lector = DateFormatter()
        lector.locale = Locale(identifier: "en_US_POSIX")
        lector.timeZone = TimeZone(identifier: "UTC")
        lector.dateFormat = "yyyy-MM-dd"
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "UTC") ?? .current
        let semana = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
        let dias: [(dia: String, porDecidir: Bool)] = (f.dias ?? []).filter { $0.falta == true }.compactMap { d in
            guard let dia = lector.date(from: String((d.fecha ?? "").prefix(10))) else { return nil }
            return (semana[calendario.component(.weekday, from: dia) - 1], d.porDecidir == true)
        }
        guard !dias.isEmpty, dias.count <= 5, dias.count == (f.faltas ?? 0) else { return nil }
        let decididas = dias.filter { !$0.porDecidir }.map(\.dia)
        let sinDecidir = dias.filter(\.porDecidir).map(\.dia)
        var partes: [String] = []
        if !decididas.isEmpty { partes.append("Faltó " + enLista(decididas)) }
        if !sinDecidir.isEmpty { partes.append("sin checada " + enLista(sinDecidir) + ", por decidir") }
        let texto = partes.joined(separator: " · ")
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    private static func enLista(_ dias: [String]) -> String {
        guard let ultimo = dias.last, dias.count > 1 else { return dias.first ?? "" }
        return dias.dropLast().joined(separator: ", ") + " y " + ultimo
    }

    static func resumenPersona(_ f: FilaControl) -> String {
        let faltas = f.faltas ?? 0
        let pendientes = porAceptar(f).count
        let enCero: String = f.noRegistraEntrada == true ? "No registra entrada" : "Sin faltas"
        let cuenta: String = faltas == 0 ? enCero : faltas == 1 ? "1 falta" : "\(faltas) faltas"
        var partes: [String] = [diasDeFalta(f) ?? cuenta]
        // A contabilidad el servidor no le manda los días: sin ellos «0 min» sería falso.
        if !(f.dias ?? []).isEmpty, (f.horasTotales ?? 0) > 0 { partes.append("\(tiempo(f.horasTotales)) trabajadas") }
        if pendientes > 0 { partes.append(pendientes == 1 ? "1 descuento por aceptar" : "\(pendientes) descuentos por aceptar") }
        return partes.joined(separator: " · ")
    }

    static func faltaDescuento(concepto: String, importe: String) -> String? {
        if limpio(concepto).count < 3 { return "Escribe de qué es el descuento" }
        return (Dinero.parsearCentavos(importe) ?? 0) <= 0 ? "Escribe cuánto se descuenta" : nil
    }

    static func faltaAjuste(importe: String, motivo: String) -> String? {
        if (Dinero.parsearCentavos(importe) ?? 0) <= 0 { return "Escribe de cuánto es el ajuste" }
        return limpio(motivo).count < 5 ? "Escribe el motivo (mínimo 5 letras)" : nil
    }

    static func faltaReabrir(_ motivo: String) -> String? {
        limpio(motivo).count < 10 ? "Explica por qué se reabre (mínimo 10 letras)" : nil
    }

    /// Lo que va a pasar al cerrar, antes de confirmarlo.
    static func textoCierre(_ filas: [FilaControl]) -> String {
        let conPago = filas.filter { $0.pago?.id != nil }.count
        let nuevos = filas.filter { $0.pago?.id == nil && centavos($0.total) > 0 }
        let sinMonto = filas.count - conPago - nuevos.count
        let extra = filas.reduce(0) { $0 + ($1.extrasMinutosPendientes ?? 0) }
        let sugeridos = filas.reduce(0) { $0 + porAceptar($1).count }
        let total = Dinero.pesos(nuevos.reduce(0) { $0 + centavos($1.total) })
        var partes: [String] = []
        let sinDecidir = filas.reduce(0) { $0 + ($1.dias ?? []).filter { $0.porDecidir == true }.count }
        if sinDecidir > 0 { partes.append(sinDecidir == 1 ? "Hay 1 falta por decidir." : "Hay \(sinDecidir) faltas por decidir.") }
        switch nuevos.count {
        case 0: partes.append("No se crea ningún pago nuevo.")
        case 1: partes.append("Se crea 1 pago en borrador por \(total).")
        default: partes.append("Se crean \(nuevos.count) pagos en borrador por \(total).")
        }
        if conPago > 0 { partes.append("\(personas(conPago)) ya \(conPago == 1 ? "tiene" : "tienen") su pago: no se duplica.") }
        if sinMonto > 0 { partes.append("\(personas(sinMonto)) sin monto a pagar.") }
        if extra > 0 { partes.append("\(tiempo(Double(extra) / 60)) extra sin aprobar no entran.") }
        if sugeridos == 1 { partes.append("1 descuento sugerido sin aceptar no se aplica.") }
        if sugeridos > 1 { partes.append("\(sugeridos) descuentos sugeridos sin aceptar no se aplican.") }
        partes.append("Después ya no se puede corregir, salvo que se reabra con un motivo.")
        return partes.joined(separator: " ")
    }

    static func resultadoCierre(_ r: CierreSemana) -> String {
        let creados = r.creados ?? 0
        let actualizados = r.actualizados ?? 0
        let errores = r.errores ?? 0
        var partes: [String] = []
        switch creados {
        case 0: partes.append("Semana cerrada, sin pagos nuevos.")
        case 1: partes.append("Semana cerrada: se creó 1 pago en borrador.")
        default: partes.append("Semana cerrada: se crearon \(creados) pagos en borrador.")
        }
        if actualizados == 1 { partes.append("1 borrador que ya existía se actualizó.") }
        if actualizados > 1 { partes.append("\(actualizados) borradores que ya existían se actualizaron.") }
        if errores > 0 { partes.append("\(personas(errores)) con error: revisa la lista de pagos.") }
        return partes.joined(separator: " ")
    }

    static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func personas(_ n: Int) -> String { n == 1 ? "1 persona" : "\(n) personas" }
}
