import SwiftUI

// MARK: - «Nueva cotización» (espejo de `NuevaCotizacionScreen.kt` / `NuevaCotizacionViewModel.kt` de Android)
//
// Cliente → partidas (con búsqueda en lo que la empresa ya cotizó) → guardar el borrador, con la revisión opcional. Un flujo
// corto para el teléfono: los planos y los términos se cambian después en su ficha. El folio, los totales
// y la vigencia los pone el servidor; los totales en vivo salen de `cotizaciones/vista-previa` (la app no suma nada).
//
// Se presenta como hoja a toda altura desde «Cotizaciones» (botón «Nueva» de la barra). Con algo capturado, cerrar pide
// confirmar; guardada, se cierra y se abre la ficha de la cotización nueva.

@MainActor
final class NuevaCotizacionModelo: ObservableObject {
    typealias R = NuevaCotizacionRules

    @Published var borrador = R.Borrador()
    @Published var clientes: [CotizacionClienteDto]?
    @Published var cargandoClientes = false
    @Published var errorClientes: String?
    @Published var puedeCrearCliente = false
    @Published var creandoCliente = false
    @Published var errorCrearCliente: String?
    @Published var consultaPartida = ""
    @Published var sugerencias: [PartidaFrecuenteDto] = []
    @Published var buscandoPartidas = false
    @Published var errorPartidas: String?
    @Published var revisores: [RevisorDto]?
    @Published var errorRevisores: String?
    @Published var guardando = false
    @Published var error: String?
    @Published var creadaId: Int?
    @Published var creadaFolio: String?
    @Published var errorRevision: String?
    @Published var valores = R.Valores.respaldo
    @Published var totales: VistaPreviaDto?
    @Published var calculando = false
    @Published var errorTotales: String?
    /// Mis actividades de cotización (Adam, 18-12-2026: se cotiza desde la actividad iniciada); nil mientras no llegan.
    @Published var actividades: [ActividadParaCotizarDto]?
    @Published var errorActividades: String?
    /// Crear o iniciar la actividad no se pudo. Aparte del de la lista: volver a leerla no lo borra.
    @Published var errorAlEmpezar: String?
    private var intento: (texto: String, ahora: Date, creada: Int?)?
    /// La actividad que se está iniciando (-1 = la que se crea).
    @Published var iniciando: Int?
    /// «Cotizar con IA»: la frase (escrita o dictada), si está pensando y lo que resultó.
    @Published var textoIa = ""
    @Published var pensandoIa = false
    @Published var resumenIa: String?
    @Published var errorIa: String?
    /// El audio que no pasó por la señal: se manda otra vez sin volver a hablar.
    @Published private(set) var audioPendiente = false
    private var audio: URL?
    /// No hubo permiso: se ofrece ir a Ajustes.
    @Published var sinMicrofono = false
    /// El cliente dicho se parece a alguno del padrón: se pregunta «¿Es …?» en vez de elegirlo solo.
    @Published var clientesParecidosIa: [R.Cliente] = []
    /// El cliente dicho no está en el padrón: se ofrece darlo de alta (un toque; nada se crea solo).
    @Published var clienteNuevoIa: String?
    /// «Suele ir con esto»: se ofrece, no entra solo.
    @Published var complementosIa: [PartidaPropuestaDto] = []
    /// «Ya cotizaste casi lo mismo…».
    @Published var parecidaIa: String?
    /// Lo que la API avisa de la propuesta («No encontré precio para…»).
    @Published var avisosIa: [String] = []
    /// Dictado con el micrófono de la app (el audio se pasa a texto en el servidor y no se guarda).
    @Published var grabando = false
    @Published var transcribiendo = false
    @Published var msGrabados = 0

    /// Las plantillas de la empresa; vacía mientras no llegan o si no hay (entonces no se ofrecen).
    @Published var plantillas: [PlantillaCotizacionDto] = []

    private let grabador = GrabadorVoz()
    private var reloj: Task<Void, Never>?
    private var busqueda: Task<Void, Never>?
    private var calculo: Task<Void, Never>?
    private let repo = CotizacionesRepository.shared
    typealias E = EditarCotizacionRules

    /// Editar una que ya existe: su detalle y cómo estaba al abrirla. `nil` = es una cotización nueva.
    let editarId: Int?
    @Published var detalle: CotizacionDetalle?
    @Published var original: R.Borrador?
    @Published var errorEdicion: String?

    /// La sala desde la que se empezó; `nil` = la sección de quien cotiza, que pone el servidor.
    private let area: CotizacionesRules.Area?

    init(editarId: Int? = nil, area: CotizacionesRules.Area? = nil) {
        self.editarId = editarId
        self.area = area
    }

