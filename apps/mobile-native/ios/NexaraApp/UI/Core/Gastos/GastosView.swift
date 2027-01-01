import SwiftUI

// MARK: - Estado de la pantalla

/// La pantalla de Gastos: la lista, sus filtros y las cuatro cosas que se
/// pueden hacer con un gasto desde el teléfono (`GastosViewModel.kt`).
///
/// **Un fallo al refrescar no borra lo que ya se veía**: la primera carga
/// fallida va a `error`; un refresco fallido deja los datos y avisa en una cinta.
/// Filtro y búsqueda no vuelven a pedir nada: la lista llega entera y
/// `GastosRules` la filtra en memoria.
@MainActor
final class GastosModelo: ObservableObject {
    enum EstadoPantalla { case cargando, error, vacio, contenido }

    @Published private(set) var datos: [Gasto]?
    @Published private(set) var cargando = true
    @Published private(set) var refrescando = false
    @Published private(set) var error: String?
    @Published var avisoRefresco: String?

    @Published private(set) var filtro: GastosRules.Filtro = .todos
    @Published var consulta = ""

    /// Lo que pasa con una acción: registrar, aprobar, rechazar o pagar.
    @Published private(set) var enviando = false
    @Published var errorAccion: String?
    @Published var avisoAccion: String?

    /// Si se enseñan los botones de decidir (`contabilidad.manage`). Pista, no autoridad.
    let puedeDecidir: Bool = GastosRepository.administraGastos()

    /// Si la ficha ofrece «Historial»: solo a quien el API se lo enseña (administradores de la consola).
    let veHistorial: Bool = GastosRepository.veHistorial()

    /// Dirección aprueba, no captura: abre en lo que falta aprobar y sin «Registrar».
    let esDireccion: Bool = CoreOrg.esDireccion(
        email: SessionStore.shared.currentUser?.email,
        roleKey: SessionStore.shared.currentUser?.roleKey
    )

    /// Quién soy: nadie aprueba un gasto suyo, y la hoja no ofrece «Aprobar» en uno mío.
    let miUsuarioId: Int? = SessionStore.shared.currentUser.flatMap { Int($0.id) }

    /// Por qué NO puedo aprobar este gasto a mano (es mío, o es de más de $5,000 y no soy dirección); `nil` si puedo.
    /// Es una pista; el 403 del servidor manda. Rechazar no se limita.
    func motivoNoAprobar(_ gasto: Gasto) -> String? {
        let esSuperAdmin = SessionStore.shared.currentUser?.isSuperAdmin ?? false
        return GastosRules.motivoParaNoAprobar(gasto, miUsuarioId: miUsuarioId, esDireccion: esDireccion || esSuperAdmin)
    }

    private let repo = GastosRepository.shared
    private var arrancado = false
    /// El filtro de entrada se pone una sola vez: un refresco no le cambia el que ya eligió.
    private var filtroInicialPuesto = false

    var todos: [Gasto] { datos ?? [] }
    var hayDatos: Bool { datos != nil }

    /// Los cuatro estados son excluyentes (`nxEstadoPantalla` de Android).
    /// «Hay datos» es que haya **filas**: una empresa sin gastos cae en VACÍO.
    var estadoPantalla: EstadoPantalla {
        if !todos.isEmpty { return .contenido }
        if cargando { return .cargando }
        if let error, !error.isEmpty { return .error }
        return .vacio
    }

    func gasto(clave: String) -> Gasto? { todos.first { $0.id == clave } }

