import SwiftUI

// MARK: - «Nueva cotización» (espejo de `NuevaCotizacionScreen.kt` / `NuevaCotizacionViewModel.kt` de Android)
//
// Cliente → partidas (con búsqueda en lo que la empresa ya cotizó) → guardar el borrador, con la revisión opcional. Un flujo
// corto para el teléfono: el objetivo, el alcance, los términos y los planos se afinan en la computadora. El folio, los totales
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
    /// La actividad que se está iniciando (-1 = la que se crea).
    @Published var iniciando: Int?
    /// «Cotizar con IA»: la frase (escrita o dictada), si está pensando y lo que resultó.
    @Published var textoIa = ""
    @Published var pensandoIa = false
    @Published var resumenIa: String?
    @Published var errorIa: String?
    /// El cliente dicho se parece a alguno del padrón: se pregunta «¿Es …?» en vez de elegirlo solo.
    @Published var clientesParecidosIa: [R.Cliente] = []

    private var busqueda: Task<Void, Never>?
    private var calculo: Task<Void, Never>?
    private let repo = CotizacionesRepository.shared

    var hayCambios: Bool { borrador.cliente != nil || !borrador.partidas.isEmpty }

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
        errorActividades = nil
        defer { iniciando = nil }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: id)
            borrador.activityId = id
        } catch {
            errorActividades = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
        }
    }

    /// Ninguna sirve: crea la actividad de cotización a mi nombre, la inicia y abre el formulario.
    func crearEIniciar(_ texto: String) async {
        guard iniciando == nil, R.puedeCrearActividad(texto) else { return }
        iniciando = -1
        errorActividades = nil
        defer { iniciando = nil }
        do {
            switch try await AsistenteIaRepository.shared.crear(R.cuerpoActividad(texto), paraMi: true) {
            case .enCola:
                errorActividades = "Sin conexión: la actividad se creará al volver la señal. Cotiza desde ella entonces."
            case .creada(let id):
                try await CoreRepository.shared.iniciarActividad(activityId: id)
                if borrador.proyecto.isEmpty { borrador.proyecto = String(texto.trimmingCharacters(in: .whitespacesAndNewlines).prefix(160)) }
                borrador.activityId = id
            }
        } catch {
            errorActividades = error.toUserMessage(fallback: "No se pudo crear la actividad")
            await cargarActividades()
        }
    }

    func arrancar() async {
        await cargarActividades()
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
                let r = try await self.repo.partidasFrecuentes(texto.trimmingCharacters(in: .whitespaces))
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
        borrador.partidas[i].nombre = String(limpio.prefix(200))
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
        defer { pensandoIa = false }
        do {
            let r = try await repo.interpretar(String(texto.prefix(R.maxTextoIa)))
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
                } else if c.seguridad == "nuevo", !nombre.isEmpty {
                    avisoCliente = " «\(nombre)» no está en tu padrón: dalo de alta en Cliente."
                }
            }
            if borrador.proyecto.trimmingCharacters(in: .whitespaces).isEmpty, let p = r.proyecto {
                borrador.proyecto = String(p.trimmingCharacters(in: .whitespaces).prefix(160))
            }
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
        error = nil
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
        guard R.puedeGuardar(borrador), let cuerpo = R.cuerpo(borrador, valores: valores) else { return }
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

    @StateObject private var m = NuevaCotizacionModelo()
    @State private var hoja: Hoja?
    @State private var confirmaSalir = false
    @State private var precioDe: NuevaCotizacionRules.Partida?
    @State private var textoPrecio = ""
    @State private var textoNombre = ""
    @State private var textoCantidad = ""
    @State private var precioMalo = false

    private enum Hoja: String, Identifiable {
        case cliente, partida, revisor
        var id: String { rawValue }
    }

    var body: some View {
        NavigationStack {
          if m.borrador.activityId == nil {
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
                    seccionCotizarConIa
                    seccionCliente
                    NxOutlinedCampo(label: "Proyecto (opcional)", text: proyecto, fondoEtiqueta: NxColors.surface)
                    seccionPartidas
                    seccionMargen
                    seccionRevision
                    if let error = m.error { NxErrorBlock(message: error) }
                    if m.creadaId != nil, let errorRevision = m.errorRevision { revisionFallida(errorRevision) }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.s)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .scrollDismissesKeyboard(.interactively)
            .nxScreenBackground()
            .safeAreaInset(edge: .bottom, spacing: 0) { dock }
            .navigationTitle("Nueva cotización")
            .navigationBarTitleDisplayMode(.inline)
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
            .alert("No se guardó el cambio", isPresented: $precioMalo) {
                Button("Entendido", role: .cancel) {}
            } message: {
                Text("Revisa que tenga nombre, una cantidad de 1 en adelante y un precio como 1250.50.")
            }
            .confirmationDialog("¿Descartar la cotización?", isPresented: $confirmaSalir, titleVisibility: .visible) {
                Button("Descartar", role: .destructive) { onSalir() }
                Button("Seguir editando", role: .cancel) {}
            } message: {
                Text("Lo que capturaste no se ha guardado.")
            }
          }
        }
        .interactiveDismissDisabled(m.hayCambios || m.guardando)
        .task { await m.arrancar() }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .cliente:
                NuevaCotizacionHojaCliente(m: m, onCerrar: { hoja = nil })
            case .partida:
                NuevaCotizacionHojaPartida(m: m, onCerrar: { hoja = nil })
            case .revisor:
                NuevaCotizacionHojaRevisor(m: m, onCerrar: { hoja = nil })
            }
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

    /// «Cotizar con IA» en el teléfono: se escribe o se dicta (micrófono del teclado) lo que pide el cliente y salen las partidas,
    /// el cliente y el proyecto. Misma lectura que la web; no guarda nada y lo dudoso queda marcado para revisar.
    private var seccionCotizarConIa: some View {
        NxAgrupada(
            titulo: "Dime qué cotizar",
            pie: m.borrador.partidas.isEmpty ? "Escríbelo o díctalo con el micrófono del teclado. Revisas todo antes de guardar." : nil
        ) {
            VStack(alignment: .leading, spacing: 10) {
                NxOutlinedCampo(
                    label: "Ej.: 8 cámaras domo y un NVR de 16 para Bodega Norte",
                    text: Binding(get: { m.textoIa }, set: { m.textoIa = String($0.prefix(R.maxTextoIa)); m.errorIa = nil }),
                    multiline: true,
                    minLines: 2
                )
                .accessibilityIdentifier("nueva-cotizacion-ia-texto")
                if let e = m.errorIa {
                    Text(e).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
                }
                NxPrimaryButton(
                    m.pensandoIa ? "Armando…" : "Armar la cotización",
                    systemImage: "sparkles",
                    loading: m.pensandoIa,
                    enabled: m.textoIa.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 && !m.pensandoIa
                ) {
                    NxHaptics.tick()
                    Task { await m.cotizarConIa() }
                }
                if let r = m.resumenIa {
                    Text(r).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if !m.clientesParecidosIa.isEmpty {
                    Text("¿El cliente es alguno de estos?").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    ForEach(Array(m.clientesParecidosIa.enumerated()), id: \.offset) { _, c in
                        NxSecondaryButton(c.nombre, fullWidth: true) { NxHaptics.tick(); m.elegirClienteDeIa(c) }
                    }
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
        if let filas = R.filasDeTotales(m.totales, m.valores) {
            NxAgrupada(titulo: "Totales", pie: m.calculando ? "Calculando… · Montos en \(m.valores.moneda)" : "Montos en \(m.valores.moneda), calculados al momento") {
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

    private var seccionMargen: some View {
        let actual = R.modoDe(m.borrador, m.valores)
        return NxFormGroup(
            header: "Margen general",
            footer: "Margen de \(R.porcentaje(m.valores.margenPct)) %. El total es el mismo en las dos opciones; cambia cómo se desglosa."
        ) {
            NxChoiceList(
                opciones: CotizacionMargenModo.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta, detalle: $0.explicacion) },
                seleccion: actual,
                habilitado: !m.guardando && m.creadaId == nil
            ) { modo in
                NxHaptics.tick()
                m.elegirModoMargen(modo)
            }
        }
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
        let faltante = R.faltante(m.borrador)
        let reintento = m.creadaId != nil
        let total = R.filasDeTotales(m.totales, m.valores)?.first(where: \.destacada)?.centavos
        return VStack(spacing: 8) {
            if let total {
                HStack(alignment: .firstTextBaseline) {
                    Text("Total · \(m.valores.moneda)").font(NxType.titleSmall).foregroundStyle(NxColors.fg2)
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
            NxPrimaryButton(
                reintento ? "Reintentar la revisión" : R.textoBoton(m.borrador),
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
        .background(NxColors.card.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(NxColors.border).frame(height: 1) }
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
                    Text((p.precioCentavos == 0 ? "Poner precio" : "× \(Dinero.pesos(p.precioCentavos))") + (p.unidad.isEmpty ? "" : " / \(p.unidad.lowercased())"))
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

    @State private var consulta = ""
    @State private var nuevo = false
    @State private var nombre = ""
    @State private var razon = ""
    @State private var correo = ""
    @State private var telefono = ""
    @State private var intentado = false

    var body: some View {
        if nuevo { formularioNuevo } else { lista }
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
                Text("Se da de alta en tu padrón y queda elegido. El RFC y la dirección fiscal se completan en la computadora.")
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
