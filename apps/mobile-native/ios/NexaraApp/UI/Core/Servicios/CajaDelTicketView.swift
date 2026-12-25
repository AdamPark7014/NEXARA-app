import SwiftUI
import UniformTypeIdentifiers

/// Caja fuerte del cliente dentro de la ficha del ticket (16-12-2026) — Android `CajaTicket.kt`, web `CajaFuerte.tsx`.
///
/// En el teléfono va lo que se usa en sitio: ver las contraseñas de la sucursal del ticket y las generales del cliente.
/// Abrirla pide lo mismo que la web (tu contraseña → código al correo → 5 minutos) y cada contraseña vista queda en la
/// bitácora del servidor. Altas, accesos y borrar siguen en la computadora.
enum CajaTicketRules {
    /// Lo que dura la caja abierta (`VIGENCIA_BOVEDA_MS` de la API). El servidor manda; esto solo apaga la pantalla.
    static let vigencia: TimeInterval = 5 * 60
    /// Una contraseña vista se tapa sola a los 30 s.
    static let visible: TimeInterval = 30

    struct Grupo: Equatable {
        let titulo: String
        let secretos: [CajaSecreto]
    }

    /// La sucursal del ticket primero (lo que se necesita en sitio), luego las generales del cliente.
    static func grupos(_ vista: CajaVista?, sucursalId: Int?) -> [Grupo] {
        guard let vista else { return [] }
        var out: [Grupo] = []
        if let sucursalId, let s = (vista.sucursales ?? []).first(where: { $0.id == sucursalId }) {
            let nombre = [s.clave, s.nombre].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
            out.append(Grupo(titulo: nombre.isEmpty ? "Sucursal" : nombre, secretos: s.secretos ?? []))
        }
        out.append(Grupo(titulo: "Generales de \(vista.cliente?.nombre?.nilSiVacio ?? "el cliente")", secretos: vista.cliente?.secretos ?? []))
        return out.filter { !$0.secretos.isEmpty }
    }

    static func abierta(hasta: Date?, ahora: Date) -> Bool {
        guard let hasta else { return false }
        return ahora < hasta
    }

    static func codigoValido(_ codigo: String) -> Bool {
        let c = codigo.trimmingCharacters(in: .whitespaces)
        return (4...10).contains(c.count) && c.allSatisfy(\.isNumber)
    }

    static func restante(hasta: Date, ahora: Date) -> String {
        let s = max(0, Int(hasta.timeIntervalSince(ahora)))
        return String(format: "%d:%02d", s / 60, s % 60)
    }
}

struct CajaDelTicketView: View {
    let clienteId: Int
    let sucursalId: Int?

    private enum Paso { case cerrada, contrasena, codigo }

    @Environment(\.scenePhase) private var scenePhase
    @State private var vista: CajaVista?
    @State private var paso: Paso = .cerrada
    @State private var texto = ""
    @State private var enviadoA: String?
    @State private var ocupado = false
    @State private var error: String?
    /// Ficha de 5 minutos; vive solo en memoria.
    @State private var ficha: String?
    @State private var hasta: Date?
    @State private var visibles: [Int: String] = [:]

