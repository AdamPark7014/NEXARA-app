import SwiftUI
import UIKit

/// La hoja de detalle de una aprobación (dirección v2, decisión 5): el monto en 28 negrita, quién lo pide, en qué
/// paso va y cuánto lleva esperando; «Aprobar» de 56 pt y «Rechazar» con su motivo obligatorio. Es el ÚNICO camino
/// para lo de dinero grande o sin importe conocido; lo rutinario (bajo $5,000) también se aprueba deslizando desde
/// la lista. Espejo de `AprobacionHoja.kt` de Android.
///
/// La decisión la toma `AprobacionesRepository.decidir` y la API manda: un 403 o «ya fue decidida» se enseña con el
/// `message` del servidor, tal cual, y la hoja se queda abierta (y la lista se recarga: `onFalloDelServidor`). Si
/// decide un delegado, la hoja dice a quién cubre («Cubres a Luis · hasta el 14 dic») y, al decidir, el aviso dice
/// «Aprobada en nombre de Luis». Rechazar cancela la solicitud entera y avisa a quien la pidió, por eso pide un
/// motivo (al menos `AprobacionesRules.minimoMotivo` letras) antes de dejar confirmar.
struct AprobacionHoja: View {
    let espera: InicioV2Rules.Espera
    /// Por qué esta persona no puede aprobarlo (gasto propio…): «Aprobar» queda apagado y la razón, a la vista.
    var motivoNoAprobar: String?
    /// Abre directo en el motivo del rechazo (la acción «Rechazar» de VoiceOver).
    var iniciarRechazando: Bool
    let onCerrar: () -> Void
    /// Ya se decidió (aprobada o rechazada): quien la abrió quita la fila y recarga. Recibe lo que dijo el servidor
    /// («Aprobada en nombre de Luis: el flujo queda cerrado.»).
    let onDecidida: (String) -> Void
    /// El servidor negó la decisión con una regla de negocio (400/403…): la fila puede haber cambiado, hay que recargar.
    let onFalloDelServidor: (() -> Void)?

    @State private var enviando = false
    @State private var mensajeError: String?
    @State private var rechazando: Bool
    @State private var motivo = ""
    @FocusState private var enfocado: Bool

    init(
        espera: InicioV2Rules.Espera,
        motivoNoAprobar: String? = nil,
        iniciarRechazando: Bool = false,
        onCerrar: @escaping () -> Void,
        onDecidida: @escaping (String) -> Void,
        onFalloDelServidor: (() -> Void)? = nil
    ) {
        self.espera = espera
        self.motivoNoAprobar = motivoNoAprobar
        self.iniciarRechazando = iniciarRechazando
        self.onCerrar = onCerrar
        self.onDecidida = onDecidida
        self.onFalloDelServidor = onFalloDelServidor
        _rechazando = State(initialValue: iniciarRechazando)
    }

    private var motivoValido: Bool { AprobacionesRules.motivoValido(motivo) }

    /// Lo que mide la barra fija de abajo: 12 de aire, «Aprobar» (56), 12 entre botones, «Rechazar» (56) y 8 de borde.
    private static let altoBarraDeBotones: CGFloat = 12 + 56 + 12 + 56 + 8

