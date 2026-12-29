import SwiftUI

/// Las reglas que se prenden, aprenden o se apagan. Tocar una abre su hoja: qué hace, cómo va y a dónde se mueve
/// (espejo de `ReglasPestana.kt`).
struct ReglasPestana: View {
    @ObservedObject var modelo: ControlModelo
    let r: ResumenControl

    private enum Hoja: Identifiable {
        case regla(ReglasControlRules.Regla)
        case pausa(Bool)

        var id: String {
            switch self {
            case .regla(let f): return f.clave
            case .pausa: return ReglasControlRules.botonRojo
            }
        }
    }

    @State private var hoja: Hoja?

    var body: some View {
        let ahora = ControlRules.instante(r.generadoAt) ?? NxClock.now
        let pausa = ControlRules.botonRojo(r)
        VStack(alignment: .leading, spacing: 16) {
            if let aviso = modelo.avisoRefresco { MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.avisoRefresco = nil }) }
            if pausa {
                NxAlertBanner(alert: NxAlert(id: "pausa", title: "Las reglas nuevas están en pausa", subtitle: "Ninguna actúa ni cuenta.", tone: .warning))
            }
            if ReglasControlRules.faltan(r) {
                NxAlertBanner(alert: NxAlert(
                    id: "faltan", title: "No se pudieron leer todas las reglas", subtitle: "Jala hacia abajo para volver a intentar.", tone: .warning
                ))
            }
            ForEach(ReglasControlRules.grupos(ReglasControlRules.filas(r, ahora: ahora))) { g in
                NxSeccionMaqueta(g.titulo) {
                    NxAgrupada(vidrio: true) {
                        ForEach(Array(g.filas.enumerated()), id: \.element.id) { i, f in
                            if i > 0 { NxAgrupadaDivisor() }
                            FilaQueAbre(titulo: f.titulo, detalle: ReglasControlRules.detalle(f)) { abrir(.regla(f)) }
                        }
                    }
                }
            }
            if r.reglas?.ok == true {
                NxAgrupada(vidrio: true) {
                    FilaQueAbre(
                        titulo: pausa ? "Reanudar las reglas nuevas" : "Pausar las reglas nuevas",
                        detalle: pausa ? "Cada una vuelve a la posición que tenía" : "Para detener de una vez todo lo que se está probando"
                    ) { abrir(.pausa(pausa)) }
                }
            }
        }
        .sheet(item: $hoja) { h in
            switch h {
            case .regla(let f): HojaRegla(modelo: modelo, f: f, pausa: pausa)
            case .pausa(let enPausa): HojaPausa(modelo: modelo, pausa: enPausa)
            }
        }
    }

    private func abrir(_ h: Hoja) {
        modelo.errorAlGuardar = nil
        hoja = h
    }
}

private struct HojaRegla: View {
    @ObservedObject var modelo: ControlModelo
    let f: ReglasControlRules.Regla
    let pausa: Bool

    @Environment(\.dismiss) private var cerrar
    @State private var elegida: ReglasControlRules.Posicion

    init(modelo: ControlModelo, f: ReglasControlRules.Regla, pausa: Bool) {
        self.modelo = modelo
        self.f = f
        self.pausa = pausa
        _elegida = State(initialValue: f.posicion)
    }

    var body: some View {
        let fija = ReglasControlRules.porQueFija(f, pausa: pausa)
        let cambia = elegida != f.posicion
        NxSheet(
            title: f.titulo,
            cancelLabel: fija == nil ? "Cancelar" : "Cerrar",
            actionLabel: fija == nil ? (cambia ? elegida.verbo : "Guardar") : nil,
            actionEnabled: cambia && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: cambia ? nil : "Elige otra posición para cambiarla",
            onCancel: { cerrar() },
            onAction: fija == nil ? { mover() } : nil
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorEnHoja(texto: modelo.errorAlGuardar)
                TextoDeHoja(f.descripcion)
                if let va = f.comoVa {
                    BloqueDeHoja(rotulo: "Cómo va", texto: [va, f.cuando].filter { !$0.isEmpty }.joined(separator: " "))
                }
                if f.ilegible {
                    MoreNotaDeAlcance(texto: "Lo que está guardado no se entiende, así que corre apagada. Elige una posición para arreglarlo.")
                }
                if let fija {
                    MoreNotaDeAlcance(texto: fija)
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        RotuloDeHoja("Posición")
                        CoreFlowLayout(spacing: 8) {
                            ForEach(f.posiciones, id: \.self) { p in
                                NxFilterPill(label: p.palabra, selected: p == elegida) { elegida = p }
                            }
                        }
                        .disabled(modelo.guardando)
                    }
                    if cambia { BloqueDeHoja(rotulo: "Qué cambia", texto: ReglasControlRules.queCambia(f, a: elegida)) }
                }
            }
        }
    }

    private func mover() {
        Task { if await modelo.mover(f, a: elegida) { cerrar() } }
    }
}

private struct HojaPausa: View {
    @ObservedObject var modelo: ControlModelo
    let pausa: Bool

    @Environment(\.dismiss) private var cerrar

    var body: some View {
        NxSheet(
            title: pausa ? "Reanudar las reglas nuevas" : "Pausar las reglas nuevas",
            actionLabel: pausa ? "Reanudar" : "Pausar",
            actionEnabled: !modelo.guardando,
            actionLoading: modelo.guardando,
            onCancel: { cerrar() },
            onAction: { Task { if await modelo.pausar(!pausa) { cerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorEnHoja(texto: modelo.errorAlGuardar)
                TextoDeHoja(pausa
                    ? "Cada regla nueva vuelve a la posición que tenía: las activas actúan y las otras siguen aprendiendo."
                    : "Ninguna regla nueva actúa ni cuenta hasta que las reanudes. Lo demás sigue igual.")
            }
        }
    }
}

// MARK: - Piezas que comparten Reglas y Empresa

/// Una fila que abre su hoja: nombre, una línea de apoyo y, si trae `valor`, a la derecha en vez de la flecha.
struct FilaQueAbre: View {
    let titulo: String
    let detalle: String
    var valor: String?
    let onAbrir: () -> Void

    var body: some View {
        Button(action: onAbrir) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxFont.fijo(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    if !detalle.isEmpty {
                        Text(detalle)
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                if let valor {
                    Text(valor)
                        .font(NxFont.fijo(size: 15, weight: .medium))
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(1)
                        .layoutPriority(1)
                } else {
                    NxChevronMaqueta()
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .combine)
    }
}

struct TextoDeHoja: View {
    let texto: String
    init(_ texto: String) { self.texto = texto }

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct RotuloDeHoja: View {
    let texto: String
    init(_ texto: String) { self.texto = texto }

    var body: some View {
        Text(texto).font(NxFont.fijo(size: 15, weight: .semibold)).foregroundStyle(NxColors.fg)
    }
}

private struct BloqueDeHoja: View {
    let rotulo: String
    let texto: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            RotuloDeHoja(rotulo)
            TextoDeHoja(texto)
        }
    }
}
