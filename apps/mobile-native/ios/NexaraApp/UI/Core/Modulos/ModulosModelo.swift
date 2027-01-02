import Foundation

// MARK: - Fuentes de la lanzadera

/// Cada fuente se pide por su lado y la que falla (o que el rol no tiene) simplemente no aporta: devuelve `nil` y
/// nada se rompe por una sola. Sin estado: el modelo decide qué guardar.
enum ModulosFuentes {

    /// Cuántas aprobaciones esperan a esta persona, igual que la bandeja y el Inicio. Las firmas solo se piden a una API que no las junta.
    static func pendientesDeAprobacion(consultar: Bool) async -> Int? {
        guard consultar else { return nil }
        let respuesta = try? await AprobacionesRepository.shared.decisiones()
        var firmas: Int?
        if !DecisionesRules.cubreFirmas(respuesta) { firmas = (try? await AprobacionesRepository.shared.pendientes())?.count }
        return DecisionesRules.cuenta(respuesta, firmas: firmas)
    }

    /// Todo el personal con su puesto: con la lista de «Asignar» faltaba quien no recibe tareas (dirección, RH). Vacía = no aporta.
    static func personas(previo: [ReunionPersona]?) async -> [ReunionPersona]? {
        if let previo { return previo }
        let lista = (try? await ReunionesRepository.shared.personas()) ?? []
        return lista.isEmpty ? nil : lista
    }

    static func clientes(consultar: Bool, previo: [CoreSalesClient]?) async -> [CoreSalesClient]? {
        guard consultar else { return nil }
        if let previo { return previo }
        return try? await ClientesRepository.shared.listAll()
    }

    /// La lista completa de cotizaciones: solo para la cifra «por cerrar» de los favoritos.
    static func cotizaciones(consultar: Bool, previo: [CotizacionResumen]?) async -> [CotizacionResumen]? {
        guard consultar else { return nil }
        if let previo { return previo }
        return try? await CotizacionesRepository.shared.lista()
    }

    /// La búsqueda de folios y clientes la hace el servidor (`GET cotizaciones/todas?search=`), como la lista de la
    /// web: ya no se baja la lista entera para filtrarla aquí. Sin red o con error devuelve `nil` y esta fuente
    /// simplemente no aporta resultados (no se tiran los de las demás).
    static func buscarCotizaciones(consultar: Bool, texto: String) async -> [CotizacionResumen]? {
        guard consultar else { return nil }
        return try? await CotizacionesRepository.shared.buscar(texto: texto)
    }
}

// MARK: - Modelo

/// La lanzadera: favoritos con su dato vivo y la búsqueda global. Las listas de personas y de clientes se guardan
/// 5 minutos para que teclear no las pida otra vez; «jalar para actualizar» las suelta. Las cotizaciones no: se
/// buscan en el servidor con lo que se teclea.
@MainActor
final class ModulosModelo: ObservableObject {
    /// Dato vivo de los favoritos que lo tienen, por clave de módulo.
    @Published private(set) var cifras: [String: ModulosRules.Cifra] = [:]
    @Published private(set) var cargandoCifras = false
    /// Las tres cifras de cada cuadro grande (1.3). Lo que no llega no tiene cifra: el cuadro dice su frase.
    @Published private(set) var cifrasVertientes: [ModulosRules.Vertiente: CifrasDeVertientes.Cifras] = [:]
    /// Ya contestó todo, bien o mal: hasta entonces el cuadro grande guarda el lugar de sus cifras.
    @Published private(set) var cifrasLeidas = false
    /// «Lo que te espera hoy» del Inicio de iPad, como la web: nil mientras no se sabe.
    @Published private(set) var porDecidir: Int?
    @Published private(set) var asistencia: InicioEscritorioRules.Asistencia?
    @Published private(set) var evidenciasPorRevisar = 0
    /// La actividad de esa evidencia cuando solo es una: el aviso va directo a ella.
    @Published private(set) var evidenciaUnica: Int?
    @Published private(set) var buscando = false
    @Published private(set) var remotos: [ModulosRules.Resultado] = []

    private static let esperaDeBusqueda: UInt64 = 250_000_000
    private static let validezDelCache: TimeInterval = 300