    /// La primera carga la dispara la pantalla, y solo una vez.
    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await lanzar(refresco: false)
    }

    func refrescar() async { await lanzar(refresco: true) }

    func reintentar() {
        let refresco = hayDatos
        Task { await lanzar(refresco: refresco) }
    }

    func descartarAviso() { avisoRefresco = nil }

    func cambiarFiltro(_ nuevo: GastosRules.Filtro) { filtro = nuevo }

    /// Tocar el filtro que ya está puesto vuelve a «Todos».
    func alternarFiltro(_ nuevo: GastosRules.Filtro) {
        filtro = filtro == nuevo ? .todos : nuevo
    }

    /// La tira de cifras manda la clave de la celda que se tocó.
    func alternarPorClave(_ clave: String) {
        if let nuevo = GastosRules.Filtro.porClave(clave) { alternarFiltro(nuevo) }
    }

    func limpiarAccion() {
        errorAccion = nil
        avisoAccion = nil
    }

    func autorizar(_ id: Int) {
        ejecutar(
            hecho: "Gasto aprobado",
            enCola: "Sin conexión: la aprobación quedó en la cola y se mandará al recuperar señal",
            fallo: "No se pudo aprobar el gasto"
        ) { [repo] in try await repo.resolver(id: id, aprobar: true, nota: nil) }
    }

    /// El motivo es obligatorio en la pantalla aunque el servidor lo acepte vacío:
    /// se concatena al concepto del lado del servidor y queda en el registro.
    func rechazar(_ id: Int, motivo: String) {
        ejecutar(
            hecho: "Gasto rechazado",
            enCola: "Sin conexión: el rechazo quedó en la cola y se mandará al recuperar señal",
            fallo: "No se pudo rechazar el gasto"
        ) { [repo] in try await repo.resolver(id: id, aprobar: false, nota: motivo) }
    }

    /// Marca el pago; el servidor levanta el asiento contable y sella el folio.
    func marcarPagado(_ id: Int, pago: PagoDeGasto, comprobante: ComprobanteAdjunto? = nil) {
        ejecutar(
            hecho: "Gasto marcado como pagado",
            enCola: "Sin conexión: el pago quedó en la cola y se mandará al recuperar señal",
            fallo: "No se pudo marcar el gasto como pagado"
        ) { [repo] in try await repo.marcarPagado(id: id, pago: pago, comprobante: comprobante) }
    }

    /// ¿Se ofrecen «Editar» y «Cancelar solicitud»? Solo a quien CREÓ el gasto, y mientras siga «Por aprobar» (tanda 2,
    /// 20-12-2026). Es una pista; manda el 400 / 403 del servidor, que la hoja enseña con sus palabras.
    func puedeCorregir(_ gasto: Gasto) -> Bool {
        SolicitudPropiaRules.puedeCorregirGasto(gasto, miId: miUsuarioId)
    }

    /// `POST expenses/:id/revertir`: lo lanza la hoja del motivo, que cuenta el fallo con las palabras del servidor.
    func regresarDecision(_ id: Int, motivo: String, reabrirPago: Bool) async throws {
        try await repo.revertir(id: id, motivo: motivo)
        avisoAccion = RegresarDecisionRules.aviso(reabrirPago: reabrirPago)
        await lanzar(refresco: true)
    }

    /// Quita un gasto mal capturado y sin pagar.
    func borrar(_ id: Int) {
        ejecutar(hecho: "Gasto eliminado", enCola: "Gasto eliminado", fallo: "No se pudo eliminar el gasto") { [repo] in
            try await repo.borrar(id: id)
            return false
        }
    }

    /// `POST expenses/:id/cancelar`. Lo lanza la hoja de confirmación, que cuenta el fallo con las palabras del servidor;
    /// al salir bien se avisa (la pantalla cierra la ficha) y se relee la lista.
    func cancelarPropio(_ id: Int, motivo: String?) async throws {
        try await repo.cancelar(id: id, motivo: motivo)
        avisoAccion = "Gasto cancelado"
        await lanzar(refresco: true)
    }

    /// `PATCH expenses/:id` con lo que quien lo creó corrigió. `fecha` solo si cambió; `ticket` solo si tomó otra foto.
    func corregirPropio(
        _ id: Int,
        borrador: GastosEdicionRules.Borrador,
        fecha: String?,
        ticket: CapturedGeoPhoto?
    ) async throws {
        guard let centavos = Dinero.parsearCentavos(borrador.importe), centavos > 0 else {
            throw CoreError.message("Ese importe no se entiende")
        }
        try await repo.editar(
            id: id,
            concepto: borrador.concepto,
            centavos: centavos,
            categoria: borrador.categoria,
            esRecurrente: borrador.recurrente,
            fecha: fecha,
            ticket: ticket
        )
        avisoAccion = "Gasto corregido"
        await lanzar(refresco: true)
    }

    /// Registra un gasto con la foto del ticket. El importe se convierte a
    /// centavos aquí: la cifra que viaja es la que validó `faltaParaRegistrar`.
    func registrar(
        concepto: String,
        importe: String,
        categoria: String,
        esRecurrente: Bool,
        fecha: String,
        ticket: CapturedGeoPhoto
    ) {
        guard let centavos = Dinero.parsearCentavos(importe), centavos > 0 else {
            errorAccion = "Ese importe no se entiende"
            return
        }
        ejecutar(
            hecho: "Gasto registrado; queda por aprobar",
            enCola: "Sin conexión: el gasto quedó en la cola con su foto y se mandará al recuperar señal",
            fallo: "No se pudo registrar el gasto"
        ) { [repo] in
            try await repo.registrar(
                concepto: concepto,
                centavos: centavos,
                categoria: categoria,
                esRecurrente: esRecurrente,
                fecha: fecha,
                ticket: ticket
            )
        }
    }

    /// El molde de las cuatro acciones: avisar que se está enviando, contar la
    /// verdad del resultado y releer del servidor (que sella folios y pólizas).
    /// «En cola» es un resultado distinto de «hecho», no un éxito con otro nombre.
    private func ejecutar(
        hecho: String,
        enCola: String,
        fallo: String,
        bloque: @escaping () async throws -> Bool
    ) {
        guard !enviando else { return }
        enviando = true
        errorAccion = nil
        avisoAccion = nil
        Task {
            do {
                let seEncolo = try await bloque()
                // Primero se relee y luego se avisa: «marcado como pagado» junto a «Por pagar» invitaba a pagarlo dos veces.
                if !seEncolo { await lanzar(refresco: true) }
                enviando = false
                avisoAccion = seEncolo ? enCola : hecho
            } catch let problema {
                enviando = false
                errorAccion = problema.toUserMessage(fallback: fallo)
            }
        }
    }

    private func lanzar(refresco: Bool) async {
        if refresco {
            refrescando = true
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            let lista = try await repo.lista()
            datos = lista
            if !filtroInicialPuesto {
                filtroInicialPuesto = true
                filtro = GastosRules.filtroInicial(lista, esDireccion: esDireccion)
            }
            cargando = false
            refrescando = false
            error = nil
            avisoRefresco = nil
        } catch let problema {
            let mensaje = problema.toUserMessage(fallback: "No se pudieron cargar los gastos")
            cargando = false
            refrescando = false
            if hayDatos {
                avisoRefresco = mensaje
            } else {
                error = mensaje
            }
        }
    }
}


