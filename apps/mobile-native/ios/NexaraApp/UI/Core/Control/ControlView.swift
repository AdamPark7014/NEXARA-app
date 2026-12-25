import SwiftUI

/// Estado del Centro de control (espejo de `ControlViewModel.kt`). `cargando`, `error` y `sinPermiso` son
/// estados de pantalla; `avisoRefresco` es un aviso SOBRE lo que ya se ve.
@MainActor
final class ControlModelo: ObservableObject {
    @Published private(set) var cargando = true
    @Published private(set) var resumen: ResumenControl?
    @Published private(set) var error: String?
    @Published private(set) var sinPermiso = false
    @Published var avisoRefresco: String?

    private let repo = ControlRepository.shared
    private var arrancado = false

    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await cargar()
    }

    func refrescar() async { await cargar() }

    func reintentar() { Task { await cargar() } }

    private func cargar() async {
        let habia = resumen != nil
        if !habia { cargando = true }
        error = nil
        do {
            let r = try await repo.resumen()
            resumen = r
            avisoRefresco = nil
            sinPermiso = false
        } catch {
            if let api = error as? ApiError, case .http(let codigo, _) = api, codigo == 403 || codigo == 404 {
                sinPermiso = true
            } else if habia {
                avisoRefresco = "No se pudo actualizar. Ves lo último que se leyó."
            } else {
                self.error = error.toUserMessage(fallback: "No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde.")
            }
        }
        cargando = false
    }
}

