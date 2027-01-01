import SwiftUI

/// El estado de la cotización con el tono del design system (Android `Estado.tono()`).
extension CotizacionesRules.Estado {
    var tono: NxTone {
        switch self {
        case .borrador: return .neutral
        case .enviada: return .info
        case .aprobada: return .success
        case .rechazada: return .danger
        case .vencida: return .warning
        case .desconocido: return .neutral
        }
    }
}

/// Cotizaciones v2 (`/erp/cotizaciones`, dirección v2 punto 7) en el teléfono — espejo de `CotizacionesScreen.kt`.
///
/// La web trae una tabla de nueve columnas y el editor completo de la propuesta. Aquí no se cotiza: se consulta.
/// Encabezado de módulo único (`NxEncabezadoDeModulo`: cifras, filtros y lupa) y la lista agrupada SIN borde con
/// todas divididas en Sin sección, Proyectos, Servicios y Comercial; dentro de una sala o sección, «Esta semana» y «Antes». Cada fila contesta, en
/// este orden, **de quién es** (el cliente es el título), **cuánto** (el monto, a la derecha, en columna
/// tabular, es el protagonista), **en qué va** (el estado, en chip, debajo del monto) y **si urge** («Vence en
/// 2 días» en ámbar, solo en las enviadas). Sin avatar ni folio: el folio vive en el detalle.
///
/// Deslizar una fila abre sus acciones. Hoy solo hay una que la API y la app soportan: «Ya la envié», en los
/// borradores. «Duplicar» y «Archivar» no existen todavía (API). La acción también es una acción de VoiceOver.
///
/// Un fallo al refrescar no borra lo que ya se veía: la primera carga fallida es un bloque de error (o «Sin
/// conexión»); un refresco fallido deja los datos y avisa en una cinta. El filtro y la búsqueda no vuelven a
/// pedir nada al servidor.
///
/// Va dentro del `NavigationStack` del hub «Más» (o de la cubierta del shell): aquí no se crea otro. La barra
/// con «Cotizaciones» la pone quien abre la pantalla; el detalle que se apila desde aquí la recibe en
/// `navigationDestination`. El «+» de la barra («Nueva cotización») abre el flujo corto de borrador
/// (`NuevaCotizacionView`) en una hoja; al guardar se cierra y se abre la ficha de la cotización nueva.
struct CotizacionesView: View {
    /// Dentro de una sala: solo las suyas. `nil` = el módulo, con todas divididas por sección.
    var sala: CotizacionesRules.Area?

    /// La sección elegida en el módulo; `nil` = todas.
    @State private var elegida: CotizacionesRules.Area?
    @State private var datos: [CotizacionResumen]?
    @State private var cargando = true
    @State private var error: String?
    @State private var avisoRefresco: String?
    @State private var filtro: CotizacionesRules.Filtro = .todas
    @State private var consulta = ""
    @State private var arrancado = false
    @State private var destino: CotizacionDestino?
    @State private var nueva = false

    // «Ya la envié» desde la fila (deslizar).
    @State private var porEnviar: CotizacionPorEnviar?
    @State private var medioElegido: CotizacionesRules.MedioEnvio?
    @State private var enviando = false
    @State private var errorEnvio: String?
    /// Reestructura 8.2: lo que está en esta lista aún no dice para qué es; al marcarla enviada se pide.
    @State private var destinoEnvio: DestinoGasto?
    @State private var ligaEnvio: OpcionDestino?
    @State private var sinForaneoEnvio = false
    @State private var opcionesEnvio: OpcionesDestino?
    @State private var aviso: String?

    private var hayDatos: Bool { datos != nil }
    private var area: CotizacionesRules.Area? { sala ?? elegida }
    private var todas: [CotizacionResumen] { CotizacionesRules.deArea(datos ?? [], area) }

