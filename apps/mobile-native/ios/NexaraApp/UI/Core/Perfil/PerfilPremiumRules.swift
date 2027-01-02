import Foundation

// MARK: - Perfil premium (20-12-2026): reglas puras
//
// Todo lo que el Perfil decide sin pintar nada: el mes de «Mis números», qué se enseña y qué no, los avisos agrupados, los
// equipos con sesión y sus mensajes, la contraseña (por campo, con bloqueo) y la foto. Sin SwiftUI, para probarlo sin
// pantalla (`PerfilPremiumRulesTests`). Espejo de `PerfilPremiumRules.kt` de Android, con los MISMOS textos de error.
// La regla de negocio es del API: aquí nada se recalcula.

enum PerfilPremiumRules {

    // MARK: Mes de «Mis números»

    /// El primer mes que el API deja consultar (`PRIMER_MES_CONSULTABLE`).
    static let primerMes = "2020-01"

    static let nombresDeMes = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    /// `AAAA-MM` y su año y mes; `nil` si no es un mes real.
    static func partes(_ mes: String?) -> (anio: Int, mes: Int)? {
        guard let mes else { return nil }
        let trozos = mes.split(separator: "-", omittingEmptySubsequences: false)
        guard trozos.count == 2, trozos[0].count == 4, trozos[1].count == 2 else { return nil }
        let soloDigitos = trozos.allSatisfy { trozo in trozo.allSatisfy { $0.isASCII && $0.isNumber } }
        guard soloDigitos, let anio = Int(trozos[0]), let numero = Int(trozos[1]), numero >= 1, numero <= 12 else { return nil }
        return (anio, numero)
    }

    static func mesValido(_ mes: String?) -> Bool { partes(mes) != nil }

    private static func claveDeMes(anio: Int, mes: Int) -> String {
        let a = String(anio)
        let relleno = String(repeating: "0", count: max(0, 4 - a.count))
        return relleno + a + "-" + (mes < 10 ? "0\(mes)" : "\(mes)")
    }

    /// `AAAA-MM` del mes de `fecha` en el calendario dado (el de México).
    static func mesDe(_ fecha: Date, calendario: Calendar) -> String {
        let c = calendario.dateComponents([.year, .month], from: fecha)
        return claveDeMes(anio: c.year ?? 1970, mes: c.month ?? 1)
    }

    /// El mes anterior, o `nil` si ya no hay datos antes (el API contesta 400).
    static func mesAnterior(_ mes: String) -> String? {
        guard let p = partes(mes) else { return nil }
        let anterior = p.mes == 1 ? claveDeMes(anio: p.anio - 1, mes: 12) : claveDeMes(anio: p.anio, mes: p.mes - 1)
        return anterior >= primerMes ? anterior : nil
    }

    /// El mes siguiente, o `nil` si todavía no llega (el API contesta 400 «Ese mes todavía no llega.»).
    static func mesSiguiente(_ mes: String, mesActual: String) -> String? {
        guard let p = partes(mes) else { return nil }
        let siguiente = p.mes == 12 ? claveDeMes(anio: p.anio + 1, mes: 1) : claveDeMes(anio: p.anio, mes: p.mes + 1)
        return siguiente <= mesActual ? siguiente : nil
    }

    /// «diciembre» en el año de `mesActual`; «noviembre 2025» en otro año.
    static func etiquetaMes(_ mes: String, mesActual: String) -> String {
        guard let p = partes(mes) else { return mes }
        let nombre = nombresDeMes[p.mes - 1]
        if let actual = partes(mesActual), actual.anio == p.anio { return nombre }
        return "\(nombre) \(p.anio)"
    }

    // MARK: Mis números del mes

    /// Un anillo de «Mis números»: la cifra grande al centro, su título, su pie y cuánto del anillo se llena (0 a 1).
    struct NumeroMes: Equatable, Identifiable {
        let clave: String
        let valor: String
        let titulo: String
        let pie: String
        let fraccion: Double
        var id: String { clave }
    }

    /// `seMide: false` (dirección, RH externa…) y cualquier bloque nulo: no se pintan ceros, no hay tarjeta. Sin el campo
    /// (servidor viejo) se pinta lo que venga.
    static func seMide(_ r: MiResumenMes) -> Bool {
        r.seMide != false && (r.horas != nil || r.puntualidad != nil || r.actividades != nil)
    }

    /// «112» · «98.5»: un decimal solo si hace falta (en México el separador es el punto).
    static func formatoHoras(_ horas: Double) -> String {
        guard horas.isFinite, horas > 0 else { return "0" }
        let decimas = Int((horas * 10).rounded())
        let entero = decimas / 10
        let resto = decimas % 10
        return resto == 0 ? "\(entero)" : "\(entero).\(resto)"
    }

