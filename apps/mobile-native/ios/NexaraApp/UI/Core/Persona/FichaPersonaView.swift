import SwiftUI

// Ficha de una persona, para toda la app (Adam, 27-12-2026: «si le das a la foto de perfil te puedas meter a ver la info»).
// Paridad Android `ui/persona/FichaPersona.kt`.
//
//  - Hacer tocable una foto o un nombre: `.nxAbrePersona(id, nombre)`. Sin ficha disponible o sin id no cambia nada.
//  - Abrirla desde una acción propia: `@Environment(\.nxAbrirPersona)`.
//  - El shell pone la ficha con `.nxConFichaDePersona()`. Una HOJA necesita la suya (`enHoja: true`): iOS no presenta algo del
//    shell mientras hay una hoja encima.

/// A dónde llevan los botones de la ficha. Los pone el shell; `nil` = esa puerta no existe para esta cuenta.
struct NxDestinosDePersona {
    var escribir: ((Int64) -> Void)?
    var verDia: ((Int64) -> Void)?
    var expediente: (() -> Void)?
}

private struct NxAbrirPersonaKey: EnvironmentKey { static let defaultValue: ((Int64) -> Void)? = nil }
private struct NxDestinosDePersonaKey: EnvironmentKey { static let defaultValue = NxDestinosDePersona() }

extension EnvironmentValues {
    /// Abre la ficha de una persona con su id; `nil` donde no hay ficha.
    var nxAbrirPersona: ((Int64) -> Void)? {
        get { self[NxAbrirPersonaKey.self] }
        set { self[NxAbrirPersonaKey.self] = newValue }
    }

    var nxDestinosDePersona: NxDestinosDePersona {
        get { self[NxDestinosDePersonaKey.self] }
        set { self[NxDestinosDePersonaKey.self] = newValue }
    }
}

private struct NxAbrePersona: ViewModifier {
    let id: Int64?
    let nombre: String
    @Environment(\.nxAbrirPersona) private var abrir

    @ViewBuilder
    func body(content: Content) -> some View {
        if let abrir, let id, id > 0 {
            Button { abrir(id) } label: { content.contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .accessibilityLabel("Ver la ficha de \(nombre.isEmpty ? "esta persona" : nombre)")
        } else {
            content
        }
    }
}

private struct PersonaAbierta: Identifiable { let id: Int64 }

private struct NxConFichaDePersona: ViewModifier {
    let enHoja: Bool
    @Environment(\.nxDestinosDePersona) private var destinos
    @Environment(\.dismiss) private var cerrarHoja
    @State private var abierta: PersonaAbierta?
    /// Lo elegido en la ficha: corre cuando la hoja ya terminó de cerrarse.
    @State private var pendiente: (() -> Void)?

    func body(content: Content) -> some View {
        content
            .environment(\.nxAbrirPersona, { id in if id > 0 { abierta = PersonaAbierta(id: id) } })
            .sheet(item: $abierta, onDismiss: correrPendiente) { persona in
                FichaPersonaView(userId: persona.id, destinos: destinos) { accion in
                    pendiente = accion
                    abierta = nil
                }
            }
    }

    private func correrPendiente() {
        guard let ir = pendiente else { return }
        pendiente = nil
        guard enHoja else { return ir() }
        cerrarHoja()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45, execute: ir)
    }
}

extension View {
    /// Hace tocable una foto o un nombre: abre la ficha de esa persona.
    func nxAbrePersona(_ id: Int64?, _ nombre: String) -> some View { modifier(NxAbrePersona(id: id, nombre: nombre)) }

    /// Provee la ficha de persona a todo lo de adentro. `enHoja`: esto es el contenido de una hoja.
    func nxConFichaDePersona(enHoja: Bool = false) -> some View { modifier(NxConFichaDePersona(enHoja: enHoja)) }
}

/// La hoja: carga, error con «Reintentar» y la ficha. Tocar a su jefe o a alguien de su equipo cambia de persona sin cerrarla.
struct FichaPersonaView: View {
    let destinos: NxDestinosDePersona
    /// Cierra la ficha y, si se eligió algo, lo corre después.
    let alSalir: ((() -> Void)?) -> Void

    @State private var actual: Int64
    @State private var ficha: FichaPersona?
    @State private var error: String?
    @State private var intento = 0
    @State private var conLlamadas = false

    init(userId: Int64, destinos: NxDestinosDePersona, alSalir: @escaping ((() -> Void)?) -> Void) {
        self.destinos = destinos
        self.alSalir = alSalir
        _actual = State(initialValue: userId)
    }

    var body: some View {
        NxSheet(title: "Ficha", cancelLabel: "Cerrar", size: .alta, onCancel: { alSalir(nil) }) {
            if let ficha {
                FichaPersonaContenido(
                    ficha: ficha,
                    onPersona: { actual = $0 },
                    onEscribir: destinos.escribir.map { ir in { alSalir { ir(ficha.id) } } },
                    onLlamar: conLlamadas ? { video in alSalir { LlamadasCentro.shared.llamar([ficha.id], video: video) } } : nil,
                    onVerDia: destinos.verDia.map { ir in { alSalir { ir(ficha.id) } } },
                    onExpediente: destinos.expediente.map { ir in { alSalir(ir) } }
                )
            } else if let error {
                NxErrorBlock(message: error) { intento += 1 }
            } else {
                NxSkeletonList(itemCount: 3, itemHeight: 64)
            }
        }
        .task { conLlamadas = await LlamadasRepository.shared.activo() }
        .task(id: "\(actual)-\(intento)") { await cargar() }
    }

