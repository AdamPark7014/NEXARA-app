import SwiftUI

/// Lo que se abre encima de Operativo.
enum HojaOperativo: Identifiable, Hashable {
    case ficha(Int)
    /// Alta (nil) o edición. `paraVenta`: el alta se pidió desde una venta y regresa a ella.
    case cliente(ClienteFinal?, paraVenta: Bool)
    /// La venta o tarea de `OperativoModelo.nueva`.
    case nueva

    var id: String {
        switch self {
        case .ficha(let id): return "ficha-\(id)"
        case .cliente(let c, _): return "cliente-\(c?.id ?? 0)"
        case .nueva: return "nueva"
        }
    }
}

/// Operativo: listas, clientes finales y altas. Android `OperativoViewModel`.
@MainActor
final class OperativoModelo: ObservableObject {
    @Published private(set) var vista = OperativoRules.Vista.tareas
    @Published private(set) var resumen: OperativoResumen?
    /// nil = no se ha cargado esa vista.
    @Published private(set) var tareas: [OperativoActividad]?
    @Published private(set) var comercial: [OperativoActividad]?
    @Published private(set) var clientes: [ClienteFinalFila]?
    @Published private(set) var prospectos: ProspectosVenta?
    @Published private(set) var terminadas = false
    @Published private(set) var archivados = false
    @Published private(set) var error: String?
    /// La lista ya estaba y no se pudo refrescar.
    @Published var aviso: String?
    /// Lo que salió bien: se muestra una vez.
    @Published var listo: String?

    @Published var hoja: HojaOperativo?
    @Published private(set) var cliente: ClienteFinal?
    @Published private(set) var errorCliente: String?
    @Published var nueva: OperativoRules.Nueva?
    /// nil = todavía no se sabe a quién se le puede dar.
    @Published private(set) var gente: [PersonaAsignable]?
    /// No se pudo leer: `gente` vacía por una falla, no porque nadie más la pueda llevar.
    @Published private(set) var genteNoCargo = false
    /// Los vigentes, para elegir en una venta; nil = no se han leído.
    @Published private(set) var vigentes: [ClienteFinalFila]?
    @Published private(set) var parecidos: [ClienteFinalParecido] = []
    @Published private(set) var guardando = false
    @Published private(set) var errorHoja: String?

    let hoy = OperativoRules.hoyMexico()
    let yo = Int(SessionStore.shared.currentUser?.id ?? "") ?? 0
    /// Ventas y finanzas agregan solo lo suyo: no se les pregunta quién la lleva.
    let soloMia = SoloSusTareasRules.aplica(SessionStore.shared.currentUser)
    private let repo = OperativoRepository.shared

    // MARK: Listas

    func arrancar() async {
        // La tarjeta Comercial u Operativo del Inicio pide su área; se toma una sola vez.
        if let area = OperativoRules.areaPedida {
            OperativoRules.areaPedida = nil
            if OperativoRules.area(de: vista) != area, let primera = area.vistas.first { vista = primera }
        }
        if !cargado(vista) { await cargar() }
    }

    func cambiar(a v: OperativoRules.Vista) {
        vista = v
        error = nil
        if !cargado(v) { Task { await cargar() } }
    }

    func ver(terminadas si: Bool) {
        guard si != terminadas else { return }
        terminadas = si
        tareas = nil
        comercial = nil
        volverACargar()
    }

    func ver(archivados si: Bool) {
        guard si != archivados else { return }
        archivados = si
        clientes = nil
        volverACargar()
    }

    private func volverACargar() {
        error = nil
        aviso = nil
        Task { await cargar() }
    }

    func cargado(_ v: OperativoRules.Vista) -> Bool {
        switch v {
        case .tareas: return tareas != nil
        case .comercial: return comercial != nil
        case .clientes: return clientes != nil
        case .prospectos: return prospectos != nil
        }
    }

    func cargar() async {
        let v = vista, cerradas = terminadas, guardados = archivados
        if let r = try? await repo.resumen() { resumen = r }
        do {
            switch v {
            case .tareas:
                let l = try await repo.actividades(tipo: "tarea", terminadas: cerradas)
                if cerradas == terminadas { tareas = l }
            case .comercial:
                let l = try await repo.actividades(tipo: "comercial", terminadas: cerradas)
                if cerradas == terminadas { comercial = l }
            case .clientes:
                let l = try await repo.clientes(archivados: guardados)
                if guardados == archivados { clientes = l }
            case .prospectos:
                prospectos = try await VentasRepository.shared.prospectosDeOperativo()
            }
            error = nil
            aviso = nil
        } catch is CancellationError {
            return
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo cargar Operativo")
            if cargado(v) { aviso = mensaje } else { self.error = mensaje }
        }
    }

    // MARK: Clientes finales

    func abrirCliente(_ id: Int) {
        cliente = nil
        abrir(.ficha(id))
        Task { await cargarCliente(id) }
    }

    func cargarCliente(_ id: Int) async {
        errorCliente = nil
        do {
            let c = try await repo.cliente(id)
            if hoja == .ficha(id) { cliente = c }
        } catch is CancellationError {
            return
        } catch {
            if hoja == .ficha(id) { errorCliente = error.toUserMessage(fallback: "No se pudo abrir el cliente") }
        }
    }

    func altaDeCliente(paraVenta: Bool = false) { abrir(.cliente(nil, paraVenta: paraVenta)) }

    func editar(_ c: ClienteFinal) { abrir(.cliente(c, paraVenta: false)) }

    private func abrir(_ h: HojaOperativo) {
        parecidos = []
        errorHoja = nil
        hoja = h
    }

