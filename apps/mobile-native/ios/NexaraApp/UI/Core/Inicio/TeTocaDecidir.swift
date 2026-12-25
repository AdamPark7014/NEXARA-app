import SwiftUI

// «Te toca decidir» en el Inicio (21-12-2026: «cada cosa que se tenga que aprobar salga… en el inicio de que aprobar y
// así, que no te tengas que ir hasta el módulo directo»): viáticos, gastos, multas, permisos, bajas, vehículos, herramienta…
// con sus dos botones ahí mismo. Es la misma lista y las mismas rutas que «Lo que me toca decidir» de Aprobaciones
// (`GET me/decisiones`), que vuelven a revisar permisos y montos. Espejo de `TeTocaDecidir.tsx` (web) y `TeTocaDecidir.kt`
// (Android). Las reglas viven en `DecisionesRules`. Escrito sin Mac; compila y se prueba en el CI.

@MainActor
final class TeTocaDecidirModelo: ObservableObject {
    @Published private(set) var grupos: [GrupoDecision] = []
    /// La llave de la decisión en camino: apaga los botones de todas (doble toque).
    @Published private(set) var decidiendo: String?
    /// Lo que se acaba de decidir; se queda en su lugar hasta la siguiente decisión.
    @Published private(set) var aviso: String?
    /// El servidor no aceptó la decisión, y dice por qué.
    @Published private(set) var error: String?

    /// Los mismos de la web (`MODELOS_DE_DECISION`).
    static let modelos: Set<String> = [
        "Viatico", "Expense", "VehicleControl", "ToolRequest", "ToolRenewal", "Cotizacion", "CotizacionParticipante", "Fine",
        "WorkflowApproval", "SolicitudAprobacionRh", "UserDeactivationRequest", "ActivityPeerRequest", "PurchaseRequisition",
        "MotivoAviso", "CargoPorPerdida", "ActivityEvidence",
    ]

    /// Un fallo de lectura no borra lo que ya se ve ni estorba en Inicio: Aprobaciones lo dice en su pantalla.
    func cargar() async {
        // El Inicio de técnico de la demostración no decide nada.
        if DemoMode.isActive && !DemoMode.inicioDireccion { return }
        guard let respuesta = try? await AprobacionesRepository.shared.decisiones() else { return }
        grupos = respuesta.grupos
    }

    /// Al volver a la app o tirar para refrescar: el aviso de lo ya decidido se quita y se relee.
    func refrescar() async {
        if decidiendo == nil {
            aviso = nil
            error = nil
        }
        await cargar()
    }

    func quitarError() { error = nil }

    /// Las mismas reglas que en Aprobaciones: una a la vez, solo con señal y la fila sale cuando el servidor confirma, no al
    /// tocar. Devuelve `nil` si salió bien o el mensaje del servidor.
    func decidir(_ fila: DecisionesRules.Fila, aprobar: Bool, motivo: String? = nil) async -> String? {
        guard decidiendo == nil else { return DecisionesRules.otraDecisionEnCamino }
        if !aprobar, let falta = DecisionesRules.faltaMotivo(motivo) { return falta }
        decidiendo = fila.id
        aviso = nil
        error = nil
        var falla: String?
        do {
            let yaEstaba = try await AprobacionesRepository.shared.decidirElemento(
                grupo: fila.grupo, id: fila.elemento.id, aprobar: aprobar, motivo: motivo
            )
            grupos = DecisionesRules.sinElemento(grupos, llave: fila.id)
            aviso = yaEstaba ?? DecisionesRules.mensajeListo(grupo: fila.grupo, elemento: fila.elemento, aprobar: aprobar)
        } catch let problema {
            falla = problema.toUserMessage(fallback: "No se pudo registrar la decisión")
            // El de «Rechazar» se enseña dentro de su hoja.
            if aprobar { error = falla }
        }
        // Falle o no se vuelve a pedir: si otro ya la decidió, tiene que desaparecer. Hasta entonces no se decide otra cosa.
        Task {
            await cargar()
            decidiendo = nil
        }
        return falla
    }
}

