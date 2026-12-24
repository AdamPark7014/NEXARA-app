import SwiftUI

// La minuta para leerla: lo más importante, la completa y en voz alta. Gemela de `MinutaSeccion.kt`.

/// Renglones con viñeta.
struct PuntosDeReunion: View {
    let items: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(items.filter { $0.nilSiVacio != nil }.enumerated()), id: \.offset) { _, t in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("•").foregroundStyle(NxColors.muted).accessibilityHidden(true)
                    Text(t).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(NxV2Type.cuerpo)
            }
        }
    }
}

/// Lo más importante de la minuta: con varios asuntos, cada uno se ve por separado al tocarlo. Lo demás está a un toque, en la
/// minuta completa.
struct LoQueSeDijo: View {
    let m: MinutaIA
    @Binding var asunto: String?
    let bajando: Bool
    let onVerCompleta: () -> Void
    let onPdf: (String) -> Void

    @State private var todos = false

    var body: some View {
        let asuntos = MinutaReglas.asuntos(m)
        let elegido = asuntos.first { PanelReunionRules.mismoAsunto($0.nombre, asunto) }
        let puntos = PanelReunionRules.puntos(m, asunto: elegido?.nombre)
        let visibles = todos ? puntos : Array(puntos.prefix(PanelReunionRules.maxPuntos))
        VStack(alignment: .leading, spacing: 12) {
            if asuntos.count > 1 {
                NxFilterBar(horizontalPadding: NxSpacing.screenH) {
                    ForEach(asuntos, id: \.nombre) { a in
                        let activo = a == elegido
                        NxFilterPill(label: a.minutos.map { "\(a.nombre) · \($0) min" } ?? a.nombre, selected: activo) {
                            NxHaptics.tick()
                            asunto = activo ? nil : a.nombre
                            todos = false
                        }
                    }
                }
                .padding(.horizontal, -NxSpacing.screenH)
            }
            PuntosDeReunion(items: visibles)
            LineaFlexible {
                if puntos.count > visibles.count { enlace("Ver \(puntos.count - visibles.count) más") { todos = true } }
                enlace("Ver la minuta completa", onVerCompleta).accessibilityIdentifier("reunion-minuta-completa")
                if let elegido { enlace("PDF solo de \(elegido.nombre)") { onPdf(elegido.nombre) }.disabled(bajando) }
            }
        }
    }

    /// A plomo con el texto de arriba: sin el margen propio de los botones de texto.
    private func enlace(_ texto: String, _ accion: @escaping () -> Void) -> some View {
        Button(texto, action: accion).buttonStyle(NxTextButtonStyle()).padding(.horizontal, -12).padding(.trailing, 16)
    }
}

/// Todo lo que escribió la IA, para leerlo de corrido. Es lo que sale en el PDF.
struct HojaMinutaCompleta: View {
    let titulo: String
    let m: MinutaIA
    let bajando: Bool
    let onCerrar: () -> Void
    let onPdf: (String?) -> Void
    /// `nil`: a quien mira no le toca corregirla.
    let onEditar: (() -> Void)?