    /// Cierra la de encima: de editar se regresa a la ficha y de un alta pedida por una venta, a la venta.
    func cerrarHoja() {
        guard !guardando else { return }
        switch hoja {
        case .cliente(let c?, _): abrirCliente(c.id)
        case .cliente(nil, paraVenta: true): abrir(.nueva)
        default: soltarHoja()
        }
    }

    /// Para irse a otra pantalla: no se regresa a ninguna hoja.
    func soltarHoja() {
        hoja = nil
        nueva = nil
        cliente = nil
        parecidos = []
        errorHoja = nil
    }

    func olvidarParecidos() { if !parecidos.isEmpty { parecidos = [] } }

    /// Al dar de alta primero se revisa si ya existe; `aunque` = «No, es otro».
    /// El alta que se mandó y no se supo si quedó: si se repite igual, el servidor contesta la que ya guardó.
    private var altaSinRespuesta: DatosDeClienteFinal?

    func guardarCliente(_ escrito: DatosDeClienteFinal, aunque: Bool = false) {
        guard case .cliente(let actual, let paraVenta) = hoja else { return }
        let datos = OperativoRules.limpios(escrito)
        guardar(actual == nil ? "No se pudo dar de alta el cliente" : "No se pudo guardar") { [self] in
            if let actual {
                try await repo.editarCliente(actual.id, datos)
                listo = "Datos guardados."
                clientesCambiaron()
                abrirCliente(actual.id)
                return
            }
            // Sin saltarla, la revisión encontraría como «parecido» al cliente que esta misma alta acaba de guardar.
            if !aunque, datos != altaSinRespuesta {
                // Si la revisión falla no se detiene a nadie: el servidor rechaza el mismo nombre.
                let hay = (try? await repo.parecidos(nombre: datos.nombre, rfc: datos.rfc)) ?? []
                if !hay.isEmpty {
                    parecidos = hay
                    return
                }
            }
            altaSinRespuesta = datos
            let c = try await repo.crearCliente(datos)
            altaSinRespuesta = nil
            listo = "\(c.nombre ?? datos.nombre) quedó en clientes finales."
            quedo(c.id ?? 0, c.nombre ?? datos.nombre, paraVenta: paraVenta)
        }
    }

    /// El que ya existía, en lugar de repetirlo.
    func usar(_ p: ClienteFinalParecido) {
        guard case .cliente(_, let paraVenta) = hoja else { return }
        guardar("No se pudo reactivar") { [self] in
            if p.archivado == true { try await repo.archivarCliente(p.id, archivar: false) }
            quedo(p.id, p.nombre, paraVenta: paraVenta)
        }
    }

    private func quedo(_ id: Int, _ nombre: String?, paraVenta: Bool) {
        clientesCambiaron()
        if paraVenta {
            nueva?.clienteId = id
            nueva?.clienteNombre = nombre
            abrir(.nueva)
        } else {
            abrirCliente(id)
        }
    }

    func archivar(_ c: ClienteFinal, _ si: Bool) {
        guardar(si ? "No se pudo archivar" : "No se pudo reactivar") { [self] in
            try await repo.archivarCliente(c.id, archivar: si)
            let nombre = c.nombre ?? "El cliente"
            listo = si ? "\(nombre) quedó archivado. Lo suyo se conserva." : "\(nombre) está vigente otra vez."
            clientesCambiaron()
            await cargarCliente(c.id)
        }
    }

    /// La lista de abajo y la de elegir se vuelven a leer.
    private func clientesCambiaron() {
        vigentes = nil
        if vista == .clientes { Task { await cargar() } } else { clientes = nil }
    }

    // MARK: Una venta o una tarea

    func nueva(comercial: Bool, cliente c: ClienteFinal? = nil) {
        nueva = OperativoRules.Nueva(comercial: comercial, fecha: OperativoRules.hoyMexico(), clienteId: c?.id, clienteNombre: c?.nombre)
        gente = nil
        genteNoCargo = false
        abrir(.nueva)
        cargarGente()
        if comercial { cargarVigentes() }
    }

    func cargarGente() {
        if soloMia {
            gente = []
            genteNoCargo = false
            nueva?.responsableId = yo
            return
        }
        Task {
            let leida = await leerDeApoyo { try await repo.asignables() }
            let lista = leida ?? []
            gente = lista
            genteNoCargo = leida == nil
            if nueva?.responsableId == nil { nueva?.responsableId = OperativoRules.responsableInicial(lista, yo: yo) }
        }
    }

    func cargarVigentes() {
        guard vigentes == nil else { return }
        errorHoja = nil
        Task {
            do {
                vigentes = try await repo.clientes(archivados: false)
            } catch {
                errorHoja = error.toUserMessage(fallback: "No se pudo traer la lista de clientes")
            }
        }
    }

    func crear() {
        guard let n = nueva, OperativoRules.falta(en: n, gente: gente) == nil else { return }
        guardar(n.comercial ? "No se pudo crear la venta" : "No se pudo crear la tarea") { [self] in
            let folio = try await repo.crear(n)
            soltarHoja()
            listo = OperativoRules.avisoCreada(comercial: n.comercial, folio: folio)
            vista = n.comercial ? .comercial : .tareas
            terminadas = false
            comercial = nil
            tareas = nil
            clientes = nil
            vigentes = nil
            volverACargar()
        }
    }

    func trasMandar(_ texto: String) {
        listo = texto
        Task { await cargar() }
    }

    /// Un toque a la vez; el fallo se dice dentro de la hoja, que conserva lo escrito.
    private func guardar(_ fallo: String, _ hacer: @escaping @MainActor () async throws -> Void) {
        guard !guardando else { return }
        guardando = true
        errorHoja = nil
        Task { @MainActor in
            do {
                try await hacer()
            } catch {
                errorHoja = error.toUserMessage(fallback: fallo)
            }
            guardando = false
        }
    }
}