/// Renglones compactos con su botón «Aprobar»; al tocar uno se abre ahí mismo para leerlo completo o rechazarlo, y «Ver las N»
/// los enseña todos. No pinta nada si no hay qué decidir.
struct TeTocaDecidirSeccion: View {
    @ObservedObject var modelo: TeTocaDecidirModelo
    /// Lo que este Inicio ya enseña en otra parte.
    var sin: Set<ClaveDecision> = []
    var abre: Set<DecisionesRules.Destino> = [.evidencia]
    var onOpenActivity: (Int) -> Void = { _ in }
    var onOpenAprobaciones: (() -> Void)?
    /// Se decidió algo: quien pinta otras cifras de lo mismo las relee.
    var onDecidida: () -> Void = {}

    @Environment(\.accessibilityReduceMotion) private var reducir
    @State private var abierta = false
    @State private var elegida: String?
    @State private var rechazando: DecisionesRules.Fila?

    var body: some View {
        let lista = DecisionesRules.paraInicio(modelo.grupos, sin: sin)
        // Con la hoja del motivo abierta no se va: ahí se lee por qué el servidor dijo que no.
        if !lista.isEmpty || modelo.aviso != nil || modelo.error != nil || rechazando != nil {
            VStack(alignment: .leading, spacing: 8) {
                if !lista.isEmpty { cabecera(lista) }
                if let texto = modelo.error ?? modelo.aviso {
                    Text(texto)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(modelo.error != nil ? NxColors.dangerText : NxColors.successText)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 4)
                        .accessibilityIdentifier("te-toca-decidir-aviso")
                }
                if !lista.isEmpty { filas(lista) }
            }
            .accessibilityIdentifier("te-toca-decidir")
            .sheet(item: $rechazando) { fila in
                HojaDeRechazoDecision(
                    grupo: fila.grupo,
                    elemento: fila.elemento,
                    onCancelar: { rechazando = nil },
                    onRechazar: { motivo in
                        let falla = await modelo.decidir(fila, aprobar: false, motivo: motivo)
                        if falla == nil {
                            rechazando = nil
                            elegida = nil
                            onDecidida()
                        }
                        return falla
                    }
                )
            }
        }
    }

    private func cabecera(_ lista: [DecisionesRules.Fila]) -> some View {
        NxSectionHeader(title: "Te toca decidir") {
            if lista.count > 1 {
                Button {
                    abierta.toggle()
                } label: {
                    Text(abierta ? "Ver menos" : "Ver las \(max(DecisionesRules.cuantas(modelo.grupos, sin: sin), lista.count))")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: 44)
                        .padding(.horizontal, 4)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("te-toca-decidir-ver-todas")
            }
        }
        .padding(.horizontal, 4)
    }

    /// Maqueta v4 (24-12-2026): renglones de una línea con su botón a la derecha. Tocar el renglón lo abre ahí mismo con todo
    /// su detalle y los dos botones (aprobar y rechazar); volver a tocarlo lo cierra.
    private func filas(_ lista: [DecisionesRules.Fila]) -> some View {
        let visibles = abierta ? lista : Array(lista.prefix(DecisionesRules.enInicio))
        return NxAgrupada {
            ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, fila in
                if indice > 0 { NxAgrupadaDivisor() }
                renglon(fila)
                if elegida == fila.id {
                    FilaDeDecision(
                        grupo: fila.grupo,
                        elemento: fila.elemento,
                        ocupado: modelo.decidiendo != nil,
                        enCamino: modelo.decidiendo == fila.id,
                        linea: DecisionesRules.lineaEnInicio(fila),
                        abre: abre,
                        soloAcciones: true,
                        onAprobar: { aprobar(fila) },
                        onRechazar: {
                            modelo.quitarError()
                            rechazando = fila
                        },
                        onRevisar: { revisar(fila) }
                    )
                    .transition(.opacity)
                }
            }
        }
        .animation(reducir ? nil : .snappy(duration: 0.22), value: elegida)
    }

    private func renglon(_ fila: DecisionesRules.Fila) -> some View {
        let botones = DecisionesRules.botones(grupo: fila.grupo, elemento: fila.elemento, abre: abre)
        let abierto = elegida == fila.id
        return HStack(spacing: 8) {
            Button {
                guard modelo.decidiendo == nil else { return }
                NxHaptics.tick()
                elegida = abierto ? nil : fila.id
            } label: {
                HStack(alignment: .center, spacing: 12) {
                    GlifoDeDecision(clave: fila.grupo.clave)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(DecisionesRules.tituloElemento(fila.elemento))
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(abierto ? nil : 1)
                        Text(abierto ? DecisionesRules.lineaEnInicio(fila) : DecisionesRules.lineaCorta(fila))
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(abierto ? nil : 1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .multilineTextAlignment(.leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(DecisionesRules.etiquetaVoz(fila.elemento))
            .accessibilityHint(abierto ? "Cierra el detalle" : "Abre el detalle para aprobar o rechazar")
            .accessibilityAddTraits(.isButton)
            if !abierto { accionRapida(fila, botones) }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
    }

    /// Lo que se decide sin más, desde el renglón. Lo que no tiene vuelta o se decide abriéndolo solo lleva su flecha.
    @ViewBuilder
    private func accionRapida(_ fila: DecisionesRules.Fila, _ botones: DecisionesRules.Botones) -> some View {
        if modelo.decidiendo == fila.id {
            ProgressView().controlSize(.small).frame(width: 60)
        } else if let principal = botones.principal, fila.elemento.confirmar == nil {
            NxBotonDeFila(titulo: principal, habilitado: modelo.decidiendo == nil) { aprobar(fila) }
                .accessibilityLabel("\(principal) \(DecisionesRules.tituloElemento(fila.elemento))")
        } else {
            NxChevronMaqueta()
        }
    }

    private func aprobar(_ fila: DecisionesRules.Fila) {
        Task { @MainActor in
            if await modelo.decidir(fila, aprobar: true) == nil {
                NxHaptics.exito()
                elegida = nil
                onDecidida()
            }
        }
    }

    private func revisar(_ fila: DecisionesRules.Fila) {
        switch DecisionesRules.destino(fila.grupo.clave) {
        case .evidencia: onOpenActivity(fila.elemento.id)
        case .firmas, .incidencia: onOpenAprobaciones?()
        // La cotización la abre la propia fila (`NavigationLink`).
        case .cotizacion, .none: break
        }
    }
}

/// La sección para una pantalla que no la carga por su cuenta (el Inicio de iPad): se lee al abrir, al volver a la app y con
/// los avisos en vivo.
struct TeTocaDecidirSuelta: View {
    let extras: [CoreExtraModule]
    let onOpenActivity: (Int) -> Void
    let onOpenAprobaciones: (() -> Void)?

    @StateObject private var modelo = TeTocaDecidirModelo()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        // El grupo existe aunque no pinte nada: sin él, `task` no correría.
        VStack(spacing: 0) {
            TeTocaDecidirSeccion(
                modelo: modelo,
                abre: Self.abre(extras: extras, firmas: onOpenAprobaciones != nil),
                onOpenActivity: onOpenActivity,
                onOpenAprobaciones: onOpenAprobaciones
            )
            .padding(.top, 16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await modelo.cargar() }
        .onChange(of: scenePhase) { _, fase in
            if fase == .active { Task { await modelo.refrescar() } }
        }
        .refreshOnModels(TeTocaDecidirModelo.modelos) { await modelo.cargar() }
    }

    /// Qué puede abrir «Revisar» según las pantallas que tiene esta persona.
    static func abre(extras: [CoreExtraModule], firmas: Bool) -> Set<DecisionesRules.Destino> {
        var destinos: Set<DecisionesRules.Destino> = [.evidencia]
        if extras.contains(.cotizaciones) { destinos.insert(.cotizacion) }
        if firmas {
            destinos.insert(.firmas)
            destinos.insert(.incidencia)
        }
        return destinos
    }
}