/// Centro de control en el teléfono: lo que Nexara encontró, lo que hizo sola y lo que espera decisión.
///
/// Solo LECTURA, a propósito (ver `ControlRepository.swift`): el servidor, las funciones y las reglas en prueba se ven y se
/// cambian en la web, y la última fila la abre. Mismas secciones y palabras que Android (`ControlScreen.kt`).
struct ControlView: View {
    @StateObject private var modelo = ControlModelo()
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                if modelo.sinPermiso {
                    NxEmptyState(
                        title: "Esta pantalla es de la plataforma",
                        subtitle: "Tu cuenta no la puede abrir. Si crees que deberías verla, pídelo a la plataforma.",
                        systemImage: CoreExtraModule.control.systemImage
                    )
                } else if let r = modelo.resumen {
                    contenido(r)
                } else if modelo.cargando {
                    NxSkeletonList(itemCount: 6)
                } else {
                    NxErrorState(message: modelo.error ?? "No pudimos leer el estado de Nexara.", retry: { modelo.reintentar() })
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await modelo.refrescar() }
        .nxScreenBackground()
        .navigationTitle("Centro de control")
        .task { await modelo.arrancar() }
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ r: ResumenControl) -> some View {
        // El reloj de la app (en el demo, la mañana fija de las 09:41), no `Date()`.
        let ahora = ControlRules.instante(r.generadoAt) ?? NxClock.now
        let tres = ControlRules.tres(r, ahora: ahora)

        Text("Actualizado \(ControlRules.diaCorto(ahora, ahora: NxClock.now)), \(ControlRules.horaCorta(ahora))")
            .font(.system(size: 13))
            .foregroundStyle(NxColors.muted)
        if let aviso = modelo.avisoRefresco {
            MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.avisoRefresco = nil })
        }
        if ControlRules.botonRojo(r) {
            NxAlertBanner(alert: NxAlert(
                id: "boton-rojo",
                title: "Nexara está en pausa",
                subtitle: "Las funciones automáticas nuevas están apagadas. Se reanudan desde la web.",
                tone: .warning
            ))
        }
        NxCifrasCompactas(cifras: [
            NxCifraCompacta(id: "espera", valor: tres.espera?.cifra ?? "—", etiqueta: "por aprobar", color: tres.espera?.alerta == true ? NxColors.warningText : nil),
            NxCifraCompacta(id: "encontro", valor: tres.encontro?.cifra ?? "—", etiqueta: "por corregir", color: tres.encontro?.alerta == true ? NxColors.warningText : nil),
            NxCifraCompacta(id: "hizo", valor: tres.hizo?.cifra ?? "—", etiqueta: "automáticas"),
        ])

        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        NxSeccionMaqueta("Esperan tu aprobación") {
            switch ControlRules.bloque(r.escalacion) {
            case .caido(let e): NxErrorBlock(message: e)
            case .listo(let datos): atoradas(ControlRules.atoradas(datos))
            }
        }
        NxSeccionMaqueta("Por corregir") {
            switch ControlRules.bloque(r.hallazgos) {
            case .caido(let e): NxErrorBlock(message: e)
            case .listo(let datos): hallazgos(ControlRules.hallazgos(datos, ahora: ahora), apagado: datos.modo == "apagado")
            }
        }
        NxAgrupada(
            pie: "Nexara nunca cambia sola pagos, nómina, horas trabajadas ni facturas, y nunca escribe a clientes. Borrar datos y publicar las apps siempre pide tu aprobación.",
            vidrio: true
        ) {
            Button(action: abrirWeb) {
                NxFilaMaqueta(.ninguna, titulo: "Abrir en la web", subtitulo: "Servidor y funciones automáticas") {
                    Image(systemName: "arrow.up.right")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .buttonStyle(NxPressableStyle())
        }
    }

    // MARK: Piezas

    private func abrirWeb() {
        if let url = URL(string: ChatLigas.webBase + CoreExtraModule.control.webPath) { openURL(url) }
    }

    private func atoradas(_ a: ControlRules.Atoradas) -> some View {
        NxAgrupada(pie: ControlRules.explicacionAvisos(a), vidrio: true) {
            if a.grupos.isEmpty { NxFilaMaqueta(.ninguna, titulo: "Nada está detenido") { EmptyView() } }
            ForEach(Array(a.grupos.enumerated()), id: \.element.id) { i, g in
                if i > 0 { NxAgrupadaDivisor() }
                let plazo = ControlRules.plazo(masVieja: g.masVieja, horasAviso: a.horasAviso, horasSuperior: a.horasSuperior)
                fila(
                    g.titulo,
                    estado: plazo.texto,
                    tinta: plazo.nivel == .vencido ? NxColors.dangerText : (plazo.nivel == .aviso ? NxColors.warningText : NxColors.muted),
                    detalle: g.soloSeCuenta ? "\(g.nota) · de pagos y nómina no se avisa a nadie" : g.nota
                )
            }
        }
    }

    private func hallazgos(_ h: ControlRules.Hallazgos, apagado: Bool) -> some View {
        let pie: String
        if !h.filas.isEmpty {
            pie = "Datos que Nexara encontró mal."
        } else if apagado {
            pie = "La revisión automática de datos está apagada: nadie los revisa."
        } else {
            pie = "Se revisaron \(h.reglas) puntos."
        }
        return NxAgrupada(pie: pie, vidrio: true) {
            if h.filas.isEmpty { NxFilaMaqueta(.ninguna, titulo: "Nada por corregir") { EmptyView() } }
            ForEach(Array(h.filas.enumerated()), id: \.element.id) { i, f in
                if i > 0 { NxAgrupadaDivisor() }
                fila(
                    f.titulo,
                    estado: f.importante ? "Importante" : "Por revisar",
                    tinta: f.importante ? NxColors.warningText : NxColors.muted,
                    detalle: [f.area, f.registros.isEmpty ? "" : "\(f.registros) \(f.registros == "1" ? "registro" : "registros")", f.hace].filter { !$0.isEmpty }.joined(separator: " · ")
                )
            }
        }
    }

    /// Una fila de este centro, igual que en Android: qué es (hasta tres líneas) y, abajo, su estado en color con el detalle.
    /// Tocarla abre la web, que es donde se corrige.
    private func fila(_ titulo: String, estado: String, tinta: Color, detalle: String) -> some View {
        Button(action: abrirWeb) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(3)
                    (Text(estado).foregroundColor(tinta).fontWeight(.medium) + Text(detalle.isEmpty ? "" : " · \(detalle)").foregroundColor(NxColors.muted))
                        .font(.system(size: 13))
                        .lineLimit(2)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                NxChevronMaqueta()
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .combine)
    }
}
