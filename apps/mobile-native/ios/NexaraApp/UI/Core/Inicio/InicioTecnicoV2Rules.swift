import Foundation

/// Reglas de presentación del Inicio del técnico v2 (dirección v2, 04-12-2026): la tarjeta «Ahora», la jornada en
/// una línea, los accesos rápidos, el mini-reproductor y los textos de los estados. Es el espejo de la sección
/// «Accesos rápidos del técnico», «Jornada en una línea» y «Mini-reproductor» de `InicioV2Rules.kt` de Android.
///
/// Sin pantalla: se prueba en `InicioTecnicoV2Tests`. La regla de negocio vive en la API; aquí solo se decide qué
/// se enseña y qué botón lleva cada estado. El nombre lleva «Tecnico» a propósito: `InicioV2Rules` es el del
/// Inicio de dirección y no se comparte con él.
enum InicioTecnicoV2Rules {

    /// Tipo de registro del historial de una actividad (`GET/POST expediente/Activity/:id`): ahí vive «Nota».
    static let tipoExpedienteActividad = "Activity"

    // MARK: Accesos rápidos del técnico

    /// Verbos, no sustantivos: lo que la persona viene a HACER. Cada uno abre su módulo (la API decide el resto).
    enum Acceso: String, CaseIterable, Identifiable {
        case pedirMaterial = "pedir-material"
        case pedirHerramienta = "pedir-herramienta"
        case registrarViatico = "registrar-viatico"
        // Pedir antes que cargar: sin una unidad fuera, «Cargar gasolina» no lleva a nada.
        case sacarVehiculo = "sacar-vehiculo"
        case cargarGasolina = "cargar-gasolina"
        case registrarGasto = "registrar-gasto"
        case cotizar
        case facturar
        case revisarNomina = "revisar-nomina"
        case depositarViaticos = "depositar-viaticos"
        case verVehiculos = "ver-vehiculos"
        case verPersonal = "ver-personal"
        case verTickets = "ver-tickets"
        case verProyectos = "ver-proyectos"
        case verAlmacen = "ver-almacen"
        case verDocumentos = "ver-documentos"
        case verReuniones = "ver-reuniones"
        case verIncidencias = "ver-incidencias"
        case verAsistencia = "ver-asistencia"

        var id: String { rawValue }

        /// Lo que se guarda en el teléfono y lo que identifica al acceso en las pruebas de interfaz.
        var clave: String { rawValue }

        var etiqueta: String {
            switch self {
            case .pedirMaterial: return "Pedir material"
            case .pedirHerramienta: return "Pedir herramienta"
            case .registrarViatico: return "Pedir viático"
            case .cargarGasolina: return "Cargar gasolina"
            case .sacarVehiculo: return "Pedir vehículo"
            case .registrarGasto: return "Registrar gasto"
            case .cotizar: return "Cotizar"
            case .facturar: return "Facturar"
            case .revisarNomina: return "Revisar nómina"
            case .depositarViaticos: return "Revisar viáticos"
            case .verVehiculos: return "Ver vehículos"
            case .verPersonal: return "Ver al personal"
            case .verTickets: return "Ver tickets"
            case .verProyectos: return "Ver proyectos"
            case .verAlmacen: return "Ver almacén"
            case .verDocumentos: return "Ver documentos"
            case .verReuniones: return "Ver reuniones"
            case .verIncidencias: return "Ver incidencias"
            case .verAsistencia: return "Ver asistencia"
            }
        }

        /// El módulo que abre: solo lo ve quien tiene ese módulo en «Módulos».
        var modulo: CoreExtraModule {
            switch self {
            case .pedirMaterial: return .almacen
            case .pedirHerramienta: return .herramientas
            case .registrarViatico: return .viaticos
            case .cargarGasolina: return .vehiculos
            case .sacarVehiculo: return .vehiculos
            case .registrarGasto: return .gastos
            case .cotizar: return .cotizaciones
            case .facturar: return .facturas
            case .revisarNomina: return .pagosEmpleados
            case .depositarViaticos: return .viaticos
            case .verVehiculos: return .vehiculos
            case .verPersonal: return .usuarios
            case .verTickets: return .servicios
            case .verProyectos: return .proyectos
            case .verAlmacen: return .almacen
            case .verDocumentos: return .documentos
            case .verReuniones: return .reuniones
            case .verIncidencias, .verAsistencia: return .usuarios
            }
        }

