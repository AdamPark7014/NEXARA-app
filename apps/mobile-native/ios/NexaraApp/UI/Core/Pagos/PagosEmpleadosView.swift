import SwiftUI

/// Pagos a empleados (`/erp/finance/employee-payments`) en el teléfono — espejo
/// de `PagosScreen.kt` (`PagosEmpleadosScreen`).
///
/// Solo le sale a dirección (`CoreNavigation.extraModules`). Cada pago es una fila densa
/// que contesta **a quién**, **cuánto**, **de qué periodo** y **si el dinero ya salió**.
/// Desde aquí se registra un pago y se marca pagado; al tocar la fila se corrige o se anula.
///
/// **Mueve dinero: nada es optimista.** La fila cambia cuando el servidor confirma y se
/// relee la lista; si contesta error, se enseña su mensaje y la fila se queda como estaba.
///
/// Los cuatro estados de la pantalla —cargando, error, vacío y contenido— no
/// pueden coincidir (igual que `nxEstadoPantalla` de Android). Quién puede ver
/// los pagos de quién **lo decide el servidor** (`CONTABILIDAD_MANAGE` ve toda la
/// empresa; sin él, solo su departamento): esta pantalla no manda ningún filtro.
///
/// Va dentro del `NavigationStack` del hub «Más»: aquí no se crea otro.
struct PagosEmpleadosView: View {
    @State private var datos: [PagoEmpleado]?
    @State private var cargando = true
    @State private var error: String?
    @State private var avisoRefresco: String?
    @State private var filtro: PagosRules.Filtro = .todos
    @State private var consulta = ""
    @State private var arrancado = false
    @State private var registrando = false
    /// El pago que está pidiendo confirmación; `nil` = sin alerta.
    @State private var porConfirmar: PagoEmpleado?
    /// El id del pago que ya salió al servidor y no ha contestado.
    @State private var marcando: Int?
    /// El pago abierto en «Corregir pago».
    @State private var corrigiendo: PagoEmpleado?
    /// Lo que dijo el servidor al registrar o marcar: su error, o que ya quedó.
    @State private var aviso: String?

    /// A partir de cuántos pagos aparece el buscador. Con menos, estorba.
    private static let umbralBusqueda = 6

    private var confirmando: Binding<Bool> {
        Binding(
            get: { porConfirmar != nil },
            set: { if !$0 { porConfirmar = nil } }
        )
    }

    private enum EstadoPantalla { case cargando, error, vacio, contenido }

