import SwiftUI
import UniformTypeIdentifiers

/// Pestaña Caja fuerte (18-12-2026) — Android `PortalCajaScreen`, web `CajaFuerte.tsx` del portal.
///
/// El cliente ve las contraseñas de sus equipos y sistemas. Abrir la caja pide UNA contraseña (la de su caja, o la de
/// entrada si es una sucursal) y da una ficha de 5 minutos que vive solo en memoria; cada contraseña que se ve queda en la
/// bitácora del servidor, se tapa sola a los 30 s y se copia solo a este teléfono. Al salir de la pestaña o de la app, la
/// caja se cierra. La contraseña de la caja y los equipos se ponen aquí mismo (`ServicioPortalCajaHojas.swift`).
struct ServicioPortalCajaView: View {
    @ObservedObject var modelo: ServicioPortalModel
    /// ¿Es la pestaña que se está viendo?
    let visible: Bool

    @Environment(\.scenePhase) private var scenePhase
    @State private var pidiendo = false
    @State private var texto = ""
    @State private var hoja: ServicioPortalCajaHoja?

    var body: some View {
        Group {
            if modelo.cajaHasta != nil {
                // El contador de la caja abierta corre cada segundo; cerrada no hace falta repintar nada.
                TimelineView(.periodic(from: .now, by: 1)) { contexto in
                    pantalla(ahora: contexto.date)
                }
            } else {
                pantalla(ahora: Date())
            }
        }
        .nxScreenBackground()
        .task(id: visible) {
            if visible { await modelo.cargarCaja() }
        }
        // Al salir de la pestaña o de la app se tapa todo y se cierra: nada queda a la vista en «recientes».
        .onChange(of: visible) { _, ahora in
            if !ahora { cerrarTodo() }
        }
        .onChange(of: scenePhase) { _, fase in
            if fase != .active { cerrarTodo() }
        }
        .onDisappear { cerrarTodo() }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .configurar: ServicioPortalConfigurarCajaHoja(modelo: modelo) { hoja = nil }
            case .equipo: ServicioPortalEquipoCajaHoja(modelo: modelo) { hoja = nil }
            }
        }
    }

    private func cerrarTodo() {
        modelo.cerrarCaja()
        texto = ""
        pidiendo = false
    }

    // MARK: Pantalla

    private func pantalla(ahora: Date) -> some View {
        let abierta = CajaTicketRules.abierta(hasta: modelo.cajaHasta, ahora: ahora)
        return ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                contenido(abierta: abierta, ahora: ahora)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
        }
        .scrollDismissesKeyboard(.interactively)
        .nxRecargable { await modelo.cargarCaja() }
        .onChange(of: abierta) { _, sigue in
            // Se acabaron los 5 minutos: se tapa todo y para ver algo hay que abrirla otra vez.
            if !sigue, modelo.cajaHasta != nil { modelo.cerrarCaja() }
        }
        .accessibilityIdentifier("portal-caja")
    }

    @ViewBuilder
    private func contenido(abierta: Bool, ahora: Date) -> some View {
        if modelo.caja == nil {
            if let e = modelo.errorCaja {
                NxErrorState(message: e, retry: { Task { await modelo.cargarCaja() } })
            } else {
                NxSkeletonList(itemCount: 4)
            }
        } else {
            let grupos = ServicioPortalRules.gruposCaja(modelo.caja)
            let falta = ServicioPortalRules.faltaConfigurar(modelo.caja, esSucursal: modelo.esSucursal)
            if grupos.isEmpty {
                NxEmptyState(
                    title: "Tu caja está vacía",
                    subtitle: ServicioPortalRules.textoVacia(falta: falta, abierta: abierta),
                    systemImage: "lock"
                )
            } else {
                ForEach(Array(grupos.enumerated()), id: \.offset) { indice, grupo in
                    NxAgrupada(
                        titulo: grupo.titulo,
                        pie: indice == grupos.count - 1 ? pie(abierta: abierta, ahora: ahora) : nil
                    ) {
                        ForEach(Array(grupo.secretos.enumerated()), id: \.element.id) { i, secreto in
                            if i > 0 { NxAgrupadaDivisor() }
                            fila(secreto, abierta: abierta)
                        }
                    }
                }
            }
            if hoja == nil, let e = modelo.errorCaja {
                Text(e)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if falta {
                NxPrimaryButton("Ponle contraseña a tu caja") { mostrar(.configurar) }
                    .accessibilityIdentifier("portal-configurar-caja")
            } else if abierta {
                NxPrimaryButton("Agregar un equipo") { mostrar(.equipo) }
                    .accessibilityIdentifier("portal-agregar-equipo")
                NxSecondaryButton("Cerrar la caja", systemImage: "lock", fullWidth: true) { cerrarTodo() }
                    .accessibilityIdentifier("portal-caja-cerrar")
            } else {
                abrir
            }
        }
    }

    private func mostrar(_ h: ServicioPortalCajaHoja) {
        modelo.errorCaja = nil
        hoja = h
    }

    private func pie(abierta: Bool, ahora: Date) -> String {
        if abierta, let hasta = modelo.cajaHasta {
            return "Caja abierta · se cierra en \(CajaTicketRules.restante(hasta: hasta, ahora: ahora)). Cada contraseña que ves queda en la bitácora."
        }
        return "Para ver una contraseña abre la caja."
    }

    // MARK: Filas

    @ViewBuilder
    private func fila(_ secreto: CajaSecreto, abierta: Bool) -> some View {
        let visto = modelo.cajaVisible[secreto.id]
        let sub = [(secreto.usuario?.nilSiVacio).map { "Usuario: \($0)" }, visto.map { "Contraseña: \($0)" }]
            .compactMap { $0 }
            .joined(separator: "\n")
        NxFila(
            titulo: secreto.etiqueta?.nilSiVacio ?? "Sin nombre",
            subtitulo: sub.isEmpty ? nil : sub,
            onClick: abierta && visto == nil && !modelo.cajaOcupado ? { ver(secreto.id) } : nil
        ) {
            if let visto {
                HStack(spacing: 0) {
                    Button {
                        copiar(visto)
                    } label: {
                        Image(systemName: "doc.on.doc")
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    }
                    .accessibilityLabel("Copiar contraseña")
                    Button {
                        modelo.taparSecreto(secreto.id)
                    } label: {
                        Image(systemName: "eye.slash")
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    }
                    .accessibilityLabel("Tapar contraseña")
                }
                .tint(NxColors.brandText)
            } else if !abierta {
                Image(systemName: "lock").foregroundStyle(NxColors.muted)
            } else {
                Image(systemName: "eye").foregroundStyle(NxColors.brandText)
            }
        }
    }

    private func ver(_ id: Int) {
        Task { await modelo.verSecreto(id) }
    }

    /// Solo en este teléfono (sin Handoff) y se borra del portapapeles al minuto.
    private func copiar(_ valor: String) {
        UIPasteboard.general.setItems(
            [[UTType.utf8PlainText.identifier: valor]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(60)]
        )
        NxHaptics.tick()
    }

    // MARK: Abrir

    @ViewBuilder
    private var abrir: some View {
        if pidiendo {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                SecureField(ServicioPortalRules.etiquetaContrasena(esSucursal: modelo.esSucursal), text: $texto)
                    .textContentType(.password)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .modifier(ServicioPortalCampoCaja())
                    .accessibilityIdentifier("portal-caja-contrasena")
                NxPrimaryButton("Abrir", loading: modelo.cajaOcupado, enabled: !texto.isEmpty) { abrirCaja() }
                    .accessibilityIdentifier("portal-caja-abrir")
                NxSecondaryButton("Cancelar", enabled: !modelo.cajaOcupado, fullWidth: true) {
                    texto = ""
                    pidiendo = false
                }
            }
        } else {
            NxSecondaryButton("Abrir caja fuerte", systemImage: "lock.open", fullWidth: true) {
                texto = ""
                pidiendo = true
            }
            .accessibilityIdentifier("portal-caja-pedir")
        }
    }

    private func abrirCaja() {
        let contrasena = texto
        Task {
            await modelo.abrirCaja(contrasena: contrasena)
            // Con la caja abierta la contraseña ya no se guarda en pantalla.
            if modelo.cajaFicha != nil {
                texto = ""
                pidiendo = false
            }
        }
    }
}

private struct ServicioPortalCampoCaja: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg)
            .tint(NxColors.brand)
            .padding(12)
            .frame(minHeight: NxMetrics.minTap)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
    }
}