        /// SF Symbol de línea (el mismo del módulo, salvo la gasolina).
        var systemImage: String {
            switch self {
            case .pedirMaterial: return "archivebox"
            case .pedirHerramienta: return "wrench.and.screwdriver"
            case .registrarViatico: return "banknote"
            case .cargarGasolina: return "fuelpump"
            case .sacarVehiculo: return "car"
            case .registrarGasto: return "creditcard"
            case .cotizar: return "doc.text"
            case .facturar: return "doc.plaintext"
            case .revisarNomina: return "banknote"
            case .depositarViaticos: return "banknote"
            case .verVehiculos: return "car"
            case .verPersonal: return "person.2"
            case .verTickets: return "lifepreserver"
            case .verProyectos: return "folder"
            case .verAlmacen: return "shippingbox"
            case .verDocumentos: return "folder.badge.person.crop"
            case .verReuniones: return "person.3"
            case .verIncidencias: return "exclamationmark.shield"
            case .verAsistencia: return "clock"
            }
        }

        /// Lo que solo le sale a su puesto: a los demás les ocuparía un lugar de lo suyo. nil = a cualquiera.
        var puestos: [Puesto]? {
            switch self {
            case .depositarViaticos: return [.gestora, .contadora]
            case .verVehiculos: return [.gestora]
            case .verTickets: return [.soporte]
            case .verProyectos: return [.diseno]
            case .verAlmacen: return [.almacen]
            case .verDocumentos, .verReuniones: return [.diseno]
            case .verIncidencias, .verAsistencia: return [.rh]
            default: return nil
            }
        }
    }

    /// Máximo de accesos: más de cuatro dejan de ser «lo de todos los días».
    static let maxAccesos = 4

    /// En oficina se viene a vender, cobrar y pagar; la gasolina y el material van al final.
    private static let ordenOficina: [Acceso] = [
        .cotizar, .facturar, .revisarNomina, .registrarGasto, .registrarViatico,
        .verPersonal, .pedirHerramienta, .pedirMaterial, .sacarVehiculo, .cargarGasolina,
    ]

    /// Según a qué viene cada quien: con los módulos solos, la contadora y ventas traían los mismos cuatro.
    enum Puesto { case porModulos, gestora, contadora, obra, soporte, diseno, almacen, rh }

    /// La contadora factura, deposita y registra; cotizar es de ventas.
    private static let ordenContadora: [Acceso] = [
        .facturar, .depositarViaticos, .registrarGasto, .revisarNomina, .registrarViatico,
        .verPersonal, .pedirHerramienta, .pedirMaterial, .sacarVehiculo, .cargarGasolina, .cotizar,
    ]

    /// El arquitecto de obra: lo que se pide para trabajar en sitio, y cotizar al final.
    private static let ordenObra: [Acceso] = [
        .pedirMaterial, .pedirHerramienta, .registrarViatico, .sacarVehiculo, .cargarGasolina,
        .registrarGasto, .cotizar, .facturar, .revisarNomina, .verPersonal,
    ]