    private func cargar() async {
        let pedida = actual
        ficha = nil
        error = nil
        do {
            let leida = try await PersonaRepository.ficha(pedida)
            if pedida == actual { ficha = leida }
        } catch is CancellationError {
            return
        } catch {
            if pedida == actual { self.error = error.toUserMessage(fallback: "No se pudo abrir la ficha") }
        }
    }
}

/// Lo que se ve en la ficha, sin red.
struct FichaPersonaContenido: View {
    let ficha: FichaPersona
    let onPersona: (Int64) -> Void
    let onEscribir: (() -> Void)?
    let onLlamar: ((_ video: Bool) -> Void)?
    let onVerDia: (() -> Void)?
    let onExpediente: (() -> Void)?

    private var conContacto: Bool { !ficha.soyYo && ficha.activa && (onEscribir != nil || onLlamar != nil) }
    private var verDia: (() -> Void)? { ficha.puedeActividades ? onVerDia : nil }
    private var expediente: (() -> Void)? { ficha.puedeExpediente ? onExpediente : nil }

    var body: some View {
        VStack(spacing: 16) {
            VStack(spacing: 4) {
                NxAvatar(nombre: ficha.nombre, url: ficha.avatarUrl.nilIfEmpty, size: 104, estilo: .persona)
                    .padding(.bottom, 8)
                    .accessibilityHidden(true)
                Text(ficha.nombre + (ficha.soyYo ? " (tú)" : ""))
                    .font(NxV2Type.titulo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.center)
                    .accessibilityAddTraits(.isHeader)
                if !ficha.linea.isEmpty {
                    Text(ficha.linea)
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.center)
                }
                if !ficha.activa {
                    Text("Ya no trabaja aquí")
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.warningText)
                }
            }
            .frame(maxWidth: .infinity)
            if conContacto {
                HStack(spacing: 8) {
                    if let onEscribir { NxBotonDeFicha(systemImage: "bubble.left", texto: "Escribir", accion: onEscribir) }
                    if let onLlamar {
                        NxBotonDeFicha(systemImage: "phone", texto: "Llamar") { onLlamar(false) }
                        NxBotonDeFicha(systemImage: "video", texto: "Video") { onLlamar(true) }
                    }
                }
            }
            if verDia != nil || expediente != nil {
                NxAgrupada {
                    if let verDia {
                        puerta(ficha.soyYo ? "Mi día y mis actividades" : "Su día y sus actividades", "list.bullet.clipboard", verDia)
                    }
                    if verDia != nil && expediente != nil { NxAgrupadaDivisor() }
                    if let expediente { puerta("Personal y expedientes", "person.text.rectangle", expediente) }
                }
            }
            if let jefe = ficha.jefe {
                NxAgrupada(titulo: "Reporta a") { renglon(jefe) }
            }
            if !ficha.equipo.isEmpty {
                NxAgrupada(titulo: ficha.equipo.count == 1 ? "Su equipo · 1 persona" : "Su equipo · \(ficha.equipo.count) personas") {
                    ForEach(Array(ficha.equipo.enumerated()), id: \.element.id) { indice, persona in
                        if indice > 0 { NxAgrupadaDivisor() }
                        renglon(persona)
                    }
                }
            }
        }
    }

    private func puerta(_ titulo: String, _ simbolo: String, _ accion: @escaping () -> Void) -> some View {
        NxFila(titulo: titulo, chevron: true, onClick: accion, leading: { NxSimboloDeFila(simbolo) }, trailing: { EmptyView() })
    }

    private func renglon(_ persona: PersonaCorta) -> some View {
        NxFila(
            titulo: persona.nombre, chevron: true, onClick: { onPersona(persona.id) },
            leading: { NxAvatar(nombre: persona.nombre, url: persona.avatarUrl.nilIfEmpty, size: 40, estilo: .persona) },
            trailing: { EmptyView() }
        )
    }
}

/// Símbolo de color al inicio de una fila, con el ancho de una foto chica.
struct NxSimboloDeFila: View {
    let nombre: String
    var color: Color = NxColors.brandText

    init(_ nombre: String, color: Color = NxColors.brandText) {
        self.nombre = nombre
        self.color = color
    }

    var body: some View {
        Image(systemName: nombre)
            .font(.system(size: 18, weight: .medium))
            .foregroundStyle(color)
            .frame(width: 40, height: 28)
            .accessibilityHidden(true)
    }
}

/// Botón de la ficha y de la info de una conversación: símbolo arriba, palabra abajo, todo tocable.
struct NxBotonDeFicha: View {
    let systemImage: String
    let texto: String
    var habilitado = true
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            VStack(spacing: 4) {
                Image(systemName: systemImage)
                    .font(.system(size: 19, weight: .medium))
                    .frame(height: 24)
                Text(texto)
                    .font(NxV2Type.secundarioFuerte)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(habilitado ? NxColors.brandText : NxColors.muted)
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(!habilitado)
        .accessibilityLabel(texto)
    }
}
