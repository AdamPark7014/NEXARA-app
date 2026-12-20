import SwiftUI

// MARK: - Lo que la ficha de actividad trae arriba de «Detalle» (Actividades «Obra», 21-12-2026)
//
// El mapa del lugar (solo si el detalle `GET activities/:id` trae `destino {lat, lng}`; sin coordenadas no se pone mapa ni
// se inventa nada), con qué tan lejos está quien mira y «Cómo llegar», y debajo los anillos de tiempo y evidencia con sus
// datos. Es solo presentación: los datos son los mismos que ya leía la ficha (`minutosPlan`/`minutosReales`, los pasos del
// flujo de evidencia) y ninguna acción cambia (el dock, el trayecto, los contactos y las pestañas siguen como estaban).

/// Los textos y cuentas de la ficha, sin vista (se prueban en `ActividadesPremiumTests`).
enum ActividadFichaReglas {
    /// La cifra del centro del anillo: el tiempo trabajado («36» «min», «1:05» «h»).
    static func tiempoCentro(_ medidor: ActividadTiempoRules.Medidor) -> (cifra: String, unidad: String) {
        NxAnilloMedidas.partirTiempo(ActividadTiempoRules.formatoMinutos(medidor.real) ?? "0 min")
    }

    /// Ya pasó el plan (cerca del tope o pasado): el anillo se pinta en ámbar y la unidad lleva una marca.
    static func pasadoDelPlan(_ medidor: ActividadTiempoRules.Medidor) -> Bool {
        medidor.estado == .cerca || medidor.estado == .excedida
    }

    /// «Plan 2 h»; sin plan, «Sin plan».
    static func tiempoValor(_ medidor: ActividadTiempoRules.Medidor) -> String {
        guard let plan = medidor.plan, let texto = ActividadTiempoRules.formatoMinutos(plan) else { return "Sin plan" }
        return "Plan \(texto)"
    }

    /// «Va en tiempo», «Le quedan 40 min para el tope», «Se pasó 25 min del tope».
    static func tiempoApoyo(_ medidor: ActividadTiempoRules.Medidor) -> String? {
        let texto = medidor.texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty else { return nil }
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    /// Pasos de evidencia hechos contra los que lleva la actividad (0 a 1); nil si no lleva pasos.
    static func evidenciaAvance(_ pasos: [ActivityDockRules.Paso]) -> Double? {
        guard !pasos.isEmpty else { return nil }
        return min(1, max(0, Double(ActivityDockRules.hechos(pasos)) / Double(pasos.count)))
    }

    /// «2 de 5 pasos»; nil si no lleva pasos.
    static func evidenciaValor(_ pasos: [ActivityDockRules.Paso]) -> String? {
        guard !pasos.isEmpty else { return nil }
        return "\(ActivityDockRules.hechos(pasos)) de \(pasos.count) pasos"
    }

    /// «Sigue: Fotos en sitio»; nil si ya no queda ningún paso por hacer.
    static func evidenciaApoyo(_ pasos: [ActivityDockRules.Paso]) -> String? {
        pasos.first(where: { $0.estado == .actual }).map { "Sigue: \($0.label)" }
    }

    /// Lo que lee VoiceOver de los anillos, de una vez: «Tiempo 36 min, Plan 2 h, Va en tiempo. Evidencia 2 de 5 pasos, Sigue: …».
    static func voz(medidor: ActividadTiempoRules.Medidor, pasos: [ActivityDockRules.Paso]) -> String {
        var partes: [String] = []
        let trabajado = ActividadTiempoRules.formatoMinutos(medidor.real) ?? "0 min"
        partes.append(["Tiempo \(trabajado)", tiempoValor(medidor), tiempoApoyo(medidor)].compactMap { $0 }.joined(separator: ", "))
        if let valor = evidenciaValor(pasos) {
            partes.append(["Evidencia \(valor)", evidenciaApoyo(pasos)].compactMap { $0 }.joined(separator: ", "))
        }
        return partes.joined(separator: ". ")
    }
}

/// La tarjeta de vidrio de arriba de «Detalle»: el mapa (si hay destino) y los anillos con sus datos.
struct ActividadFichaHero: View {
    let destino: InicioMapaReglas.Destino?
    /// El cliente (o la sucursal) de la actividad; sin él, la franja usa la dirección del destino.
    let lugar: String?
    let estadoTexto: String
    let estadoTono: NxTone
    var semaforoTexto: String? = nil
    var semaforoColor: Color? = nil
    let medidor: ActividadTiempoRules.Medidor
    /// Los pasos de evidencia de quien la ejecuta; vacío (quien solo consulta) = sin anillo interior ni datos de evidencia.
    let pasos: [ActivityDockRules.Paso]