    /// A qué viene quien entró. La contadora se reconoce por su cuenta: su rol es el mismo de ventas.
    static func puesto(_ user: SessionUser?) -> Puesto {
        guard let user, !user.isSuperAdmin else { return .porModulos }
        let rol = (user.roleKey ?? "").lowercased()
        let correo = user.email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if rol == RolePanelMatrix.coordAdmin { return .gestora }
        if rol == RolePanelMatrix.contabilidad || correo == CoreOrg.paulinaEmail { return .contadora }
        if rol == RolePanelMatrix.arquitecto { return .obra }
        if rol == RolePanelMatrix.ingSoporte || rol == "enc_soporte" { return .soporte }
        if rol == RolePanelMatrix.liderDiseno || rol == "disenador" { return .diseno }
        if rol == RolePanelMatrix.rh { return .rh }
        // Iván: técnico instalador que además lleva el almacén.
        return rol == RolePanelMatrix.ingCampo && user.permissions.contains("stock.manage") ? .almacen : .porModulos
    }

    /// Soporte, diseño y almacén: primero lo que atienden y luego lo de todos. Quien lleva el almacén no se pide material a sí mismo.
    private static let ordenSoporte: [Acceso] = [
        .verTickets, .pedirHerramienta, .sacarVehiculo, .registrarViatico, .cargarGasolina, .pedirMaterial, .registrarGasto, .cotizar, .facturar,
    ]
    private static let ordenDiseno: [Acceso] = [
        .verProyectos, .verDocumentos, .verReuniones, .cotizar, .pedirHerramienta, .registrarViatico, .sacarVehiculo, .pedirMaterial, .registrarGasto, .cargarGasolina, .facturar,
    ]
    private static let ordenAlmacen: [Acceso] = [
        .verAlmacen, .pedirHerramienta, .registrarViatico, .sacarVehiculo, .cargarGasolina, .pedirMaterial, .registrarGasto, .cotizar, .facturar,
    ]

    /// Recursos Humanos: lo que revisa cada mañana, y luego la nómina y su gente.
    private static let ordenRh: [Acceso] = [.verAsistencia, .verIncidencias, .revisarNomina, .verPersonal] + ordenOficina.filter { $0 != .revisarNomina && $0 != .verPersonal }

    /// Quien lleva viáticos y vehículos: primero lo que atiende y al final lo que pide para sí.
    private static let ordenGestora: [Acceso] = [.depositarViaticos, .verVehiculos, .pedirMaterial] + ordenOficina.filter { $0 != .pedirMaterial }

    /// Los accesos que el rol puede abrir (su módulo está en «Módulos»). «Pedir material» además pide que el servidor lo deje pedir
    /// y «Facturar», que su puesto facture: ver el módulo no es poder hacerlo.
    /// `puesto`: los de atender a los demás solo le salen a quien lleva viáticos y vehículos; a la contadora, los viáticos.
    /// El orden es el del trabajo de cada quien: campo primero lo de la obra; oficina, lo de oficina.
    static func accesosDisponibles(
        extras: [CoreExtraModule],
        puedePedirMaterial: Bool = true,
        puedeFacturar: Bool = true,
        puesto: Puesto = .porModulos
    ) -> [Acceso] {
        let oficina = [Acceso.cotizar, .facturar, .revisarNomina].contains { extras.contains($0.modulo) }
        let orden: [Acceso]
        switch puesto {
        case .gestora: orden = ordenGestora
        case .contadora: orden = ordenContadora
        case .obra: orden = ordenObra
        case .soporte: orden = ordenSoporte
        case .diseno: orden = ordenDiseno
        case .almacen: orden = ordenAlmacen
        case .rh: orden = ordenRh
        case .porModulos: orden = oficina ? ordenOficina : Acceso.allCases
        }
        return orden.filter { acceso in
            guard extras.contains(acceso.modulo) else { return false }
            switch acceso {
            case .pedirMaterial: return puedePedirMaterial
            case .facturar: return puedeFacturar
            default: return acceso.puestos?.contains(puesto) ?? true
            }
        }
    }