    private struct Memo<Valor> {
        let valor: Valor
        let cargadoEn: Date
    }

    private var personasMemo: Memo<[ReunionPersona]>?
    private var clientesMemo: Memo<[CoreSalesClient]>?

    private func vigente<Valor>(_ memo: Memo<Valor>?) -> Valor? {
        guard let memo else { return nil }
        guard Date().timeIntervalSince(memo.cargadoEn) < Self.validezDelCache else { return nil }
        return memo.valor
    }

    /// Pide el dato vivo solo de los favoritos que lo tienen (Aprobaciones y Cotizaciones) y que el rol abre.
    /// Lo que no llega deja la cifra que ya había (o ninguna: el mosaico dice entonces lo que hace el módulo).
    func cargarCifras(favoritos: [String], extras: [CoreExtraModule]) async {
        let quiereAprobaciones = favoritos.contains(CoreExtraModule.aprobaciones.rawValue)
            && extras.contains(CoreExtraModule.aprobaciones)
        let quiereCotizaciones = favoritos.contains(CoreExtraModule.cotizaciones.rawValue)
            && extras.contains(CoreExtraModule.cotizaciones)
        guard quiereAprobaciones || quiereCotizaciones else { return }

        cargandoCifras = true
        let pendientes = Task { await ModulosFuentes.pendientesDeAprobacion(consultar: quiereAprobaciones) }
        let cotizaciones = Task { await ModulosFuentes.cotizaciones(consultar: quiereCotizaciones, previo: nil) }
        let conteo = await pendientes.value
        let lista = await cotizaciones.value
        cargandoCifras = false
        if Task.isCancelled { return }

        var nuevas = cifras
        if let conteo {
            nuevas[CoreExtraModule.aprobaciones.rawValue] = ModulosRules.cifraAprobaciones(pendientes: conteo)
        }
        if let lista {
            nuevas[CoreExtraModule.cotizaciones.rawValue] = ModulosRules.cifraCotizaciones(lista: lista)
        }
        cifras = nuevas
    }

    /// Pide en paralelo lo de cada cuadro que se ve (proyectos, panel de Servicios, tablero del equipo). Un 403 o un
    /// error deja ese cuadro sin cifras, nunca en cero.
    func cargarVertientes(_ vertientes: [ModulosRules.Vertiente]) async {
        guard !vertientes.isEmpty else { return }
        let proyectos = Task { () -> [ProyectoResumenFila]? in
            vertientes.contains(.proyectos)
                ? (try? await CoreExtrasRepository.shared.proyectos()) : nil
        }
        let panel = Task { () -> ServiciosPanel? in
            vertientes.contains(.servicios)
                ? (try? await ServiciosRepository.shared.panel()) : nil
        }
        let tablero = Task { () -> TeamBoardResponse? in
            vertientes.contains(.operativo)
                ? (try? await CoreRepository.shared.teamBoard()) : nil
        }
        let resumen = Task { () -> OperativoResumen? in
            // Operativo también lo pide: sin este conteo, su cuadro contaba todas las actividades del equipo.
            vertientes.contains(.comercial) || vertientes.contains(.operativo)
                ? (try? await OperativoRepository.shared.resumen()) : nil
        }
        // Las que esta persona puede revisar: el tablero contaba también las suyas y las de otros jefes.
        let revisiones = Task { () -> [RevisionPendiente]? in
            vertientes.contains(.operativo)
                ? (try? await CoreRepository.shared.revisionesPendientes()) : nil
        }
        let (p, s, t, r) = await (proyectos.value, panel.value, tablero.value, resumen.value)
        let mias = await revisiones.value
        if Task.isCancelled { return }
        var nuevas = cifrasVertientes
        if let p { nuevas[.proyectos] = CifrasDeVertientes.proyectos(p) }
        if let s, let cifras = CifrasDeVertientes.servicios(s) { nuevas[.servicios] = cifras }
        // Sin el conteo del módulo no hay número: el del tablero es otro y decía «9 tareas» sobre una lista vacía.
        if let t, let r { nuevas[.operativo] = CifrasDeVertientes.operativo(t, tareasAbiertas: r.tareasAbiertas) }
        if let r, vertientes.contains(.comercial) { nuevas[.comercial] = CifrasDeVertientes.comercial(r) }
        cifrasVertientes = nuevas
        cifrasLeidas = true
        if let mias {
            let tocan = mias.filter { $0.paraTi != false }
            evidenciasPorRevisar = tocan.count
            evidenciaUnica = tocan.count == 1 ? tocan.first?.activityId : nil
        }
    }