    @Environment(\.dynamicTypeSize) private var tamanoLetra

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let destino {
                ActividadesMapaFranja(
                    destino: destino,
                    lugar: lugar,
                    estadoTexto: estadoTexto,
                    estadoTono: estadoTono,
                    semaforoTexto: semaforoTexto,
                    semaforoColor: semaforoColor,
                    alto: 160,
                    conCercania: true
                )
            }
            anillosYDatos
                .padding(.horizontal, 16)
                .padding(.top, destino == nil ? 16 : 12)
                .padding(.bottom, 16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("actividad-ficha-hero")
    }

    private var anillosYDatos: some View {
        let centro = ActividadFichaReglas.tiempoCentro(medidor)
        let apilar = tamanoLetra.isAccessibilitySize
        let lado = destino == nil ? InicioMapaReglas.Medidas.anilloSinMapa : InicioMapaReglas.Medidas.anilloConMapa
        return Group {
            if apilar {
                VStack(alignment: .center, spacing: 12) {
                    anillo(cifra: centro.cifra, unidad: centro.unidad, tamano: 156)
                    datos
                }
            } else {
                HStack(alignment: .center, spacing: 12) {
                    anillo(cifra: centro.cifra, unidad: centro.unidad, tamano: lado)
                    datos
                }
            }
        }
        // Los anillos son dibujo: VoiceOver lee una sola frase con lo que dicen.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ActividadFichaReglas.voz(medidor: medidor, pasos: pasos))
    }

    private func anillo(cifra: String, unidad: String, tamano: CGFloat) -> some View {
        let pasado = ActividadFichaReglas.pasadoDelPlan(medidor)
        return NxAnilloBrillo(
            avanceTiempo: medidor.avance,
            avanceEvidencia: ActividadFichaReglas.evidenciaAvance(pasos),
            excedida: pasado,
            tamano: tamano
        ) {
            VStack(spacing: 0) {
                Text(cifra)
                    .font(NxV2Type.cifraGrande)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                if !unidad.isEmpty {
                    HStack(spacing: 4) {
                        Text(unidad)
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.fg2)
                            .lineLimit(1)
                        // Pasado del plan: una marca ámbar (no solo el color).
                        if pasado {
                            Image(systemName: "exclamationmark")
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(NxColors.warningText)
                        }
                    }
                }
            }
            .frame(maxWidth: tamano * 0.62)
        }
    }

    private var datos: some View {
        VStack(alignment: .leading, spacing: 14) {
            ActividadesDatoDelAnillo(
                etiqueta: "TIEMPO",
                valor: ActividadFichaReglas.tiempoValor(medidor),
                color: NxSpectrum.teal,
                apoyo: ActividadFichaReglas.tiempoApoyo(medidor)
            )
            if let evidencia = ActividadFichaReglas.evidenciaValor(pasos) {
                ActividadesDatoDelAnillo(
                    etiqueta: "EVIDENCIA",
                    valor: evidencia,
                    color: NxColors.rgb(NxAnilloMedidas.cielo),
                    apoyo: ActividadFichaReglas.evidenciaApoyo(pasos)
                )
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