    var body: some View {
        let todos = datos ?? []
        let visibles = PagosRules.aplicar(todos, filtro: filtro, consulta: consulta)
        // «Hay datos» es «hay filas que enseñar», no «ya contestó el servidor»:
        // una empresa sin un solo pago ve el vacío que explica de dónde sale el
        // primero, no una barra de filtros en ceros.
        let estado = Self.estadoPantalla(cargando: cargando, error: error, hayDatos: !todos.isEmpty)

        // La cabecera fija (barra + «Semana | Lista de pagos») la pone `PagosEmpleadosConSemana`; los chips
        // y el resto se desplazan con la lista (SISTEMA-APPS).
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // La cinta de «esto es de hace un momento» convive con el contenido.
                if let aviso = avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { avisoRefresco = nil })
                }

                switch estado {
                case .cargando:
                    NxSkeletonList(itemCount: 5, itemHeight: 72)
                case .error:
                    NxErrorBlock(message: error ?? "", onRetry: { Task { await cargar(refresco: datos != nil) } })
                case .vacio:
                    // El «+» de la barra se esconde: aquí el botón es LA acción de la pantalla (uno solo).
                    NxEmptyState(
                        title: "Sin pagos registrados",
                        subtitle: PagosRules.vacioSinPagos,
                        systemImage: PagosRules.iconoVacio,
                        actionLabel: "Registrar pago",
                        accionPrimaria: true,
                        onAction: { registrando = true }
                    )
                case .contenido:
                    contenido(todos: todos, visibles: visibles)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await cargar(refresco: true) }
        .nxScreenBackground()
        // Registrar es la acción de la pantalla: un «+» en la barra, sin botón flotante que tape la última
        // fila. En el vacío el botón ya está en el mensaje: uno solo por pantalla.
        .nxAddButton("Registrar pago", visible: estado == .contenido) { registrando = true }
        .avisoSnackbar($aviso, abajo: NxSpacing.screenH)
        .sheet(isPresented: $registrando) {
            RegistrarPagoView(onRegistrado: {
                aviso = "Pago registrado en borrador."
                Task { await cargar(refresco: true) }
            })
        }
        .sheet(isPresented: Binding(get: { corrigiendo != nil }, set: { if !$0 { corrigiendo = nil } })) {
            if let pago = corrigiendo {
                CorregirPagoView(pago: pago) { hecho in
                    aviso = hecho
                    Task { await cargar(refresco: true) }
                }
            }
        }
        .alert(PagosRules.tituloConfirmarPagado, isPresented: confirmando, presenting: porConfirmar) { pago in
            Button("Cancelar", role: .cancel) {}
            Button("Sí, marcar pagado") { marcarPagado(pago) }
        } message: { pago in
            Text(PagosRules.mensajeConfirmarPagado(pago))
        }
        .task {
            guard !arrancado else { return }
            arrancado = true
            await cargar(refresco: false)
        }
    }

    @ViewBuilder
    private func contenido(todos: [PagoEmpleado], visibles: [PagoEmpleado]) -> some View {
        let conteos = PagosRules.conteos(todos)

        let c = PagosRules.cifras(todos)
        NxEncabezadoDeModulo(
            cifras: [
                NxCifraCompacta(id: "pagado", valor: Dinero.pesos(c.pagadoCentavos), etiqueta: "Pagado", color: NxColors.verde),
                NxCifraCompacta(id: "borrador", valor: Dinero.pesos(c.borradorCentavos), etiqueta: "En borrador", color: NxColors.naranja),
            ],
            pastillas: PagosRules.Filtro.allCases.map { opcion in
                PastillaDeConsulta(
                    etiqueta: opcion.etiqueta,
                    conteo: conteos[opcion],
                    seleccionada: opcion == filtro,
                    onClick: { alternarFiltro(opcion) }
                )
            },
            consulta: todos.count > Self.umbralBusqueda ? $consulta : nil,
            placeholder: "Buscar por empleado, concepto o folio"
        )

        // Lo único que puede hacer que el total de abajo esté mal.
        if let texto = PagosRules.avisoImportesTexto(todos) {
            AvisoDeImportes(texto: texto)
        }

        if visibles.isEmpty {
            sinCoincidencias
        } else {
            NxSectionHeader(title: PagosRules.tituloLista(filtro))
            // UNA tarjeta (radio 16, borde de 1 px) con las filas separadas por una línea, no una
            // tarjeta por pago dentro de otra caja.
            VStack(spacing: 0) {
                ForEach(Array(visibles.enumerated()), id: \.element.claveLista) { indice, pago in
                    if indice > 0 { NxInsetDivider() }
                    FilaDePago(
                        pago: pago,
                        marcando: pago.id != nil && marcando == pago.id,
                        bloqueado: marcando != nil,
                        onMarcarPagado: { porConfirmar = pago },
                        onCorregir: { corrigiendo = pago }
                    )
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .nxCardSurface()
        }
    }

    /// El vacío de «hay pagos, pero ninguno aquí»: lo útil es el botón que
    /// deshace el filtro o la búsqueda.
    @ViewBuilder
    private var sinCoincidencias: some View {
        if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún pago coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: Self.subtituloVacio(filtro),
                systemImage: PagosRules.iconoVacio,
                actionLabel: "Ver todos",
                onAction: { filtro = .todos }
            )
        }
    }

    private static func subtituloVacio(_ filtro: PagosRules.Filtro) -> String {
        switch filtro {
        case .pagados: return "Todavía no se ha liquidado ningún pago."
        case .borradores: return "No queda ningún pago por marcar como pagado."
        case .anulados: return "No se ha anulado ningún pago. Buena señal."
        case .todos: return "No hay pagos en este filtro."
        }
    }

    private static func estadoPantalla(cargando: Bool, error: String?, hayDatos: Bool) -> EstadoPantalla {
        if hayDatos { return .contenido }
        if cargando { return .cargando }
        if let error, !error.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return .error }
        return .vacio
    }

    /// Tocar la celda o la pastilla ya marcada vuelve a «Todos».
    private func alternarFiltro(_ nuevo: PagosRules.Filtro) {
        filtro = filtro == nuevo ? .todos : nuevo
    }

    /// Ya confirmado. La fila solo cambia cuando el servidor contesta y se relee la lista;
    /// mientras tanto dice «Marcando…» y los demás botones esperan.
    private func marcarPagado(_ pago: PagoEmpleado) {
        guard let id = pago.id, marcando == nil else { return }
        marcando = id
        Task { @MainActor in
            do {
                try await PagosEmpleadosRepository.shared.marcarPagado(id: id)
                await cargar(refresco: true)
                marcando = nil
                aviso = PagosRules.avisoPagadoMarcado
            } catch {
                marcando = nil
                // Su mensaje tal cual: un 403 o un «ya estaba anulado» los decide el servidor.
                aviso = error.toUserMessage(fallback: "No se pudo marcar como pagado")
            }
        }
    }

    @MainActor
    private func cargar(refresco: Bool) async {
        if refresco {
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            let filas = try await PagosEmpleadosRepository.shared.lista()
            datos = filas
            cargando = false
            error = nil
            avisoRefresco = nil
        } catch {
            cargando = false
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled {
                if datos == nil { arrancado = false }
                return
            }
            // Un 403 aquí es una respuesta legítima (`CONTABILIDAD_VIEW` lo decide
            // el servidor) y su mensaje se enseña tal cual.
            let mensaje = error.toUserMessage(fallback: "No se pudo cargar la nómina")
            if datos != nil {
                avisoRefresco = mensaje
            } else {
                self.error = mensaje
            }
        }
    }
}