// MARK: - Pantalla

/// Gastos administrativos (`/erp/finance/expenses`) en el teléfono
/// (`GastosScreen.kt`).
///
/// Aquí se hace lo que se hace con el teléfono en la mano: **registrar el gasto
/// con la foto del ticket**, **aprobarlo o marcarlo pagado** y, quien lo creó, **corregirlo o cancelarlo** mientras
/// siga por aprobar (tanda 2, 20-12-2026). El reporte por fechas sale de la barra y se lee aquí.
///
/// Orden (SISTEMA-APPS): el encabezado de módulo (cuánto hay por aprobar, por pagar y pagado; los chips con
/// su recuento y la lupa) y las filas en UNA tarjeta, con el monto a la
/// derecha (con centavos) y un chevron que dice que se pueden abrir. El único botón primario es el «+» de la barra
/// («Registrar gasto»). Dirección no lo tiene: abre en lo que falta aprobar (`GastosRules.filtroInicial`).
///
/// Va dentro del `NavigationStack` del hub «Más»: aquí no se crea otro.
struct GastosView: View {
    @StateObject private var modelo = GastosModelo()

    /// Qué hoja está abierta. Se guarda la clave y no la fila: al releer del
    /// servidor, la hoja enseña el gasto nuevo, no la copia vieja.
    @State private var abierto: GastoHojaClave?
    /// Capataz 13-12: aprobar desde la fila con una confirmación que dice cuánto (antes: abrir la hoja y aprobar).
    @State private var porAprobar: Gasto?
    @State private var altaAbierta = false
    @State private var reporteAbierto = false
    @State private var reporteListo: ReporteGastosPdf?
    @State private var reporteVisto: ReporteGastosPdf?
    @State private var snackbar: String?

