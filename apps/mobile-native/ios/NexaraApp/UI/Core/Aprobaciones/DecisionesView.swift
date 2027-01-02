import SwiftUI

// «Lo que me toca decidir» dentro de la bandeja de Aprobaciones (Adam, 20-12-2026: «que los mandos altos decidan todo sin
// vueltas, en web y teléfono»). Viáticos, gastos, multas, permisos, préstamos de vehículo, herramienta, cotizaciones por
// revisar y lo demás que se aprueba: cada elemento trae su título, «persona · $monto · detalle» y, si se puede decidir aquí, un botón principal
// («Autorizar» en gastos, «Aprobar» en vehículos y herramienta) y «Rechazar», que pide el motivo en una hoja. Las
// cotizaciones solo llevan «Revisar» (abre la cotización). Lo que no se puede aprobar enseña por qué (`motivoNo`).
//
// Todo lo que se decide, qué botones salen y qué ruta lleva cada decisión vive en `DecisionesRules`; este archivo solo lo
// dibuja. Las decisiones son SOLO EN LÍNEA (`AprobacionesRepository.decidirElemento`). Escrito sin Mac; la compilación y
// las pruebas (`DecisionesTests`) las corre el trabajo «iOS · pruebas unitarias» del CI.

/// Un rechazo que espera su motivo: el elemento y el grupo al que pertenece.
private struct RechazoPendiente: Identifiable {
    let grupo: GrupoDecision
    let elemento: ElementoDecision

    var id: String { DecisionesRules.llave(grupo, elemento.id) }
}

/// Los grupos de «Lo que me toca decidir», uno debajo de otro, cada uno como lista agrupada con su resumen.
struct SeccionDecisiones: View {
    let grupos: [GrupoDecision]
    /// Hay algo en camino (una decisión, un lote o la recarga que sigue): ningún botón de decidir responde.
    let ocupado: Bool
    /// La llave (`DecisionesRules.llave`) de la decisión que va en camino: su botón enseña el indicador.
    let decidiendo: String?
    /// Decide un elemento. Devuelve `nil` si salió bien o el mensaje del servidor si no.
    let onDecidir: @MainActor (GrupoDecision, ElementoDecision, Bool, String?) async -> String?
    /// Un fallo de «Autorizar»/«Aprobar» (el de «Rechazar» se enseña dentro de su hoja).
    let onFallo: (String) -> Void
    /// Una incidencia cambió en su hoja: se vuelve a leer la lista.
    var onCambio: () -> Void = {}
    /// En el iPad acostado, abre el detalle a la derecha; `nil` = se abre en su renglón.
    var onAbrir: ((GrupoDecision, ElementoDecision) -> Void)?

    @State private var rechazando: RechazoPendiente?
    @State private var incidencia: IncidenciaAbierta?
    @State private var cargo: IncidenciaAbierta?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap - NxSpacing.listGap) {
            ForEach(grupos) { grupo in
                GrupoDeDecisiones(
                    grupo: grupo,
                    ocupado: ocupado,
                    decidiendo: decidiendo,
                    onAprobar: { elemento in aprobar(grupo, elemento) },
                    onRechazar: { elemento in rechazando = RechazoPendiente(grupo: grupo, elemento: elemento) },
                    onRevisar: { elemento in
                        if grupo.clave == .cargos { cargo = IncidenciaAbierta(id: elemento.id) } else { incidencia = IncidenciaAbierta(id: elemento.id) }
                    },
                    onAbrir: onAbrir.map { abrir in { elemento in abrir(grupo, elemento) } }
                )
            }
        }
        .padding(.top, NxSpacing.sectionGap - NxSpacing.listGap)
        .sheet(item: $incidencia) { cual in HojaDeIncidenciaRh(id: cual.id) { _ in onCambio() } }
        .sheet(item: $cargo) { cual in
            HojaCargoPorDecidir(id: cual.id) { _ in
                cargo = nil
                onCambio()
            }
        }
        .sheet(item: $rechazando) { pendiente in
            HojaDeRechazoDecision(
                grupo: pendiente.grupo,
                elemento: pendiente.elemento,
                onCancelar: { rechazando = nil },
                onRechazar: { motivo in
                    let falla = await onDecidir(pendiente.grupo, pendiente.elemento, false, motivo)
                    if falla == nil { rechazando = nil }
                    return falla
                }
            )
        }
    }

    /// Sin diálogo de confirmación: el renglón ya esperó 5 s con «Deshacer» y el servidor vuelve a validar.
    private func aprobar(_ grupo: GrupoDecision, _ elemento: ElementoDecision) {
        guard !ocupado else { return }
        Task { @MainActor in
            if let falla = await onDecidir(grupo, elemento, true, nil) {
                onFallo(falla)
            } else {
                NxHaptics.exito()
            }
        }
    }
}