    /// Los elegidos (o, si nunca los tocó, los de omisión: los primeros cuatro) que el rol todavía puede abrir, sin
    /// repetir y con tope. `guardados == nil` = nunca los editó; una lista vacía es «no quiero ninguno».
    static func accesosEfectivos(
        guardados: [String]?,
        extras: [CoreExtraModule],
        puedePedirMaterial: Bool = true,
        puedeFacturar: Bool = true,
        puesto: Puesto = .porModulos
    ) -> [Acceso] {
        let disponibles = accesosDisponibles(
            extras: extras, puedePedirMaterial: puedePedirMaterial, puedeFacturar: puedeFacturar, puesto: puesto
        )
        var base: [Acceso] = disponibles
        if let guardados {
            base = guardados.compactMap { clave in disponibles.first { $0.clave == clave } }
        }
        var vistos = Set<String>()
        var salida: [Acceso] = []
        for acceso in base {
            if vistos.contains(acceso.clave) { continue }
            vistos.insert(acceso.clave)
            salida.append(acceso)
            if salida.count >= maxAccesos { break }
        }
        return salida
    }

    /// Marca o desmarca un acceso al editar; no pasa de `maxAccesos`. Devuelve la lista nueva y si cupo.
    static func alternarAcceso(actuales: [String], clave: String) -> (lista: [String], cupo: Bool) {
        if actuales.contains(clave) { return (actuales.filter { $0 != clave }, true) }
        if actuales.count >= maxAccesos { return (actuales, false) }
        return (actuales + [clave], true)
    }

    /// Lo que dice la hoja de edición bajo el título.
    static func textoEdicion(cantidad: Int) -> String {
        if cantidad >= maxAccesos {
            return "Ya tienes \(maxAccesos): quita uno para elegir otro."
        }
        return "Elige hasta \(maxAccesos)."
    }

    // MARK: Jornada en una fila

    /// La fila de la jornada en «Tu día»: «En jornada desde 08:52» y «GPS activo» (o «GPS apagado»: sin recorrido la jornada
    /// no cuenta bien); cerrada, «Jornada completada» y «08:52 a 17:30». Lo trabajado va a la derecha.
    static func filaJornada(abierta: Bool, entrada: String?, salida: String?, gpsActivo: Bool) -> (titulo: String, detalle: String) {
        let desde = horaUtil(entrada)
        if abierta {
            return (desde.map { "En jornada desde \($0)" } ?? "En jornada", gpsActivo ? "GPS activo" : "GPS apagado")
        }
        guard let desde, let hasta = horaUtil(salida) else { return ("Jornada completada", "Entrada y salida registradas") }
        return ("Jornada completada", "\(desde) a \(hasta)")
    }

    /// Una jornada abierta más de 24 h no es un cronómetro sino un olvido: «Sin salida desde el 3 dic» (SISTEMA-APPS).
    static let limiteSinSalida: TimeInterval = 24 * 3600

    static func sinSalida(segundos: TimeInterval) -> Bool {
        segundos >= limiteSinSalida
    }