    var body: some View {
        let grupos = CajaTicketRules.grupos(vista, sucursalId: sucursalId)
        Group {
            if !grupos.isEmpty, let vista {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    contenido(grupos: grupos, vista: vista, ahora: ctx.date)
                }
            }
        }
        .task(id: clienteId) {
            vista = try? await ServiciosRepository.shared.caja(clienteId: clienteId)
        }
        // Al salir de la app se tapa todo y se cierra la caja: nada queda a la vista en «recientes».
        .onChange(of: scenePhase) { _, fase in
            if fase != .active { cerrar() }
        }
    }

    @ViewBuilder
    private func contenido(grupos: [CajaTicketRules.Grupo], vista: CajaVista, ahora: Date) -> some View {
        let abierta = CajaTicketRules.abierta(hasta: hasta, ahora: ahora)
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            ForEach(Array(grupos.enumerated()), id: \.offset) { gi, g in
                NxAgrupada(
                    titulo: gi == 0 ? "Contraseñas · \(g.titulo)" : g.titulo,
                    pie: gi == grupos.count - 1 ? pie(vista: vista, abierta: abierta, ahora: ahora) : nil
                ) {
                    ForEach(Array(g.secretos.enumerated()), id: \.element.id) { i, sec in
                        if i > 0 { NxAgrupadaDivisor() }
                        fila(sec, abierta: abierta)
                    }
                }
            }
            if let error {
                Text(error).nxSeVe(error).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText)
            }
            if !abierta, vista.puedeAbrir == true {
                abrir
            }
        }
        .accessibilityIdentifier("caja-del-ticket")
        .onChange(of: abierta) { _, sigue in
            if !sigue, hasta != nil { cerrar() }
        }
    }

    private func pie(vista: CajaVista, abierta: Bool, ahora: Date) -> String {
        if abierta, let hasta {
            return "Caja abierta · se cierra en \(CajaTicketRules.restante(hasta: hasta, ahora: ahora)). Cada contraseña que ves queda en la bitácora."
        }
        return vista.puedeAbrir == true
            ? "Para verlas abre la caja: tu contraseña y un código a tu correo."
            : "La abren dirección y quien lleva la cuenta."
    }

    @ViewBuilder
    private func fila(_ sec: CajaSecreto, abierta: Bool) -> some View {
        let visto = visibles[sec.id]
        let sub = [(sec.usuario?.nilSiVacio).map { "Usuario: \($0)" }, visto.map { "Contraseña: \($0)" }]
            .compactMap { $0 }.joined(separator: "\n")
        NxFila(
            titulo: sec.etiqueta?.nilSiVacio ?? "Sin nombre",
            subtitulo: sub.isEmpty ? nil : sub,
            onClick: abierta && visto == nil ? { ver(sec.id) } : nil
        ) {
            if let visto {
                Button {
                    copiar(visto)
                } label: {
                    Image(systemName: "doc.on.doc").frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                }
                .accessibilityLabel("Copiar contraseña")
            } else if !abierta {
                Image(systemName: "lock").foregroundStyle(NxColors.muted)
            }
        }
    }

    @ViewBuilder
    private var abrir: some View {
        switch paso {
        case .cerrada:
            NxSecondaryButton("Abrir caja fuerte", systemImage: "lock.open", fullWidth: true) {
                texto = ""
                error = nil
                paso = .contrasena
            }
        case .contrasena:
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                SecureField("Tu contraseña de NEXARA", text: $texto)
                    .textContentType(.password)
                    .modifier(CampoCaja())
                    .accessibilityIdentifier("caja-contrasena")
                NxPrimaryButton("Mandarme el código", loading: ocupado, enabled: !texto.isEmpty) { pedirCodigo() }
                NxSecondaryButton("Cancelar", enabled: !ocupado, fullWidth: true) { cerrar() }
            }
        case .codigo:
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text("Te mandamos un código a \(enviadoA ?? "tu correo"). Vence en 10 minutos.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                TextField("Código", text: $texto)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .font(.system(.title2, design: .monospaced))
                    .modifier(CampoCaja())
                    .onChange(of: texto) { _, v in
                        let limpio = String(v.filter(\.isNumber).prefix(10))
                        if limpio != v { texto = limpio }
                    }
                    .accessibilityIdentifier("caja-codigo")
                NxPrimaryButton("Abrir", loading: ocupado, enabled: CajaTicketRules.codigoValido(texto)) { confirmar() }
                NxSecondaryButton("Cancelar", enabled: !ocupado, fullWidth: true) { cerrar() }
            }
        }
    }

    private func cerrar() {
        paso = .cerrada
        ficha = nil
        hasta = nil
        visibles = [:]
        texto = ""
    }

    private func correr(_ porDefecto: String, _ accion: @escaping () async throws -> Void) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                try await accion()
            } catch {
                self.error = error.toUserMessage(fallback: porDefecto)
            }
            ocupado = false
        }
    }

    private func pedirCodigo() {
        let contrasena = texto
        correr("No se pudo mandar el código") {
            let r = try await ServiciosRepository.shared.cajaCodigo(contrasena: contrasena)
            enviadoA = r.enviadoA
            texto = ""
            paso = .codigo
        }
    }

    private func confirmar() {
        let codigo = texto
        correr("No se pudo abrir la caja") {
            let f = try await ServiciosRepository.shared.cajaAbrir(codigo: codigo)
            ficha = f.ficha
            hasta = Date().addingTimeInterval(CajaTicketRules.vigencia)
            texto = ""
            paso = .cerrada
            NxHaptics.tick()
        }
    }

    private func ver(_ id: Int) {
        guard let ficha else { return }
        correr("No se pudo ver la contraseña") {
            do {
                let v = try await ServiciosRepository.shared.cajaVer(id: id, ficha: ficha)
                visibles[id] = v.contrasena
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: UInt64(CajaTicketRules.visible * 1_000_000_000))
                    visibles[id] = nil
                }
            } catch let e as ApiError {
                // Ficha vencida o rechazada: se cierra para volver a pedirla.
                if case .http(let code, _) = e, code == 401 || code == 403 { cerrar() }
                throw e
            }
        }
    }

    /// Solo en este teléfono (sin Handoff) y se borra del portapapeles al minuto.
    private func copiar(_ valor: String) {
        UIPasteboard.general.setItems(
            [[UTType.utf8PlainText.identifier: valor]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(60)]
        )
        NxHaptics.tick()
    }
}

private struct CampoCaja: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg)
            .tint(NxColors.brand)
            .padding(12)
            .frame(minHeight: NxMetrics.minTap)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.campo, style: .continuous)
                    .strokeBorder(NxColors.campo, lineWidth: 1)
            )
    }
}
