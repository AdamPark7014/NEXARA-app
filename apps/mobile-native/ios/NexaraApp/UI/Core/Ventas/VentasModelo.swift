import SwiftUI

/// Lo que se abre encima de Ventas.
enum HojaVentas: Identifiable {
    case nuevo
    case prospecto(ProspectoVenta)
    case oportunidad(OportunidadVenta, etapa: String)
    case seguimiento(SeguimientoPendiente)

    var id: String {
        switch self {
        case .nuevo: return "nuevo"
        case .prospecto(let p): return "p\(p.id)"
        case .oportunidad(let o, _): return "o\(o.id)"
        case .seguimiento(let s): return "s\(s.id)"
        }
    }
}

/// Prospectos, embudo y lo que toca hoy. Un fallo al refrescar no borra lo que ya se veía ni lo escrito en una hoja.
@MainActor
final class VentasModelo: ObservableObject {
    let hoy = OperativoRules.hoyMexico(NxClock.now)
    @Published private(set) var seccion = VentasReglas.Seccion.prospectos
    @Published private(set) var vista: VentasReglas.Vista
    @Published private(set) var estado = VentasReglas.Estado.abiertos
    @Published var buscar = ""
    @Published private(set) var resumen: ResumenVentas?
    /// nil = no se ha cargado con los filtros de ahora.
    @Published private(set) var prospectos: ProspectosVenta?
    @Published private(set) var embudo: EmbudoVentas?
    @Published private(set) var pendientes: [SeguimientoPendiente] = []
    @Published private(set) var error: String?
    @Published private(set) var guardando = false
    @Published var errorHoja: String?
    @Published var aviso: String?
    @Published var hoja: HojaVentas?
    /// El proyecto que se acaba de abrir para un cliente que ya existía.
    @Published var proyecto: Int?

    private let repo = VentasRepository.shared

    init() {
        let u = SessionStore.shared.currentUser
        // Dirección y externas no prospectan: abren viendo al equipo.
        let supervisa = CoreOrg.nonEmployeeEmails.contains(CoreOrg.normalized(u?.email))
            || CoreOrg.esExterna(email: u?.email, roleKey: u?.roleKey)
        vista = VentasReglas.vistaInicial(soloSupervisa: supervisa)
    }

    var veEquipo: Bool { resumen?.veEquipo == true || prospectos?.veEquipo == true || embudo?.veEquipo == true }
    var vistaActual: VentasReglas.Vista { seccion == .embudo ? VentasReglas.vistaDelEmbudo(vista) : vista }
    var cargado: Bool { seccion == .embudo ? embudo != nil : prospectos != nil }

    // MARK: Leer

    func cargar() async {
        // Las cifras y lo de hoy acompañan: si fallan, la lista dice qué pasó.
        let alcance = VentasReglas.vistaDelEmbudo(vista).rawValue
        let cifras = Task { try? await VentasRepository.shared.resumen() }
        let deHoy = Task { try? await VentasRepository.shared.seguimientos(vista: alcance) }
        await cargarLista()
        if let r = await cifras.value { resumen = r }
        if let filas = await deHoy.value, alcance == VentasReglas.vistaDelEmbudo(vista).rawValue { pendientes = filas }
    }

    func cargarLista() async {
        let pedida = (seccion, vista, estado, buscar)
        do {
            if seccion == .embudo {
                let e = try await repo.embudo(vista: vistaActual.rawValue)
                guard pedida == (seccion, vista, estado, buscar) else { return }
                embudo = e
            } else {
                let p = try await repo.prospectos(vista: vista.rawValue, estado: estado.rawValue, buscar: buscar)
                guard pedida == (seccion, vista, estado, buscar) else { return }
                prospectos = p
            }
            error = nil
        } catch is CancellationError {
            return
        } catch {
            guard pedida == (seccion, vista, estado, buscar), !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar Ventas")
        }
    }

    func cambiar(seccion nueva: VentasReglas.Seccion) {
        guard nueva != seccion else { return }
        seccion = nueva
        error = nil
        Task { await cargarLista() }
    }

    func cambiar(vista nueva: VentasReglas.Vista) {
        guard nueva != vistaActual else { return }
        vista = nueva
        prospectos = nil
        embudo = nil
        error = nil
        Task { await cargar() }
    }

    /// La cifra de arriba lleva a los prospectos que cuenta.
    func verProspectos(_ nueva: VentasReglas.Vista) {
        let mismaVista = nueva == vistaActual
        seccion = .prospectos
        vista = nueva
        error = nil
        if !mismaVista { prospectos = nil }
        Task { await cargar() }
    }