    var editando: Bool { editarId != nil }
    /// Hay algo escrito que se perdería al salir.
    var hayCambios: Bool {
        if !textoIa.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return true }
        if editando { return original.map { E.hayCambios($0, borrador) } ?? false }
        return borrador.cliente != nil || !borrador.partidas.isEmpty || borrador.plantilla != nil || !TextosCotizacionRules.sinTextos(borrador.textos)
    }
    /// Al editar sin haber cambiado nada (ni pedido revisión), guardar no tiene qué hacer.
    var nadaQueGuardar: Bool {
        editando && borrador.revisorId == nil && !(original.map { E.hayCambios($0, borrador) } ?? false)
    }

    /// «Editar»: abre lo guardado.
    func abrirParaEditar(_ id: Int) async {
        guard original == nil else { return }
        errorEdicion = nil
        do {
            let d = try await repo.detalle(id: id)
            guard E.puede(d) else {
                errorEdicion = "Esta cotización ya no se puede cambiar desde el teléfono."
                return
            }
            let b = E.borrador(d)
            detalle = d
            valores = E.valores(d)
            borrador = b
            original = b
            recalcular()
        } catch {
            errorEdicion = error.toUserMessage(fallback: "No se pudo abrir la cotización")
        }
    }

    var hayResultadoIa: Bool { resumenIa != nil || !clientesParecidosIa.isEmpty || clienteNuevoIa != nil || !complementosIa.isEmpty || parecidaIa != nil || !avisosIa.isEmpty }

    // MARK: Plantillas y textos de la propuesta

    /// Sin respuesta no se ofrecen, igual que en la web: son un atajo y no detienen la cotización.
    func cargarPlantillas() async {
        if let l = try? await repo.plantillas() { plantillas = l }
    }

    private var abierta: Bool { !guardando && creadaId == nil }

    /// Llena el borrador con la plantilla; si no se puede usar, lo dice quien la pidió.
    func usarPlantilla(_ id: Int) async throws {
        let p = try await repo.plantilla(id)
        if let problema = TextosCotizacionRules.problemaDePlantilla(p) { throw PlantillaErrorLegible(mensaje: problema) }
        guard abierta else { return }
        borrador = TextosCotizacionRules.conPlantilla(borrador, p)
        error = nil
        recalcular()
    }

    func quitarPlantilla(_ id: Int) async throws {
        try await repo.archivarPlantilla(id)
        plantillas.removeAll { $0.id == id }
    }

    /// «Redactar con IA»; devuelve cómo salió (`ia` · `general`). No guarda nada.
    func redactar(_ indicacion: String) async throws -> String? {
        let pista = String(indicacion.trimmingCharacters(in: .whitespacesAndNewlines).prefix(TextosCotizacionRules.maxIndicacion))
        let r = try await repo.redactar(RedactarCotizacionCuerpo(
            partidas: TextosCotizacionRules.partidasParaRedactar(borrador.partidas),
            segmento: borrador.plantilla?.segmento ?? detalle?.segmento ?? R.segmento,
            indicacion: pista.isEmpty ? nil : pista
        ))
        if abierta { borrador = TextosCotizacionRules.conRedaccion(borrador, r) }
        return r.via
    }

    func deshacerRedaccion(_ antes: R.Borrador) {
        if abierta { borrador = TextosCotizacionRules.deshacer(borrador, antes: antes) }
    }

    func cargarActividades() async {
        errorActividades = nil
        do {
            actividades = try await repo.paraCotizar()
        } catch {
            actividades = []
            errorActividades = error.toUserMessage(fallback: "No se pudieron cargar tus actividades")
        }
    }

    func cotizarCon(_ id: Int) { borrador.activityId = id; errorActividades = nil }

    /// Sin iniciar: la inicia (hora real; pide la entrada del día) y abre el formulario.
    func iniciarYCotizar(_ id: Int) async {
        guard iniciando == nil else { return }
        iniciando = id
        errorAlEmpezar = nil
        defer { iniciando = nil }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: id)
            borrador.activityId = id
        } catch {
            errorAlEmpezar = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
        }
    }

    /// Ninguna sirve: crea la actividad de cotización a mi nombre, la inicia y abre el formulario.
    func crearEIniciar(_ texto: String) async {
        guard iniciando == nil, R.puedeCrearActividad(texto) else { return }
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        // Repetir el mismo texto tras un corte manda el mismo envío (la hora incluida); y si ya se creó y solo faltó
        // iniciarla, no se crea otra.
        if intento?.texto != limpio { intento = (limpio, Date(), nil) }
        iniciando = -1
        errorAlEmpezar = nil
        defer { iniciando = nil }
        do {
            let resultado: AsistenteCreacionResultado
            if let creada = intento?.creada {
                resultado = .creada(creada)
            } else {
                resultado = try await AsistenteIaRepository.shared.crear(R.cuerpoActividad(texto, ahora: intento?.ahora ?? Date()), paraMi: true)
            }
            switch resultado {
            case .enCola:
                errorAlEmpezar = "Sin conexión: la actividad se creará al volver la señal. Cotiza desde ella entonces."
            case .creada(let id):
                intento?.creada = id
                try await CoreRepository.shared.iniciarActividad(activityId: id)
                intento = nil
                // Lo que ya dijo va a «Dime qué cotizar»: de ahí salen partidas, cliente y proyecto sin escribirlo dos veces.
                if textoIa.isEmpty { textoIa = String(limpio.prefix(R.maxTextoIa)) }
                borrador.activityId = id
            }
        } catch {
            errorAlEmpezar = error.toUserMessage(fallback: "No se pudo crear la actividad")
            await cargarActividades()
        }
    }

    func arrancar() async {
        if let editarId {
            await abrirParaEditar(editarId)
            return
        }
        await cargarActividades()
        await cargarPlantillas()
        guard let dto = try? await repo.valoresPorOmision() else { return }
        valores = R.valoresDe(dto)
        if !borrador.partidas.isEmpty { recalcular() }
    }

    /// Pide los totales esperando 350 ms a que la persona termine de tocar «+» o «−»; cada cambio cancela el anterior.
    private func recalcular() {
        calculo?.cancel()
        guard let cuerpo = R.cuerpoVistaPrevia(borrador, valores) else {
            totales = nil; calculando = false; errorTotales = nil
            return
        }
        calculando = true
        errorTotales = nil
        calculo = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 350_000_000)
            guard !Task.isCancelled, let self else { return }
            do {
                let r = try await self.repo.vistaPrevia(cuerpo)
                guard !Task.isCancelled else { return }
                self.totales = r
                self.calculando = false
            } catch {
                guard !Task.isCancelled else { return }
                self.calculando = false
                self.totales = nil
                self.errorTotales = error.toUserMessage(fallback: "No se pudo calcular el total")
            }
        }
    }

    // MARK: Cliente

    func cargarClientes(forzar: Bool = false) {
        guard !cargandoClientes, clientes == nil || forzar else { return }
        cargandoClientes = true
        errorClientes = nil
        Task {
            do {
                let lista = try await repo.clientesParaCotizar()
                let puede = (try? await ClientesRepository.shared.permissions().puedeAgregar) ?? false
                clientes = lista
                puedeCrearCliente = puede
            } catch {
                errorClientes = error.toUserMessage(fallback: "No se pudieron cargar los clientes")
            }
            cargandoClientes = false
        }
    }

    func elegirCliente(_ c: R.Cliente) {
        borrador.cliente = c
        error = nil
    }

    /// Da de alta al cliente en el padrón comercial y lo deja elegido. Solo con señal: sin el id no se liga.
    func crearCliente(nombre: String, razon: String, correo: String, telefono: String, listo: @escaping () -> Void) {
        guard R.problemaDeAltaDeCliente(nombre: nombre, correo: correo, telefono: telefono) == nil,
              let limpio = R.nombreDeCliente(nombre), !creandoCliente else { return }
        creandoCliente = true
        errorCrearCliente = nil
        Task {
            do {
                try await CoreRepository.requireOnline()
                let razonLimpia = R.nombreDeCliente(razon)
                let cuerpo = CoreSalesClientCreateBody(
                    name: limpio, legalName: razonLimpia, billingEmail: R.correoDeCliente(correo),
                    billingPhone: R.telefonoDeCliente(telefono), sectors: [R.segmento]
                )
                guard let creado = try await ClientesRepository.shared.create(cuerpo) else {
                    throw CoreError.queuedOffline
                }
                let nombreFinal = creado.name.trimmingCharacters(in: .whitespaces)
                borrador.cliente = R.Cliente(
                    id: creado.id,
                    nombre: nombreFinal.isEmpty ? limpio : nombreFinal,
                    razonSocial: razonLimpia,
                    correo: R.correoDeCliente(correo),
                    telefono: R.telefonoDeCliente(telefono)
                )
                clientes = nil
                clienteNuevoIa = nil
                error = nil
                creandoCliente = false
                listo()
            } catch {
                creandoCliente = false
                errorCrearCliente = error.toUserMessage(fallback: "No se pudo dar de alta al cliente")
            }
        }
    }

    // MARK: Partidas

    func buscarPartidas(_ texto: String) {
        busqueda?.cancel()
        consultaPartida = texto
        errorPartidas = nil
        guard R.normalizar(texto).count >= R.minLetrasPartida else {
            sugerencias = []; buscandoPartidas = false
            return
        }
        buscandoPartidas = true
        busqueda = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 300_000_000)
            guard !Task.isCancelled, let self else { return }
            do {
                let r = try await self.repo.partidasFrecuentes(
                    texto.trimmingCharacters(in: .whitespaces),
                    moneda: R.condiciones(self.borrador, self.valores).moneda
                )
                guard !Task.isCancelled else { return }
                self.sugerencias = r
            } catch {
                guard !Task.isCancelled else { return }
                self.sugerencias = []
                self.errorPartidas = error.toUserMessage(fallback: "No se pudo buscar en el catálogo")
            }
            self.buscandoPartidas = false
        }
    }

    func limpiarBusqueda() {
        busqueda?.cancel()
        consultaPartida = ""; sugerencias = []; buscandoPartidas = false; errorPartidas = nil
    }

    func agregarFrecuente(_ f: PartidaFrecuenteDto) {
        borrador.partidas.append(R.partidaDeFrecuente(f, clave: R.siguienteClave(borrador.partidas)))
        error = nil
        recalcular()
    }

    func agregarManual(nombre: String, cantidad: String, precio: String) -> Bool {
        guard let p = R.partidaManual(clave: R.siguienteClave(borrador.partidas), nombre: nombre, cantidad: cantidad, precio: precio) else { return false }
        borrador.partidas.append(p)
        error = nil
        recalcular()
        return true
    }

    func cambiarCantidad(_ clave: Int, _ cantidad: Int) {
        borrador.partidas = R.conCantidad(borrador.partidas, clave: clave, cantidad: cantidad)
        recalcular()
    }

    func quitar(_ clave: Int) {
        borrador.partidas = R.sinPartida(borrador.partidas, clave: clave)
        recalcular()
    }

    /// Precio unitario escrito a mano (sobre todo lo que la IA dejó sin precio); false si no se entiende. Cambiarlo la da por revisada.
    func cambiarPrecio(_ clave: Int, _ texto: String) -> Bool {
        let limpio = texto.replacingOccurrences(of: ",", with: "").replacingOccurrences(of: "$", with: "")
        guard let centavos = R.centavosDe(limpio), centavos >= 0,
              let i = borrador.partidas.firstIndex(where: { $0.clave == clave }) else { return false }
        borrador.partidas[i].precioCentavos = centavos
        borrador.partidas[i].revisar = false
        recalcular()
        return true
    }

    /// «Editar partida»: nombre, cantidad y precio a la vez (también lo que armó la IA). False si algo no se entiende; nada cambia.
    func editarPartida(_ clave: Int, nombre: String, cantidad: String, precio: String) -> Bool {
        let limpio = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let precioLimpio = precio.replacingOccurrences(of: ",", with: "").replacingOccurrences(of: "$", with: "").trimmingCharacters(in: .whitespaces)
        guard !limpio.isEmpty,
              let cant = Int(cantidad.trimmingCharacters(in: .whitespaces)), (1...R.maxCantidad).contains(cant),
              let centavos = R.centavosDe(precioLimpio), centavos >= 0,
              let i = borrador.partidas.firstIndex(where: { $0.clave == clave }) else { return false }
        borrador.partidas[i].nombre = String(limpio.prefix(2_000))
        borrador.partidas[i].cantidad = cant
        borrador.partidas[i].precioCentavos = centavos
        borrador.partidas[i].revisar = false
        recalcular()
        return true
    }

    /// «Sí es esto»: la partida que propuso la IA sí es lo que se pidió.
    func marcarRevisada(_ clave: Int) {
        guard let i = borrador.partidas.firstIndex(where: { $0.clave == clave }) else { return }
        borrador.partidas[i].revisar = false
    }

    // MARK: Cotizar con IA

    /// Lo dicho se vuelve partidas del borrador (la misma lectura que la web). Nada se guarda: quien cotiza revisa lo marcado y guarda.
    /// El cliente se elige solo si es seguro; si se parece a alguno se pregunta; el proyecto solo si estaba vacío.
    func cotizarConIa() async {
        let texto = textoIa.trimmingCharacters(in: .whitespacesAndNewlines)
        guard texto.count >= 2, !pensandoIa else { return }
        pensandoIa = true; errorIa = nil; resumenIa = nil; clientesParecidosIa = []
        clienteNuevoIa = nil; complementosIa = []; parecidaIa = nil; avisosIa = []
        defer { pensandoIa = false }
        do {
            let r = try await repo.interpretar(String(texto.prefix(R.maxTextoIa)), moneda: R.condiciones(borrador, valores).moneda)
            var agregadas = 0, porRevisar = 0
            for p in r.partidas {
                if let partida = R.partidaDePropuesta(p, clave: R.siguienteClave(borrador.partidas)) {
                    borrador.partidas.append(partida)
                    agregadas += 1
                    if partida.revisar { porRevisar += 1 }
                }
            }
            var avisoCliente = ""
            if borrador.cliente == nil, let c = r.cliente {
                let nombre = (c.nombre ?? "").trimmingCharacters(in: .whitespaces)
                if c.seguridad == "alta", let id = c.salesClientId {
                    borrador.cliente = R.Cliente(id: id, nombre: nombre.isEmpty ? "Cliente" : nombre)
                } else if c.seguridad == "media" {
                    clientesParecidosIa = (c.parecidos ?? []).prefix(3).compactMap { p in
                        let n = (p.nombre ?? "").trimmingCharacters(in: .whitespaces)
                        return n.isEmpty ? nil : R.Cliente(id: p.id, nombre: n)
                    }
                } else if c.seguridad == "nuevo", nombre.count >= 2 {
                    // Se ofrece darlo de alta con un toque (Adam, 20-12-2026: la IA que crea, siempre con confirmación).
                    clienteNuevoIa = nombre
                }
            }
            if borrador.proyecto.trimmingCharacters(in: .whitespaces).isEmpty, let p = r.proyecto {
                borrador.proyecto = String(p.trimmingCharacters(in: .whitespaces).prefix(160))
            }
            borrador = R.conCondicionesDeFrase(borrador, r)
            complementosIa = R.complementosDe(r, borrador)
            parecidaIa = R.textoParecida(r)
            avisosIa = Array(r.avisos.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(4))
            if agregadas > 0 { textoIa = "" }
            resumenIa = R.resumenDeIa(agregadas: agregadas, porRevisar: porRevisar) + avisoCliente
            error = nil
            recalcular()
        } catch {
            errorIa = error.toUserMessage(fallback: "No se pudo armar la cotización; agrega las partidas a mano")
        }
    }

    func elegirClienteDeIa(_ c: R.Cliente) {
        borrador.cliente = c
        clientesParecidosIa = []
        clienteNuevoIa = nil
        error = nil
    }

    /// «Suele ir con esto» → se suma como partida (marcada para revisar si no es segura o no trae precio).
    func agregarComplemento(_ p: PartidaPropuestaDto) {
        guard let partida = R.partidaDePropuesta(p, clave: R.siguienteClave(borrador.partidas)) else { return }
        borrador.partidas.append(partida)
        complementosIa.removeAll { $0 == p }
        recalcular()
    }

    func cerrarResultadoIa() {
        resumenIa = nil; clientesParecidosIa = []; clienteNuevoIa = nil; complementosIa = []; parecidaIa = nil; avisosIa = []
    }

    // MARK: Dictar con el micrófono de la app

    /// Primer toque: pide permiso si hace falta y empieza a grabar. Segundo toque: termina, pasa a texto y cotiza.
    func tocarMicrofono() async {
        if grabando { await terminarDeGrabar(); return }
        guard !pensandoIa, !transcribiendo else { return }
        sinMicrofono = false
        switch GrabadorVoz.permiso() {
        case .negado:
            sinMicrofono = true
            errorIa = "Sin permiso del micrófono. Escribe lo que necesitas o actívalo en Ajustes."
            return
        case .noPreguntado:
            guard await GrabadorVoz.pedirPermiso() else {
                sinMicrofono = true
                errorIa = "Sin permiso del micrófono. Escribe lo que necesitas o actívalo en Ajustes."
                return
            }
        case .concedido:
            break
        }
        guard grabador.iniciar() else {
            errorIa = "No se pudo usar el micrófono. Escribe lo que necesitas."
            return
        }
        tirarAudio()
        errorIa = nil
        msGrabados = 0
        grabando = true
        NxHaptics.tick()
        reloj?.cancel()
        reloj = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 250_000_000)
                guard let self, self.grabando else { return }
                self.msGrabados = self.grabador.transcurridoMs()
                // Llegó al tope de dos minutos o el sistema la cortó (una llamada): se cotiza lo que haya.
                if !self.grabador.sigueGrabando { await self.terminarDeGrabar(); return }
            }
        }
    }

    func terminarDeGrabar() async {
        guard grabando else { return }
        reloj?.cancel()
        let ms = max(msGrabados, grabador.transcurridoMs())
        grabando = false
        guard let archivo = grabador.detener(), AsistenteIaRules.grabacionUtil(ms: ms) else {
            errorIa = "Fue muy corto. Mantén el micrófono abierto mientras hablas."
            return
        }
        await transcribir(archivo)
    }

    /// El mismo audio, otra vez.
    func reintentarAudio() async {
        guard !pensandoIa, !transcribiendo, !grabando, let archivo = audio else { return }
        errorIa = nil
        await transcribir(archivo)
    }

    private func tirarAudio() {
        if let audio { try? FileManager.default.removeItem(at: audio) }
        audio = nil
        audioPendiente = false
    }

    deinit {
        if let audio { try? FileManager.default.removeItem(at: audio) }
    }

    private func transcribir(_ archivo: URL) async {
        audio = nil
        audioPendiente = false
        transcribiendo = true
        defer { transcribiendo = false }
        do {
            let dictado = try await AsistenteIaRepository.shared.transcribir(archivo: archivo)
            guard !dictado.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                errorIa = "No se entendió el audio. Habla más cerca o escríbelo."
                return
            }
            textoIa = R.unirDictado(textoIa, dictado)
            transcribiendo = false
            await cotizarConIa()
        } catch {
            errorIa = error.toUserMessage(fallback: "No se pudo pasar el audio a texto")
            audio = FileManager.default.fileExists(atPath: archivo.path) ? archivo : nil
            audioPendiente = audio != nil
        }
    }

    func cancelarGrabacion() {
        reloj?.cancel()
        grabador.cancelar()
        grabando = false
        msGrabados = 0
    }

    // MARK: Condiciones de esta cotización

    func cambiarMargen(_ pct: Double?) { borrador.margenPct = pct; recalcular() }
    func cambiarAnticipo(_ pct: Int?) { borrador.anticipoPct = pct; recalcular() }
    func cambiarVigencia(_ dias: Int?) { borrador.vigenciaDias = dias; recalcular() }
    func cambiarIva(_ conIva: Bool) { borrador.conIva = conIva == valores.conIva ? nil : conIva; recalcular() }
    func cambiarDolares(_ si: Bool) { borrador = R.conDolares(borrador, si, valores); recalcular() }
    func cambiarTipoCambio(_ nota: String) { borrador = R.conTipoCambio(borrador, nota) }
    func restablecerCondiciones() {
        borrador.margenPct = nil; borrador.anticipoPct = nil; borrador.vigenciaDias = nil; borrador.conIva = nil
        recalcular()
    }

    func elegirModoMargen(_ modo: CotizacionMargenModo) {
        guard !guardando, creadaId == nil, let nuevo = R.conModoMargen(borrador, modo, valores) else { return }
        borrador = nuevo
        recalcular()
    }

    // MARK: Revisión y guardar

    func cargarRevisores(forzar: Bool = false) {
        guard revisores == nil || forzar else { return }
        errorRevisores = nil
        Task {
            do { revisores = try await repo.revisores() } catch {
                errorRevisores = error.toUserMessage(fallback: "No se pudo cargar a quién pedir revisión")
            }
        }
    }

    /// Crea el borrador y, si se eligió a alguien, le pide la revisión. Si la cotización se guardó y la revisión no, queda
    /// dicho (con el folio) y se reintenta sin duplicarla.
    func guardar(listo: @escaping (Int) -> Void) {
        guard !guardando else { return }
        if let ya = creadaId {
            pedirRevision(ya, listo: listo)
            return
        }
        if let id = editarId {
            guardarCambios(id, listo: listo)
            return
        }
        guard R.puedeGuardar(borrador), var nuevo = R.cuerpo(borrador, valores: valores) else { return }
        nuevo.area = area?.rawValue
        let cuerpo = nuevo
        guardando = true
        error = nil
        errorRevision = nil
        Task {
            do {
                let creada = try await repo.crear(cuerpo)
                guard let id = creada.id, id > 0 else {
                    guardando = false
                    error = "El servidor no devolvió la cotización. Revisa la lista antes de volver a intentar."
                    return
                }
                creadaId = id
                creadaFolio = creada.quoteNumber
                pedirRevision(id, listo: listo)
            } catch {
                guardando = false
                self.error = error.toUserMessage(fallback: "No se pudo guardar la cotización")
            }
        }
    }

    /// Editar: manda solo lo que cambió y, si se eligió a alguien, pide la revisión.
    private func guardarCambios(_ id: Int, listo: @escaping (Int) -> Void) {
        guard R.puedeGuardar(borrador), !nadaQueGuardar, let d = detalle, let antes = original else { return }
        let ahora = borrador
        guardando = true
        error = nil
        errorRevision = nil
        Task {
            do {
                if E.hayCambios(antes, ahora) { try await repo.editar(id: id, cuerpo: E.cuerpo(d, original: antes, ahora)) }
                creadaId = id
                creadaFolio = d.folio
                pedirRevision(id, listo: listo)
            } catch {
                guardando = false
                self.error = error.toUserMessage(fallback: "No se pudo guardar la cotización")
            }
        }
    }

    private func pedirRevision(_ id: Int, listo: @escaping (Int) -> Void) {
        guardando = true
        errorRevision = nil
        let revisor = borrador.revisorId
        Task {
            do {
                if let revisor { try await repo.pedirRevision(id: id, userId: revisor) }
                guardando = false
                listo(id)
            } catch {
                guardando = false
                errorRevision = error.toUserMessage(fallback: "No se pudo pedir la revisión")
            }
        }
    }
}