    var body: some View {
        let todos = modelo.todos
        let estado = modelo.estadoPantalla

        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = modelo.avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.descartarAviso() })
                }

                switch estado {
                case .cargando:
                    NxSkeletonList(itemCount: 5, itemHeight: 68)
                case .error:
                    NxErrorBlock(message: modelo.error, onRetry: { modelo.reintentar() })
                case .vacio:
                    if modelo.esDireccion {
                        NxEmptyState(
                            title: "Todavía no hay gastos",
                            subtitle: GastosRules.vacioDireccion,
                            systemImage: GastosRules.iconoVacio
                        )
                    } else {
                        // Aquí el aviso lleva la única acción: el «+» de la barra se esconde.
                        NxEmptyState(
                            title: "Todavía no hay gastos",
                            subtitle: GastosRules.vacioCaptura,
                            systemImage: GastosRules.iconoVacio,
                            actionLabel: "Registrar un gasto",
                            onAction: { altaAbierta = true }
                        )
                    }
                case .contenido:
                    contenido(todos)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.xs)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .scrollDismissesKeyboard(.interactively)
        .nxRecargable { await modelo.refrescar() }
        .nxScreenBackground()
        // Registrar es la acción de esta pantalla: un «+» en la barra, no un botón flotante que tape la
        // última fila. Está siempre en el mismo lugar, también con la lista vacía (igual que Android).
        // Antes de `toolbar`: el «+» queda a la derecha, como en los demás módulos.
        .nxAddButton("Registrar gasto", visible: !modelo.esDireccion) { altaAbierta = true }
        .toolbar {
            // Lo ve quien entra a Gastos, como «Exportar PDF» en la web: el servidor acota de quién son.
            ToolbarItem(placement: .topBarTrailing) {
                Button { reporteAbierto = true } label: {
                    Image(systemName: "doc.text")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Reporte por fechas")
                .accessibilityIdentifier("gastos-reporte")
            }
        }
        // El visor abre cuando la hoja ya se cerró: dos presentaciones a la vez se estorban.
        .sheet(isPresented: $reporteAbierto, onDismiss: { reporteVisto = reporteListo; reporteListo = nil }) {
            ReporteGastosHoja(onListo: { reporteListo = $0; reporteAbierto = false }, onCerrar: { reporteAbierto = false })
        }
        .fullScreenCover(item: $reporteVisto) { pdf in
            NavigationStack {
                PDFViewerScreen(title: pdf.titulo, data: pdf.data)
                    .nxBrandNavBar(title: "Reporte de gastos", showsBell: false)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { reporteVisto = nil } }
                    }
            }
        }
        .overlay(alignment: .bottom) {
            if let snackbar {
                FinanzasSnackbar(mensaje: snackbar)
                    .padding(.bottom, NxSpacing.screenH)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .sheet(isPresented: $altaAbierta, onDismiss: { modelo.errorAccion = nil }) {
            HojaDeAltaDeGasto(modelo: modelo, onCerrar: { altaAbierta = false })
        }
        .modifier(ConfirmarAprobacionDeGasto(porAprobar: $porAprobar, onVer: { abierto = GastoHojaClave(id: $0.id) }) { modelo.autorizar($0) })
        .nxHojaODetalle(
            item: $abierto,
            id: { modelo.gasto(clave: $0.id)?.idServidor },
            vacio: "Elige un gasto", "Aquí ves su comprobante sin perder la lista.",
            alCerrar: { modelo.errorAccion = nil }
        ) { clave in
            HojaDeGasto(clave: clave.id, modelo: modelo, onCerrar: { abierto = nil })
        }
        .task { await modelo.arrancar() }
        // El resultado bueno se cuenta una vez y cierra la hoja que lo pidió:
        // dejarla abierta sobre una lista que ya cambió invita a repetir.
        .onChange(of: modelo.avisoAccion) { _, nuevo in
            guard let nuevo else { return }
            abierto = nil
            altaAbierta = false
            modelo.limpiarAccion()
            mostrar(nuevo)
        }
        // Un fallo con una hoja abierta lo cuenta la hoja; sin hoja, la cinta.
        .onChange(of: modelo.errorAccion) { _, nuevo in
            guard let nuevo, abierto == nil, !altaAbierta else { return }
            modelo.errorAccion = nil
            mostrar(nuevo)
        }
    }

    @ViewBuilder
    private func contenido(_ todos: [Gasto]) -> some View {
        let visibles = GastosRules.aplicar(todos, filtro: modelo.filtro, consulta: modelo.consulta)
        let conteos = GastosRules.conteos(todos)

        NxEncabezadoDeModulo(
            cifras: [
                NxCifraCompacta(id: "por-aprobar", valor: suma(todos, .porAutorizar), etiqueta: "Por aprobar", color: NxColors.naranja, onTap: { modelo.alternarFiltro(.porAutorizar) }),
                NxCifraCompacta(id: "por-pagar", valor: suma(todos, .porPagar), etiqueta: "Por pagar", onTap: { modelo.alternarFiltro(.porPagar) }),
                NxCifraCompacta(id: "pagado", valor: suma(todos, .pagados), etiqueta: "Pagado", onTap: { modelo.alternarFiltro(.pagados) }),
            ],
            pastillas: GastosRules.Filtro.allCases.map { opcion in
                PastillaDeConsulta(
                    etiqueta: opcion.etiqueta,
                    conteo: conteos[opcion],
                    seleccionada: opcion == modelo.filtro,
                    onClick: { modelo.alternarFiltro(opcion) }
                )
            },
            consulta: todos.count > 6 ? $modelo.consulta : nil,
            placeholder: "Buscar por concepto, persona o categoría"
        )

        if visibles.isEmpty {
            vacioDeFiltro
        } else {
            // Con un filtro elegido el título repetía la pastilla de arriba.
            if modelo.filtro == .todos { NxSectionHeader(title: GastosRules.tituloLista(modelo.filtro)) }

            // UNA tarjeta (radio 16, borde de 1 px) con las filas separadas por una línea.
            VStack(spacing: 0) {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, gasto in
                    FilaDeGasto(
                        gasto: gasto,
                        primera: indice == 0,
                        // El chip repetía el filtro elegido («Por aprobar» en la lista «Por aprobar»): solo en «Todos».
                        conChip: modelo.filtro == .todos,
                        onAbrir: { abierto = GastoHojaClave(id: gasto.id) },
                        onAprobar: puedeAprobarDesdeLaFila(gasto) ? { porAprobar = gasto } : nil
                    )
                }
            }
            .nxAbrirPrimero(visibles.first?.idServidor) { id in abierto = visibles.first { $0.idServidor == id }.map { GastoHojaClave(id: $0.id) } }
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .nxCardSurface()
        }
    }

    /// Lo que suman los gastos de un estado, para la franja de cifras.
    private func suma(_ todos: [Gasto], _ filtro: GastosRules.Filtro) -> String {
        Dinero.pesos(GastosRules.sumaCentavos(todos.filter { GastosRules.cumple($0, filtro) }))
    }

    /// La palomita de la fila: solo en lo pendiente, si administro gastos y la regla local no lo impide (el 403 manda).
    private func puedeAprobarDesdeLaFila(_ gasto: Gasto) -> Bool {
        gasto.idServidor != nil && modelo.puedeDecidir && GastosRules.estadoDe(gasto) == .pendiente
            && modelo.motivoNoAprobar(gasto) == nil
    }

    /// El vacío de un filtro no es el de una empresa sin gastos: se nombra el
    /// filtro y se ofrece deshacerlo.
    @ViewBuilder
    private var vacioDeFiltro: some View {
        let consulta = modelo.consulta
        if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún gasto coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { modelo.consulta = "" }
            )
        } else {
            let filtro = modelo.filtro
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: Self.subtituloVacio(filtro),
                systemImage: GastosRules.iconoVacio,
                actionLabel: "Ver todos",
                onAction: { modelo.cambiarFiltro(.todos) }
            )
        }
    }

    private static func subtituloVacio(_ filtro: GastosRules.Filtro) -> String {
        switch filtro {
        case .porAutorizar: return "No hay gastos esperando visto bueno. Al día."
        case .porPagar: return "No queda ningún gasto aprobado sin pagar."
        case .sinComprobante: return "Todos los gastos tienen su comprobante. Nada bloquea el cierre."
        case .pagados: return "Todavía no se ha liquidado ningún gasto."
        case .rechazados: return "No se ha rechazado ninguno. Buena señal."
        case .todos: return "No hay gastos en este filtro."
        }
    }

    /// `showSnackbar` de Android: dura lo que el «Short» de Material (4 s).
    private func mostrar(_ texto: String) {
        withAnimation(.easeOut(duration: 0.2)) { snackbar = texto }
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if snackbar == texto {
                withAnimation(.easeIn(duration: 0.2)) { snackbar = nil }
            }
        }
    }
}

