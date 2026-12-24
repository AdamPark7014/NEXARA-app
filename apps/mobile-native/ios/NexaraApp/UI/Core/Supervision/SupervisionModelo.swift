import SwiftUI

/// Lo que se abre encima de Supervisión.
enum HojaSupervision: Identifiable {
    case editar(PlanRenglon, nuevo: Bool)
    case pegar
    case renglon(PlanDiario, PlanRenglon)
    case devolver(PlanDiario)
    case persona(PersonaCierre)
    case entregar

    var id: String {
        switch self {
        case .editar(let r, _): return "editar-\(r.id)"
        case .pegar: return "pegar"
        case .renglon(let p, let r): return "renglon-\(p.id)-\(r.id)"
        case .devolver(let p): return "devolver-\(p.id)"
        case .persona(let p): return "persona-\(p.id)"
        case .entregar: return "entregar"
        }
    }
}

/// El plan de mañana y el cierre del día. Un fallo al refrescar no borra lo que ya se veía ni lo que se está armando.
@MainActor
final class SupervisionModelo: ObservableObject {
    let hoy: String
    @Published private(set) var diaPlan: String
    @Published private(set) var diaCierre: String
    @Published private(set) var planes: PlanesSupervision?
    @Published private(set) var errorPlanes: String?
    @Published private(set) var cierre: CierreSupervision?
    @Published private(set) var errorCierre: String?
    @Published private(set) var equipo: [PersonaSupervision] = []
    /// nil = todavía no se leen, o no se pudo (se vuelve a pedir al abrir la lista).
    @Published private(set) var ligas: [LigaDePlan]?
    @Published private(set) var errorLigas: String?
    /// El plan que se está armando para `diaPlan`; nil = no se ha empezado.
    @Published private(set) var borrador: [PlanRenglon]?
    @Published private(set) var enviando = false
    @Published var errorEnvio: String?
    @Published var aviso: String?
    @Published var hoja: HojaSupervision?

    private let repo = SupervisionRepository.shared
    private let cuenta = SessionStore.shared.currentUser?.id ?? ""

    init() {
        let dia = AttendanceClock.dayString(NxClock.now)
        let manana = SupervisionReglas.siguienteHabil(dia)
        hoy = dia
        diaPlan = manana
        diaCierre = dia
        borrador = SupervisionRepository.shared.borrador(cuenta: SessionStore.shared.currentUser?.id ?? "", fecha: manana)
    }

    func cargarPlanes() async {
        let dia = diaPlan
        do {
            let datos = try await repo.planes(fecha: dia)
            if dia == diaPlan {
                planes = datos
                errorPlanes = nil
            }
            if datos.puedeEnviar == true && equipo.isEmpty { equipo = try await repo.equipo() }
        } catch is CancellationError {
            return
        } catch {
            if dia == diaPlan { errorPlanes = error.toUserMessage(fallback: "No se pudieron cargar los planes") }
        }
    }

    func cargarCierre() async {
        let dia = diaCierre
        do {
            let datos = try await repo.cierre(fecha: dia)
            guard dia == diaCierre else { return }
            cierre = datos
            errorCierre = nil
        } catch is CancellationError {
            return
        } catch {
            if dia == diaCierre { errorCierre = error.toUserMessage(fallback: "No se pudo cargar el cierre") }
        }
    }

    func moverPlan(_ dias: Int) {
        diaPlan = HorariosReglas.sumar(diaPlan, dias)
        // Lo del otro día no se deja a la vista con la fecha nueva. Quién puede qué no cambia con el día.
        planes?.planes = nil
        planes?.propios = nil
        planes?.faltantes = nil
        planes?.indicadores = nil
        errorPlanes = nil
        borrador = repo.borrador(cuenta: cuenta, fecha: diaPlan)
        Task { await cargarPlanes() }
    }

    func moverCierre(_ dias: Int) {
        guard dias < 0 || diaCierre < hoy else { return }
        diaCierre = HorariosReglas.sumar(diaCierre, dias)
        cierre = nil
        errorCierre = nil
        Task { await cargarCierre() }
    }

    func cerrar() {
        guard !enviando else { return }
        errorEnvio = nil
        hoja = nil
    }

    // MARK: Armar el plan

    private func ponerBorrador(_ renglones: [PlanRenglon]?) {
        borrador = renglones
        repo.guardarBorrador(cuenta: cuenta, fecha: diaPlan, renglones: renglones, hoy: hoy)
    }