// MARK: - Pantalla

struct NuevaCotizacionView: View {
    typealias R = NuevaCotizacionRules

    /// La cotización quedó guardada: quien abrió la hoja la cierra y abre su ficha.
    let onCreada: (Int) -> Void
    let onSalir: () -> Void

    @StateObject private var m: NuevaCotizacionModelo
    @State private var hoja: Hoja?
    @State private var confirmaSalir = false
    @State private var precioDe: NuevaCotizacionRules.Partida?
    @State private var textoPrecio = ""
    @State private var textoNombre = ""
    @State private var textoCantidad = ""
    @State private var precioMalo = false
    @State private var altaInicial: String?
    @State private var condicion: Condicion?
    @State private var textoCondicion = ""
    @State private var condicionMala = false

    /// `editarId`: editar esa cotización con la misma pantalla; `nil` = una nueva.
    init(editarId: Int? = nil, area: CotizacionesRules.Area? = nil, onCreada: @escaping (Int) -> Void, onSalir: @escaping () -> Void) {
        self.onCreada = onCreada
        self.onSalir = onSalir
        _m = StateObject(wrappedValue: NuevaCotizacionModelo(editarId: editarId, area: area))
    }

    private enum Hoja: String, Identifiable {
        case cliente, partida, revisor, plantilla, textos
        var id: String { rawValue }
    }