    /// La cifra del mes va en horas. En la primera hora dice «<1»: en minutos competía con «Tu semana», que redondea
    /// distinto («15 min» arriba y «14 min» abajo, el mismo rato).
    static func horasTrabajadas(_ horas: Double, minutos: Int? = nil) -> String {
        if let minutos { return (1..<60).contains(minutos) ? "<1" : formatoHoras(horas) }
        return horas > 0 && horas < 1 ? "<1" : formatoHoras(horas)
    }

    /// Con menos días checados que estos no se califica a nadie: un «100 %» o un «0 %» de un día no dice nada.
    private static let diasParaCalificar = 3

    /// La puntualidad es de los días que sí checó; los que no, se dicen aparte: «5 %» por 19 días sin checar acusaba de
    /// llegar tarde a quien no llegó tarde.
    static func pieDePuntualidad(_ p: MiResumenMes.Puntualidad) -> String {
        let checados = p.puntuales + p.retardos
        let base = "\(p.puntuales) de \(checados) \(checados == 1 ? "día" : "días")"
        let sinChecar = p.esperados - checados
        return sinChecar > 0 ? "\(base) · \(diasSinChecar(sinChecar))" : base
    }

    /// Con «días»: «11 sin checar» a secas no se sabía de qué hablaba.
    private static func diasSinChecar(_ n: Int) -> String { n == 1 ? "1 día sin checar" : "\(n) días sin checar" }

    /// El porcentaje a enseñar; `nil` = aún no hay con qué calificar, o faltan más días de los que checó: «100 %» con 11 sin
    /// checar engaña.
    static func pctDePuntualidad(_ p: MiResumenMes.Puntualidad) -> Int? {
        let checados = p.puntuales + p.retardos
        return checados < diasParaCalificar || p.esperados - checados > checados ? nil : porcentaje(Double(p.puntuales), Double(checados))
    }

    private static func porcentaje(_ parte: Double, _ todo: Double) -> Int {
        todo > 0 ? Int((parte / todo * 100).rounded()) : 0
    }

    private static func acotar(_ valor: Double) -> Double { min(max(valor, 0), 1) }

    static func numeros(_ r: MiResumenMes) -> [NumeroMes] {
        guard seMide(r) else { return [] }
        var salida: [NumeroMes] = []
        if let h = r.horas {
            if h.plan > 0 {
                let pct = h.pctDelMes ?? porcentaje(h.trabajadas, h.plan)
                salida.append(
                    NumeroMes(
                        clave: "horas",
                        valor: horasTrabajadas(h.trabajadas, minutos: h.trabajadasMin),
                        titulo: "Horas",
                        pie: "de \(formatoHoras(h.plan)) h del mes",
                        fraccion: acotar(Double(pct) / 100)
                    )
                )
            } else {
                // Sin jornada fija (dirección 24/7 que sí se mide): no hay «de cuántas», no se inventa un anillo.
                salida.append(
                    NumeroMes(
                        clave: "horas",
                        valor: horasTrabajadas(h.trabajadas, minutos: h.trabajadasMin),
                        titulo: "Horas",
                        pie: "trabajadas en el mes",
                        fraccion: 0
                    )
                )
            }
        }
        // Sin horario fijo no hay hora a la que llegar tarde: «aún sin días que medir» junto a 74.9 h se contradecía.
        let sinHorario = (r.puntualidad?.esperados ?? 0) == 0 && (r.horas.map { $0.plan <= 0 && $0.trabajadas > 0 } ?? false)
        if let p = r.puntualidad, !sinHorario {
            // Sin una sola hora registrada no hay puntualidad que medir: «0 %» acusaba a quien no checa.
            let sinChecadas = p.puntuales == 0 && (r.horas.map { $0.trabajadas <= 0 } ?? false)
            if let pct = pctDePuntualidad(p), !sinChecadas {
                salida.append(
                    NumeroMes(
                        clave: "puntualidad",
                        valor: "\(pct)%",
                        titulo: "Puntualidad",
                        pie: pieDePuntualidad(p),
                        fraccion: acotar(Double(pct) / 100)
                    )
                )
            } else {
                let checados = p.puntuales + p.retardos
                let hayDias = !sinChecadas && checados > 0 && p.esperados > 0
                let sinChecar = max(p.esperados - checados, 0)
                // Sin porcentaje, el hecho: «10 de 10 días a tiempo». Una raya junto a «10 de 10 días» se leía como que no había
                // dato, y «0 de 1 · puntualidad · a tiempo» se leía a saltos: la cifra y su renglón dicen la frase entera.
                let aTiempo = checados == 1 ? "Día a tiempo" : "Días a tiempo"
                let faltan = sinChecar > 0 ? diasSinChecar(sinChecar) : ""
                salida.append(
                    NumeroMes(
                        clave: "puntualidad",
                        valor: hayDias ? "\(p.puntuales) de \(checados)" : "—",
                        titulo: hayDias ? aTiempo : "Puntualidad",
                        pie: hayDias ? faltan : "aún sin días que medir",
                        fraccion: 0
                    )
                )
            }
        }
        if let a = r.actividades {
            if a.medidas <= 0 {
                salida.append(
                    NumeroMes(
                        clave: "actividades",
                        // Solo cuenta lo entregado y lo vencido: con una para hoy, «0 con plazo este mes» era falso.
                        valor: "—",
                        titulo: "Actividades",
                        pie: "aún sin entregas que medir",
                        fraccion: 0
                    )
                )
            } else {
                salida.append(
                    NumeroMes(
                        clave: "actividades",
                        valor: "\(a.terminadas)",
                        titulo: a.terminadas == 1 ? "Actividad" : "Actividades",
                        pie: "de \(a.medidas) con plazo",
                        fraccion: acotar(Double(a.terminadas) / Double(a.medidas))
                    )
                )
            }
        }
        return salida
    }