    /// Las entradas de hoy del equipo, con la misma lectura que Asistencia (sin contarse uno mismo): contadas del tablero no cuadraban.
    func cargarAsistencia(de user: SessionUser?) async {
        guard let user, AsistenciasAccess.mode(for: user).canManageTeam,
              let equipo = try? await AsistenciasRepository.shared.teamDay(
                  date: AttendanceClock.today(), companyWide: AsistenciasAccess.companyWide(user)
              ), !Task.isCancelled else { return }
        let yo = Int(user.id)
        let demas = equipo.filter { $0.userId != yo }
        asistencia = InicioEscritorioRules.asistencia(
            entradas: demas.map { $0.latest("entrada")?.timestamp },
            tarde: demas.filter { ($0.minutosTarde ?? 0) > 0 }.count
        )
    }

    /// Cuántas decisiones esperan a esta persona; si no se pudo leer, se queda lo que ya había.
    func cargarPorDecidir() async {
        if let n = await ModulosFuentes.pendientesDeAprobacion(consultar: true), !Task.isCancelled { porDecidir = n }
    }

    /// «Jalar para actualizar»: suelta las listas guardadas y vuelve a pedir las cifras.
    func refrescar(favoritos: [String], extras: [CoreExtraModule]) async {
        personasMemo = nil
        clientesMemo = nil
        await cargarCifras(favoritos: favoritos, extras: extras)
    }

    /// Búsqueda con espera de 250 ms: personas, clientes y cotizaciones según lo que el rol abre. La vista la
    /// llama desde `.task(id: consulta)`, así que teclear otra letra cancela la anterior. Menos de dos letras no
    /// consulta a la red.
    func buscar(consulta: String, conClientes: Bool, conCotizaciones: Bool) async {
        guard ModulosRules.consultaRemota(consulta) else {
            buscando = false
            if !remotos.isEmpty { remotos = [] }
            return
        }
        buscando = true
        do {
            try await Task.sleep(nanoseconds: Self.esperaDeBusqueda)
        } catch {
            return
        }

        let previaPersonas = vigente(personasMemo)
        let previaClientes = vigente(clientesMemo)
        let personas = Task { await ModulosFuentes.personas(previo: previaPersonas) }
        let clientes = Task { await ModulosFuentes.clientes(consultar: conClientes, previo: previaClientes) }
        // Los folios y clientes de las cotizaciones los busca el servidor con lo tecleado (no se guardan: cada texto
        // es otra pregunta).
        let cotizaciones = Task { await ModulosFuentes.buscarCotizaciones(consultar: conCotizaciones, texto: consulta) }
        let listaPersonas = await personas.value
        let listaClientes = await clientes.value
        let listaCotizaciones = await cotizaciones.value
        if Task.isCancelled { return }

        if previaPersonas == nil, let listaPersonas {
            personasMemo = Memo(valor: listaPersonas, cargadoEn: Date())
        }
        if previaClientes == nil, let listaClientes {
            clientesMemo = Memo(valor: listaClientes, cargadoEn: Date())
        }

        var resultados: [ModulosRules.Resultado] = []
        resultados += ModulosRules.resultadosDePersonas(listaPersonas ?? [], consulta: consulta)
        resultados += ModulosRules.resultadosDeClientes(listaClientes ?? [], consulta: consulta)
        // `resultadosDeCotizaciones` vuelve a mirar folio, cliente y empresa con lo tecleado: lo que el servidor
        // devolvió siempre lo cumple, y así el demo (que contesta la lista entera) tampoco se desborda.
        resultados += ModulosRules.resultadosDeCotizaciones(listaCotizaciones ?? [], consulta: consulta)
        remotos = resultados
        buscando = false
    }
}