    var body: some View {
        // Ronda 3 (19-12-2026): a la medida del contenido MÁS la barra de botones (`pieAlto`): a dos tercios fijos quedaba un
        // hueco de ~100 pt entre «Espera» y «Aprobar». Con el panel del rechazo la barra se va y no suma.
        NxSheet(
            title: "Aprobación", cancelLabel: "Cerrar", size: .ajustada, dismissDisabled: enviando,
            pieAlto: rechazando ? 0 : Self.altoBarraDeBotones, onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.l) {
                encabezado
                detalle
                avisos
                // El motivo del rechazo pide teclado: va dentro del desplazamiento; los dos botones, en la barra fija.
                if rechazando { panelDeRechazo }
            }
        }
        // «Aprobar» y «Rechazar» siempre a la vista y dentro de la zona segura de abajo: antes quedaban a 10 pt del borde
        // (debajo del indicador de inicio) cuando el contenido era más alto que la hoja.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !rechazando {
                botones
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 12)
                    .padding(.bottom, 8)
                    .background(NxColors.elevada.ignoresSafeArea(edges: .bottom))
                    .overlay(alignment: .top) {
                        Rectangle().fill(NxColors.border).frame(height: 1).accessibilityHidden(true)
                    }
                    // Las filas que se van por debajo de los botones se desvanecen en vez de cortarse en seco.
                    .overlay(alignment: .top) {
                        LinearGradient(
                            colors: [NxColors.elevada.opacity(0), NxColors.elevada],
                            startPoint: .top, endPoint: .bottom
                        )
                        .frame(height: 24)
                        .offset(y: -24)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                    }
            }
        }
        .task {
            if iniciarRechazando {
                try? await Task.sleep(nanoseconds: 450_000_000)
                enfocado = true
            }
        }
        .onChange(of: mensajeError) { _, nuevo in
            if let nuevo { UIAccessibility.post(notification: .announcement, argument: nuevo) }
        }
    }

    // MARK: Piezas

    private var encabezado: some View {
        VStack(alignment: .leading, spacing: 6) {
            // Los centavos más chicos (`NxDinero`); «Importe sin dato» no trae centavos y se pinta igual.
            NxDinero.texto(
                espera.importeTexto ?? "Importe sin dato",
                fuente: .system(.title, weight: .bold),
                centavos: .system(.title3, weight: .bold)
            )
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .accessibilityLabel("Importe \(espera.importeTexto ?? "sin dato")")
            Text(espera.titulo)
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let flujo = espera.pendiente?.flujo, flujo != espera.titulo {
                Text(flujo)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Delegación: a quién cubres y hasta cuándo, discreto (tono informativo, nunca de alarma).
            if let cubresA = espera.cubresA {
                Text(cubresA)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.infoText)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("aprobacion-hoja-cubres")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var detalle: some View {
        if let p = espera.pendiente {
            NxAgrupada {
                if let ficha = p.ficha, ficha.seAbre {
                    NxAbreFicha(ficha: ficha, enHoja: true) { abre in NxFila(titulo: "Ver completo", subtitulo: p.titulo, chevron: abre) }
                    NxAgrupadaDivisor()
                }
                // La cara de quien pide (paridad Android ronda 4): se sabe de quién es sin leer.
                NxFila(titulo: "Lo pide", subtitulo: quienLoPide(p), leading: {
                    NxAvatar(nombre: p.solicita, url: p.solicitaAvatarUrl, size: 36, estilo: .persona).nxCaraAbre(p.solicitaId)
                        .accessibilityHidden(true)
                }, trailing: { EmptyView() })
                NxAgrupadaDivisor()
                NxFila(titulo: "Va en", subtitulo: p.paso + (p.cierraElFlujo ? " · tu aprobación es la última" : ""))
                NxAgrupadaDivisor()
                NxFila(titulo: "Espera", subtitulo: "\(p.esperaTexto) · llegó \(p.recibida)")
            }
        }
    }

    private func quienLoPide(_ p: AprobacionesRules.Pendiente) -> String {
        p.solicitaRol == AprobacionesRules.sinDato ? p.solicita : "\(p.solicita) · \(p.solicitaRol)"
    }

    @ViewBuilder
    private var avisos: some View {
        if let motivoNoAprobar {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "info.circle")
                    .foregroundStyle(NxColors.infoText)
                    .accessibilityHidden(true)
                Text(motivoNoAprobar)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
        if let mensajeError {
            Text(mensajeError).nxSeVe(mensajeError)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("aprobacion-hoja-error")
        }
    }

    private var botones: some View {
        VStack(spacing: 12) {
            // Una acción que todavía no se puede se muestra APAGADA y la razón va arriba (`avisos`): no se esconde.
            BotonDeHoja(titulo: "Aprobar", estilo: .primario, cargando: enviando, deshabilitado: motivoNoAprobar != nil) {
                decidir(aprobar: true, motivo: nil)
            }
            .accessibilityIdentifier("aprobacion-hoja-aprobar")
            BotonDeHoja(titulo: "Rechazar", estilo: .contornoRojo, deshabilitado: enviando) {
                NxHaptics.tick()
                rechazando = true
                enfocado = true
            }
            .accessibilityIdentifier("aprobacion-hoja-rechazar")
        }
    }

    private var panelDeRechazo: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("¿Por qué lo rechazas?")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Text("Se le avisa a quien lo pidió, con tu motivo.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            TextField("Motivo", text: $motivo, axis: .vertical)
                .lineLimit(2...5)
                .font(NxV2Type.cuerpo)
                .padding(12)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.campo, style: .continuous)
                        .strokeBorder(NxColors.campo, lineWidth: 1)
                )
                .focused($enfocado)
                .submitLabel(.done)
                .accessibilityIdentifier("aprobacion-hoja-motivo")
            if !motivoValido {
                Text("Escribe el motivo (al menos \(AprobacionesRules.minimoMotivo) letras).")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
            }
            BotonDeHoja(
                titulo: "Rechazar",
                estilo: .rojo,
                cargando: enviando,
                deshabilitado: !motivoValido
            ) {
                decidir(aprobar: false, motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            .accessibilityIdentifier("aprobacion-hoja-rechazar-confirmar")
            Button {
                NxHaptics.tick()
                rechazando = false
                enfocado = false
            } label: {
                Text("Volver")
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.brandText)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(enviando)
        }
    }

    // MARK: Decidir

    private func decidir(aprobar: Bool, motivo: String?) {
        guard let id = espera.aprobacionId, !enviando else { return }
        enviando = true
        mensajeError = nil
        Task { @MainActor in
            do {
                let respuesta = try await AprobacionesRepository.shared.decidir(aprobacionId: id, aprobar: aprobar, motivo: motivo)
                if aprobar { NxHaptics.exito() } else { NxHaptics.tick() }
                // Si decidió un delegado, el servidor trae `enNombreDe` y el aviso dice «en nombre de Luis».
                let dicho = AprobacionesRules.mensajeDeDecision(aprobado: aprobar, respuesta: respuesta)
                UIAccessibility.post(notification: .announcement, argument: dicho)
                onDecidida(dicho)
            } catch {
                NxHaptics.rechazo()
                enviando = false
                // El `message` del servidor, en español y tal cual (403 «No puedes aprobar lo que tú mismo
                // solicitaste.», 400 «Esta aprobación ya fue decidida»…). Sin cola sin conexión.
                mensajeError = error.toUserMessage(fallback: "No se pudo registrar tu decisión")
                if AprobacionesRules.recargaTrasFallo(error) { onFalloDelServidor?() }
            }
        }
    }
}

// MARK: - Botón de 56

/// Los botones de la hoja miden 56 (se tocan con guantes y sin mirar). El radio único de los botones (`NxRadius.boton`).
private struct BotonDeHoja: View {
    enum Estilo {
        /// Relleno de marca: «Aprobar».
        case primario
        /// Relleno rojo: confirmar el rechazo.
        case rojo
        /// Contorno con letra roja: «Rechazar».
        case contornoRojo
    }

    let titulo: String
    let estilo: Estilo
    var cargando: Bool = false
    var deshabilitado: Bool = false
    let accion: () -> Void

    private var relleno: Color {
        if deshabilitado { return NxColors.border }
        switch estilo {
        case .primario: return NxColors.brand
        case .rojo: return NxColors.danger
        case .contornoRojo: return Color.clear
        }
    }

    private var letra: Color {
        if deshabilitado { return NxColors.muted }
        switch estilo {
        case .primario, .rojo: return Color.white
        case .contornoRojo: return NxColors.dangerText
        }
    }

    var body: some View {
        Button(action: accion) {
            ZStack {
                if cargando {
                    ProgressView().tint(letra)
                } else {
                    Text(titulo).font(NxV2Type.cuerpoFuerte)
                }
            }
            .foregroundStyle(letra)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(relleno, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
                    .strokeBorder(estilo == .contornoRojo && !deshabilitado ? NxColors.borderStrong : Color.clear, lineWidth: 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(deshabilitado || cargando)
        .accessibilityLabel(cargando ? "\(titulo), enviando" : titulo)
    }
}
