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
/// Solo LECTURA, a propósito (ver `ControlRepository.swift`): mover una función, activar una regla o el botón
/// rojo se hace en la web, y el botón del pie la abre. Las frases son las mismas que en la web (`ControlRules`).
struct ControlView: View {
    @StateObject private var modelo = ControlModelo()
    @Environment(\.openURL) private var openURL

    private static let rojo = NxColors.dangerText
    private static let naranja = NxColors.warningText
    private static let escalaReloj = 40.0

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
        .refreshable { await modelo.refrescar() }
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

        VStack(alignment: .leading, spacing: 4) {
            Text("Lo que Nexara encontró, lo que hizo sola y lo que espera tu decisión.")
                .font(.system(size: 15))
                .foregroundStyle(NxColors.muted)
            Text("Actualizado \(ControlRules.diaCorto(ahora, ahora: NxClock.now)), \(ControlRules.horaCorta(ahora))")
                .font(.system(size: 12))
                .foregroundStyle(NxColors.muted)
        }
        if let aviso = modelo.avisoRefresco {
            MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.avisoRefresco = nil })
        }
        if ControlRules.botonRojo(r) {
            NxAlertBanner(alert: NxAlert(
                id: "boton-rojo",
                title: "Las reglas nuevas están apagadas",
                subtitle: "El botón rojo está oprimido. Se suelta en la web.",
                tone: .warning
            ))
        }
        NxMetricStrip(items: [
            metrica("encontro", "¿Qué encontró?", tres.encontro, colorAlerta: Self.rojo),
            metrica("hizo", "¿Qué hizo sola?", tres.hizo, colorAlerta: nil),
            metrica("espera", "¿Qué espera tu aprobación?", tres.espera, colorAlerta: Self.naranja),
        ])

        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        NxDenseSectionHeader(title: "Espera tu aprobación") { EmptyView() }
        switch ControlRules.bloque(r.escalacion) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let datos):
            atoradas(ControlRules.atoradas(datos))
        }
        switch ControlRules.bloque(r.pendientes) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let lista):
            // Sin contador suelto: la cuenta va dentro del título.
            NxDenseSectionHeader(title: "Esperan tu aprobación · \(lista.count)") { EmptyView() }
            if lista.isEmpty { linea("Nada espera tu aprobación.") }
            ForEach(Array(lista.enumerated()), id: \.offset) { _, p in
                NxPanelShell(spacing: 4) {
                    Text(p.titulo ?? "").font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.fg)
                    Text(p.detalle ?? "").font(.system(size: 13)).foregroundStyle(NxColors.muted)
                    Text([p.nota ?? "", ControlRules.desdeDia(p.desde)].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.system(size: 12)).foregroundStyle(NxColors.muted)
                }
            }
        }

        NxDenseSectionHeader(title: "Salud") { EmptyView() }
        switch ControlRules.bloque(r.salud) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let datos):
            NxPanelShell(padding: 0) {
                ForEach(Array(ControlRules.salud(datos).enumerated()), id: \.element.id) { i, s in
                    if i > 0 { NxRowDivider() }
                    HStack(alignment: .center, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.titulo).font(.system(size: 15, weight: .medium)).foregroundStyle(NxColors.fg)
                            if !s.detalle.isEmpty {
                                Text(s.detalle).font(.system(size: 12)).foregroundStyle(NxColors.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        NxStatusChip(text: s.palabra, tone: s.estado == "rojo" ? .danger : (s.estado == "aviso" ? .warning : .success))
                    }
                    .frame(minHeight: 44)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                }
            }
        }

        NxDenseSectionHeader(title: "Lo que está mal en los datos") { EmptyView() }
        switch ControlRules.bloque(r.hallazgos) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let datos):
            let h = ControlRules.hallazgos(datos, ahora: ahora)
            if h.filas.isEmpty {
                linea(datos.modo == "apagado"
                      ? "El vigilante de datos está apagado: nadie revisa los datos."
                      : "El vigilante revisó \(h.reglas) reglas y no encontró nada roto.")
            }
            ForEach(h.filas) { f in
                NxPanelShell(spacing: 4) {
                    HStack(spacing: 8) {
                        NxStatusChip(text: f.importante ? "Importante" : "Por revisar", tone: f.importante ? .danger : .neutral)
                        Text("\(f.area) · \(f.regla)").font(.system(size: 12)).foregroundStyle(NxColors.muted)
                    }
                    Text(f.titulo).font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.fg)
                    Text("\(f.registros) \(f.registros == "1" ? "registro" : "registros") · \(f.desde) · \(f.hace)")
                        .font(.system(size: 12)).foregroundStyle(NxColors.muted)
                }
                .accessibilityElement(children: .combine)
            }
        }

        NxDenseSectionHeader(title: "Reglas aprendiendo") { EmptyView() }
        switch ControlRules.bloque(r.reglas) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let datos):
            ForEach(ControlRules.reglas(datos, ahora: ahora).filas) { f in
                NxPanelShell(spacing: 4) {
                    Text(f.titulo).font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.fg)
                    HStack(spacing: 8) {
                        NxStatusChip(text: palabraRegla(f), tone: tonoRegla(f))
                        if f.modo == "aprendizaje" {
                            Text(f.avance).font(.system(size: 12)).foregroundStyle(NxColors.muted)
                        }
                    }
                    Text(f.cuenta).font(.system(size: 13)).foregroundStyle(NxColors.muted)
                }
            }
        }

        NxDenseSectionHeader(title: "Cuánto hace Nexara sola") { EmptyView() }
        switch ControlRules.bloque(r.funciones) {
        case .caido(let e):
            NxErrorBlock(message: e)
        case .listo(let datos):
            NxPanelShell(padding: 0) {
                ForEach(Array((datos.funciones ?? []).enumerated()), id: \.offset) { i, f in
                    if i > 0 { NxRowDivider() }
                    HStack(alignment: .center, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(f.titulo ?? "").font(.system(size: 15, weight: .medium)).foregroundStyle(NxColors.fg)
                            Text(f.descripcion ?? "").font(.system(size: 12)).foregroundStyle(NxColors.muted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        NxStatusChip(text: ControlRules.palabraPosicion(f.posicion), tone: f.posicion == "activo" ? .success : .neutral)
                    }
                    .frame(minHeight: 44)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                }
            }
        }

        VStack(alignment: .leading, spacing: 8) {
            Button("Cambiar funciones y reglas en la web") {
                if let url = URL(string: ChatLigas.webBase + CoreExtraModule.control.webPath) { openURL(url) }
            }
            .buttonStyle(NxSecondaryButtonStyle())
            Text("Nexara nunca cambia sola pagos, nómina, minutos trabajados ni facturas, y nunca manda mensajes a clientes. "
                 + "Crear tablas, borrar datos y publicar las apps siempre pide tu sí.")
                .font(.system(size: 12))
                .foregroundStyle(NxColors.muted)
        }
    }

    // MARK: Piezas

    private func metrica(_ clave: String, _ etiqueta: String, _ r: ControlRules.Respuesta?, colorAlerta: Color?) -> NxMetric {
        guard let r else {
            return NxMetric(clave: clave, etiqueta: etiqueta, valor: "—", pista: "Este bloque no se pudo leer")
        }
        return NxMetric(clave: clave, etiqueta: etiqueta, valor: r.cifra, pista: "\(r.unidad) · \(r.detalle)",
                        color: r.alerta ? colorAlerta : nil, pistaLineas: 3)
    }

    private func linea(_ texto: String) -> some View {
        NxPanelShell {
            Text(texto).font(.system(size: 15)).foregroundStyle(NxColors.muted)
        }
    }

    private func palabraRegla(_ f: ControlRules.Regla) -> String {
        if f.modo == "activa" { return "Activa" }
        if f.modo == "apagada" { return "Apagada" }
        return f.lista ? "Lista para decidir" : "Aprendiendo"
    }

    private func tonoRegla(_ f: ControlRules.Regla) -> NxTone {
        if f.modo == "activa" { return .success }
        return f.lista ? .warning : .neutral
    }

    @ViewBuilder
    private func atoradas(_ a: ControlRules.Atoradas) -> some View {
        Text(a.avisa
             ? "Atoradas en aprobaciones. A las \(Int(a.horasAviso)) h se avisa a quien decide y a las \(Int(a.horasSuperior)) h a su superior."
             : "Atoradas en aprobaciones. Con la escalación activa, a las \(Int(a.horasAviso)) h avisaría a quien decide y a las \(Int(a.horasSuperior)) h a su superior. Hoy no avisa a nadie.")
            .font(.system(size: 12))
            .foregroundStyle(NxColors.muted)
        if a.grupos.isEmpty { linea("Nada espera el sí de nadie.") }
        ForEach(a.grupos) { g in
            NxPanelShell(spacing: 6) {
                Text(g.titulo).font(.system(size: 15, weight: .semibold)).foregroundStyle(NxColors.fg)
                if g.soloSeCuenta {
                    Text("Solo se cuenta: de pagos y nómina no se avisa a nadie.").font(.system(size: 13)).foregroundStyle(NxColors.muted)
                }
                reloj(g, aviso: a.horasAviso, superior: a.horasSuperior)
                Text(g.nota).font(.system(size: 12)).foregroundStyle(NxColors.muted)
            }
        }
    }

    /// El reloj de jornada: cada punto es una cosa esperando, contra los plazos de aviso.
    private func reloj(_ g: ControlRules.Grupo, aviso: Double, superior: Double) -> some View {
        let a = min(max(aviso / Self.escalaReloj, 0), 1)
        let b = min(max(superior / Self.escalaReloj, 0), 1)
        return VStack(alignment: .leading, spacing: 4) {
            GeometryReader { geo in
                let w = geo.size.width
                ZStack(alignment: .leading) {
                    HStack(spacing: 0) {
                        Rectangle().fill(NxColors.border).frame(width: w * a)
                        Rectangle().fill(NxColors.warningSoft).frame(width: w * max(b - a, 0))
                        Rectangle().fill(NxColors.dangerSoft)
                    }
                    .frame(height: 8)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.s))
                    ForEach(Array(g.horas.enumerated()), id: \.offset) { _, h in
                        Circle().fill(NxColors.fg)
                            .frame(width: 12, height: 12)
                            .offset(x: w * min(max(h / Self.escalaReloj, 0), 1) - 6)
                    }
                }
            }
            .frame(height: 12)
            HStack {
                Text("0")
                Spacer()
                Text("\(Int(aviso)) h · \(Int(superior)) h · \(Int(Self.escalaReloj)) h")
            }
            .font(.system(size: 12))
            .foregroundStyle(NxColors.muted)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(g.titulo): \(g.horas.map { ControlRules.horasTexto($0) }.joined(separator: ", ")) esperando.")
    }
}