    var body: some View {
        let todas = self.todas
        let visibles = CotizacionesRules.aplicar(todas, filtro: filtro, consulta: consulta)
        let conteos = CotizacionesRules.conteos(todas)
        // El aviso de vigencia y los periodos se calculan contra el día de hoy (en México); se fija una vez por
        // dibujo para que todas las filas cuenten igual.
        let hoy = CotizacionesRules.hoyEnMexico()
        let grupos = CotizacionesRules.grupos(visibles, area: area, hoy: hoy)

        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { avisoRefresco = nil })
                        .padding(.horizontal, NxSpacing.screenH)
                }

                if cargando && !hayDatos {
                    EsqueletoDeCotizaciones()
                        .padding(.horizontal, NxSpacing.screenH)
                }

                // Error y vacío nunca coinciden: el error solo existe cuando no hay nada cargado, y el vacío solo
                // cuando la carga sí llegó.
                if let error, !hayDatos {
                    errorDeCarga(error)
                        .padding(.horizontal, NxSpacing.screenH)
                }

                if hayDatos {
                    NxEncabezadoDeModulo(
                        cifras: cifras(todas),
                        pastillas: (datos ?? []).isEmpty ? [] : pastillas(conteos),
                        consulta: (datos ?? []).isEmpty ? nil : $consulta,
                        placeholder: "Cliente, folio o persona"
                    )
                    .padding(.horizontal, NxSpacing.screenH)

                    if visibles.isEmpty {
                        vacio(sinRegistros: (datos ?? []).isEmpty, areaVacia: todas.isEmpty ? area : nil)
                            .padding(.horizontal, NxSpacing.screenH)
                    } else {
                        ForEach(grupos) { grupo in
                            Section {
                                NxAgrupada {
                                    ForEach(Array(grupo.filas.enumerated()), id: \.element.claveLista) { indice, cotizacion in
                                        if indice > 0 { NxAgrupadaDivisor() }
                                        filaDe(cotizacion, hoy: hoy)
                                    }
                                }
                                .padding(.horizontal, NxSpacing.screenH)
                                .padding(.bottom, NxSpacing.listGap)
                            } header: {
                                CabeceraDePeriodo(titulo: grupo.titulo)
                            }
                        }
                    }
                }
            }
            .padding(.top, NxSpacing.s)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxAbrirPrimero(grupos.first?.filas.first?.id) { destino = CotizacionDestino(id: $0) }
        .nxScreenBackground()
        .nxRecargable { await cargar(refresco: true) }
        .task {
            // La primera carga, una sola vez: volver del detalle no lo pide todo otra vez.
            guard !arrancado else { return }
            arrancado = true
            await cargar(refresco: false)
        }
        .nxDetalle(item: $destino, id: { $0.id }, vacio: "Elige una cotización", "Aquí ves sus partidas sin perder la lista.") { item in
            CotizacionDetalleView(
                cotizacionId: item.id,
                onCambio: { Task { await cargar(refresco: true) } }
            )
            .nxBrandNavBar(title: "Cotización")
        }
        // Hoja única del sistema: «Cancelar» a la izquierda, la acción a la derecha (apagada hasta elegir, y dice
        // por qué) y la selección VISIBLE con paloma.
        .sheet(item: $porEnviar) { item in
            hojaDeEnvio(item)
        }
        .task {
            guard NuevaCotizacionRules.nuevaAlAbrir else { return }
            NuevaCotizacionRules.nuevaAlAbrir = false
            nueva = true
        }
        .nxAddButton("Nueva cotización") {
            NxHaptics.tick()
            nueva = true
        }
        // Lo vencido vive en su archivo: se ve y se reactiva (Adam, 18-12-2026). Después del «+» para quedar a su izquierda, como en Proyectos y Android.
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink {
                    ArchivoView(tipo: .cotizaciones).nxBrandNavBar(title: "Archivo de cotizaciones")
                } label: {
                    Image(systemName: "archivebox")
                }
                .accessibilityLabel("Archivo")
                .accessibilityIdentifier("cotizaciones-archivo")
            }
        }
        .sheet(isPresented: $nueva) {
            NuevaCotizacionView(
                area: sala,
                onCreada: { id in
                    nueva = false
                    aviso = "Cotización guardada como borrador."
                    Task { await cargar(refresco: true) }
                    // Como Android y el alta de clientes: de la hoja se sale a la ficha recién creada.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                        destino = CotizacionDestino(id: id)
                    }
                },
                onSalir: { nueva = false }
            )
        }
        .avisoSnackbar($aviso)
    }

    // MARK: Filtros

    /// Una sola fila: en el módulo, primero de qué sección y luego en qué estado van (otro toque lo quita); en una sala, el estado.
    private func pastillas(_ conteos: [CotizacionesRules.Filtro: Int]) -> [PastillaDeConsulta] {
        if sala != nil {
            return CotizacionesRules.Filtro.allCases.map { opcion in
                PastillaDeConsulta(etiqueta: opcion.etiqueta, conteo: conteos[opcion], seleccionada: opcion == filtro) {
                    NxHaptics.tick()
                    filtro = opcion
                }
            }
        }
        let porArea = CotizacionesRules.conteosPorArea(datos ?? [])
        let ninguna = PastillaDeConsulta(etiqueta: "Todas", conteo: datos?.count, seleccionada: elegida == nil && filtro == .todas) {
            NxHaptics.tick()
            elegida = nil
            filtro = .todas
        }
        let secciones = CotizacionesRules.Area.allCases.filter { $0 != .sinDestino || $0 == elegida || (porArea[$0] ?? 0) > 0 }.map { a in
            PastillaDeConsulta(etiqueta: a.etiqueta, conteo: porArea[a] ?? 0, seleccionada: a == elegida) {
                NxHaptics.tick()
                elegida = a == elegida ? nil : a
            }
        }
        let estados = CotizacionesRules.Filtro.allCases.filter { $0 != .todas }.map { opcion in
            PastillaDeConsulta(etiqueta: opcion.etiqueta, conteo: conteos[opcion], seleccionada: opcion == filtro) {
                NxHaptics.tick()
                filtrar(opcion)
            }
        }
        return [ninguna] + secciones + estados
    }

    // MARK: Cifras

    /// Lo que está por cerrar y lo que ya se ganó. Pesos primero; otra moneda, en su propia cifra (Android `cifrasMetricas`).
    private func cifras(_ todas: [CotizacionResumen]) -> [NxCifraCompacta] {
        guard !todas.isEmpty else { return [] }
        let c = CotizacionesRules.cifras(todas)
        let pesos = [
            NxCifraCompacta(id: "por-cerrar", valor: Dinero.pesos(c.porCerrarCentavos), etiqueta: "Por cerrar · MXN", onTap: { filtrar(.porCerrar) }),
            NxCifraCompacta(id: "ganadas", valor: Dinero.pesos(c.ganadoCentavos), etiqueta: "Ganadas · MXN", onTap: { filtrar(.ganadas) }),
        ]
        return pesos + c.otras.flatMap { otra in
            [
                NxCifraCompacta(id: "por-cerrar-\(otra.moneda)", valor: Dinero.pesos(otra.porCerrarCentavos), etiqueta: "Por cerrar · \(otra.moneda)", onTap: { filtrar(.porCerrar) }),
                NxCifraCompacta(id: "ganadas-\(otra.moneda)", valor: Dinero.pesos(otra.ganadoCentavos), etiqueta: "Ganadas · \(otra.moneda)", onTap: { filtrar(.ganadas) }),
            ]
        }
    }

    /// La cifra enseña de qué cotizaciones sale; otro toque vuelve a todas.
    private func filtrar(_ suyo: CotizacionesRules.Filtro) { filtro = filtro == suyo ? .todas : suyo }

    // MARK: Fila

    /// La fila, con su acción al deslizar solo si la tiene.
    @ViewBuilder
    private func filaDe(_ cotizacion: CotizacionResumen, hoy: CotizacionesRules.Dia) -> some View {
        let fila = FilaDeCotizacion(cotizacion: cotizacion, hoy: hoy) {
            if let id = cotizacion.id {
                NxHaptics.tick()
                destino = CotizacionDestino(id: id)
            }
        }
        if CotizacionesRules.puedeMarcarEnviada(cotizacion), let id = cotizacion.id {
            NxSwipeFila(trailing: [accionEnviar(id: id, cliente: CotizacionesRules.clientePrincipal(cotizacion), yaMandada: cotizacion.mandadaA != nil, seccion: cotizacion.seccion)]) {
                fila
            }
        } else {
            fila
        }
    }

    private func accionEnviar(id: Int, cliente: String, yaMandada: Bool, seccion: String?) -> NxAccionDeslizar {
        NxAccionDeslizar(id: "enviar-\(id)", titulo: "Ya la envié", systemImage: "paperplane.fill", fondo: NxColors.brand) {
            medioElegido = nil
            errorEnvio = nil
            destinoEnvio = DestinoGastoRules.sugerido(segmento: nil, seccion: seccion)
            ligaEnvio = nil
            porEnviar = CotizacionPorEnviar(id: id, cliente: cliente, yaMandada: yaMandada)
        }
    }

    // MARK: Ya la envié

    /// Una lista que no llegó se vuelve a pedir; las que ya están no.
    @MainActor
    private func leerOpcionesEnvio() async {
        if let opcionesEnvio, opcionesEnvio.noCargaron.isEmpty { return }
        opcionesEnvio = await CotizacionesRepository.shared.opcionesDestino()
    }

    private func hojaDeEnvio(_ item: CotizacionPorEnviar) -> some View {
        let falta = medioElegido == nil
            ? "Elige cómo se la mandaste al cliente"
            : item.yaMandada ? nil : DestinoGastoRules.faltaCotizacion(destinoEnvio, ligaId: ligaEnvio?.id)
        return NxSheet(
            title: "¿Cómo salió?",
            actionLabel: "Marcar como enviada",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { porEnviar = nil },
            onAction: {
                guard let medio = medioElegido else { return }
                marcarEnviada(item, medio)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                // 8.2: al salir al cliente se dice para qué es, si todavía no está en su destino.
                if !item.yaMandada {
                    SeccionDestinoGasto(
                        destino: $destinoEnvio,
                        eleccion: $ligaEnvio,
                        foraneo: $sinForaneoEnvio,
                        opciones: opcionesEnvio,
                        habilitado: !enviando,
                        conForaneo: false,
                        titulo: "¿Para qué es?",
                        operativoConClienteFinal: true,
                        clientePropio: item.cliente == "Sin cliente" ? [] : [item.cliente]
                    ) { Task { await leerOpcionesEnvio() } }
                    .task { await leerOpcionesEnvio() }
                }
                Text("\(item.cliente): con eso le damos seguimiento y te avisamos antes de que venza.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup {
                    NxChoiceList(
                        opciones: CotizacionesRules.MedioEnvio.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta) },
                        seleccion: medioElegido,
                        onSelect: { medio in
                            NxHaptics.tick()
                            medioElegido = medio
                        }
                    )
                }
                if let errorEnvio {
                    Text(errorEnvio).nxSeVe(errorEnvio)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    /// Nada es optimista: el estado cambia cuando el servidor confirma y se relee la lista.
    private func marcarEnviada(_ item: CotizacionPorEnviar, _ medio: CotizacionesRules.MedioEnvio) {
        guard !enviando else { return }
        enviando = true
        errorEnvio = nil
        Task { @MainActor in
            do {
                if let destino = destinoEnvio, let liga = ligaEnvio?.id {
                    try await CotizacionesRepository.shared.mandar(id: item.id, destino: destino, ligaId: liga)
                }
                try await CotizacionesRepository.shared.marcarEnviada(id: item.id, medio: medio)
                NxHaptics.exito()
                enviando = false
                porEnviar = nil
                aviso = "Cotización marcada como enviada."
                await cargar(refresco: true)
            } catch {
                NxHaptics.rechazo()
                enviando = false
                errorEnvio = error.toUserMessage(fallback: "No se pudo marcar como enviada")
            }
        }
    }

    // MARK: Estados

    /// La primera carga falló: error con «Reintentar» o, si es por falta de señal, «Sin conexión».
    private func errorDeCarga(_ mensaje: String) -> some View {
        Group {
            if NxEstadoDeRed.esSinConexion(mensaje) {
                NxErrorState(
                    title: "Sin conexión",
                    message: mensaje,
                    systemImage: "wifi.slash",
                    retry: { Task { await cargar(refresco: false) } }
                )
            } else {
                NxErrorState(message: mensaje, retry: { Task { await cargar(refresco: false) } })
            }
        }
    }

    /// El vacío, que es distinto según por qué está vacío.
    ///
    /// Sin registros es una empresa que todavía no cotiza; con registros pero sin coincidencias es un filtro o una
    /// búsqueda, y lo útil es el botón que lo deshace. Decir «no hay cotizaciones» con treinta detrás de un filtro
    /// sería mentir.
    @ViewBuilder
    private func vacio(sinRegistros: Bool, areaVacia: CotizacionesRules.Area?) -> some View {
        if sinRegistros {
            NxEmptyState(
                title: "Sin cotizaciones",
                subtitle: CotizacionesRules.vacioSinRegistros(
                    esDireccion: CoreOrg.esDireccion(
                        email: SessionStore.shared.currentUser?.email,
                        roleKey: SessionStore.shared.currentUser?.roleKey
                    )
                ),
                systemImage: "doc.text",
                actionLabel: "Actualizar",
                onAction: {
                    NxHaptics.tick()
                    Task { await cargar(refresco: true) }
                }
            )
        } else if let areaVacia {
            NxEmptyState(
                title: areaVacia == .sinDestino ? "Nada sin sección" : "Sin cotizaciones de \(areaVacia.etiqueta)",
                subtitle: areaVacia == .sinDestino ? "Todas dicen ya de qué sección son." : "Aquí salen solo las de \(areaVacia.etiqueta).",
                systemImage: "doc.text",
                actionLabel: sala == nil ? "Ver todas" : "Actualizar",
                onAction: {
                    NxHaptics.tick()
                    if sala == nil { elegida = nil } else { Task { await cargar(refresco: true) } }
                }
            )
        } else if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ninguna cotización coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: Self.subtituloVacio(filtro),
                systemImage: "doc.text",
                actionLabel: "Ver todas",
                onAction: { filtro = .todas }
            )
        }
    }

    private static func subtituloVacio(_ filtro: CotizacionesRules.Filtro) -> String {
        switch filtro {
        case .porCerrar: return "No hay cotizaciones enviadas esperando respuesta del cliente."
        case .borradores: return "No queda ningún borrador por terminar."
        case .ganadas: return "Todavía no hay ninguna ganada."
        case .perdidas: return "Ninguna se perdió ni se venció. Buena señal."
        case .todas: return "No hay cotizaciones en este filtro."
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
            let filas = try await CotizacionesRepository.shared.lista()
            datos = filas
            cargando = false
            error = nil
            avisoRefresco = nil
        } catch {
            cargando = false
            // Una carga cancelada (la pantalla se fue a medias) no es un error:
            // se vuelve a intentar la próxima vez que aparezca.
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled {
                if datos == nil { arrancado = false }
                return
            }
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar las cotizaciones")
            if datos != nil {
                avisoRefresco = mensaje
            } else {
                self.error = mensaje
            }
        }
    }
}