    /// La línea bajo los anillos: cómo van las actividades del mes. `nil` si no hay nada que decir.
    static func detalleActividades(_ r: MiResumenMes) -> String? {
        guard let a = r.actividades, a.medidas > 0 else { return nil }
        if a.tarde == 0 && a.sinEntregar == 0 { return "Actividades del mes: todas a tiempo." }
        var partes: [String] = []
        if a.aTiempo > 0 { partes.append("\(a.aTiempo) a tiempo") }
        if a.tarde > 0 { partes.append("\(a.tarde) con retraso") }
        if a.sinEntregar > 0 { partes.append(a.sinEntregar == 1 ? "1 sin entregar" : "\(a.sinEntregar) sin entregar") }
        return partes.joined(separator: " · ")
    }

    /// Lo que lee VoiceOver de los tres anillos en una sola frase.
    static func descripcionNumeros(_ numeros: [NumeroMes]) -> String {
        var frases: [String] = []
        for n in numeros {
            // «<1» se lee «menos de 1»; sin renglón de abajo no queda una coma colgando.
            let valor = n.valor.replacingOccurrences(of: "<", with: "menos de ")
            frases.append(n.pie.isEmpty ? "\(n.titulo): \(valor)" : "\(n.titulo): \(valor), \(n.pie)")
        }
        return frases.joined(separator: ". ")
    }

    // MARK: Un solo aviso