    var body: some View {
        NxSheet(title: titulo, cancelLabel: "Cerrar", actionLabel: "Descargar PDF", actionLoading: bajando, size: .completa, onCancel: onCerrar, onAction: { onPdf(nil) }) {
            VStack(alignment: .leading, spacing: 20) {
                let con = m.organizaciones.filter { $0.nilSiVacio != nil }.joined(separator: ", ")
                Text(con.isEmpty ? "La minuta completa" : "Con \(con)").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                if let onEditar { BotonCompactoDeReunion(titulo: "Editar", icono: "pencil", action: onEditar) }
                MinutaCompleta(m: m, bajando: bajando) { onPdf($0) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-minuta-completa")
    }
}

struct MinutaCompleta: View {
    let m: MinutaIA
    let bajando: Bool
    let onPdfDe: (String) -> Void

    private static let estadoDeTema: [String: ReunionesTablero.Insignia] = [
        "decidido": .init(texto: "Decidido", tono: .success),
        "en_seguimiento": .init(texto: "En seguimiento", tono: .info),
        "abierto": .init(texto: "Abierto", tono: .warning),
        "informativo": .init(texto: "Informativo", tono: .neutral),
    ]
    private static let estadoPrevio: [String: ReunionesTablero.Insignia] = [
        "cumplido": .init(texto: "Cumplido", tono: .success),
        "en_proceso": .init(texto: "En proceso", tono: .info),
        "sin_avance": .init(texto: "Sin avance", tono: .warning),
        "bloqueado": .init(texto: "Bloqueado", tono: .danger),
        "cancelado": .init(texto: "Cancelado", tono: .neutral),
        "sin_mencion": .init(texto: "No se mencionó", tono: .neutral),
    ]

    private var variosAsuntos: Bool { MinutaReglas.asuntos(m).count > 1 }

    var body: some View {
        seccion("Resumen") {
            if let d = m.descripcion?.nilSiVacio { apoyo(d) }
            Text(m.resumenEjecutivo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
        }
        let hablaron = m.participantes.map { p in
            [p.nombre, p.organizacion.flatMap { $0 == "NEXARA" ? nil : $0.nilSiVacio }].compactMap { $0 }.joined(separator: ", de ")
        }
        if !hablaron.isEmpty { seccion("Quiénes hablaron") { apoyo(hablaron.joined(separator: " · ")) } }
        lista("Lo más importante", m.loMasImportante)
        if variosAsuntos { asuntos }
        temas
        lista("Decisiones", m.decisiones)
        lista("Pendientes sin responsable", m.pendientes)
        lista("Preguntas abiertas", m.preguntasAbiertas)
        lista("Riesgos", m.riesgos.map { r in r.mitigacion?.nilSiVacio.map { "\(r.riesgo). Para evitarlo: \($0)" } ?? r.riesgo })
        lista("Lecciones", m.lecciones)
        lista("Cifras y datos", m.cifras.map { c in c.contexto.nilSiVacio.map { "\(c.dato): \($0)" } ?? c.dato })
        lista("Lo que sigue", m.proximosPasos)
        antes
    }

    private var asuntos: some View {
        seccion("Los asuntos, cada uno con su PDF") {
            ForEach(MinutaReglas.asuntos(m), id: \.nombre) { a in
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 8) {
                        nombre(a.nombre)
                        BotonDeTextoReunion(titulo: "PDF", icono: "doc.richtext") { onPdfDe(a.nombre) }
                            .disabled(bajando)
                            .accessibilityLabel("PDF de \(a.nombre)")
                    }
                    if !a.resumen.isEmpty { apoyo(a.resumen) }
                }
            }
        }
    }

    @ViewBuilder
    private var temas: some View {
        let lista = m.temas.filter { $0.titulo.nilSiVacio != nil }
        if !lista.isEmpty {
            seccion("Temas") {
                ForEach(Array(lista.enumerated()), id: \.offset) { _, t in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(alignment: .top, spacing: 8) {
                            nombre(t.titulo)
                            if let estado = t.estado.flatMap({ Self.estadoDeTema[$0] }) { ChipDeReunion(insignia: estado) }
                        }
                        if variosAsuntos, let asunto = t.asunto?.nilSiVacio {
                            Text(asunto).font(NxType.labelMedium).foregroundStyle(NxColors.muted)
                        }
                        if !t.resumen.isEmpty { apoyo(t.resumen) }
                        PuntosDeReunion(items: t.puntos)
                        if !t.conclusion.isEmpty { apoyo("Cómo quedó: \(t.conclusion)") }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var antes: some View {
        let lista = m.seguimiento.filter { $0.acuerdo.nilSiVacio != nil }
        if !lista.isEmpty {
            seccion("Lo que quedó de la reunión anterior") {
                ForEach(Array(lista.enumerated()), id: \.offset) { _, x in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .top, spacing: 8) {
                            nombre(x.acuerdo)
                            if let estado = Self.estadoPrevio[x.estado] { ChipDeReunion(insignia: estado) }
                        }
                        let detalle = [x.responsable, x.detalle].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
                        if !detalle.isEmpty { apoyo(detalle) }
                    }
                }
            }
        }
    }

    private func seccion<C: View>(_ titulo: String, @ViewBuilder _ contenido: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(titulo).font(NxType.titleMedium).foregroundStyle(NxColors.fg).accessibilityAddTraits(.isHeader)
            contenido()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func lista(_ titulo: String, _ items: [String]) -> some View {
        if items.contains(where: { $0.nilSiVacio != nil }) { seccion(titulo) { PuntosDeReunion(items: items) } }
    }

    private func nombre(_ texto: String) -> some View {
        Text(texto).font(NxType.titleSmall).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
    }

    private func apoyo(_ texto: String) -> some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
    }
}

/// Lee la minuta con la voz del teléfono. Se calla al salir. Si el teléfono no trae voz en español, lo dice en vez de quedarse
/// callado.
struct BotonEscuchar: View {
    let guion: () -> String
    let onSinVoz: () -> Void

    @State private var voz: VozAsistente?
    @State private var leyendo = false

    var body: some View {
        NxSecondaryButton(leyendo ? "Callar" : "Escuchar", systemImage: leyendo ? "stop.fill" : "speaker.wave.2.fill", fullWidth: true) {
            if leyendo {
                voz?.callar()
                return
            }
            let lector = voz ?? VozAsistente()
            voz = lector
            if lector.sinVoz { return onSinVoz() }
            leyendo = true
            lector.decir(guion()) { leyendo = false }
        }
        .onDisappear { voz?.callar() }
    }
}
