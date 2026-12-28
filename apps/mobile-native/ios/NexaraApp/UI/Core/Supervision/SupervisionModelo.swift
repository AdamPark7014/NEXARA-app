import SwiftUI

/// A dónde va un renglón que se escribe o se corrige.
enum DestinoRenglon: Hashable {
    /// Mi plan, sin mandar.
    case mio
    /// El plan que alguien me dictó, sin anotar.
    case ajeno
    /// Un plan que ya está en el servidor.
    case plan(Int)
}

/// Lo que se abre encima de Supervisión.
enum HojaSupervision: Identifiable {
    case editar(PlanRenglon, nuevo: Bool, DestinoRenglon)
    case pegar(DestinoRenglon)
    case renglon(planId: Int, PlanRenglon, AccesoAlPlan?, autor: String?)
    case devolver(PlanDiario)
    case fallas(String)
    case persona(PersonaCierre)
    /// Con el comentario ya entregado, si se está corrigiendo.
    case entregar(String?)

    var id: String {
        switch self {
        case .editar(let r, _, _): return "editar-\(r.id)"
        case .pegar: return "pegar"
        case .renglon(let plan, let r, _, _): return "renglon-\(plan)-\(r.id)"
        case .devolver(let p): return "devolver-\(p.id)"
        case .fallas: return "fallas"
        case .persona(let p): return "persona-\(p.id)"
        case .entregar: return "entregar"
        }
    }
}

/// El plan de mañana y el cierre del día. Un fallo al refrescar no borra lo que ya se veía ni lo que se está armando.
@MainActor
final class SupervisionModelo: ObservableObject {
    let hoy: String
    let yo: Int
    /// nil = el siguiente día de trabajo, que lo dice el servidor (sabe de festivos).
    @Published private(set) var diaPlan: String?
    @Published private(set) var diaCierre: String
    @Published private(set) var planes: PlanesSupervision?
    @Published private(set) var errorPlanes: String?
    @Published private(set) var cierre: CierreSupervision?
    @Published private(set) var errorCierre: String?
    /// nil = todavía no se lee, o no se pudo (`errorEquipo`).
    @Published private(set) var equipo: EquipoSupervision?
    @Published private(set) var errorEquipo: String?
    /// Mi plan a medias para `diaPlan`; se guarda en el teléfono.
    @Published private(set) var mias: [PlanRenglon] = []
    /// Lo que se está anotando a nombre de `autor`.
    @Published private(set) var ajenas: [PlanRenglon] = []
    @Published var autor: Int?
    /// El plan recibido que se tocó.
    @Published var elegido: Int?
    @Published private(set) var enviando = false
    @Published var errorEnvio: String?
    @Published var aviso: String?
    @Published var hoja: HojaSupervision?

    private let repo = SupervisionRepository.shared
    private let cuenta = SessionStore.shared.currentUser?.id ?? ""
    /// La devolución que ya se puso en la mesa: si la persona quita sus renglones, no regresan solos.
    private var devueltoVisto: String?

    init() {
        let dia = AttendanceClock.dayString(NxClock.now)
        hoy = dia
        diaCierre = dia
        yo = Int(SessionStore.shared.currentUser?.id ?? "") ?? 0
    }

    func cargarPlanes() async {
        let pedido = diaPlan
        do {
            var datos = try await repo.planes(fecha: pedido)
            var dia = pedido ?? datos.fecha ?? ""
            // Sin señal puede contestar lo guardado de ayer: ese «siguiente día» ya pasó.
            if pedido == nil && dia <= hoy {
                dia = SupervisionReglas.siguienteHabil(hoy)
                datos = try await repo.planes(fecha: dia)
            }
            guard pedido == diaPlan else { return }
            if pedido == nil {
                diaPlan = dia
                mias = repo.borrador(cuenta: cuenta, fecha: dia) ?? []
            }
            planes = datos
            errorPlanes = nil
            ponerDevuelto(SupervisionReglas.planPropio(datos))
            await cargarEquipo()
        } catch is CancellationError {
            return
        } catch {
            if pedido == diaPlan { errorPlanes = error.toUserMessage(fallback: "No se pudieron cargar los planes") }
        }
    }

