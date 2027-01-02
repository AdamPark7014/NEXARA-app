import SwiftUI

/// «Falta que te autoricen»: lo que la persona pidió y nadie ha decidido (vehículo, herramienta, material, viático), en un
/// renglón del Inicio. El Inicio decía qué actividad seguía y callaba que lo pedido para hacerla seguía sin autorizar.
/// Con una sola cosa lleva directo a su módulo, donde se ve a quién espera; con varias abre la lista y cada una lleva al suyo.
/// Los textos los arma la API (`me/en-espera.ts`). Espejo de `EnEsperaFila.kt`.
@MainActor
struct EnEsperaFila: View {
    let espera: EnEsperaQueSigue
    var modulos: [CoreExtraModule] = []
    var onAbrirModulo: (CoreExtraModule) -> Void = { _ in }

    @State private var abierta = false

    var body: some View {
        NxAgrupada(vidrio: true) {
            renglon
        }
        .sheet(isPresented: $abierta) {
            NxSheet(title: QueSigueRules.tituloEnEspera, cancelLabel: "Cerrar", size: .ajustada, onCancel: { abierta = false }) {
                NxAgrupada {
                    ForEach(Array(espera.filas.enumerated()), id: \.element.id) { indice, fila in
                        if indice > 0 { NxAgrupadaDivisor() }
                        filaDeLista(fila)
                    }
                }
            }
        }
    }

    /// Una sola cosa abre su módulo; varias, la lista. Sin el módulo en su menú el renglón se lee, pero no promete abrir nada.
    @ViewBuilder
    private var renglon: some View {
        let dibujo = QueSigueRules.dibujoDelRenglon(espera)
        if espera.filas.count != 1 {
            Button {
                abierta = true
            } label: {
                NxFilaMaqueta(.dibujo(dibujo), titulo: QueSigueRules.tituloEnEspera, subtitulo: espera.resumen)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("inicio-en-espera")
        } else if let unica = espera.filas.first, let modulo = QueSigueRules.moduloDeEspera(unica.href, modulos: modulos) {
            Button {
                abrir(modulo, href: unica.href)
            } label: {
                NxFilaMaqueta(.dibujo(dibujo), titulo: QueSigueRules.tituloEnEspera, subtitulo: espera.resumen)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("inicio-en-espera")
        } else {
            NxFilaMaqueta(.dibujo(dibujo), titulo: QueSigueRules.tituloEnEspera, subtitulo: espera.resumen) { EmptyView() }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("inicio-en-espera")
        }
    }

    @ViewBuilder
    private func filaDeLista(_ fila: FilaEnEspera) -> some View {
        let dibujo = QueSigueRules.dibujoDeEspera(fila.tipo)
        if let modulo = QueSigueRules.moduloDeEspera(fila.href, modulos: modulos) {
            Button {
                abierta = false
                // Deja bajar la hoja antes de entrar al módulo.
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 350_000_000)
                    abrir(modulo, href: fila.href)
                }
            } label: {
                NxFilaMaqueta(.dibujo(dibujo), titulo: fila.titulo, subtitulo: fila.detalle)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .combine)
        } else {
            NxFilaMaqueta(.dibujo(dibujo), titulo: fila.titulo, subtitulo: fila.detalle) { EmptyView() }
                .accessibilityElement(children: .combine)
        }
    }

    private func abrir(_ modulo: CoreExtraModule, href: String?) {
        // La herramienta y el material viven en el mismo módulo: abre en la pestaña que dice su liga.
        if modulo == .herramientas, let pestana = QueSigueRules.pestanaDeEspera(href) { PestanaDeHerramientas.shared.pedida = pestana }
        onAbrirModulo(modulo)
    }
}