/// `Int` no es `Identifiable`, y `navigationDestination(item:)` lo exige.
struct CotizacionDestino: Identifiable, Hashable {
    let id: Int
}

/// La cotización a la que se le está diciendo «Ya la envié» (`sheet(item:)` pide `Identifiable`).
private struct CotizacionPorEnviar: Identifiable, Hashable {
    let id: Int
    let cliente: String
    /// Ya está en su proyecto, servicio o cliente final: no se vuelve a preguntar para qué es.
    let yaMandada: Bool
}

// MARK: - Periodo fijo

/// La sección o el periodo («Esta semana» / «Antes»): queda pegado arriba mientras se recorre su grupo. El fondo es opaco para que las filas
/// no se vean pasar por debajo.
private struct CabeceraDePeriodo: View {
    let titulo: String

    var body: some View {
        Text(titulo)
            .font(NxV2Type.seccion)
            .foregroundStyle(NxColors.fg)
            .accessibilityAddTraits(.isHeader)
            .padding(.horizontal, NxSpacing.screenH + NxSpacing.xs)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Fila

/// Una cotización en la lista agrupada: el cliente es el título (con el concepto debajo), el monto va a la derecha
/// en columna tabular —es el protagonista— con el estado en chip debajo, y «Vence en 2 días» en ámbar solo en las
/// enviadas. Sin avatar ni folio. Con letra muy grande la fila pasa a una sola columna.
private struct FilaDeCotizacion: View {
    let cotizacion: CotizacionResumen
    let hoy: CotizacionesRules.Dia
    let onAbrir: () -> Void

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        Button(action: onAbrir) {
            contenido
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.s + 2)
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .nxRenglonAbierto(cotizacion.id ?? 0)
        .accessibilityElement(children: .ignore)
        // `.ignore` hace un elemento nuevo: sin esto VoiceOver no decía que es un botón.
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel(CotizacionesRules.etiquetaAccesible(cotizacion, hoy: hoy))
        .accessibilityHint("Abre la cotización")
        .accessibilityIdentifier("cotizacion-fila")
    }

    @ViewBuilder
    private var contenido: some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                textos
                monto
                chip
            }
        } else {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                textos
                    .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 6) {
                    monto
                    chip
                }
            }
        }
    }

    /// Cliente, concepto y, si urge, la vigencia.
    private var textos: some View {
        let vigencia = CotizacionesRules.vigenciaTexto(cotizacion, hoy: hoy)
        let vencida = CotizacionesRules.vigenciaVencida(cotizacion, hoy: hoy)
        let tono: NxTone = vencida ? .danger : .warning
        return VStack(alignment: .leading, spacing: 2) {
            // Empresa si hay; si no, el contacto. El contacto no se repite en la lista (está en el detalle).
            Text(CotizacionesRules.clientePrincipal(cotizacion))
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
            if let concepto = CotizacionesRules.conceptoTexto(cotizacion) {
                // Espacios duros alrededor del «·» para que, al envolver, no quede huérfano al inicio de renglón.
                Text(concepto.replacingOccurrences(of: " · ", with: "\u{00A0}·\u{00A0}"))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            // La única alarma de la lista: una enviada que se acaba (o ya se acabó). El texto la dice: el color
            // solo acompaña.
            if let vigencia {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Image(systemName: "clock.badge.exclamationmark")
                        .font(.system(size: 12, weight: .semibold))
                        .accessibilityHidden(true)
                    Text(vigencia)
                        .font(NxV2Type.notaFuerte)
                }
                .foregroundStyle(tono.fg)
                .padding(.top, 2)
            }
        }
    }

    /// El protagonista: el monto, tabular y a la derecha, sin «MXN» (se dice una vez arriba).
    private var monto: some View {
        // Los centavos más chicos (`NxDinero`): «$51,063» pesa en la fila, «.20» solo acompaña.
        NxDinero.texto(
            CotizacionesRules.montoDeFila(cotizacion),
            fuente: NxFont.texto(20, weight: .bold, relativeTo: .title3),
            centavos: NxFont.texto(13, weight: .semibold, relativeTo: .footnote)
        )
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }

    private var chip: some View {
        NxStatusChip(
            text: CotizacionesRules.etiquetaEstado(cotizacion),
            tone: CotizacionesRules.estadoDe(cotizacion).tono
        )
        .fixedSize()
    }
}

// MARK: - Esqueleto

/// Lo que se ve mientras llega la lista: la línea de cifras y cinco filas con la forma real (cliente y concepto a la izquierda,
/// monto y chip a la derecha).
private struct EsqueletoDeCotizaciones: View {
    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                .frame(maxWidth: 220, alignment: .leading)
                .padding(.horizontal, NxSpacing.xs)
            NxAgrupada {
                ForEach(0..<5, id: \.self) { indice in
                    if indice > 0 { NxAgrupadaDivisor() }
                    HStack(alignment: .top, spacing: NxSpacing.m) {
                        VStack(alignment: .leading, spacing: 8) {
                            NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                                .frame(maxWidth: 170, alignment: .leading)
                            NxSkeletonBlock(height: 13, cornerRadius: NxRadius.s)
                                .frame(maxWidth: 120, alignment: .leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .trailing, spacing: 8) {
                            NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                                .frame(width: 84)
                            NxSkeletonBlock(height: 20, cornerRadius: 10)
                                .frame(width: 60)
                        }
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, NxSpacing.s + 2)
                    .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando cotizaciones")
    }
}