// MARK: - Un grupo

private struct GrupoDeDecisiones: View {
    let grupo: GrupoDecision
    let ocupado: Bool
    let decidiendo: String?
    let onAprobar: (ElementoDecision) -> Void
    let onRechazar: (ElementoDecision) -> Void
    let onRevisar: (ElementoDecision) -> Void
    let onAbrir: ((ElementoDecision) -> Void)?

    private static let abre: Set<DecisionesRules.Destino> = [.cotizacion, .incidencia]

    @Environment(\.accessibilityReduceMotion) private var reducir
    @State private var elegida: Int?

    var body: some View {
        NxAgrupada(titulo: DecisionesRules.tituloDeGrupo(grupo), subtitulo: DecisionesRules.resumenGrupo(grupo), vidrio: true) {
            // Los mismos renglones de «Te toca decidir» del Inicio: se aprueba de un toque y, al tocar el renglón, se lee completo o
            // se rechaza.
            ForEach(Array(grupo.elementos.enumerated()), id: \.element.id) { indice, elemento in
                let abierto = elegida == elemento.id
                let enCamino = decidiendo == DecisionesRules.llave(grupo, elemento.id)
                if indice > 0 { NxAgrupadaDivisor() }
                RenglonDeDecision(
                    grupo: grupo,
                    elemento: elemento,
                    abierto: abierto,
                    ocupado: ocupado,
                    enCamino: enCamino,
                    linea: abierto
                        ? DecisionesRules.lineaEnInicio(DecisionesRules.Fila(grupo: grupo, elemento: elemento), conGrupo: false)
                        : DecisionesRules.lineaDeBandeja(elemento),
                    abre: Self.abre,
                    soloElige: onAbrir != nil,
                    onAprobar: { onAprobar(elemento) },
                    onRevisar: { onRevisar(elemento) },
                    onTocar: {
                        if let onAbrir { onAbrir(elemento) } else { elegida = abierto ? nil : elemento.id }
                    }
                )
                .nxRenglonAbierto(DecisionesRules.idEnPanel(DecisionesRules.llave(grupo, elemento.id)))
                if abierto {
                    FilaDeDecision(
                        grupo: grupo,
                        elemento: elemento,
                        ocupado: ocupado,
                        enCamino: enCamino,
                        abre: Self.abre,
                        soloAcciones: true,
                        onAprobar: { onAprobar(elemento) },
                        onRechazar: { onRechazar(elemento) },
                        onRevisar: { onRevisar(elemento) }
                    )
                    .transition(.opacity)
                }
            }
            if let mas = DecisionesRules.textoMasSinVer(DecisionesRules.masSinVer(grupo)) {
                NxAgrupadaDivisor()
                Text(mas)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, NxSpacing.s)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .animation(reducir ? nil : .snappy(duration: 0.22), value: elegida)
    }
}

// MARK: - Glifo de lo que se decide

/// La tinta de su módulo y un glifo por clase, como en Android (`tintaEIconoDeDecision`): una cosa, un color.
struct GlifoDeDecision: View {
    let clave: ClaveDecision

    @ScaledMetric(relativeTo: .body) private var lado: CGFloat = 40

    var body: some View {
        NxIconoTintado(clave: Self.dibujo(clave), lado: lado)
    }