// MARK: - Fila

/// Un pago, en una fila: a la izquierda quién y de qué; a la derecha **el
/// importe, alineado a la derecha** y debajo el estado como punto y palabra.
/// La fila se lee de una vez con VoiceOver; «Marcar pagado» va aparte para poder tocarlo.
private struct FilaDePago: View {
    let pago: PagoEmpleado
    /// Este pago ya salió al servidor y no ha contestado.
    let marcando: Bool
    /// Otro pago está en camino: mover dos a la vez no se ofrece.
    let bloqueado: Bool
    let onMarcarPagado: () -> Void
    let onCorregir: () -> Void

    var body: some View {
        let empleado = PagosRules.empleadoTexto(pago)
        let concepto = PagosRules.conceptoTexto(pago)
        let contexto = PagosRules.contextoTexto(pago)
        let monto = PagosRules.montoTexto(pago)
        let estado = PagosRules.estadoDe(pago)
        let pagadoEl = PagosRules.pagadoElTexto(pago)

        let seCorrige = CorregirPagoReglas.puedeAbrir(pago) && !marcando

        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(empleado)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text(concepto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                    if let contexto {
                        Text(contexto)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                    if let pagadoEl {
                        Text(pagadoEl)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 6) {
                    // Los centavos más chicos (`NxDinero`).
                    NxDinero.texto(
                        monto,
                        fuente: .system(size: 17, weight: .bold),
                        centavos: Font.system(.footnote, weight: .semibold)
                    )
                        // Un importe ilegible no grita en rojo, pero tampoco se disfraza
                        // de cifra: va en gris y dice «—».
                        .foregroundStyle(monto == PagosRules.sinDato ? NxColors.muted : NxColors.fg)
                        .lineLimit(1)
                        .multilineTextAlignment(.trailing)
                    // La única señal de estado de la fila: un chip, no punto más palabra.
                    NxStatusChip(text: estado.etiqueta, tone: PagosRules.tonoDe(estado))
                }
                if seCorrige {
                    Image(systemName: "chevron.right")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                        .frame(maxHeight: .infinity)
                }
            }
            .contentShape(Rectangle())
            .onTapGesture { if seCorrige { onCorregir() } }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(descripcion(empleado: empleado, concepto: concepto, monto: monto,
                                            estado: estado, contexto: contexto, pagadoEl: pagadoEl))
            .accessibilityAddTraits(seCorrige ? .isButton : [])
            .accessibilityHint(seCorrige ? "Abre para corregirlo o anularlo" : "")
            .accessibilityAction { if seCorrige { onCorregir() } }

            if PagosRules.puedeMarcarPagado(pago) {
                // Acción de fila con forma de botón (contorno, radio 12, 44 de alto), nunca texto suelto.
                Button(marcando ? "Marcando…" : "Marcar pagado", action: onMarcarPagado)
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong, fullWidth: true))
                    .disabled(marcando || bloqueado)
                    .accessibilityLabel("Marcar pagado: \(empleado), \(monto)")
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(minHeight: NxMetrics.minTap)
        .background(NxColors.card)
    }

    /// «—» se lee fatal en voz alta: se dice con palabras qué pasa.
    private func descripcion(
        empleado: String,
        concepto: String,
        monto: String,
        estado: PagosRules.Estado,
        contexto: String?,
        pagadoEl: String?
    ) -> String {
        var texto = "\(empleado). \(concepto). "
        texto += monto == PagosRules.sinDato ? "Importe no disponible. " : "\(monto). "
        texto += "\(estado.etiqueta). "
        if let contexto { texto += "\(contexto). " }
        if let pagadoEl { texto += "\(pagadoEl). " }
        return texto
    }
}

/// El aviso de que alguna cifra de arriba se quedó corta: arriba, con color y
/// con palabras.
private struct AvisoDeImportes: View {
    let texto: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(NxColors.warningText)
                .frame(width: 18, height: 18)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }
}