/// `Int`/`String` no es `Identifiable`, y `sheet(item:)` lo exige.
struct GastoHojaClave: Identifiable, Hashable {
    let id: String
}

// MARK: - Fila

/// «¿Aprobar $1,250.00?» con el concepto: la única confirmación de aprobar desde la fila (capataz 13-12).
private struct ConfirmarAprobacionDeGasto: ViewModifier {
    @Binding var porAprobar: Gasto?
    /// Abre el gasto con su comprobante, para verlo antes de decidir.
    let onVer: (Gasto) -> Void
    let onAprobar: (Int) -> Void

    private var titulo: String {
        guard let gasto = porAprobar else { return "" }
        return "¿Aprobar \(GastosRules.montoTexto(gasto))?"
    }

    private var mostrando: Binding<Bool> {
        Binding(get: { porAprobar != nil }, set: { if !$0 { porAprobar = nil } })
    }

    private static func detalle(_ gasto: Gasto) -> String {
        let concepto = GastosRules.conceptoTexto(gasto)
        return GastosRules.sinComprobante(gasto) ? concepto + " · sin comprobante" : concepto
    }

    func body(content: Content) -> some View {
        content.confirmationDialog(titulo, isPresented: mostrando, titleVisibility: .visible, presenting: porAprobar) { (gasto: Gasto) in
            Button("Aprobar") {
                NxHaptics.exito()
                if let id = gasto.idServidor { onAprobar(id) }
                porAprobar = nil
            }
            Button(GastosRules.sinComprobante(gasto) ? "Ver el gasto" : "Ver el comprobante") {
                porAprobar = nil
                onVer(gasto)
            }
            Button("Cancelar", role: .cancel) { porAprobar = nil }
        } message: { (gasto: Gasto) in
            Text(Self.detalle(gasto))
        }
    }
}