    private static func dibujo(_ clave: ClaveDecision) -> String {
        switch clave {
        case .gastos: return "tarjeta"
        case .viaticos: return "maleta"
        case .vehiculos: return "vehiculo"
        case .herramientas, .renovaciones, .cargos: return "herramientas"
        case .cotizaciones: return "cotizaciones"
        case .requisiciones, .materiales: return "almacen"
        case .multas: return "pagos"
        case .rhSolicitudes, .bajas, .motivos, .incidencias: return "usuarios"
        case .solicitudes, .evidencias: return "actividades"
        case .firmas, .otra: return "aprobaciones"
        }
    }
}

// MARK: - El renglón

/// Dibujo, título y una línea; a la derecha lo que se hace sin abrirlo («Aprobar», «Revisar»). Tocarlo lo abre ahí mismo. Lo usan
/// la bandeja y «Te toca decidir» del Inicio (Android `RenglonDeDecision`).
extension DecisionesRules {
    /// La línea con el importe resaltado: es lo que se decide.
    static func conMontoResaltado(_ linea: String, _ montoCentavos: Int?) -> AttributedString {
        var texto = AttributedString(linea)
        if let monto = montoTexto(montoCentavos), let rango = texto.range(of: monto) {
            texto[rango].foregroundColor = NxColors.fg
            texto[rango].font = NxV2Type.secundarioFuerte
        }
        return texto
    }
}

struct RenglonDeDecision: View {
    let grupo: GrupoDecision
    let elemento: ElementoDecision
    let abierto: Bool
    let ocupado: Bool
    let enCamino: Bool
    let linea: String
    let abre: Set<DecisionesRules.Destino>
    /// Con el detalle al lado, el renglón solo elige: se decide allá, viendo el comprobante y el motivo.
    var soloElige = false
    let onAprobar: () -> Void
    let onRevisar: () -> Void
    let onTocar: () -> Void

    /// Aprobar sigue siendo un toque, pero hay 5 s para arrepentirse (como al deslizar en el Inicio de dirección).
    private enum Espera { case ninguna, corriendo, vencida }

    @Environment(\.scenePhase) private var scenePhase
    @State private var espera: Espera = .ninguna
    @State private var desde = Date.distantPast
    @State private var reloj: Task<Void, Never>?

    private var esperando: Bool { espera != .ninguna }

    var body: some View {
        contenido
            // Pasó el plazo: sale en cuanto no haya otra decisión en camino.
            .onChange(of: espera == .vencida && !ocupado) { _, listo in
                if listo { mandar() }
            }
            // Si la persona se va de la pantalla o de la app, sale en ese momento.
            .onChange(of: scenePhase) { _, fase in
                if fase == .background { mandarAlIrse() }
            }
            .onDisappear { mandarAlIrse() }
    }