    /// Una hora «08:52»; nil si viene vacía o es el guion de «sin dato».
    static func horaUtil(_ hora: String?) -> String? {
        let limpio = (hora ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio.isEmpty || limpio == "—" { return nil }
        return limpio
    }

    // MARK: Tiempo (sin segundos)

    /// El tiempo de una actividad corriendo, como lo dice el sistema: «36 min», «1 h 5 min», «2 h». Sin segundos:
    /// un reloj con segundos era un segundo formato y un segundo reloj.
    static func tiempoCorrido(segundos: Int) -> String {
        NxFormat.duracion(segundos: TimeInterval(max(0, segundos)))
    }

    /// Lo mismo para VoiceOver, en palabras y con concordancia: «36 minutos», «1 hora 5 minutos», «2 horas».
    static func vozTiempo(segundos: Int) -> String {
        let minutos = max(0, segundos) / 60
        let horas = minutos / 60
        let resto = minutos % 60
        var partes: [String] = []
        if horas > 0 { partes.append(horas == 1 ? "1 hora" : "\(horas) horas") }
        if resto > 0 || horas == 0 { partes.append(resto == 1 ? "1 minuto" : "\(resto) minutos") }
        return partes.joined(separator: " ")
    }

    /// La cifra grande de la tarjeta: lo trabajado, o la hora programada si todavía no empieza.
    static func tiempoPrincipal(_ a: MyActivityItem, segundos: Int?) -> String {
        if let segundos { return tiempoCorrido(segundos: segundos) }
        return InicioRules.horaDe(a.fechaInicio) ?? "—"
    }

    // MARK: Evidencia

    /// «Evidencia 2/4»: cuánto falta para poder terminar. nil si no hay pasos.
    static func textoEvidencia(hechos: Int, total: Int) -> String? {
        guard total > 0 else { return nil }
        let listos = min(max(hechos, 0), total)
        return "Evidencia \(listos)/\(total)"
    }

    /// Lo mismo para VoiceOver: «Evidencia 2 de 4».
    static func vozEvidencia(hechos: Int, total: Int) -> String? {
        guard total > 0 else { return nil }
        let listos = min(max(hechos, 0), total)
        return "Evidencia \(listos) de \(total)"
    }

    /// El contador de evidencia de una actividad (los pasos que ya hizo contra los que lleva su tipo); nil si todavía
    /// no empieza a capturar. La API no manda cuántas fotos pide cada paso: el contador es de pasos.
    static func evidencia(_ a: MyActivityItem) -> String? {
        guard let avance = InicioRules.avance(a) else { return nil }
        return textoEvidencia(hechos: avance.hechos, total: avance.total)
    }

    static func vozEvidencia(_ a: MyActivityItem) -> String? {
        guard let avance = InicioRules.avance(a) else { return nil }
        return vozEvidencia(hechos: avance.hechos, total: avance.total)
    }

    /// El paso que falta («Formulario», «Foto de salida»); nil si ya se envió o si no empieza.
    static func siguientePaso(_ a: MyActivityItem) -> String? {
        guard a.evidenceStatus != CoreEvidence.completed else { return nil }
        // La misma palabra que la frase «Faltan…» (y que Android): «Foto de inicio», «Hoja de servicio»…
        guard let frase = ActividadesUx.pasosQueFaltan(a).first else { return nil }
        return frase.prefix(1).uppercased() + frase.dropFirst()
    }

    // MARK: La tarjeta «Ahora»

    struct EstadoAhora: Equatable {
        let texto: String
        let tono: NxTone
    }

    /// Estado en palabras y tono, sin folio (el técnico no usa «AN-0156»).
    static func estadoAhora(_ a: MyActivityItem) -> EstadoAhora {
        if a.enPausa == true { return EstadoAhora(texto: "Ahora · En pausa", tono: .warning) }
        if a.enCurso == true { return EstadoAhora(texto: "Ahora · En curso", tono: .brand) }
        let sinInicio = ActividadesTexto.limpio(a.inicioRealAt) == nil && (a.minutosReales?.value ?? 0) <= 0
        if sinInicio { return EstadoAhora(texto: "Ahora · Por iniciar", tono: .neutral) }
        return EstadoAhora(texto: "Ahora · Sigue", tono: .info)
    }

    /// Un botón de la tarjeta: lo que dice, su ícono, a dónde lleva y cómo se llama en las pruebas.
    struct Boton: Equatable {
        let accion: InicioRules.Accion
        let titulo: String
        let systemImage: String
        let identificador: String
    }

    /// Las acciones de la tarjeta según el estado de la actividad.
    struct AccionesAhora: Equatable {
        /// 56 pt. «Foto» mientras captura; «Terminar» o «Enviar a revisión» en los pasos de cierre; «Iniciar» o
        /// «Reanudar» si no está corriendo.
        let principal: Boton
        /// «Pausar» a un tercio del ancho (la principal, a dos tercios). Sin él, la principal va a todo el ancho.
        let pausar: Bool
        /// «Terminar»: segunda fila de 48 pt mientras todavía faltan pasos (la principal es la foto).
        let cierre: Boton?
    }

    /// Qué botones lleva la tarjeta. La ruta de cada uno sale de `InicioRules.accion` (la misma de siempre: lo que
    /// cambia aquí es la palabra y el lugar del botón, no a dónde lleva).
    ///
    ///  - Sin iniciar → «Iniciar»; en pausa → «Reanudar».
    ///  - Captura (sin pasos o en fotos) → «Foto», abre la cámara del paso. Con fotos en sitio, además «Terminar»,
    ///    que sigue el flujo de evidencia.
    ///  - Formulario o PDF → «Terminar»; foto de salida (lo último) → «Enviar a revisión».
    ///  - Devuelta → «Corregir»; enviada → «Evidencias»; despachador → lo suyo.
    static func acciones(_ a: MyActivityItem) -> AccionesAhora {
        let base = InicioRules.accion(a)
        let pausable = a.despachador != true && a.sesion.puedePausar(estatus: a.estatus)
        let paso = a.evidenceStatus

        func boton(_ accion: InicioRules.Accion, _ titulo: String, _ icono: String, _ id: String) -> Boton {
            Boton(accion: accion, titulo: titulo, systemImage: icono, identificador: id)
        }

        switch base.kind {
        case .reanudar:
            return AccionesAhora(principal: boton(base, "Reanudar", "play.fill", "inicio-ahora-reanudar"), pausar: false, cierre: nil)
        case .iniciar:
            return AccionesAhora(principal: boton(base, "Iniciar", "play.fill", "inicio-ahora-iniciar"), pausar: false, cierre: nil)
        case .corregir:
            return AccionesAhora(principal: boton(base, "Corregir", "camera.fill", "inicio-ahora-corregir"), pausar: pausable, cierre: nil)
        case .ver:
            return AccionesAhora(principal: boton(base, "Evidencias", "photo.on.rectangle", "inicio-ahora-evidencias"), pausar: false, cierre: nil)
        case .repartir, .abrir:
            return AccionesAhora(principal: boton(base, base.label, "paperplane.fill", "inicio-ahora-abrir"), pausar: false, cierre: nil)
        case .continuar:
            if paso == CoreEvidence.exitPhoto {
                return AccionesAhora(
                    principal: boton(base, "Enviar a revisión", "paperplane.fill", "inicio-ahora-terminar"),
                    pausar: pausable,
                    cierre: nil
                )
            }
            if paso == CoreEvidence.serviceSheetData || paso == CoreEvidence.serviceSheetPdf {
                return AccionesAhora(
                    principal: boton(base, "Terminar", "checkmark.circle.fill", "inicio-ahora-terminar"),
                    pausar: pausable,
                    cierre: nil
                )
            }
            let icono = ActividadesPremiumReglas.iconoDeContinuar(base.label)
            let foto = boton(base, base.label, icono == "camera" ? "camera.fill" : icono, "inicio-ahora-foto")
            guard paso == CoreEvidence.evidencePhotos else {
                return AccionesAhora(principal: foto, pausar: pausable, cierre: nil)
            }
            // Ya hizo la foto de entrada: puede seguir con el resto del flujo sin abrir la cámara.
            let seguir = InicioRules.Accion(kind: .continuar, label: "Continuar evidencia", tab: base.tab)
            return AccionesAhora(
                principal: foto,
                pausar: pausable,
                cierre: boton(seguir, "Terminar", "checkmark.circle", "inicio-ahora-terminar")
            )
        }
    }

    /// Lo que lee VoiceOver de la tarjeta, de una vez: «Ahora · En curso, Cableado de nodos, Clínica Santa Elena,
    /// llevas 36 minutos, Evidencia 2 de 4, En tiempo».
    static func etiquetaAhora(_ a: MyActivityItem, segundos: Int?) -> String {
        var partes: [String] = [estadoAhora(a).texto, InicioRules.titulo(a)]
        if let lugar = InicioRules.lugar(a) { partes.append(lugar) }
        if let segundos { partes.append("llevas \(vozTiempo(segundos: segundos))") }
        if let evidencia = vozEvidencia(a) { partes.append(evidencia) }
        if let luz = ActividadesSemaforo.luz(a.semaforo) { partes.append(luz.etiqueta) }
        return partes.joined(separator: ", ")
    }

    // MARK: Cómo llegar

    /// Abre Apple Maps con el lugar como búsqueda. La API no manda dirección ni coordenadas de la actividad: se
    /// busca por el nombre del cliente o proyecto, igual que en Android. nil sin lugar.
    static func urlComoLlegar(_ lugar: String?) -> URL? {
        guard let texto = ActividadesTexto.limpio(lugar) else { return nil }
        var componentes = URLComponents()
        componentes.scheme = "https"
        componentes.host = "maps.apple.com"
        componentes.path = "/"
        componentes.queryItems = [URLQueryItem(name: "q", value: texto)]
        return componentes.url
    }

    // MARK: Lo que sigue hoy

    /// El detalle de una fila de «Lo que sigue hoy» («Corporativo Atlixco · 1 h 30 min») sin las partes que el título
    /// ya dice: el cliente no se repite en dos renglones seguidos.
    static func detalleSinRepetir(_ a: MyActivityItem) -> String {
        let titulo = InicioRules.titulo(a)
        let partes = InicioRules.detalleSiguiente(a)
            .replacingOccurrences(of: "\n", with: " · ")
            .components(separatedBy: " · ")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty && !titulo.localizedCaseInsensitiveContains($0) }
        return partes.joined(separator: " · ")
    }