    func cambiar(estado nuevo: VentasReglas.Estado) {
        guard nuevo != estado else { return }
        estado = nuevo
        prospectos = nil
        error = nil
        Task { await cargarLista() }
    }

    func cerrar() {
        guard !guardando else { return }
        errorHoja = nil
        hoja = nil
    }

    // MARK: Guardar

    func crear(_ d: NuevoProspecto) {
        if let falta = VentasReglas.faltaEnProspecto(d) {
            errorHoja = falta
            return
        }
        guardar("No se pudo guardar el prospecto") { [self] in
            try await repo.crearProspecto(d)
            // Lo nuevo queda en «Míos»: ahí sigue el trabajo.
            seccion = .prospectos
            vista = .mios
            estado = .abiertos
            buscar = ""
            prospectos = nil
            return "Prospecto guardado a tu nombre."
        }
    }

    func tomar(_ p: ProspectoVenta) {
        guardar("No se pudo tomar") { [self] in
            try await repo.tomar(p.id)
            vista = .mios
            prospectos = nil
            return "\(VentasReglas.quienEs(p)) queda a tu nombre."
        }
    }

    func reabrir(_ p: ProspectoVenta) {
        guardar("No se pudo reabrir") { [self] in
            try await repo.cambiarProspecto(p.id, accion: "reabrir")
            return "Prospecto reabierto."
        }
    }

    func perder(_ p: ProspectoVenta, motivo: String) {
        guardar("No se pudo guardar") { [self] in
            try await repo.cambiarProspecto(p.id, accion: "perder", motivo: motivo)
            return "Prospecto marcado como perdido."
        }
    }

    func convertir(_ p: ProspectoVenta, titulo: String, valor: String, cierre: String) {
        guard let monto = VentasReglas.monto(valor) else { return }
        guardar("No se pudo crear la oportunidad") { [self] in
            try await repo.convertir(p.id, titulo: titulo, valor: monto, cierre: cierre)
            return "Oportunidad creada en «Primer contacto»."
        }
    }

    func mandar(_ p: ProspectoVenta, a c: ClienteReconocido, titulo: String) {
        guard let clienteId = c.id, let destino = c.vertiente else { return }
        guardar("No se pudo mandar el prospecto") { [self] in
            let r = try await repo.mandarACliente(p.id, destino: destino, clienteId: clienteId, titulo: titulo)
            if destino == "proyecto" { proyecto = r.id }
            return VentasReglas.avisoMandado(destino, cliente: c.nombre, folio: r.folio)
        }
    }

    func mover(_ o: OportunidadVenta, a etapa: String, motivo: String? = nil) {
        guardar("No se pudo mover") { [self] in
            try await repo.moverOportunidad(o.id, etapa: etapa, motivo: motivo)
            switch etapa {
            case "WON": return "Ganada: \(o.titulo ?? "")."
            case "LOST": return "Oportunidad marcada como perdida."
            default: return "Movida a «\(VentasReglas.etiquetaEtapa(etapa))»."
            }
        }
    }

    func corregir(_ o: OportunidadVenta, titulo: String, valor: String, cierre: String) {
        guard let monto = VentasReglas.monto(valor) else { return }
        guardar("No se pudo guardar el cambio") { [self] in
            try await repo.corregirOportunidad(o.id, titulo: titulo, valor: monto, cierre: cierre)
            return "Oportunidad corregida."
        }
    }

    func agendar(_ s: NuevoSeguimiento, prospectoId: Int? = nil, oportunidadId: Int? = nil) {
        guardar("No se pudo agendar") { [self] in
            try await repo.programar(s, prospectoId: prospectoId, oportunidadId: oportunidadId)
            return "Seguimiento agendado."
        }
    }

    func hecho(_ s: SeguimientoPendiente, resultado: String, siguiente: NuevoSeguimiento?) {
        guardar("No se pudo guardar") { [self] in
            try await repo.seguimientoHecho(s.id, resultado: resultado, siguiente: siguiente)
            return siguiente == nil ? "Seguimiento hecho." : "Seguimiento hecho. El siguiente quedó agendado."
        }
    }

    /// Un guardado a la vez (doble toque). El error se queda en la hoja con lo escrito; al terminar se cierra y se recarga.
    private func guardar(_ fallo: String, _ hacer: @escaping @MainActor () async throws -> String) {
        guard !guardando else { return }
        guardando = true
        errorHoja = nil
        Task { @MainActor in
            do {
                aviso = try await hacer()
                guardando = false
                hoja = nil
            } catch {
                guardando = false
                errorHoja = error.toUserMessage(fallback: fallo)
            }
            // También tras un error: si alguien se adelantó, la lista ya lo dice.
            await cargar()
        }
    }
}