    private func empezar() {
        desde = Date()
        espera = .corriendo
        reloj?.cancel()
        reloj = Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(InicioV2Rules.plazoDeshacerMs) * 1_000_000)
            if Task.isCancelled { return }
            espera = .vencida
            try? await Task.sleep(nanoseconds: UInt64(DecisionesRules.esperaTurnoMs) * 1_000_000)
            if Task.isCancelled { return }
            // No se liberó: el botón vuelve y no se manda nada.
            espera = .ninguna
        }
    }

    private func deshacer() {
        reloj?.cancel()
        reloj = nil
        espera = .ninguna
    }

    private func mandar() {
        deshacer()
        onAprobar()
    }

    private func mandarAlIrse() {
        guard esperando else { return }
        if ocupado { deshacer() } else { mandar() }
    }

    private var contenido: some View {
        HStack(spacing: 8) {
            Button {
                guard !ocupado else { return }
                NxHaptics.tick()
                // Abrirla para leerla mejor es pensarlo dos veces: lo que esperaba no se manda.
                deshacer()
                onTocar()
            } label: {
                HStack(alignment: .center, spacing: 12) {
                    GlifoDeDecision(clave: grupo.clave)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(DecisionesRules.tituloElemento(elemento))
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(abierto ? nil : 4)
                        if !linea.isEmpty {
                            Text(DecisionesRules.conMontoResaltado(linea, elemento.montoCentavos))
                                .font(NxV2Type.secundario)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(abierto ? nil : 6)
                        }
                        // Lo que cambia la decisión se ve antes de tocar «Aprobar», también en Inicio.
                        if let alerta = elemento.alerta {
                            Text(alerta)
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(NxColors.warningText)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        // Con palabras y no con una flecha: ahí están el detalle completo y «Rechazar». La fila entera es el botón.
                        if esperando {
                            Text(DecisionesRules.seMandaEnseguida)
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(NxColors.successText)
                        } else if seAbre {
                            Text(DecisionesRules.invitacion(elemento))
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(NxColors.brandText)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .multilineTextAlignment(.leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(DecisionesRules.etiquetaVoz(elemento))
            .accessibilityHint(abierto ? "Cierra el detalle" : "Abre el detalle para aprobar o rechazar")
            .accessibilityAddTraits(.isButton)
            if !abierto { accion }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
    }

    private var seAbre: Bool {
        !soloElige && !abierto && elemento.confirmar == nil && DecisionesRules.botones(grupo: grupo, elemento: elemento, abre: abre).principal != nil
    }

    /// Lo que no tiene vuelta o no se puede hacer aquí solo lleva su flecha.
    @ViewBuilder
    private var accion: some View {
        let botones = DecisionesRules.botones(grupo: grupo, elemento: elemento, abre: abre)
        if enCamino {
            ProgressView().controlSize(.small).frame(width: 60)
        } else if soloElige {
            NxChevronMaqueta()
        } else if esperando {
            NxBotonDeFila(titulo: "Deshacer") {
                // El segundo golpe de un doble toque cae aquí: ese no cuenta.
                if DecisionesRules.yaSePuedeDeshacer(Date().timeIntervalSince(desde)) { deshacer() }
            }
            .accessibilityLabel("Deshacer \(DecisionesRules.tituloElemento(elemento))")
        } else if let principal = botones.principal, elemento.confirmar == nil {
            NxBotonDeFila(titulo: principal, habilitado: !ocupado, accion: empezar)
                .accessibilityLabel("\(principal) \(DecisionesRules.tituloElemento(elemento))")
        } else if botones.revisar, grupo.clave != .cotizaciones {
            NxBotonDeFila(titulo: DecisionesRules.textoRevisar, accion: onRevisar)
                .accessibilityLabel("\(DecisionesRules.textoRevisar) \(DecisionesRules.tituloElemento(elemento))")
        } else if botones.revisar {
            RevisarCotizacionEnlace(id: elemento.id)
        } else {
            NxChevronMaqueta()
        }
    }
}

/// «Revisar» de una cotización: la abre en su pantalla.
private struct RevisarCotizacionEnlace: View {
    let id: Int

    var body: some View {
        NavigationLink {
            CotizacionDetalleView(cotizacionId: id, onCambio: {})
                .nxBrandNavBar(title: "Cotización")
        } label: {
            Text(DecisionesRules.textoRevisar)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(NxColors.brandSoft, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Abre la cotización para revisarla")
    }
}

// MARK: - Un elemento

/// Una solicitud con sus botones. La usan la bandeja y «Te toca decidir» del Inicio.
struct FilaDeDecision: View {
    let grupo: GrupoDecision
    let elemento: ElementoDecision
    let ocupado: Bool
    let enCamino: Bool
    /// La línea bajo el título; en Inicio dice además de qué grupo es.
    var linea: String?
    /// Qué puede abrir «Revisar» desde donde está la fila.
    var abre: Set<DecisionesRules.Destino> = [.cotizacion]
    /// El título ya lo pinta el renglón de Inicio: aquí solo el motivo y los botones.
    var soloAcciones = false
    let onAprobar: () -> Void
    let onRechazar: () -> Void
    /// Abre lo que no es una cotización (esa la abre la propia fila).
    var onRevisar: () -> Void = {}

    /// Aprobar algo que no tiene vuelta (una baja) pregunta antes, con lo que pasa al aprobarlo.
    @State private var confirmando = false

    var body: some View {
        let botones = DecisionesRules.botones(grupo: grupo, elemento: elemento, abre: abre)
        let secundario = linea ?? DecisionesRules.lineaSecundaria(elemento)

        VStack(alignment: .leading, spacing: 0) {
            if soloAcciones {
                ComprobanteDeDecision(elemento: elemento).padding(.bottom, NxSpacing.s)
                if grupo.clave == .viaticos, NxFicha.viatico(elemento.id).seAbre {
                    NxRenglonFicha(etiqueta: "Ver completo", valor: DecisionesRules.tituloElemento(elemento), ficha: .viatico(elemento.id))
                }
                if let motivoNo = botones.motivoNo {
                    Text(motivoNo)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
            HStack(alignment: .center, spacing: 12) {
                GlifoDeDecision(clave: grupo.clave)
                VStack(alignment: .leading, spacing: 2) {
                    Text(DecisionesRules.tituloElemento(elemento))
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    if !secundario.isEmpty {
                        Text(DecisionesRules.sinPartirFechas(secundario))
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let alerta = elemento.alerta {
                        Text(alerta)
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let motivoNo = botones.motivoNo {
                        Text(motivoNo)
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel(DecisionesRules.etiquetaVoz(elemento))
            }

            if botones.hayAccion { acciones(botones) }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, soloAcciones ? 0 : NxSpacing.m)
        .padding(.bottom, botones.hayAccion ? 4 : NxSpacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .alert(DecisionesRules.tituloElemento(elemento), isPresented: $confirmando) {
            Button("Cancelar", role: .cancel) {}
            Button(botones.principal ?? "Aprobar") { onAprobar() }
        } message: {
            Text(elemento.confirmar ?? "")
        }
    }

    @ViewBuilder
    private func acciones(_ botones: DecisionesRules.Botones) -> some View {
        // Acciones de renglón (maqueta v4): a la derecha y suaves; el par de botones grandes por solicitud llenaba la pantalla.
        HStack(spacing: NxSpacing.s) {
            Spacer(minLength: 0)
            if botones.revisar && grupo.clave != .cotizaciones {
                NxBotonDeFila(titulo: DecisionesRules.textoRevisar, accion: onRevisar)
            } else if botones.revisar {
                RevisarCotizacionEnlace(id: elemento.id)
            } else {
                if botones.rechazar {
                    Button(DecisionesRules.textoRechazar, action: onRechazar)
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(ocupado ? NxColors.fg2 : NxColors.dangerText)
                        .padding(.horizontal, 8)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                        .buttonStyle(.plain)
                        .disabled(ocupado)
                        // Con varias solicitudes en la lista, el botón dice cuál (igual que Android).
                        .accessibilityLabel("\(DecisionesRules.textoRechazar) \(DecisionesRules.tituloElemento(elemento))")
                }
                if let principal = botones.principal {
                    NxBotonDeFila(titulo: enCamino ? "Enviando…" : principal, habilitado: !ocupado && !enCamino) {
                        if elemento.confirmar != nil { confirmando = true } else { onAprobar() }
                    }
                    .accessibilityLabel(enCamino ? "Enviando…" : "\(principal) \(DecisionesRules.tituloElemento(elemento))")
                }
            }
        }
    }
}

// MARK: - El detalle, en el iPad acostado

/// La foto del ticket, completa: quien aprueba la mira antes.
private struct ComprobanteDeDecision: View {
    let elemento: ElementoDecision
    var alto: CGFloat = 200

    var body: some View {
        if let url = elemento.comprobante {
            NxFotoQueAbre(url: url, titulo: "Comprobante") {
                AuthenticatedImage(url: url, contentMode: .fit, background: NxColors.sunken)
                    .frame(maxWidth: .infinity)
                    .frame(height: alto)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    // Dice que se abre grande, igual que el mapa del Inicio: sin la marca parecía una foto fija.
                    .overlay(alignment: .topTrailing) {
                        Image(systemName: "arrow.up.left.and.arrow.down.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                            .frame(width: 30, height: 30)
                            .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: 10, style: .continuous)) }
                            .padding(10)
                            .accessibilityHidden(true)
                    }
                    .accessibilityLabel("Comprobante de \(DecisionesRules.tituloElemento(elemento))")
            }
        }
    }
}

/// La solicitud completa a la derecha de la bandeja, con su comprobante y las dos decisiones (Android `DetalleDeDecision`).
struct DecisionDetalleView: View {
    @ObservedObject var modelo: AprobacionesModelo
    let llave: String
    let onFallo: (String) -> Void

    @State private var confirmando = false
    @State private var rechazando: RechazoPendiente?
    @State private var incidencia: IncidenciaAbierta?
    @State private var cargo: IncidenciaAbierta?

    /// El nombre del dato va antes que el dato, como en la hoja de un gasto.
    private func dato(_ nombre: String, _ valor: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(nombre)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.fg2)
            Text(valor)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    var body: some View {
        Group {
            if let (grupo, elemento) = DecisionesRules.buscar(modelo.decisiones, llave: llave) {
                ficha(grupo, elemento)
            } else {
                Color.clear
            }
        }
        .nxScreenBackground()
        .sheet(item: $incidencia) { cual in HojaDeIncidenciaRh(id: cual.id) { _ in Task { await modelo.refrescar() } } }
        .sheet(item: $cargo) { cual in
            HojaCargoPorDecidir(id: cual.id) { _ in
                cargo = nil
                Task { await modelo.refrescar() }
            }
        }
        .sheet(item: $rechazando) { pendiente in
            HojaDeRechazoDecision(
                grupo: pendiente.grupo,
                elemento: pendiente.elemento,
                onCancelar: { rechazando = nil },
                onRechazar: { motivo in
                    let falla = await modelo.decidirElemento(pendiente.grupo, pendiente.elemento, aprobar: false, motivo: motivo)
                    if falla == nil { rechazando = nil }
                    return falla
                }
            )
        }
    }

    /// Mide el panel: con ancho de sobra, la foto del comprobante va junto a los datos y no debajo.
    private func ficha(_ grupo: GrupoDecision, _ elemento: ElementoDecision) -> some View {
        GeometryReader { geo in
            fichaMedida(
                grupo,
                elemento,
                alLado: DecisionesRules.fotoAlLado(conComprobante: elemento.comprobante != nil, ancho: geo.size.width),
                altoAlLado: DecisionesRules.altoDeFotoAlLado(altoDelPanel: geo.size.height)
            )
        }
    }

    /// Quién lo pide y sus datos, con la liga al viático completo.
    @ViewBuilder
    private func datosDeFicha(_ grupo: GrupoDecision, _ elemento: ElementoDecision) -> some View {
        NxFormGroup {
            if let persona = elemento.persona, !persona.isEmpty { dato(DecisionesRules.rotuloDePersona(grupo.clave), persona) }
            if elemento.persona?.isEmpty == false, !elemento.detalle.isEmpty { NxInsetDivider() }
            if elemento.datos.isEmpty {
                if !elemento.detalle.isEmpty { dato("Detalle", elemento.detalle.replacingOccurrences(of: " · ", with: "\n")) }
            } else {
                ForEach(elemento.datos, id: \.self) { d in
                    if d != elemento.datos.first { NxInsetDivider() }
                    dato(d.nombre, d.valor)
                }
            }
        }
        if grupo.clave == .viaticos, NxFicha.viatico(elemento.id).seAbre {
            NxRenglonFicha(etiqueta: "Ver completo", valor: DecisionesRules.tituloElemento(elemento), ficha: .viatico(elemento.id), enHoja: true)
        }
    }

    private func fichaMedida(_ grupo: GrupoDecision, _ elemento: ElementoDecision, alLado: Bool, altoAlLado: CGFloat) -> some View {
        let botones = DecisionesRules.botones(grupo: grupo, elemento: elemento, abre: [.cotizacion, .incidencia])
        let enCamino = modelo.decidiendoDecision == llave
        return ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(DecisionesRules.tituloElemento(elemento))
                        .font(NxType.titleLarge)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    if let monto = DecisionesRules.montoTexto(elemento.montoCentavos) {
                        Text(monto)
                            .font(NxFont.fijo(size: 28, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                    }
                    if let alerta = elemento.alerta {
                        Text(alerta)
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                // En el panel ancho la foto va junto a los datos: debajo, los botones la tapaban (Android `DetalleDeDecision`).
                if alLado {
                    HStack(alignment: .top, spacing: NxSpacing.screenH) {
                        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) { datosDeFicha(grupo, elemento) }
                            .frame(maxWidth: .infinity, alignment: .topLeading)
                        ComprobanteDeDecision(elemento: elemento, alto: altoAlLado)
                            .frame(maxWidth: .infinity)
                    }
                } else {
                    datosDeFicha(grupo, elemento)
                    ComprobanteDeDecision(elemento: elemento, alto: 320)
                }
                ForEach([botones.motivoNo, elemento.confirmar].compactMap { $0 }, id: \.self) { texto in
                    Text(texto)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: 860)
            .frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if botones.hayAccion {
                pie(grupo, elemento, botones, enCamino: enCamino)
                    .frame(maxWidth: 860)
                    .padding(NxSpacing.screenH)
                    .frame(maxWidth: .infinity)
                    .background(NxColors.surface)
            }
        }
        .alert(DecisionesRules.tituloElemento(elemento), isPresented: $confirmando) {
            Button("Cancelar", role: .cancel) {}
            Button(botones.principal ?? "Aprobar") { aprobar(grupo, elemento) }
        } message: {
            Text(elemento.confirmar ?? "")
        }
    }

    @ViewBuilder
    private func pie(_ grupo: GrupoDecision, _ elemento: ElementoDecision, _ botones: DecisionesRules.Botones, enCamino: Bool) -> some View {
        if botones.revisar && grupo.clave == .cotizaciones {
            RevisarCotizacionEnlace(id: elemento.id).frame(maxWidth: .infinity, alignment: .trailing)
        } else if botones.revisar {
            NxPrimaryButton(DecisionesRules.textoRevisar) {
                if grupo.clave == .cargos { cargo = IncidenciaAbierta(id: elemento.id) } else { incidencia = IncidenciaAbierta(id: elemento.id) }
            }
        } else {
            HStack(spacing: NxSpacing.m) {
                if botones.rechazar {
                    Button(DecisionesRules.textoRechazar) { rechazando = RechazoPendiente(grupo: grupo, elemento: elemento) }
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(modelo.ocupado ? NxColors.fg2 : NxColors.dangerText)
                        .padding(.horizontal, NxSpacing.m)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                        .buttonStyle(.plain)
                }
                if let principal = botones.principal {
                    NxPrimaryButton(enCamino ? "Enviando…" : principal) {
                        if elemento.confirmar != nil { confirmando = true } else { aprobar(grupo, elemento) }
                    }
                }
            }
            .disabled(modelo.ocupado)
        }
    }

    private func aprobar(_ grupo: GrupoDecision, _ elemento: ElementoDecision) {
        guard !modelo.ocupado else { return }
        Task { @MainActor in
            if let falla = await modelo.decidirElemento(grupo, elemento, aprobar: true) {
                onFallo(falla)
            } else {
                NxHaptics.exito()
            }
        }
    }
}

// MARK: - Hoja del motivo de un rechazo

/// Pide el motivo (mínimo `DecisionesRules.motivoMinimo` letras) y rechaza. Se queda abierta mientras se manda —con el
/// indicador en «Rechazar» y sin poder cerrarla— y, si el servidor contesta con un error, lo enseña adentro y conserva
/// lo escrito para reintentar. Un doble toque no manda dos veces.
struct HojaDeRechazoDecision: View {
    let grupo: GrupoDecision
    let elemento: ElementoDecision
    let onCancelar: () -> Void
    /// Devuelve `nil` si salió bien (quien llama cierra la hoja) o el mensaje del servidor.
    let onRechazar: @MainActor (String) async -> String?

    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var valido: Bool { DecisionesRules.motivoValido(motivo) }

    var body: some View {
        NxSheet(
            title: DecisionesRules.tituloHojaRechazo(grupo.clave),
            actionLabel: DecisionesRules.textoRechazar,
            actionEnabled: valido && !enviando,
            actionLoading: enviando,
            disabledReason: DecisionesRules.faltaMotivo(motivo),
            dismissDisabled: enviando,
            swipeDisabled: enviando,
            onCancel: { if !enviando { onCancelar() } },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormGroup(footer: DecisionesRules.avisoDelMotivo(persona: elemento.persona)) {
                    NxFormRow(
                        DecisionesRules.tituloElemento(elemento),
                        detalle: Self.detalle(elemento)
                    )
                }
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $motivo,
                    ayuda: "Por ejemplo: falta el comprobante.",
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !enviando,
                    fondo: NxColors.surface,
                    maxLargo: 500
                )
                CoreMotivoCounter(count: DecisionesRules.motivoLimpio(motivo).count, minimo: DecisionesRules.motivoMinimo)
                    .padding(.horizontal, NxSpacing.screenH)
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, NxSpacing.screenH)
                        .accessibilityIdentifier("decision-rechazo-error")
                }
            }
        }
    }

    /// «persona · $monto · detalle» sin repetir el título; `nil` si no hay nada que enseñar.
    private static func detalle(_ elemento: ElementoDecision) -> String? {
        let linea = DecisionesRules.lineaSecundaria(elemento)
        return linea.isEmpty ? nil : linea
    }

    private func enviar() {
        guard !enviando, valido else { return }
        enviando = true
        error = nil
        let escrito = DecisionesRules.motivoLimpio(motivo)
        Task { @MainActor in
            let falla = await onRechazar(escrito)
            enviando = false
            if let falla { error = falla }
        }
    }
}