    // MARK: Mini-reproductor

    /// La actividad con el reloj corriendo (la que enseña el mini-reproductor); nil si ninguna.
    static func enCurso(_ open: [MyActivityItem]) -> MyActivityItem? {
        open.first { $0.enCurso == true }
    }

    /// Visible en cualquier pestaña distinta de Inicio mientras haya una actividad con el reloj corriendo, y no
    /// dentro de un detalle (que ya trae su propia barra y oculta la inferior).
    static func mostrarMiniReproductor(esInicio: Bool, hayEnCurso: Bool, enDetalle: Bool) -> Bool {
        hayEnCurso && !esInicio && !enDetalle
    }

    /// Lo que lee VoiceOver de la barra: «En curso: Cableado de nodos, llevas 36 minutos. Toca para abrir.»
    static func etiquetaMini(_ a: MyActivityItem, segundos: Int?) -> String {
        var texto = "En curso: \(InicioRules.titulo(a))"
        if let segundos { texto += ", llevas \(vozTiempo(segundos: segundos))" }
        return texto + ". Toca para abrir."
    }

    // MARK: Estados

    struct TextoVacio: Equatable {
        let titulo: String
        let detalle: String
        let systemImage: String
    }

    /// Sin actividades: un renglón con las mismas palabras que Android. Si ya terminó algo hoy, lo dice.
    static func textoVacio(hechasHoy: Int) -> TextoVacio {
        if hechasHoy <= 0 {
            return TextoVacio(
                titulo: "Sin actividades asignadas",
                detalle: "Lo que te asignen aparece aquí.",
                systemImage: "checkmark.circle"
            )
        }
        let hechas = hechasHoy == 1 ? "Terminaste 1 actividad hoy." : "Terminaste \(hechasHoy) actividades hoy."
        return TextoVacio(
            titulo: "Sin actividades pendientes",
            detalle: hechas,
            systemImage: "checkmark.circle"
        )
    }

    /// La franja ámbar de 32 pt: sin señal dice la hora de la última actualización o cuánto queda por enviar; con
    /// señal y cola pendiente dice cuánto falta. nil = todo en orden, no se muestra.
    static func franjaConexion(enLinea: Bool, pendientes: Int, hora: String) -> String? {
        let cola = pendientes == 1 ? "1 cambio por enviar" : "\(pendientes) cambios por enviar"
        if enLinea { return pendientes > 0 ? cola : nil }
        if pendientes > 0 { return "Sin conexión · \(cola)" }
        return hora.isEmpty ? "Sin conexión" : "Sin conexión · \(hora)"
    }
}