    /// Sin señal fallan todas las lecturas a la vez. Cuando el perfil ya dice que no cargó, las secciones que tampoco
    /// llegaron no repiten su aviso ni su «Reintentar»: el del perfil las vuelve a pedir todas. Mientras el perfil sigue
    /// cargando tampoco lo pintan: saldría un instante y se quitaría al llegar el aviso del perfil.
    static func unSoloAviso(cargando: Bool, errorDelPerfil: String?) -> Bool {
        if cargando { return true }
        guard let errorDelPerfil else { return false }
        return !errorDelPerfil.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// «Guardar cambios» manda TODOS los campos y el servidor guarda vacío lo que llega vacío. Sin haber leído el perfil
    /// (no cargó, o sigue cargando) no se guarda: borraría teléfono, CURP, RFC y domicilio.
    static func puedeGuardarDatos(leido: Bool, cargando: Bool, guardando: Bool, errorDeCarga: String?) -> Bool {
        let sinError = (errorDeCarga ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return leido && !cargando && !guardando && sinError
    }

    // MARK: Cabecera

    /// El anillo de la foto: «perfil completo» de 0 a 1 (los 7 campos que cuenta la web).
    static func fraccionPerfil(_ porcentaje: Int) -> Double { acotar(Double(porcentaje) / 100) }

    /// «En jornada · 08:52» si ya entró y no ha salido; `nil` si no (no se inventa un estado).
    static func chipJornada(entrada: String?, salida: String?) -> String? {
        guard let entrada, !entrada.isEmpty else { return nil }
        if let salida, !salida.isEmpty { return "Jornada cerrada · \(salida)" }
        return "En jornada · \(entrada)"
    }

    /// «N.º 0142»; sin número («Sin asignar», «—», vacío) no hay chip.
    static func chipNumeroEmpleado(_ numero: String?) -> String? {
        guard let limpio = numero?.trimmingCharacters(in: .whitespacesAndNewlines), !limpio.isEmpty else { return nil }
        if limpio == "—" || limpio.lowercased() == "sin asignar" { return nil }
        return "N.º \(limpio)"
    }

    // MARK: Avisos y No molestar

    struct AvisoFila: Equatable, Identifiable {
        let clave: String
        let titulo: String
        let descripcion: String?
        let activo: Bool
        var id: String { clave }
    }

    struct GrupoAvisos: Equatable, Identifiable {
        let clave: String
        let titulo: String
        let filas: [AvisoFila]
        var id: String { clave }
    }

    private static let titulosDeGrupo = [
        "actividades": "Actividades",
        "chat": "Chat",
        "aprobaciones": "Aprobaciones y pagos",
    ]

    /// Las categorías del API en sus grupos, en el orden en que vienen. Sin título propio, el de la clave o «Otros avisos».
    static func agrupar(_ avisos: MiAvisos) -> [GrupoAvisos] {
        var orden: [String] = []
        var filasPorGrupo: [String: [AvisoFila]] = [:]
        var titulos: [String: String] = [:]
        for c in avisos.categorias {
            if filasPorGrupo[c.grupo] == nil {
                orden.append(c.grupo)
                filasPorGrupo[c.grupo] = []
            }
            filasPorGrupo[c.grupo]?.append(
                AvisoFila(clave: c.clave, titulo: c.titulo, descripcion: c.descripcion, activo: c.activo)
            )
            if let t = c.grupoTitulo, titulos[c.grupo] == nil { titulos[c.grupo] = t }
        }
        return orden.map { grupo in
            GrupoAvisos(
                clave: grupo,
                titulo: titulos[grupo] ?? titulosDeGrupo[grupo] ?? "Otros avisos",
                filas: filasPorGrupo[grupo] ?? []
            )
        }
    }

    /// `HH:MM` de 00:00 a 23:59.
    static func horaValida(_ hhmm: String?) -> Bool {
        guard let hhmm, hhmm.count == 5 else { return false }
        let letras = Array(hhmm)
        guard letras[2] == ":" else { return false }
        let digitos = [letras[0], letras[1], letras[3], letras[4]]
        guard digitos.allSatisfy({ $0.isASCII && $0.isNumber }) else { return false }
        guard let h = Int(String(letras[0...1])), let m = Int(String(letras[3...4])) else { return false }
        return h <= 23 && m <= 59
    }

    /// «07:05» a partir de la hora y el minuto de un selector.
    static func hhmm(hora: Int, minuto: Int) -> String {
        let h = min(max(hora, 0), 23)
        let m = min(max(minuto, 0), 59)
        return (h < 10 ? "0\(h)" : "\(h)") + ":" + (m < 10 ? "0\(m)" : "\(m)")
    }

    static func horaDe(_ hhmm: String?) -> Int {
        guard let hhmm, horaValida(hhmm) else { return 0 }
        return Int(hhmm.prefix(2)) ?? 0
    }

    static func minutoDe(_ hhmm: String?) -> Int {
        guard let hhmm, horaValida(hhmm) else { return 0 }
        return Int(hhmm.suffix(2)) ?? 0
    }

    /// El API rechaza `desde == hasta`: se dice aquí, antes de mandar. `nil` = vale.
    static func errorHorario(desde: String?, hasta: String?) -> String? {
        if !horaValida(desde) || !horaValida(hasta) { return "Elige una hora válida." }
        if desde == hasta { return "La hora de inicio y la de fin no pueden ser la misma." }
        return nil
    }

    /// ¿El horario cruza la medianoche (21:00 a 07:00)? Se aclara en la nota de la pantalla.
    static func cruzaMedianoche(desde: String, hasta: String) -> Bool {
        horaValida(desde) && horaValida(hasta) && hasta < desde
    }

    /// «21:00 a 07:00».
    static func rangoSilencio(_ nm: MiNoMolestar?) -> String {
        "\(nm?.desde ?? "21:00") a \(nm?.hasta ?? "07:00")"
    }

    /// El subtítulo de «Avisos» en la lista de Preferencias.
    static func resumenAvisos(_ avisos: MiAvisos?) -> String {
        guard let avisos else { return "Actividades, chat y aprobaciones" }
        let apagados = avisos.categorias.filter { !$0.activo }.count
        let silencio = avisos.noMolestar.activo
        if apagados == 0 && !silencio { return "Todos encendidos" }
        let textoApagados = apagados == 1 ? "1 apagado" : "\(apagados) apagados"
        if apagados > 0 && silencio { return "\(textoApagados) · silencio \(rangoSilencio(avisos.noMolestar))" }
        if apagados > 0 { return textoApagados }
        return "Silencio \(rangoSilencio(avisos.noMolestar))"
    }

    /// La nota al pie: lo que el servidor dice que no se puede apagar (`siempre`). No promete lo que el API no hace.
    static func notaSiempreSuena(_ avisos: MiAvisos?) -> String {
        let titulos = (avisos?.siempre ?? []).filter { !$0.isEmpty }
        if titulos.isEmpty { return "Las llamadas y las alertas de seguridad siempre suenan." }
        let minusculas = titulos.map { minusculaInicial($0) }
        let texto: String
        if minusculas.count == 1 {
            texto = minusculas[0]
        } else {
            texto = minusculas.dropLast().joined(separator: ", ") + " y " + (minusculas.last ?? "")
        }
        return "Siempre suenan: \(texto)."
    }

    /// «Llamadas» → «llamadas»; «Este iPhone» → «este iPhone» (solo la primera letra).
    static func minusculaInicial(_ texto: String) -> String {
        guard let primera = texto.first else { return texto }
        return String(primera).lowercased() + String(texto.dropFirst())
    }

    static func parcheCategoria(_ clave: String, activo: Bool) -> MiAvisosParche {
        MiAvisosParche(categorias: [clave: activo], noMolestar: nil)
    }

    static func parcheNoMolestar(activo: Bool? = nil, desde: String? = nil, hasta: String? = nil) -> MiAvisosParche {
        MiAvisosParche(categorias: nil, noMolestar: MiNoMolestarParche(activo: activo, desde: desde, hasta: hasta))
    }

    /// El parche que DESHACE a `parche` sobre el estado `actual`: lo mismo que cambió, con los valores de antes. Si el servidor
    /// rechaza un cambio, solo se revierte ese (no se pisan otros interruptores que se tocaron mientras tanto).
    static func inversa(de parche: MiAvisosParche, en actual: MiAvisos) -> MiAvisosParche {
        var categorias: [String: Bool]?
        if let cambios = parche.categorias {
            var previas: [String: Bool] = [:]
            for clave in cambios.keys {
                if let c = actual.categorias.first(where: { $0.clave == clave }) { previas[clave] = c.activo }
            }
            categorias = previas
        }
        var noMolestar: MiNoMolestarParche?
        if let p = parche.noMolestar {
            noMolestar = MiNoMolestarParche(
                activo: p.activo == nil ? nil : actual.noMolestar.activo,
                desde: p.desde == nil ? nil : actual.noMolestar.desde,
                hasta: p.hasta == nil ? nil : actual.noMolestar.hasta
            )
        }
        return MiAvisosParche(categorias: categorias, noMolestar: noMolestar)
    }

    /// Lo que se ve al instante, antes de que conteste el servidor (si falla, se vuelve a lo anterior).
    static func aplicarParche(_ avisos: MiAvisos, _ parche: MiAvisosParche) -> MiAvisos {
        var nuevo = avisos
        if let cambios = parche.categorias {
            nuevo.categorias = avisos.categorias.map { c in
                guard let activo = cambios[c.clave] else { return c }
                var copia = c
                copia.activo = activo
                return copia
            }
        }
        if let p = parche.noMolestar {
            var nm = avisos.noMolestar
            if let activo = p.activo { nm.activo = activo }
            if let desde = p.desde { nm.desde = desde }
            if let hasta = p.hasta { nm.hasta = hasta }
            nuevo.noMolestar = nm
        }
        return nuevo
    }

    // MARK: Dispositivos con sesión

    enum TipoEquipo: Equatable { case movil, tablet, escritorio }

    static func tipoDeEquipo(_ d: MiDispositivo) -> TipoEquipo {
        switch d.tipo.trimmingCharacters(in: .whitespaces).lowercased() {
        case "móvil", "movil", "mobile": return .movil
        case "tablet": return .tablet
        default: return .escritorio
        }
    }

    static func simbolo(_ tipo: TipoEquipo) -> String {
        switch tipo {
        case .movil: return "iphone"
        case .tablet: return "ipad"
        case .escritorio: return "desktopcomputer"
        }
    }

    /// «ahora», «hace 5 min», «hace 3 h», «ayer», «hace 4 días», «12 dic». `nil` si la fecha no se puede leer.
    static func tiempoRelativo(_ iso: String?, ahora: Date) -> String? {
        guard let fecha = NxFormat.parseISO(iso) else { return nil }
        let segundos = ahora.timeIntervalSince(fecha)
        if segundos < 60 { return "ahora" }
        let minutos = Int(segundos / 60)
        let horas = minutos / 60
        let dias = horas / 24
        if minutos < 60 { return "hace \(minutos) min" }
        if horas < 24 { return "hace \(horas) h" }
        if dias < 2 { return "ayer" }
        if dias < 30 { return "hace \(dias) días" }
        return NxFormat.day(fecha, now: ahora)
    }

    /// La línea bajo el nombre del equipo. La sesión de este teléfono dice «Este iPhone»; las demás, su último uso y su red.
    static func lineaDispositivo(_ d: MiDispositivo, ahora: Date, esteEquipo: String = "Este iPhone") -> String {
        var partes: [String] = []
        if d.actual {
            partes.append(esteEquipo)
            partes.append("activo ahora")
        } else {
            if let uso = tiempoRelativo(d.ultimoUso, ahora: ahora) {
                partes.append(uso == "ahora" ? "Activo ahora" : "Último uso \(uso)")
            } else {
                partes.append("Sesión abierta")
            }
            if let ip = d.ip, !ip.isEmpty { partes.append("red \(ip)") }
        }
        return partes.joined(separator: " · ")
    }

    /// «Este iPhone y 1 más».
    static func resumenDispositivos(_ lista: [MiDispositivo]?, esteEquipo: String = "Este iPhone") -> String {
        guard let lista else { return "Equipos donde tienes la sesión abierta" }
        let otros = lista.filter { !$0.actual }.count
        let hayEste = lista.contains { $0.actual }
        if lista.isEmpty { return "Sin sesiones abiertas" }
        if hayEste && otros == 0 { return "Solo \(minusculaInicial(esteEquipo))" }
        if hayEste { return "\(esteEquipo) y \(otros) más" }
        if lista.count == 1 { return "1 sesión abierta" }
        return "\(lista.count) sesiones abiertas"
    }

    /// Solo se puede cerrar la sesión de OTRO equipo: la de este se cierra con «Cerrar sesión».
    static func sePuedeCerrar(_ d: MiDispositivo) -> Bool { !d.actual }

    struct MensajeCierre: Equatable {
        let texto: String
        let advertencia: Bool
    }

    /// Qué se le dice a la persona tras cerrar un equipo: doble toque, avisos que no se pudieron quitar o todo bien.
    static func mensajeCierre(nombre: String?, cierre: MiCierreDispositivo) -> MensajeCierre {
        let limpio = nombre?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let equipo = limpio.isEmpty ? "ese equipo" : limpio
        if cierre.yaCerrada {
            return MensajeCierre(texto: "La sesión de \(equipo) ya estaba cerrada.", advertencia: false)
        }
        if cierre.avisosQuitados == nil {
            return MensajeCierre(
                texto: "Cerramos la sesión de \(equipo), pero no pudimos quitar sus avisos. Vuelve a cerrarla para reintentar.",
                advertencia: true
            )
        }
        return MensajeCierre(texto: "Cerramos la sesión de \(equipo).", advertencia: false)
    }

    // MARK: Cambiar contraseña

    enum CampoContrasena: Hashable { case actual, nueva, confirmar, general }

    /// `bloqueoMinutos` ≠ nil: la cuenta quedó bloqueada (429); la pantalla no deja reintentar hasta que pase.
    struct ErrorContrasena: Equatable {
        let campo: CampoContrasena
        let mensaje: String
        var bloqueoMinutos: Int? = nil
        var intentosRestantes: Int? = nil
    }

    static let mensajePolitica = "Usa al menos 8 caracteres, con letras y números."
    static let mensajeSinConexion = "Sin conexión. Revisa tu red e inténtalo de nuevo."

    /// Misma regla de las altas (`contrasenaAceptable`): 8 a 72 caracteres, con letras y números, y ≤ 72 bytes (bcrypt).
    static func contrasenaAceptable(_ valor: String) -> Bool {
        guard valor.count >= 8, valor.count <= 72, valor.utf8.count <= 72 else { return false }
        let hayLetra = valor.unicodeScalars.contains { ($0.value >= 65 && $0.value <= 90) || ($0.value >= 97 && $0.value <= 122) }
        let hayDigito = valor.unicodeScalars.contains { $0.value >= 48 && $0.value <= 57 }
        return hayLetra && hayDigito
    }

    /// Los errores que se pueden ver sin llamar al servidor. Vacío = se puede enviar.
    static func validarContrasena(actual: String, nueva: String, confirmar: String) -> [CampoContrasena: String] {
        var errores: [CampoContrasena: String] = [:]
        if actual.isEmpty { errores[.actual] = "Escribe tu contraseña actual." }
        if nueva.isEmpty {
            errores[.nueva] = "Escribe tu contraseña nueva."
        } else if !contrasenaAceptable(nueva) {
            errores[.nueva] = mensajePolitica
        } else if nueva == actual {
            errores[.nueva] = "La contraseña nueva debe ser distinta de la actual."
        }
        if !nueva.isEmpty && confirmar != nueva {
            errores[.confirmar] = confirmar.isEmpty ? "Repite la contraseña nueva." : "No coincide con la contraseña nueva."
        }
        return errores
    }

    /// De 0 (vacía) a 3 (fuerte): solo orienta, el API decide.
    static func fuerza(_ nueva: String) -> Int {
        if nueva.isEmpty { return 0 }
        if !contrasenaAceptable(nueva) { return 1 }
        let escalares = nueva.unicodeScalars
        let variedad = [
            escalares.contains { $0.value >= 97 && $0.value <= 122 },
            escalares.contains { $0.value >= 65 && $0.value <= 90 },
            escalares.contains { $0.value >= 48 && $0.value <= 57 },
            nueva.contains { !$0.isLetter && !$0.isNumber },
        ].filter { $0 }.count
        return (nueva.count >= 12 && variedad >= 3) ? 3 : 2
    }

    static func etiquetaFuerza(_ nivel: Int) -> String {
        switch nivel {
        case 0: return ""
        case 1: return "Débil"
        case 2: return "Aceptable"
        default: return "Fuerte"
        }
    }

    /// El error de `POST me/contrasena` por campo. Un 400 NUNCA es sesión vencida: la contraseña actual mal escrita se
    /// dice junto al campo y la sesión sigue abierta. 429: bloqueo con sus minutos.
    static func errorDeContrasena(http: Int, cuerpo: String?) -> ErrorContrasena {
        let c = MiPerfilCuerpoError.leer(cuerpo)
        if http == 429 {
            let minutos = c.minutos ?? (c.code == "CUENTA_BLOQUEADA" ? 15 : nil)
            let mensaje: String
            if let minutos {
                mensaje = "Demasiados intentos. Vuelve a intentarlo en \(minutos) \(minutos == 1 ? "minuto" : "minutos")."
            } else {
                mensaje = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo."
            }
            return ErrorContrasena(campo: .general, mensaje: mensaje, bloqueoMinutos: minutos ?? 15)
        }
        switch c.code ?? "" {
        case "CONTRASENA_ACTUAL_INCORRECTA":
            var extra = ""
            if let restantes = c.intentosRestantes, restantes > 0 {
                extra = restantes == 1 ? " Te queda 1 intento." : " Te quedan \(restantes) intentos."
            }
            return ErrorContrasena(
                campo: .actual,
                mensaje: "La contraseña actual no es correcta.\(extra)",
                intentosRestantes: c.intentosRestantes
            )
        case "FALTA_CONTRASENA_ACTUAL":
            return ErrorContrasena(campo: .actual, mensaje: "Escribe tu contraseña actual.")
        case "FALTA_CONTRASENA_NUEVA":
            return ErrorContrasena(campo: .nueva, mensaje: "Escribe tu contraseña nueva.")
        case "CONTRASENA_NUEVA_DEBIL":
            return ErrorContrasena(campo: .nueva, mensaje: c.message ?? mensajePolitica)
        case "CONTRASENA_IGUAL":
            return ErrorContrasena(campo: .nueva, mensaje: "La contraseña nueva debe ser distinta de la actual.")
        default:
            break
        }
        if http == 400 {
            return ErrorContrasena(campo: .general, mensaje: c.message ?? "Revisa los datos e inténtalo de nuevo.")
        }
        if http == 401 || http == 403 {
            return ErrorContrasena(
                campo: .general,
                mensaje: "Tu cuenta no puede cambiar su contraseña desde la app."
            )
        }
        if http >= 500 && http <= 599 {
            return ErrorContrasena(campo: .general, mensaje: "El servidor no pudo guardar el cambio. Inténtalo en unos minutos.")
        }
        return ErrorContrasena(campo: .general, mensaje: c.message ?? "No se pudo cambiar la contraseña.")
    }

    /// El error de red o de API a [ErrorContrasena]: sin señal no se pierde lo escrito.
    static func errorDeContrasena(_ error: Error) -> ErrorContrasena {
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, let cuerpo): return errorDeContrasena(http: codigo, cuerpo: cuerpo)
            case .transport: return ErrorContrasena(campo: .general, mensaje: mensajeSinConexion)
            default: return ErrorContrasena(campo: .general, mensaje: "No se pudo cambiar la contraseña.")
            }
        }
        if error is MiPerfilError { return ErrorContrasena(campo: .general, mensaje: mensajeSinConexion) }
        return ErrorContrasena(campo: .general, mensaje: "No se pudo cambiar la contraseña.")
    }

    struct ResultadoContrasena: Equatable {
        let titulo: String
        let detalle: String
        let advertencia: Bool
    }

    /// La contraseña YA cambió. `sesionesCerradas: nil` no es 0 («no pudimos cerrarlas»): se muestra `avisoSesiones`.
    static func resultadoContrasena(_ r: MiCambioContrasena) -> ResultadoContrasena {
        let aviso = r.avisoSesiones?.trimmingCharacters(in: .whitespacesAndNewlines)
        let avisoUtil = (aviso?.isEmpty == false) ? aviso : nil
        let detalle: String
        if let avisoUtil {
            detalle = avisoUtil
        } else if let cerradas = r.sesionesCerradas {
            if cerradas == 0 {
                detalle = "No había otras sesiones abiertas."
            } else if cerradas == 1 {
                detalle = "Cerramos la sesión de 1 equipo más."
            } else {
                detalle = "Cerramos las sesiones de \(cerradas) equipos más."
            }
        } else {
            detalle = "Tu contraseña cambió."
        }
        return ResultadoContrasena(titulo: "Contraseña cambiada", detalle: detalle, advertencia: avisoUtil != nil)
    }

    // MARK: Foto

    /// El tope del API (`FOTO_MAX_BYTES`): más pesa → 413.
    static let fotoMaxBytes = 8 * 1024 * 1024

    /// Lado largo al que se baja la foto antes de subirla (el API la deja en 1024 px; con margen para recortar).
    static let fotoLadoMax: Double = 1600

    /// Calidades de JPEG que se prueban, de la mejor a la más baja, hasta que la foto quepa en 8 MB.
    static let calidadesJpeg: [Double] = [0.85, 0.7, 0.55, 0.4]

    static func cabeEnLimite(_ bytes: Int) -> Bool { bytes > 0 && bytes <= fotoMaxBytes }

    /// El tamaño al que se redibuja la foto: el lado largo a lo más `ladoMax`, sin agrandar nunca.
    static func tamanoFinal(ancho: Double, alto: Double, ladoMax: Double = fotoLadoMax) -> (ancho: Double, alto: Double) {
        guard ancho > 0, alto > 0 else { return (ancho, alto) }
        let largo = max(ancho, alto)
        if largo <= ladoMax { return (ancho, alto) }
        let factor = ladoMax / largo
        return ((ancho * factor).rounded(), (alto * factor).rounded())
    }

    static func errorDeFoto(http: Int, cuerpo: String?) -> String {
        let mensaje = MiPerfilCuerpoError.leer(cuerpo).message
        if http == 413 { return "La foto pesa más de 8 MB. Elige otra o tómala de nuevo." }
        if http == 400 { return mensaje ?? "Esa imagen no se pudo usar. Elige una foto JPG, PNG o WebP." }
        if http == 401 || http == 403 { return "Tu cuenta no puede cambiar su foto desde la app." }
        if http >= 500 && http <= 599 { return "El servidor no pudo guardar la foto. Inténtalo en unos minutos." }
        return mensaje ?? "No se pudo cambiar la foto."
    }

    static func errorDeFoto(_ error: Error) -> String {
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, let cuerpo): return errorDeFoto(http: codigo, cuerpo: cuerpo)
            case .transport: return mensajeSinConexion
            default: return "No se pudo cambiar la foto."
            }
        }
        if error is MiPerfilError { return mensajeSinConexion }
        return "No se pudo cambiar la foto."
    }

    /// Lo que se le dice a quien negó el permiso de cámara o de fotos: cómo darlo, sin culparle.
    static let mensajeSinPermisoCamara = "NEXARA no tiene permiso para usar la cámara. Actívalo en Ajustes del iPhone para tomar tu foto."
    static let mensajeCamaraNoDisponible = "Este equipo no tiene cámara. Elige una foto de tu galería."
    static let mensajeFotoIlegible = "Esa imagen no se pudo usar. Elige una foto JPG, PNG o WebP."

    // MARK: Errores de lectura y de guardado

    /// El mensaje de una lectura que falló, en una frase y sin «HTTP 400».
    static func errorDeLectura(_ error: Error, quePedia: String) -> String {
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, let cuerpo):
                if codigo >= 500 && codigo <= 599 { return "No se pudo cargar \(quePedia). Inténtalo en unos minutos." }
                if codigo == 400, let mensaje = MiPerfilCuerpoError.leer(cuerpo).message { return mensaje }
                return "No se pudo cargar \(quePedia)."
            case .transport:
                return mensajeSinConexion
            default:
                return "No se pudo cargar \(quePedia)."
            }
        }
        if error is MiPerfilError { return mensajeSinConexion }
        return "No se pudo cargar \(quePedia)."
    }

    /// `403` de `resumen-mes` («Sin empresa activa.»): la tarjeta se esconde, no se muestra un error.
    static func esSinPermiso(_ error: Error) -> Bool {
        if let api = error as? ApiError, case .http(let codigo, _) = api { return codigo == 403 }
        return false
    }

    /// ¿La lectura falló por falta de señal? (para decir «Sin conexión» y no «No se pudo cargar»).
    static func esSinConexion(_ error: Error) -> Bool {
        if let api = error as? ApiError, case .transport = api { return true }
        return error is MiPerfilError
    }

    /// Un error de guardado (Avisos, cerrar equipo) en una frase.
    static func errorDeGuardado(_ error: Error, queHacia: String) -> String {
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, let cuerpo):
                if codigo >= 500 && codigo <= 599 { return "No se pudo \(queHacia). Inténtalo en unos minutos." }
                if codigo == 400 || codigo == 404, let mensaje = MiPerfilCuerpoError.leer(cuerpo).message { return mensaje }
                return "No se pudo \(queHacia)."
            case .transport:
                return "Sin conexión: no se pudo \(queHacia). Inténtalo de nuevo."
            default:
                return "No se pudo \(queHacia)."
            }
        }
        if error is MiPerfilError { return "Sin conexión: no se pudo \(queHacia). Inténtalo de nuevo." }
        return "No se pudo \(queHacia)."
    }

    // MARK: Textos de las filas de Preferencias

    /// «Face ID activado · pide a los 5 min».
    static func resumenSeguridad(bloqueoActivo: Bool, disponible: Bool, metodo: String, graciaMinutos: Int) -> String {
        if !disponible { return "Activa Face ID, huella o código en los ajustes del iPhone" }
        if !bloqueoActivo { return "Bloqueo de app apagado" }
        return "\(metodo) activado · pide a los \(graciaMinutos) min"
    }

    /// El texto que se copia para soporte: lo mínimo para ubicar un problema, sin datos personales de más.
    static func datosParaSoporte(version: String, modelo: String, sistema: String, correo: String?) -> String {
        var lineas = ["NEXARA \(version)", "Equipo: \(modelo) · iOS \(sistema)"]
        if let correo = correo?.trimmingCharacters(in: .whitespacesAndNewlines), !correo.isEmpty {
            lineas.append("Cuenta: \(correo)")
        }
        return lineas.joined(separator: "\n")
    }
}
