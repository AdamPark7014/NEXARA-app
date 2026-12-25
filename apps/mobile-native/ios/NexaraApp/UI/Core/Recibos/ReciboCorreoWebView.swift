import SwiftUI
import WebKit

/// El correo del recibo tal como salió, embebido y **sin JavaScript**: es HTML nuestro (el API lo sirve con su propia
/// política de contenido), pero igual no se ejecuta nada ni se sigue ningún enlace desde aquí.
struct ReciboCorreoWebView: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let configuracion = WKWebViewConfiguration()
        configuracion.defaultWebpagePreferences.allowsContentJavaScript = false
        let web = WKWebView(frame: .zero, configuration: configuracion)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.loadHTMLString(html, baseURL: nil)
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        if context.coordinator.ultimoHtml != html {
            context.coordinator.ultimoHtml = html
            web.loadHTMLString(html, baseURL: nil)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var ultimoHtml: String?

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            // Solo el contenido que se cargó; un enlace del correo no saca de la app.
            if navigationAction.navigationType == .linkActivated {
                decisionHandler(.cancel)
            } else {
                decisionHandler(.allow)
            }
        }
    }
}

/// La hoja que enseña un correo del recibo: su asunto, a quién se mandó, cómo va y el cuerpo.
struct ReciboCorreoHoja: View {
    let reciboId: Int
    let correo: ReciboCorreo
    let onCerrar: () -> Void

    @State private var html: String?
    @State private var falla: String?

    var body: some View {
        NxSheet(
            title: RecibosNominaRules.tipoCorreo(correo.tipo),
            cancelLabel: "Cerrar",
            size: .completa,
            scrolls: false,
            onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 4) {
                    if let asunto = correo.asunto, !asunto.isEmpty {
                        Text(asunto)
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let para = correo.para, !para.isEmpty {
                        Text("Para \(para)")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                    }
                    NxStatusChip(
                        text: RecibosNominaRules.etiquetaCorreo(correo),
                        tone: RecibosNominaRules.estadoCorreo(correo.estado).tono
                    )
                    .padding(.top, 2)
                    if let error = correo.error, !error.isEmpty {
                        Text(error).nxSeVe(error)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.s)
                Group {
                    if let html {
                        ReciboCorreoWebView(html: html)
                            .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                            .padding(.horizontal, NxSpacing.screenH)
                            .padding(.bottom, NxSpacing.s)
                            .accessibilityLabel("Contenido del correo")
                    } else if let falla {
                        NxErrorState(
                            title: NxEstadoDeRed.esSinConexion(falla) ? "Sin conexión" : "No se pudo abrir el correo",
                            message: falla,
                            systemImage: NxEstadoDeRed.esSinConexion(falla) ? "wifi.slash" : "envelope.badge",
                            retry: { Task { await cargar() } }
                        )
                    } else {
                        ProgressView("Cargando correo…")
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .task { await cargar() }
    }

    private func cargar() async {
        falla = nil
        do {
            html = try await RecibosNominaRepository.shared.correoHtml(reciboId: reciboId, correoId: correo.id)
        } catch is CancellationError {
            return
        } catch {
            falla = error.toUserMessage(fallback: "No se pudo abrir el correo")
        }
    }
}