    /// Lo que se cambia solo para esta cotización (como Android).
    private enum Condicion: String, Identifiable {
        case margen, anticipo, vigencia, tipoCambio
        var id: String { rawValue }
        var titulo: String {
            switch self {
            case .margen: return "Margen"
            case .anticipo: return "Anticipo"
            case .vigencia: return "Vigencia"
            case .tipoCambio: return "Tipo de cambio"
            }
        }
        var ayuda: String {
            switch self {
            case .margen: return "En porcentaje, de −50 a 300. Solo para esta cotización."
            case .anticipo: return "En porcentaje, de 0 a 100. Solo para esta cotización."
            case .vigencia: return "En días, de 1 a 365. Solo para esta cotización."
            case .tipoCambio: return "Sale en el PDF. Por ejemplo: tipo de cambio DOF del día de pago."
            }
        }
    }

    var body: some View {
        NavigationStack {
          if m.editando && m.original == nil {
            abriendoEdicion
          } else if !m.editando && m.borrador.activityId == nil {
            // Para cotizar se inicia primero la actividad de la cotización (Adam, 18-12-2026).
            NuevaCotizacionDesdeActividad(m: m)
                .navigationTitle("Nueva cotización")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { onSalir() }.disabled(m.iniciando != nil) }
                }
          } else {
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    if let aviso = m.detalle.flatMap(EditarCotizacionRules.avisoDeVersion) {
                        Text(aviso)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !m.editando && !m.plantillas.isEmpty {
                        SeccionPlantilla(borrador: m.borrador) { hoja = .plantilla }.disabled(m.guardando || m.creadaId != nil)
                    }
                    seccionCotizarConIa
                    seccionCliente
                    NxOutlinedCampo(label: "Proyecto (opcional)", text: proyecto, fondoEtiqueta: NxColors.elevada)
                    seccionPartidas
                    SeccionTextos(borrador: m.borrador) { hoja = .textos }.disabled(m.guardando || m.creadaId != nil)
                    seccionCondiciones
                    seccionRevision
                    if m.creadaId != nil, let errorRevision = m.errorRevision { revisionFallida(errorRevision) }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.s)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .scrollDismissesKeyboard(.interactively)
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(NxColors.elevada.ignoresSafeArea())
            .safeAreaInset(edge: .bottom, spacing: 0) { dock }
            .navigationTitle(m.editando ? "Editar cotización" : "Nueva cotización")
            .navigationBarTitleDisplayMode(.inline)
            // El mismo filo bajo el título que las demás hojas (`NxSheet`).
            .toolbarBackground(NxColors.elevada, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") {
                        if m.hayCambios && m.creadaId == nil { confirmaSalir = true } else { onSalir() }
                    }
                    .disabled(m.guardando)
                }
            }
            // «Editar partida»: todo lo de la partida se cambia aquí, también lo que armó la IA (Adam, 19-12-2026).
            .alert("Editar partida", isPresented: Binding(get: { precioDe != nil }, set: { if !$0 { precioDe = nil } })) {
                TextField("Partida", text: $textoNombre)
                TextField("Cantidad", text: $textoCantidad).keyboardType(.numberPad)
                TextField("Precio unitario sin IVA", text: $textoPrecio).keyboardType(.decimalPad)
                Button("Guardar cambios") {
                    if let p = precioDe {
                        if m.editarPartida(p.clave, nombre: textoNombre, cantidad: textoCantidad, precio: textoPrecio) { NxHaptics.tick() } else { precioMalo = true }
                    }
                    precioDe = nil
                }
                Button("Cancelar", role: .cancel) { precioDe = nil }
            } message: {
                Text("Cambia el nombre, la cantidad o el precio.")
            }
            .alert(condicion?.titulo ?? "", isPresented: Binding(get: { condicion != nil }, set: { if !$0 { condicion = nil } })) {
                TextField(condicion?.titulo ?? "", text: $textoCondicion).keyboardType(condicion == .tipoCambio ? .default : (condicion == .margen ? .decimalPad : .numberPad))
                Button("Listo") {
                    if let c = condicion, !aplicarCondicion(c, textoCondicion) { condicionMala = true } else { NxHaptics.tick() }
                    condicion = nil
                }
                Button("Cancelar", role: .cancel) { condicion = nil }
            } message: {
                Text(condicion?.ayuda ?? "")
            }
            .alert("No se cambió", isPresented: $condicionMala) {
                Button("Entendido", role: .cancel) {}
            } message: {
                Text("Escribe solo el número, dentro del rango que se indica.")
            }
            .alert("No se guardó el cambio", isPresented: $precioMalo) {
                Button("Entendido", role: .cancel) {}
            } message: {
                Text("Revisa que tenga nombre, una cantidad de 1 en adelante y un precio como 1250.50.")
            }
            .confirmationDialog(m.editando ? "¿Descartar los cambios?" : "¿Descartar la cotización?", isPresented: $confirmaSalir, titleVisibility: .visible) {
                Button("Descartar", role: .destructive) { onSalir() }
                Button("Seguir editando", role: .cancel) {}
            } message: {
                Text("Lo que capturaste no se ha guardado.")
            }
          }
        }
        .interactiveDismissDisabled(m.hayCambios || m.guardando)
        // La misma asa y el mismo filo que las demás hojas (`NxSheet`).
        .presentationDragIndicator(.visible)
        .task { await m.arrancar() }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .cliente:
                NuevaCotizacionHojaCliente(m: m, onCerrar: { hoja = nil; altaInicial = nil }, altaInicial: altaInicial)
            case .partida:
                NuevaCotizacionHojaPartida(m: m, onCerrar: { hoja = nil })
            case .revisor:
                NuevaCotizacionHojaRevisor(m: m, onCerrar: { hoja = nil })
            case .plantilla:
                HojaPlantillas(m: m, onCerrar: { hoja = nil })
            case .textos:
                HojaTextos(m: m, onCerrar: { hoja = nil })
            }
        }
    }

    /// Mientras llega la cotización que se va a editar, o si no se pudo abrir.
    private var abriendoEdicion: some View {
        ScrollView {
            if let e = m.errorEdicion {
                NxErrorState(message: e, retry: { Task { await m.arrancar() } })
            } else {
                ProgressView("Abriendo la cotización…").frame(maxWidth: .infinity).padding(.top, 48)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(NxColors.elevada.ignoresSafeArea())
        .navigationTitle("Editar cotización")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { onSalir() } }
        }
    }

    private var proyecto: Binding<String> {
        Binding(get: { m.borrador.proyecto }, set: { m.borrador.proyecto = String($0.prefix(160)) })
    }

    // MARK: Secciones

    private var seccionCliente: some View {
        NxAgrupada(titulo: "Cliente") {
            if let c = m.borrador.cliente {
                let detalle = [
                    c.razonSocial.flatMap { $0.caseInsensitiveCompare(c.nombre) == .orderedSame ? nil : $0 },
                    c.sinAlta ? "Sin dar de alta: no podrá enviarse hasta ligarla a un cliente" : nil,
                ].compactMap { $0 }.joined(separator: " · ")
                NxFila(titulo: c.nombre, subtitulo: detalle.isEmpty ? nil : detalle, onClick: abrirClientes) {
                    NuevaCotizacionMosaico(clave: ModulosRules.claveClientes, simbolo: "person.text.rectangle")
                } trailing: {
                    Text("Cambiar").font(NxType.labelLarge).foregroundStyle(NxColors.brandText)
                }
            } else {
                NxFila(titulo: "Elegir cliente", subtitulo: "Búscalo por nombre en tu padrón", chevron: true, onClick: abrirClientes) {
                    NuevaCotizacionMosaico(clave: ModulosRules.claveClientes, simbolo: "magnifyingglass")
                } trailing: { EmptyView() }
                .accessibilityIdentifier("nueva-cotizacion-cliente")
            }
        }
    }

    /// «Cotizar con IA» en el teléfono: se dicta con el micrófono de la app (o se escribe) lo que pide el cliente y salen las
    /// partidas con los precios que la empresa ya usó, el cliente y el proyecto. Misma lectura que la web; no guarda nada: lo dudoso
    /// queda marcado y quien cotiza confirma con un toque (Adam, 20-12-2026).
    private var seccionCotizarConIa: some View {
        let ocupada = m.pensandoIa || m.transcribiendo
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxAgrupada(
                titulo: "Dime qué cotizar",
                pie: m.borrador.partidas.isEmpty
                    ? "Toma los precios de lo que tu empresa ya cotizó. Nada se guarda hasta que tú lo decidas."
                    : "Lo que agregue se suma a las partidas que ya tienes."
            ) {
                VStack(alignment: .leading, spacing: 10) {
                    if m.grabando {
                        grabandoIa
                    } else {
                        HStack(alignment: .top, spacing: 12) {
                            NxOutlinedCampo(
                                label: "Ej.: 6 cámaras bala 4 MP, NVR de 8 canales y 300 m de cable para Bodega Norte",
                                text: Binding(get: { m.textoIa }, set: { m.textoIa = String($0.prefix(R.maxTextoIa)); m.errorIa = nil; m.sinMicrofono = false }),
                                multiline: true,
                                minLines: 2
                            )
                            .accessibilityIdentifier("nueva-cotizacion-ia-texto")
                            Button {
                                Task { await m.tocarMicrofono() }
                            } label: {
                                Image(systemName: "mic.fill")
                                    .font(.system(size: 22, weight: .semibold))
                                    .foregroundStyle(.white)
                                    .frame(width: 56, height: 56)
                                    .background(Circle().fill(ocupada ? NxColors.muted : NxColors.brand))
                            }
                            .buttonStyle(.plain)
                            .disabled(ocupada || m.creadaId != nil)
                            .accessibilityLabel("Dictar lo que pide el cliente")
                            .accessibilityIdentifier("nueva-cotizacion-ia-microfono")
                        }
                        NxPrimaryButton(
                            m.transcribiendo ? "Pasando a texto…" : (m.pensandoIa ? "Buscando en tu catálogo…" : "Cotizar con IA"),
                            systemImage: "sparkles",
                            loading: ocupada,
                            enabled: m.textoIa.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 && !ocupada && m.creadaId == nil
                        ) {
                            NxHaptics.tick()
                            Task { await m.cotizarConIa() }
                        }
                    }
                    if let e = m.errorIa {
                        Text(e).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                        if m.sinMicrofono {
                            NxTextButton("Abrir Ajustes") { GrabadorVoz.abrirAjustes() }
                        } else if m.audioPendiente {
                            NxTextButton("Mandar el audio otra vez") { Task { await m.reintentarAudio() } }
                        }
                    }
                }
                .padding(16)
            }
            if m.hayResultadoIa { resultadoIa }
        }
    }

    /// Mientras se dicta: punto rojo, tiempo y las dos salidas (cancelar o terminar y cotizar).
    private var grabandoIa: some View {
        let segundos = m.msGrabados / 1000
        return VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                Circle().fill(NxColors.danger).frame(width: 12, height: 12)
                Text("Escuchando… di cantidades, equipos y para quién es")
                    .font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Text(String(format: "%d:%02d", segundos / 60, segundos % 60))
                    .font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
            }
            HStack(spacing: 12) {
                NxSecondaryButton("Cancelar") { m.cancelarGrabacion() }
                NxPrimaryButton("Terminar y cotizar", systemImage: "stop.fill") {
                    NxHaptics.tick()
                    Task { await m.terminarDeGrabar() }
                }
                .accessibilityIdentifier("nueva-cotizacion-ia-terminar")
            }
        }
        .accessibilityElement(children: .contain)
    }

    /// Lo que resultó: cuántas partidas entraron, el cliente que hay que confirmar o dar de alta, lo que suele ir con eso,
    /// una cotización casi igual y los avisos. Todo es una propuesta: cada cosa entra con un toque.
    private var resultadoIa: some View {
        NxAgrupada {
            VStack(alignment: .leading, spacing: 12) {
                if let r = m.resumenIa {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "sparkles").foregroundStyle(NxColors.brandText)
                        Text(r).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if !m.clientesParecidosIa.isEmpty {
                    Text("¿El cliente es alguno de estos?").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    ForEach(Array(m.clientesParecidosIa.enumerated()), id: \.offset) { _, c in
                        NxSecondaryButton(c.nombre, fullWidth: true) { NxHaptics.tick(); m.elegirClienteDeIa(c) }
                    }
                }
                if let nuevo = m.clienteNuevoIa {
                    HStack(alignment: .center, spacing: 12) {
                        NuevaCotizacionMosaico(clave: ModulosRules.claveClientes, simbolo: "person.badge.plus")
                        VStack(alignment: .leading, spacing: 2) {
                            Text("«\(nuevo)» no está en tu padrón").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                            Text("Dalo de alta para poder enviarle la cotización").font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        if m.puedeCrearCliente || m.clientes == nil {
                            Button("Dar de alta") {
                                altaInicial = nuevo
                                m.cargarClientes()
                                hoja = .cliente
                            }
                            .font(NxType.labelLarge)
                            .foregroundStyle(NxColors.brandText)
                            .accessibilityIdentifier("nueva-cotizacion-ia-alta")
                        }
                    }
                }
                if !m.complementosIa.isEmpty {
                    Text("Suele ir con esto").font(NxType.titleSmall).foregroundStyle(NxColors.fg2)
                    ForEach(m.complementosIa, id: \.self) { c in
                        Button { NxHaptics.tick(); m.agregarComplemento(c) } label: {
                            HStack(spacing: 12) {
                                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "plus")
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(c.name ?? c.pedido ?? "").font(NxType.titleSmall).foregroundStyle(NxColors.fg).lineLimit(2)
                                    if let marca = [c.brand, c.model].compactMap({ $0 }).joined(separator: " · ").nilSiVacio {
                                        Text(marca).font(NxType.bodySmall).foregroundStyle(NxColors.fg2).lineLimit(1)
                                    }
                                }
                                Spacer(minLength: 8)
                                if let precio = c.unitPrice, precio > 0 {
                                    Text(Dinero.pesos(Int((precio * 100).rounded()))).font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("Agregar como partida")
                    }
                }
                if let parecida = m.parecidaIa {
                    Label(parecida, systemImage: "clock.arrow.circlepath")
                        .font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ForEach(m.avisosIa, id: \.self) { aviso in
                    Text("• \(aviso)").font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack {
                    Spacer()
                    Button("Entendido") { m.cerrarResultadoIa() }
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.brandText)
                }
            }
            .padding(16)
        }
    }

    private func abrirClientes() {
        m.cargarClientes()
        hoja = .cliente
    }

    private var seccionPartidas: some View {
        let partidas = m.borrador.partidas
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxAgrupada(titulo: "Partidas", subtitulo: partidas.isEmpty ? nil : R.textoPartidas(partidas.count)) {
                ForEach(partidas) { p in
                    NuevaCotizacionFilaPartida(
                        partida: p,
                        onCantidad: { m.cambiarCantidad(p.clave, $0) },
                        onQuitar: { NxHaptics.tick(); m.quitar(p.clave) },
                        onPrecio: {
                            textoPrecio = p.precioCentavos > 0 ? String(format: "%.2f", Double(p.precioCentavos) / 100) : ""
                            textoNombre = p.nombre
                            textoCantidad = String(p.cantidad)
                            precioDe = p
                        },
                        onRevisada: { NxHaptics.tick(); m.marcarRevisada(p.clave) }
                    )
                    NxAgrupadaDivisor()
                }
                NxFila(
                    titulo: partidas.isEmpty ? "Agregar la primera partida" : "Agregar otra partida",
                    subtitulo: partidas.isEmpty ? "Búscala en lo que ya cotizaste o escríbela" : nil,
                    tituloColor: partidas.isEmpty ? NxColors.fg : NxColors.brandText,
                    onClick: { m.limpiarBusqueda(); hoja = .partida }
                ) {
                    NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "plus")
                } trailing: { EmptyView() }
                .accessibilityIdentifier("nueva-cotizacion-agregar-partida")
            }
            if !partidas.isEmpty { totales }
        }
    }

    @ViewBuilder private var totales: some View {
        if let filas = R.filasDeTotales(m.totales, R.condiciones(m.borrador, m.valores)) {
            NxAgrupada(titulo: "Totales", pie: m.calculando ? "Calculando… · Montos en \(monedaActual)" : "Montos en \(monedaActual), calculados al momento") {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(filas) { f in
                        if f.tenue {
                            Text("\(f.etiqueta): \(Dinero.pesos(f.centavos))")
                                .font(NxType.bodySmall).monospacedDigit()
                                .foregroundStyle(NxColors.muted)
                        } else {
                            HStack(alignment: .firstTextBaseline) {
                                Text(f.etiqueta)
                                    .font(f.destacada ? NxType.titleSmall : NxType.bodyMedium)
                                    .foregroundStyle(f.destacada ? NxColors.fg : NxColors.fg2)
                                Spacer(minLength: 12)
                                Text(Dinero.pesos(f.centavos))
                                    .font(f.destacada ? NxType.titleMedium : NxType.bodyMedium).monospacedDigit()
                                    .foregroundStyle(NxColors.fg)
                                    .lineLimit(1)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .opacity(m.calculando ? 0.55 : 1)
            }
        } else {
            Text(m.errorTotales.map { "\($0). Subtotal sin IVA \(Dinero.pesos(R.subtotalCentavos(m.borrador.partidas))); el total se calcula al guardar." } ?? "Calculando el total…")
                .font(NxType.bodySmall)
                .foregroundStyle(m.errorTotales != nil ? NxColors.dangerText : NxColors.muted)
                .padding(.horizontal, 4)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// Margen, anticipo, vigencia e IVA de esta cotización (la empresa pone los de siempre) y dónde se aplica el margen.
    private var monedaActual: String { R.condiciones(m.borrador, m.valores).moneda }

    private var seccionCondiciones: some View {
        let c = R.condiciones(m.borrador, m.valores)
        let abierta = !m.guardando && m.creadaId == nil
        let cambiadas = R.condicionesCambiadas(m.borrador, m.valores)
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxAgrupada(
                titulo: "Condiciones",
                pie: cambiadas
                    ? "Cambiaste las condiciones solo para esta cotización."
                    : (m.editando ? "Las que ya tiene esta cotización. Tócalas para cambiarlas." : "Las de tu empresa. Tócalas para cambiarlas solo aquí.")
            ) {
                filaCondicion(.margen, valor: "\(R.porcentaje(c.margenPct)) %", habilitada: abierta)
                NxAgrupadaDivisor()
                filaCondicion(.anticipo, valor: "\(c.anticipoPct) %", habilitada: abierta)
                NxAgrupadaDivisor()
                filaCondicion(.vigencia, valor: R.textoDias(c.vigenciaDias), habilitada: abierta)
                NxAgrupadaDivisor()
                Toggle(isOn: Binding(get: { c.conIva }, set: { NxHaptics.tick(); m.cambiarIva($0) })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Con IVA").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                        Text(c.conIva ? "Se suma el \(c.ivaPct) % al total" : "El total va sin IVA").font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                    }
                }
                .tint(NxColors.brand)
                .disabled(!abierta)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                NxAgrupadaDivisor()
                filasDeMoneda(abierta: abierta)
                if cambiadas {
                    NxAgrupadaDivisor()
                    Button(m.editando ? "Volver a las que tenía" : "Volver a las de la empresa") { NxHaptics.tick(); m.restablecerCondiciones() }
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.brandText)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .padding(.horizontal, 16)
                        .disabled(!abierta)
                }
            }
            NxFormGroup(
                header: "Dónde va el margen",
                footer: "El total es el mismo en las dos opciones; cambia cómo se desglosa."
            ) {
                NxChoiceList(
                    opciones: CotizacionMargenModo.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta, detalle: $0.explicacion) },
                    seleccion: R.modoDe(m.borrador, m.valores),
                    habilitado: abierta
                ) { modo in
                    NxHaptics.tick()
                    m.elegirModoMargen(modo)
                }
            }
        }
    }

    @ViewBuilder
    private func filasDeMoneda(abierta: Bool) -> some View {
        let dolares = R.enDolares(m.borrador, m.valores)
        Toggle(isOn: Binding(get: { dolares }, set: { NxHaptics.tick(); m.cambiarDolares($0) })) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Cotizar en dólares (USD)").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                Text(R.textoDolares(m.borrador, m.valores)).font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
            }
        }
        .tint(NxColors.brand)
        .disabled(!abierta)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .accessibilityIdentifier("nueva-cotizacion-dolares")
        if dolares {
            let nota = R.tipoCambio(m.borrador)
            let accion: (() -> Void)? = abierta ? { abrirCondicion(.tipoCambio) } : nil
            NxAgrupadaDivisor()
            NxFila(titulo: Condicion.tipoCambio.titulo, subtitulo: nota.isEmpty ? "Anota cuál aplica al pagar" : nota, chevron: abierta, onClick: accion)
                .accessibilityIdentifier("nueva-cotizacion-condicion-tipoCambio")
        }
    }

    private func filaCondicion(_ cond: Condicion, valor: String, habilitada: Bool) -> some View {
        let accion: (() -> Void)? = habilitada ? { abrirCondicion(cond) } : nil
        return NxFila(titulo: cond.titulo, chevron: habilitada, onClick: accion) {
            Text(valor).font(NxType.bodyLarge).monospacedDigit().foregroundStyle(NxColors.fg)
        }
        .accessibilityIdentifier("nueva-cotizacion-condicion-\(cond.rawValue)")
    }

    private func abrirCondicion(_ cond: Condicion) {
        let c = R.condiciones(m.borrador, m.valores)
        switch cond {
        case .margen: textoCondicion = R.porcentaje(c.margenPct)
        case .anticipo: textoCondicion = String(c.anticipoPct)
        case .vigencia: textoCondicion = String(c.vigenciaDias)
        case .tipoCambio: textoCondicion = R.tipoCambio(m.borrador)
        }
        condicion = cond
    }

    /// Guarda lo escrito si se entiende; igual al de la empresa, vuelve a «el de la empresa».
    private func aplicarCondicion(_ cond: Condicion, _ texto: String) -> Bool {
        switch cond {
        case .margen:
            guard let v = R.margenDe(texto) else { return false }
            m.cambiarMargen(v == m.valores.margenPct ? nil : v)
        case .anticipo:
            guard let v = R.anticipoDe(texto) else { return false }
            m.cambiarAnticipo(v == m.valores.anticipoPct ? nil : v)
        case .vigencia:
            guard let v = R.vigenciaDe(texto) else { return false }
            m.cambiarVigencia(v == m.valores.vigenciaDias ? nil : v)
        case .tipoCambio:
            m.cambiarTipoCambio(texto)
        }
        return true
    }

    private var seccionRevision: some View {
        let elegido = m.borrador.revisorId
        let nombre = elegido.flatMap { id in m.revisores?.first { $0.id == id }?.nombre }
        return NxAgrupada(titulo: "Revisión", pie: "Opcional: le llega el aviso para que la revise antes de enviarla.") {
            NxFila(
                titulo: elegido == nil ? "Sin revisión" : "Pedir revisión a",
                subtitulo: elegido == nil ? "Toca para elegir a alguien" : (nombre ?? "Persona elegida"),
                chevron: true,
                onClick: { m.cargarRevisores(); hoja = .revisor }
            ) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.aprobaciones.rawValue, simbolo: "checkmark.seal")
            } trailing: { EmptyView() }
        }
    }

    private func revisionFallida(_ mensaje: String) -> some View {
        NxAgrupada {
            VStack(alignment: .leading, spacing: 10) {
                Text("Se guardó \(m.creadaFolio ?? "la cotización"), pero no se pudo pedir la revisión.")
                    .font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                Text(mensaje).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText)
                NxSecondaryButton("Abrir sin pedir revisión") {
                    if let id = m.creadaId { onCreada(id) }
                }
            }
            .padding(16)
        }
    }

    /// El total del servidor siempre a la vista, el motivo si no se puede guardar y el botón que guarda.
    private var dock: some View {
        let faltante = R.faltante(m.borrador) ?? (m.nadaQueGuardar ? "Todavía no cambias nada" : nil)
        let reintento = m.creadaId != nil
        let total = R.filasDeTotales(m.totales, R.condiciones(m.borrador, m.valores))?.first(where: \.destacada)?.centavos
        return VStack(spacing: 8) {
            if let total {
                HStack(alignment: .firstTextBaseline) {
                    Text("Total · \(monedaActual)").font(NxType.titleSmall).foregroundStyle(NxColors.fg2)
                    Spacer()
                    Text(Dinero.pesos(total)).font(NxType.titleLarge).monospacedDigit().foregroundStyle(NxColors.fg).lineLimit(1)
                }
                .opacity(m.calculando ? 0.55 : 1)
                .accessibilityElement(children: .combine)
            }
            if let faltante, !reintento {
                Text(faltante).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    .frame(maxWidth: .infinity)
            }
            // Junto al botón: al final del formulario no se veía y parecía que no pasaba nada.
            if let error = m.error {
                Text(error).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            NxPrimaryButton(
                reintento ? "Reintentar la revisión" : R.textoBoton(m.borrador, editando: m.editando),
                loading: m.guardando,
                enabled: reintento || faltante == nil
            ) {
                NxHaptics.exito()
                m.guardar(listo: onCreada)
            }
            .accessibilityIdentifier("nueva-cotizacion-guardar")
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .background { NxLosaInferior() }
    }
}

// MARK: - Piezas

/// El mosaico del módulo: relleno de su tinta y glifo blanco (Clientes, Cotizaciones, Aprobaciones).
struct NuevaCotizacionMosaico: View {
    let clave: String
    let simbolo: String

    var body: some View {
        Image(systemName: simbolo)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 36, height: 36)
            .background(ModulosRules.tintaDe(clave).relleno, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Una partida: nombre, marca y modelo, importe; abajo los pasos − n + y el precio por unidad, y quitar.
private struct NuevaCotizacionFilaPartida: View {
    let partida: NuevaCotizacionRules.Partida
    let onCantidad: (Int) -> Void
    let onQuitar: () -> Void
    var onPrecio: () -> Void = {}
    var onRevisada: () -> Void = {}

    var body: some View {
        let p = partida
        let marca = [p.marca, p.modelo].compactMap { $0 }.joined(separator: " · ")
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    // Tocar el nombre abre «Editar partida» (nombre, cantidad y precio).
                    Button(action: onPrecio) {
                        Text(p.nombre).font(NxType.titleSmall).foregroundStyle(NxColors.fg).lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Editar la partida")
                    if !marca.isEmpty {
                        Text(marca).font(NxType.bodySmall).foregroundStyle(NxColors.muted).lineLimit(1)
                    }
                    if p.revisar {
                        Text((p.pedido.map { "Pediste: «\($0)». " } ?? "") + (p.precioCentavos == 0 ? "Ponle precio." : "Revisa que sea eso."))
                            .font(NxType.bodySmall).foregroundStyle(NxColors.warningText).lineLimit(3)
                        if p.precioCentavos > 0 {
                            Button("Sí es esto", action: onRevisada)
                                .font(NxType.labelLarge).foregroundStyle(NxColors.brandText)
                                .frame(minHeight: 44)
                        }
                    }
                }
                Spacer(minLength: 8)
                Text(Dinero.pesos(p.importeCentavos)).font(NxType.titleSmall).monospacedDigit()
                    .foregroundStyle(NxColors.fg).lineLimit(1)
            }
            HStack(spacing: 10) {
                pasos
                // Tocar el precio lo cambia (lo que la IA dejó sin precio se llena aquí).
                Button(action: onPrecio) {
                    Text((p.precioCentavos == 0 ? (p.manoDeObraCentavos > 0 ? "Mano de obra" : "Poner precio") : "× \(Dinero.pesos(p.precioCentavos))") + (p.unidad.isEmpty ? "" : " / \(p.unidad.lowercased())"))
                        .font(NxType.bodySmall).monospacedDigit()
                        .foregroundStyle(p.precioCentavos == 0 ? NxColors.brandText : NxColors.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("Cambiar el precio de \(p.nombre)")
                Spacer(minLength: 0)
                Button(action: onQuitar) {
                    Image(systemName: "trash")
                        .font(.system(size: 16, weight: .regular))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Quitar \(p.nombre)")
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, 6)
        .padding(.top, 12)
        .padding(.bottom, 4)
    }

    /// − n +: una pastilla hundida con dos botones de 44 y la cantidad en tabulares (como el control de pasos de iOS).
    private var pasos: some View {
        let n = partida.cantidad
        return HStack(spacing: 0) {
            boton("minus", habilitado: n > 1) { onCantidad(n - 1) }
            Text("\(n)").font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
                .frame(minWidth: 28)
            boton("plus", habilitado: n < NuevaCotizacionRules.maxCantidad) { onCantidad(n + 1) }
        }
        .background(NxColors.sunken, in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cantidad de \(partida.nombre)")
        .accessibilityValue("\(n)")
        .accessibilityAdjustableAction { dir in
            switch dir {
            case .increment: onCantidad(n + 1)
            case .decrement: onCantidad(n - 1)
            @unknown default: break
            }
        }
    }

    private func boton(_ simbolo: String, habilitado: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: { NxHaptics.tick(); accion() }) {
            Image(systemName: simbolo)
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(habilitado ? NxColors.fg : NxColors.muted.opacity(0.5))
                .frame(width: 44, height: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado)
    }
}

// MARK: - Hojas

private struct NuevaCotizacionHojaCliente: View {
    typealias R = NuevaCotizacionRules
    @ObservedObject var m: NuevaCotizacionModelo
    let onCerrar: () -> Void
    /// «Dar de alta» desde la propuesta de la IA: abre «Nuevo cliente» con el nombre puesto.
    var altaInicial: String? = nil

    @State private var consulta = ""
    @State private var nuevo = false
    @State private var nombre = ""
    @State private var razon = ""
    @State private var correo = ""
    @State private var telefono = ""
    @State private var intentado = false

    var body: some View {
        Group {
            if nuevo { formularioNuevo } else { lista }
        }
        .onAppear {
            if let a = altaInicial, !nuevo, nombre.isEmpty { nombre = a; intentado = false; nuevo = true }
        }
    }

    private var lista: some View {
        let todos = m.clientes ?? []
        let filtrados = R.filtrarClientes(todos, consulta: consulta)
        return NxSheet(title: "Elegir cliente", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 12) {
                NxSearchField(text: $consulta, placeholder: "Nombre o razón social")
                if m.puedeCrearCliente {
                    NxAgrupada {
                        NxFila(
                            titulo: "Nuevo cliente",
                            subtitulo: consulta.trimmingCharacters(in: .whitespaces).isEmpty
                                ? "Dalo de alta en tu padrón" : "Dar de alta «\(consulta.trimmingCharacters(in: .whitespaces))»",
                            onClick: {
                                nombre = consulta.trimmingCharacters(in: .whitespaces)
                                razon = ""; correo = ""; telefono = ""; intentado = false
                                nuevo = true
                            }
                        ) {
                            NuevaCotizacionMosaico(clave: ModulosRules.claveClientes, simbolo: "person.crop.circle.badge.plus")
                        } trailing: { EmptyView() }
                    }
                }
                if let error = m.errorClientes, m.clientes == nil {
                    NxErrorBlock(message: error, onRetry: { m.cargarClientes(forzar: true) })
                } else if m.cargandoClientes && m.clientes == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                } else {
                    if filtrados.isEmpty {
                        Text(consulta.trimmingCharacters(in: .whitespaces).isEmpty ? "Tu padrón de clientes está vacío." : "Nadie se llama así en tu padrón.")
                            .font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    } else {
                        NxAgrupada {
                            ForEach(Array(filtrados.enumerated()), id: \.element.id) { i, dto in
                                if i > 0 { NxAgrupadaDivisor() }
                                let nom = (dto.name ?? "").trimmingCharacters(in: .whitespaces)
                                let razon = (dto.legalName ?? "").trimmingCharacters(in: .whitespaces)
                                NxFila(
                                    titulo: nom.isEmpty ? "Cliente \(dto.id)" : nom,
                                    subtitulo: razon.isEmpty || razon.caseInsensitiveCompare(nom) == .orderedSame ? nil : razon,
                                    onClick: { m.elegirCliente(R.clienteDe(dto)); onCerrar() }
                                ) {
                                    NxAvatar(nombre: nom.isEmpty ? "Cliente" : nom, size: 36, estilo: .persona)
                                } trailing: { EmptyView() }
                            }
                        }
                    }
                    if R.puedeUsarSoloNombre(consulta, todos) {
                        NxSecondaryButton("Usar «\(consulta.trimmingCharacters(in: .whitespaces))» sin dar de alta") {
                            m.elegirCliente(R.clienteSoloNombre(consulta))
                            onCerrar()
                        }
                    }
                }
            }
        }
    }

    private var formularioNuevo: some View {
        let problema = R.problemaDeAltaDeCliente(nombre: nombre, correo: correo, telefono: telefono)
        return NxSheet(
            title: "Nuevo cliente",
            cancelLabel: "Volver",
            actionLabel: "Dar de alta",
            actionEnabled: (problema == nil || !intentado) && !m.creandoCliente,
            actionLoading: m.creandoCliente,
            disabledReason: intentado ? problema : nil,
            size: .completa,
            dismissDisabled: m.creandoCliente,
            onCancel: { m.errorCrearCliente = nil; nuevo = false },
            onAction: {
                intentado = true
                guard problema == nil else { return }
                NxHaptics.exito()
                m.crearCliente(nombre: nombre, razon: razon, correo: correo, telefono: telefono) { onCerrar() }
            }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                CampoDelineado(
                    etiqueta: "Nombre del cliente", texto: $nombre,
                    error: intentado && R.nombreDeCliente(nombre) == nil ? "Escribe el nombre (mínimo 2 letras)" : nil,
                    mayusculas: true, maxLargo: 120
                )
                CampoDelineado(etiqueta: "Razón social (opcional)", texto: $razon, mayusculas: true, maxLargo: 160)
                CampoDelineado(
                    etiqueta: "Correo para enviarle la cotización (opcional)", texto: $correo,
                    error: intentado && !correo.isEmpty && R.correoDeCliente(correo) == nil ? "Revisa el correo: parece incompleto" : nil,
                    teclado: .emailAddress, maxLargo: 120
                )
                CampoDelineado(
                    etiqueta: "Teléfono (opcional)", texto: $telefono,
                    error: intentado && !telefono.isEmpty && R.telefonoDeCliente(telefono) == nil ? "Revisa el teléfono: faltan dígitos" : nil,
                    teclado: .phonePad, maxLargo: 24
                )
                Text("Se da de alta en tu padrón y queda elegido. El RFC y lo demás para facturar se completa en Clientes, con «Editar datos».")
                    .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let e = m.errorCrearCliente { NxErrorBlock(message: e) }
            }
        }
    }
}

private struct NuevaCotizacionHojaPartida: View {
    typealias R = NuevaCotizacionRules
    @ObservedObject var m: NuevaCotizacionModelo
    let onCerrar: () -> Void

    @State private var manual = false
    @State private var nombre = ""
    @State private var cantidad = "1"
    @State private var precio = ""
    @State private var intentado = false

    var body: some View {
        if manual { formularioManual } else { buscar }
    }

    private var consulta: Binding<String> {
        Binding(get: { m.consultaPartida }, set: { m.buscarPartidas($0) })
    }

    private var buscar: some View {
        let listo = R.normalizar(m.consultaPartida).count >= R.minLetrasPartida
        let agregadas = Set(m.borrador.partidas.map(\.nombre))
        return NxSheet(title: "Agregar partida", cancelLabel: "Listo", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 12) {
                NxSearchField(text: consulta, placeholder: "Busca: cámara, NVR, cable…")
                Text("Lo que ya cotizó tu empresa, con el precio de la última vez.")
                    .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                if let error = m.errorPartidas {
                    NxErrorBlock(message: error, onRetry: { m.buscarPartidas(m.consultaPartida) })
                } else if m.buscandoPartidas {
                    NxSkeletonList(itemCount: 3, itemHeight: 56)
                } else if !listo {
                    Text("Escribe al menos 2 letras para buscar.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                } else if m.sugerencias.isEmpty {
                    Text("Nada parecido en lo que ya cotizaste.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                } else {
                    NxAgrupada {
                        ForEach(Array(m.sugerencias.enumerated()), id: \.offset) { i, f in
                            if i > 0 { NxAgrupadaDivisor() }
                            fila(f, yaEsta: agregadas.contains((f.name ?? "").trimmingCharacters(in: .whitespaces)))
                        }
                    }
                }
                NxSecondaryButton(listo ? "Escribir «\(m.consultaPartida.trimmingCharacters(in: .whitespaces))» a mano" : "Escribir una a mano") {
                    nombre = m.consultaPartida.trimmingCharacters(in: .whitespaces)
                    precio = ""; cantidad = "1"; intentado = false
                    manual = true
                }
            }
        }
    }

    private func fila(_ f: PartidaFrecuenteDto, yaEsta: Bool) -> some View {
        let marca = [f.brand, f.model].compactMap { s -> String? in
            let t = (s ?? "").trimmingCharacters(in: .whitespaces); return t.isEmpty ? nil : t
        }.joined(separator: " ")
        let veces = f.veces.map { $0 == 1 ? "1 vez" : "\($0) veces" }
        let detalle = [marca.isEmpty ? nil : marca, veces].compactMap { $0 }.joined(separator: " · ")
        return NxFila(
            titulo: (f.name ?? "").trimmingCharacters(in: .whitespaces),
            subtitulo: detalle.isEmpty ? nil : detalle,
            onClick: { NxHaptics.tick(); m.agregarFrecuente(f) }
        ) {
            VStack(alignment: .trailing, spacing: 2) {
                Text(Dinero.pesos(R.centavosDe(f.unitPrice) ?? 0)).font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
                if yaEsta {
                    Label("Agregada", systemImage: "checkmark")
                        .font(NxType.labelSmall).foregroundStyle(NxColors.successText)
                }
            }
        }
    }

    private var formularioManual: some View {
        let ok = R.partidaManual(clave: 0, nombre: nombre, cantidad: cantidad, precio: precio) != nil
        return NxSheet(
            title: "Partida a mano",
            cancelLabel: "Volver",
            actionLabel: "Agregar",
            actionEnabled: ok || !intentado,
            disabledReason: intentado && !ok ? "Revisa el concepto, la cantidad y el precio" : nil,
            size: .alta,
            onCancel: { manual = false },
            onAction: {
                intentado = true
                if m.agregarManual(nombre: nombre, cantidad: cantidad, precio: precio) {
                    NxHaptics.tick()
                    onCerrar()
                }
            }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                CampoDelineado(etiqueta: "Concepto", texto: $nombre, error: intentado && nombre.trimmingCharacters(in: .whitespaces).isEmpty ? "Escribe qué es" : nil, mayusculas: true)
                CampoDelineado(
                    etiqueta: "Cantidad", texto: Binding(get: { cantidad }, set: { cantidad = String($0.filter(\.isNumber).prefix(5)) }),
                    error: intentado && (Int(cantidad) ?? 0) < 1 ? "Mínimo 1" : nil,
                    teclado: .numberPad
                )
                CampoImporte(
                    titulo: "Precio por pieza (sin IVA)", crudo: $precio, ayuda: nil,
                    error: intentado && Dinero.parsearCentavos(precio) == nil ? "Escribe el precio" : nil
                )
            }
        }
    }
}

private struct NuevaCotizacionHojaRevisor: View {
    @ObservedObject var m: NuevaCotizacionModelo
    let onCerrar: () -> Void

    var body: some View {
        let elegido = m.borrador.revisorId
        NxSheet(title: "Pedir revisión a", size: .alta, onCancel: onCerrar) {
            if let error = m.errorRevisores, m.revisores == nil {
                NxErrorBlock(message: error, onRetry: { m.cargarRevisores(forzar: true) })
            } else if let revisores = m.revisores {
                NxAgrupada {
                    NxFila(titulo: "Sin revisión", onClick: { m.borrador.revisorId = nil; onCerrar() }) {
                        marca(elegido == nil)
                    }
                    ForEach(revisores) { r in
                        NxAgrupadaDivisor()
                        let nombre = (r.nombre ?? "").trimmingCharacters(in: .whitespaces)
                        NxFila(
                            titulo: nombre.isEmpty ? "Persona \(r.id)" : nombre,
                            subtitulo: r.puesto,
                            onClick: { m.borrador.revisorId = r.id; onCerrar() }
                        ) {
                            NxAvatar(nombre: nombre.isEmpty ? "?" : nombre, size: 36, estilo: .persona)
                        } trailing: {
                            marca(elegido == r.id)
                        }
                    }
                }
            } else {
                NxSkeletonList(itemCount: 4, itemHeight: 56)
            }
        }
    }

    @ViewBuilder private func marca(_ si: Bool) -> some View {
        if si {
            Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.brandText)
                .accessibilityLabel("Elegido")
        }
    }
}