    func cargarEquipo() async {
        guard let dia = diaPlan else { return }
        errorEquipo = nil
        do {
            let datos = try await repo.equipo(fecha: dia)
            if dia == diaPlan { equipo = datos }
        } catch is CancellationError {
            return
        } catch {
            if dia == diaPlan { errorEquipo = error.toUserMessage(fallback: "No se pudo leer a tu equipo") }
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
        guard let actual = diaPlan else { return }
        let dia = HorariosReglas.sumar(actual, dias)
        diaPlan = dia
        // Lo del otro día no se deja a la vista con la fecha nueva. Quién puede qué no cambia con el día.
        planes?.planes = nil
        planes?.propios = nil
        planes?.coordinadores = nil
        planes?.porDecidir = nil
        errorPlanes = nil
        equipo = nil
        ajenas = []
        autor = nil
        elegido = nil
        mias = repo.borrador(cuenta: cuenta, fecha: dia) ?? []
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

    func abrir(_ nueva: HojaSupervision) {
        errorEnvio = nil
        hoja = nueva
    }

    // MARK: Armar

    private func ponerMias(_ renglones: [PlanRenglon]) {
        mias = renglones
        guard let dia = diaPlan else { return }
        repo.guardarBorrador(cuenta: cuenta, fecha: dia, renglones: renglones.isEmpty ? nil : renglones, hoy: hoy)
    }

    private func poner(_ renglones: [PlanRenglon], en destino: DestinoRenglon) {
        if destino == .ajeno { ajenas = renglones } else { ponerMias(renglones) }
    }

    /// Lo devuelto vuelve a la mesa tal como se mandó, para corregirlo y no para escribirlo otra vez.
    private func ponerDevuelto(_ plan: PlanDiario?) {
        guard let plan, plan.estado == "DEVUELTO" else { return }
        let cual = "\(plan.id)|\(plan.updatedAt ?? "")"
        guard cual != devueltoVisto else { return }
        devueltoVisto = cual
        if mias.isEmpty { ponerMias((plan.renglones ?? []).map { SupervisionReglas.borrador(de: $0, revisado: true) }) }
    }

    /// Con una sola persona en su equipo (él mismo), «¿Quién lo hace?» ya viene contestado.
    func nuevoRenglon(_ elegida: PersonaSupervision? = nil) -> PlanRenglon {
        let suyos = equipo?.equipo ?? []
        let persona = elegida ?? (suyos.count == 1 ? suyos.first : nil)
        return PlanRenglon(id: UUID().uuidString, personaId: persona?.id, personaNombre: persona?.nombre, prioridad: "media")
    }

    /// Lo que está sin mandar se queda en el teléfono; lo de un plan ya mandado se guarda en el servidor.
    func guardar(_ r: PlanRenglon, en destino: DestinoRenglon) {
        guard case .plan(let planId) = destino else {
            var lista = destino == .ajeno ? ajenas : mias
            if let i = lista.firstIndex(where: { $0.id == r.id }) { lista[i] = r } else { lista.append(r) }
            poner(lista, en: destino)
            cerrar()
            return
        }
        enviar("No se pudo guardar. Lo que escribiste sigue aquí.") { [self] in
            try await repo.guardarRenglon(planId: planId, SupervisionReglas.paraMandar(r))
            hoja = nil
            aviso = "Listo, ya está en el plan."
            await cargarPlanes()
        }
    }

    func quitar(_ id: String, de destino: DestinoRenglon) {
        guard case .plan(let planId) = destino else {
            poner((destino == .ajeno ? ajenas : mias).filter { $0.id != id }, en: destino)
            cerrar()
            return
        }
        enviar("No se pudo quitar") { [self] in
            try await repo.quitarRenglon(planId: planId, renglonId: id)
            hoja = nil
            aviso = "Actividad quitada del plan."
            await cargarPlanes()
        }
    }

    func vaciar(_ destino: DestinoRenglon) { poner([], en: destino) }

    /// El servidor lo parte en renglones; aquí se revisan antes de mandarlos.
    func separar(_ texto: String, en destino: DestinoRenglon) {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        let de = destino == .ajeno ? autor : nil
        enviar("No se pudo separar el texto. Sigue aquí para reintentar.") { [self] in
            let r = try await repo.separar(limpio, autorId: de)
            let nuevas = (r.renglones ?? []).map { crudo -> PlanRenglon in
                var n = SupervisionReglas.borrador(de: crudo, revisado: false)
                n.id = UUID().uuidString
                return n
            }
            poner((destino == .ajeno ? ajenas : mias) + nuevas, en: destino)
            hoja = nil
            aviso = r.conIa == true
                ? "Revisa cada actividad antes de mandarla."
                : "Lo partí por líneas. Revisa la persona y de qué es cada una."
        }
    }

    // MARK: Mandar

    func mandar(_ destino: DestinoRenglon) {
        guard let datos = planes, let dia = diaPlan else { return }
        let ajeno = destino == .ajeno
        let filas = ajeno ? ajenas : mias
        if let falta = SupervisionReglas.faltaParaEnviar(filas) {
            aviso = falta
            return
        }
        let de = autor
        let propio = SupervisionReglas.planPropio(datos).flatMap { $0.estado == "DEVUELTO" ? nil : $0 }
        let suyo = SupervisionReglas.recibidos(datos).first { $0.autorId == de && $0.acceso?.editar == true }
        enviar("No se pudo mandar. Lo que armaste sigue aquí.") { [self] in
            if let plan = ajeno ? suyo : propio {
                try await meter(filas, en: plan.id, destino)
                if ajeno { elegido = plan.id }
                aviso = "Ya están en el plan."
            } else {
                let nuevo = try await repo.enviarPlan(
                    fecha: dia, renglones: filas.map(SupervisionReglas.paraMandar), autorId: ajeno && de != yo ? de : nil
                )
                poner([], en: destino)
                if ajeno {
                    elegido = nuevo?.id
                    autor = nil
                }
                aviso = ajeno ? "Plan anotado. Ya lo puedes programar." : "Plan mandado. Ya le avisamos a quien lo programa."
            }
            await cargarPlanes()
        }
    }

    /// De una en una: si alguna falla, las que ya entraron salen de la lista y no se duplican al reintentar.
    private func meter(_ filas: [PlanRenglon], en planId: Int, _ destino: DestinoRenglon) async throws {
        var quedan = filas
        do {
            while let r = quedan.first {
                try await repo.guardarRenglon(planId: planId, SupervisionReglas.paraMandar(r))
                quedan.removeFirst()
            }
            poner([], en: destino)
        } catch {
            poner(quedan, en: destino)
            await cargarPlanes()
            throw error
        }
    }

    func programar(planId: Int, _ r: PlanRenglon) {
        enviar("No se pudo programar") { [self] in
            try await repo.programar(planId: planId, renglonId: r.id)
            elegido = planId
            hoja = nil
            aviso = "Actividad programada. Ya le avisamos."
            await cargarPlanes()
        }
    }

    /// Lo que no salió se dice completo, en su hoja; lo demás sí quedó.
    func programarTodo(_ plan: PlanDiario) {
        let pendientes = Set(SupervisionReglas.porProgramar(plan).map { $0.id })
        enviar("No se pudo programar") { [self] in
            elegido = plan.id
            do {
                let resultados = try await repo.programarTodo(planId: plan.id).filter { pendientes.contains($0.renglonId ?? "") }
                let r = SupervisionReglas.resultado(resultados, renglones: plan.renglones ?? [])
                if r.bien { aviso = r.texto } else { hoja = .fallas(r.texto) }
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
            elegido = plan.id
            hoja = nil
            aviso = "Plan devuelto. Ya le avisamos."
            await cargarPlanes()
        }
    }

    func retomar(_ plan: PlanDiario) {
        enviar("No se pudo retomar") { [self] in
            try await repo.retomar(planId: plan.id)
            elegido = plan.id
            aviso = "El plan quedó como llegó."
            await cargarPlanes()
        }
    }

    func decidir(planId: Int, _ r: PlanRenglon, si: Bool) {
        enviar("No se pudo guardar tu respuesta") { [self] in
            try await repo.mover(planId: planId, renglonId: r.id, si: si)
            hoja = nil
            aviso = si ? "Listo, se puede programar." : "Avisamos que no se mueve."
            await cargarPlanes()
        }
    }

    func recordar(_ c: Coordinador) {
        guard let dia = diaPlan else { return }
        enviar("No le pudimos avisar") { [self] in
            let r = try await repo.recordar(autorId: c.id, fecha: dia)
            aviso = r.yaEstaba == true
                ? "Ya se le había avisado a las \(SupervisionReglas.horaDelDia(r.recordadoAt))"
                : "Le avisamos a \(c.nombre ?? "")"
            await cargarPlanes()
        }
    }

    func entregarCierre(_ comentario: String, corrige: Bool) {
        let dia = diaCierre
        let texto = comentario.trimmingCharacters(in: .whitespacesAndNewlines)
        enviar("No se pudo entregar. Tu comentario sigue aquí.") { [self] in
            try await repo.entregarCierre(fecha: dia, comentario: texto.isEmpty ? nil : texto)
            hoja = nil
            aviso = corrige ? "Cierre corregido. Dirección ya lo sabe." : "Cierre entregado a dirección."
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
