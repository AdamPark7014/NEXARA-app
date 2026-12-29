import SwiftUI

/// La llamada del cliente: el asistente que contesta, «le estamos comunicando», y la plática con quien lo atiende.
/// Mismos textos y pasos que la web (`LlamadaCliente.tsx`) y Android (`LlamadaClientePantalla.kt`).
struct LlamadaClientePantalla: View {
    @ObservedObject private var centro = LlamadaClienteCentro.shared
    @Environment(\.verticalSizeClass) private var altoClase
    @State private var ahora = Date()
    @State private var escrito = ""
    private let reloj = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            LlamadaFondo()
            // Al cerrar, la sesión se va antes que la pantalla: el fondo se queda mientras baja.
            if let s = centro.sesion { contenido(s) }
        }
        .onReceive(reloj) { ahora = $0 }
        .preferredColorScheme(.dark)
        .interactiveDismissDisabled()
    }

    @ViewBuilder
    private func contenido(_ s: SesionCliente) -> some View {
        if altoClase == .compact {
            HStack(spacing: 16) {
                VStack(spacing: 0) {
                    cabecera(s)
                    centroDe(s, acostado: true)
                }
                VStack(spacing: 20) { controles(s, acostado: true) }.frame(width: 120)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
        } else {
            VStack(spacing: 0) {
                cabecera(s)
                centroDe(s, acostado: false)
                HStack(alignment: .top, spacing: enSala(s) ? 28 : 40) { controles(s, acostado: false) }
                    .padding(.vertical, 14)
                    .frame(maxWidth: 520)
            }
            .padding(.horizontal, 16)
        }
    }

    private func enSala(_ s: SesionCliente) -> Bool { s.fase == .comunicando || s.fase == .hablando }

    // MARK: Encabezado

    private func cabecera(_ s: SesionCliente) -> some View {
        VStack(spacing: 6) {
            LlamadaEtiqueta(texto: s.reunion != nil ? "Videollamada" : LlamadaTextos.carril(s.llamada?.carril) ?? "NEXARA")
            Text(s.reunion ?? LlamadaClienteRules.nombre(s.llamada))
                .font(NxFont.fijo(size: 24, weight: .semibold))
                .tracking(-0.6)
                .foregroundStyle(LlamadaTono.texto)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .accessibilityAddTraits(.isHeader)
            if let texto = relojTexto(s) {
                Text(texto).font(.system(size: 13, design: .monospaced)).monospacedDigit().foregroundStyle(LlamadaTono.tenue)
            }
            if s.fase == .hablando, let error = s.error { textoDeError(error) }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 10)
        .padding(.bottom, 12)
    }

    private func relojTexto(_ s: SesionCliente) -> String? {
        if s.fase == .hablando {
            return s.sala.reconectando ? "Reconectando…" : s.desde.map { LlamadaTextos.cronometro(Int(ahora.timeIntervalSince($0))) }
        }
        return s.llamada?.estado == "SONANDO" ? "Llamando…" : nil
    }

    private func textoDeError(_ texto: String) -> some View {
        Text(texto).font(NxFont.fijo(size: 14)).foregroundStyle(LlamadaTono.coral).multilineTextAlignment(.center)
    }

    // MARK: En medio

    @ViewBuilder
    private func centroDe(_ s: SesionCliente, acostado: Bool) -> some View {
        switch s.fase {
        case .hablando:
            LlamadaMosaico(cuadros: s.sala.cuadros, acostado: acostado).frame(maxWidth: acostado ? .infinity : 720, maxHeight: .infinity)
        case .comunicando:
            orbe(.pensando, s.reunion != nil ? "Entrando a la videollamada…" : LlamadaClienteRules.comunicando(s.llamada?.area), error: s.error) { EmptyView() }
        default:
            let soloError = s.dice.isEmpty
            orbe(
                s.pensando ? .pensando : (s.hablando ? .hablando : (s.escuchando ? .atento : .reposo)),
                s.fin ?? LlamadaClienteRules.texto(s.llamada, dice: soloError ? s.error ?? "" : s.dice),
                error: soloError ? nil : s.error
            ) {
                if s.fase == .asistente, s.llamada?.estado == "RECEPCION" { opciones(s) }
            }
        }
    }

    /// Centrado si cabe; con letra grande o el teclado abierto se desplaza y nada queda fuera. En un teléfono chico el
    /// orbe se encoge para que las opciones y el campo se vean sin desplazar.
    private func orbe<C: View>(_ estado: ChatEstadoPresencia, _ texto: String, error: String?, @ViewBuilder debajo: @escaping () -> C) -> some View {
        GeometryReader { g in
            let talla = min(160, max(72, g.size.height * 0.265))
            ScrollView {
                VStack(spacing: 18) {
                    // El halo se dibuja fuera de la esfera, hasta un cuarto de su talla: este margen lo deja completo.
                    PresenciaAsistente(estado: estado, talla: talla).padding(talla * 0.26)
                    Text(texto)
                        .font(NxFont.fijo(size: talla < 100 ? 19 : 21, weight: .medium))
                        .foregroundStyle(LlamadaTono.texto)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 560)
                    if let error { textoDeError(error) }
                    debajo()
                }
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: g.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
        }
    }

    @ViewBuilder
    private func opciones(_ s: SesionCliente) -> some View {
        if s.botones {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { areas(s, LlamadaClienteRules.areas) }
                VStack(spacing: 10) {
                    HStack(spacing: 10) { areas(s, Array(LlamadaClienteRules.areas.prefix(2))) }
                    areas(s, Array(LlamadaClienteRules.areas.dropFirst(2)))
                }
                VStack(spacing: 10) { areas(s, LlamadaClienteRules.areas) }
            }
        }
        HStack(spacing: 8) {
            TextField("", text: $escrito, prompt: Text("O escríbalo aquí").foregroundColor(LlamadaTono.tenue2))
                .foregroundStyle(LlamadaTono.texto)
                .submitLabel(.send)
                .onSubmit(mandar)
                .onChange(of: escrito) { _, nuevo in
                    if nuevo.count > LlamadaClienteRules.textoMax { escrito = String(nuevo.prefix(LlamadaClienteRules.textoMax)) }
                }
                .padding(.horizontal, 14)
                .frame(minHeight: 48)
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(LlamadaTono.linea2))
                .accessibilityIdentifier("cliente-escribir")
            LlamadaPastilla(texto: "Enviar", clara: true, habilitada: escrito.nilSiVacio != nil && !s.pensando, accion: mandar)
        }
        .frame(maxWidth: 520)
    }

    private func areas(_ s: SesionCliente, _ lista: [(carril: String, texto: String)]) -> some View {
        ForEach(lista, id: \.carril) { a in
            LlamadaPastilla(texto: a.texto, habilitada: !s.pensando) { centro.elegir(a.carril) }.fixedSize()
        }
    }

    private func mandar() {
        guard escrito.nilSiVacio != nil, centro.sesion?.pensando == false else { return }
        centro.decir(escrito)
        escrito = ""
    }

    // MARK: Botones

    @ViewBuilder
    private func controles(_ s: SesionCliente, acostado: Bool) -> some View {
        if enSala(s) {
            let listo = s.sala.conectado, tam: CGFloat = acostado ? 46 : 54
            LlamadaBoton(icono: s.sala.microfono ? "mic.fill" : "mic.slash.fill", etiqueta: s.sala.microfono ? "Silenciar" : "Activar",
                         activo: !s.sala.microfono, tam: tam, habilitado: listo) { centro.alternarMicrofono() }
            LlamadaBoton(icono: s.sala.camara ? "video.fill" : "video.slash.fill", etiqueta: "Cámara",
                         activo: s.sala.camara, tam: tam, habilitado: listo) { centro.alternarCamara() }
            if s.sala.camara {
                LlamadaBoton(icono: "arrow.triangle.2.circlepath.camera.fill", etiqueta: "Voltear", tam: tam, habilitado: listo) { centro.voltearCamara() }
            }
            LlamadaBoton(icono: "phone.down.fill", etiqueta: "Colgar", tinte: LlamadaTono.coral, tam: tam) { centro.colgar() }
        } else {
            if s.llamada?.estado == "RECEPCION" {
                LlamadaBoton(icono: "mic.fill", etiqueta: s.escuchando ? "Toque al terminar" : "Toque para hablar",
                             tinte: s.escuchando ? LlamadaTono.accion : nil, tam: acostado ? 60 : 70, habilitado: !s.pensando) { centro.alternarHabla() }
                    .accessibilityIdentifier("cliente-hablar")
            }
            let seAcabo = s.fase == .fin || (s.llamada == nil && s.error != nil)
            LlamadaBoton(icono: "phone.down.fill", etiqueta: seAcabo ? "Cerrar" : "Colgar", tinte: LlamadaTono.coral, tam: acostado ? 60 : 70) { centro.colgar() }
        }
    }
}