/// Una fila de la tarjeta de gastos (`FilaDeGasto` de Android).
///
/// Concepto (15 seminegrita) y contexto (13) a la izquierda; **monto a la derecha con centavos y en cifras de
/// ancho fijo**, y debajo la fecha y el estado como chip (la única señal de estado de la fila). La
/// alarma —que falte el comprobante— va bajo el concepto, con su icono. El chevron del
/// extremo dice que la fila se abre; toda ella es un solo objetivo de toque.
private struct FilaDeGasto: View {
    let gasto: Gasto
    let primera: Bool
    var conChip = true
    let onAbrir: () -> Void
    var onAprobar: (() -> Void)? = nil

    @Environment(\.nxAbierto) private var enPanel
    private var aLaDerecha: Bool { enPanel != nil && enPanel == gasto.idServidor }

    /// Ancho mínimo de la columna del monto: que la cifra no baile de fila en fila.
    private static let anchoMonto: CGFloat = 96

    var body: some View {
        let estado = GastosRules.estadoDe(gasto)
        let concepto = GastosRules.conceptoTexto(gasto)
        let monto = GastosRules.montoTexto(gasto)
        let fecha = GastosRules.fechaTexto(gasto)
        let faltaTicket = GastosRules.sinComprobante(gasto)

        Button(action: onAbrir) {
            VStack(spacing: 0) {
                // La línea va arriba de cada fila menos la primera, con el sangrado único de 16.
                if !primera {
                    NxInsetDivider()
                }
                HStack(alignment: .center, spacing: NxSpacing.s) {
                    VStack(alignment: .leading, spacing: 2) {
                        // Ronda 3 (19-12-2026): la fila no pasa de tres líneas (antes concepto y contexto a dos cada uno, más la
                        // alarma): con «Sin comprobante» el concepto se queda en una.
                        Text(concepto)
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(faltaTicket ? 1 : 2)
                            .multilineTextAlignment(.leading)
                        Text(GastosRules.contextoTexto(gasto))
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                            .multilineTextAlignment(.leading)
                        if faltaTicket {
                            HStack(spacing: 4) {
                                Image(systemName: "exclamationmark.circle")
                                    .font(.system(size: 12, weight: .semibold))
                                    .accessibilityHidden(true)
                                Text("Sin comprobante")
                                    .font(NxType.labelMedium)
                            }
                            .foregroundStyle(NxColors.dangerText)
                            .padding(.top, 2)
                        } else if onAprobar != nil {
                            // Lo mismo que Aprobaciones dice del mismo gasto: se puede ver la foto antes de firmar.
                            Text("Ver comprobante o rechazar")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.brandText)
                        } else if GastosRules.puedeAutorizar(gasto) {
                            Text("Lo aprueba Dirección")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    VStack(alignment: .trailing, spacing: 4) {
                        // Los centavos más chicos (`NxDinero`).
                        NxDinero.texto(
                            monto,
                            fuente: .system(size: 15, weight: .bold),
                            centavos: .system(size: 12, weight: .bold)
                        )
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        Text(fecha)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                        if conChip {
                            NxStatusChip(text: GastosRules.etiquetaEstado(gasto), tone: GastosRules.tonoEstado(estado))
                        }
                    }
                    .frame(minWidth: Self.anchoMonto, alignment: .trailing)

                    if onAprobar == nil {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    } else {
                        // Hueco del mismo ancho que la pastilla, que va encima (fuera del botón de la fila).
                        NxBotonDeFila(titulo: "Aprobar") {}.hidden().accessibilityHidden(true)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.s)
                .frame(minHeight: NxMetrics.minTap)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(aLaDerecha ? NxColors.brandSoft : NxColors.card)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(aLaDerecha ? .isSelected : [])
        // La fila entera se lee de una vez con VoiceOver.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            "\(concepto), \(monto), \(GastosRules.etiquetaEstado(gasto)), \(fecha)"
                + (faltaTicket ? ", sin comprobante" : "")
        )
        .accessibilityHint("Abre el gasto")
        .accessibilityAddTraits(.isButton)
        .overlay(alignment: .trailing) {
            if let onAprobar {
                // La misma pastilla suave que Aprobaciones y Viáticos.
                NxBotonDeFila(titulo: "Aprobar", accion: onAprobar)
                .padding(.trailing, NxSpacing.screenH)
                .accessibilityLabel("Aprobar \(concepto)")
            }
        }
    }
}