    /// Desde cero, o desde lo que ya había mandado (para corregirlo: el servidor reemplaza el plan completo).
    func empezar(desde anterior: PlanDiario?) {
        ponerBorrador(SupervisionReglas.renglones(de: anterior).map { r in
            var copia = r
            copia.actividadCreadaId = nil
            return copia
        })
    }

    func descartarBorrador() { ponerBorrador(nil) }

    func nuevoRenglon() -> PlanRenglon { PlanRenglon(id: UUID().uuidString, prioridad: "media") }

    func guardarRenglon(_ r: PlanRenglon) {
        var lista = borrador ?? []
        if let i = lista.firstIndex(where: { $0.id == r.id }) { lista[i] = r } else { lista.append(r) }
        ponerBorrador(lista)
    }

    func quitarRenglon(_ id: String) { ponerBorrador((borrador ?? []).filter { $0.id != id }) }

    func agregar(deTexto texto: String) {
        ponerBorrador((borrador ?? []) + SupervisionReglas.separar(texto, equipo: equipo, nuevoId: { UUID().uuidString }))
    }

    func cargarLigas() async {
        guard ligas == nil else { return }
        errorLigas = nil
        do {
            ligas = try await repo.ligas()
        } catch is CancellationError {
            return
        } catch {
            errorLigas = error.toUserMessage(fallback: "No se pudieron cargar los proyectos y clientes")
        }
    }

    // MARK: Mandar

    func enviarPlan() {
        let renglones = borrador ?? []
        if let falta = SupervisionReglas.faltaParaEnviar(renglones) {
            aviso = falta
            return
        }
        let dia = diaPlan
        enviar("No se pudo mandar el plan. Lo que armaste sigue aquí.") { [self] in
            try await repo.enviarPlan(fecha: dia, renglones: renglones)
            repo.guardarBorrador(cuenta: cuenta, fecha: dia, renglones: nil, hoy: hoy)
            if dia == diaPlan { borrador = nil }
            aviso = "Plan enviado. Ya le avisamos a tu supervisor."
            await cargarPlanes()
        }
    }

    func programar(_ plan: PlanDiario, _ r: PlanRenglon) {
        enviar("No se pudo programar") { [self] in
            try await repo.programar(planId: plan.id, renglonId: r.id)
            hoja = nil
            aviso = "Actividad programada. Ya le avisamos."
            await cargarPlanes()
        }
    }

    func programarTodo(_ plan: PlanDiario) {
        let renglones = SupervisionReglas.renglones(de: plan)
        let pendientes = Set(renglones.filter { $0.actividadCreadaId == nil }.map { $0.id })
        enviar("No se pudo programar") { [self] in
            do {
                let resultados = try await repo.programarTodo(planId: plan.id)
                aviso = SupervisionReglas.resultado(resultados.filter { pendientes.contains($0.renglonId ?? "") }, renglones: renglones)
            } catch {
                // Aunque la respuesta se pierda, algunas pudieron quedar: se vuelve a leer.
                await cargarPlanes()
                throw error
            }
            await cargarPlanes()
        }
    }

    func devolver(_ plan: PlanDiario, nota: String) {
        enviar("No se pudo devolver") { [self] in
            try await repo.devolver(planId: plan.id, nota: nota.trimmingCharacters(in: .whitespacesAndNewlines))
            hoja = nil
            aviso = "Plan devuelto. Ya le avisamos."
            await cargarPlanes()
        }
    }

    func entregarCierre(_ comentario: String) {
        let dia = diaCierre
        let texto = comentario.trimmingCharacters(in: .whitespacesAndNewlines)
        enviar("No se pudo entregar. Tu comentario sigue aquí.") { [self] in
            try await repo.entregarCierre(fecha: dia, comentario: texto.isEmpty ? nil : texto)
            hoja = nil
            aviso = "Cierre entregado a dirección."
            await cargarCierre()
        }
    }

    private func enviar(_ fallo: String, _ hacer: @escaping @MainActor () async throws -> Void) {
        guard !enviando else { return }
        enviando = true
        errorEnvio = nil
        Task { @MainActor in
            do {
                try await hacer()
            } catch {
                let texto = error.toUserMessage(fallback: fallo)
                // Con una hoja abierta el error sale dentro de ella; sin hoja, como aviso.
                if hoja == nil { aviso = texto } else { errorEnvio = texto }
            }
            enviando = false
        }
    }
}
