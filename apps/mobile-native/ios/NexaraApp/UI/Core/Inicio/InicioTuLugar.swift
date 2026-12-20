import SwiftUI

// MARK: - «Tu lugar» (Adam, 20-12-2026)
//
// Una tarjeta compacta de vidrio debajo de los accesos rápidos: en qué posición vas entre los de tu rango («3.º de 8»),
// cómo vas frente al promedio y contra la semana o el mes pasado. Competencia sana: solo posición, total, promedio y el
// mejor índice; nunca el nombre ni el dato de otra persona. La regla vive en la API (`GET desempeno/mi-lugar`); la app
// la lee y la presenta (`MiLugarReglas`, espejo de `inicio-lugar.ts` de la web). Si la persona no compite, el servidor
// la deja sin rango o falla, la tarjeta simplemente no sale.

/// Lo que sabe la tarjeta: la respuesta de cada periodo (para que cambiar de Semana a Mes no parpadee) y si hay permiso.
@MainActor
final class MiLugarModelo: ObservableObject {
    @Published var periodo: DesempenoRules.Periodo = .semana
    @Published private(set) var datos: [String: MiLugar] = [:]
    @Published private(set) var cargando = false

    /// El API contestó 403: este rol no tiene lugar. No se vuelve a pedir en esta vida de la pantalla.
    private var sinPermiso = false

    /// Lo que se pinta: el periodo elegido o, mientras llega, lo último que hubo.
    var actual: MiLugar? {
        if sinPermiso { return nil }
        return datos[periodo.rawValue] ?? datos.values.first
    }

    /// ¿Lo que se ve es de otro periodo (llegando el elegido)?
    var enTransicion: Bool {
        guard let actual else { return false }
        return actual.periodo != periodo.rawValue
    }

    func cargar() async {
        guard !sinPermiso else { return }
        let pedido = periodo
        cargando = true
        defer { cargando = false }
        do {
            let lugar = try await MiLugarRepository.cargar(periodo: pedido)
            datos[pedido.rawValue] = lugar
        } catch {
            if let api = error as? ApiError, case .http(403, _) = api {
                sinPermiso = true
                datos = [:]
            }
            // Cualquier otro fallo (sin señal, 5xx, cancelada): se queda lo último que hubo y, sin nada, no sale. Si falló el
            // periodo pedido y solo hay datos del otro, el selector vuelve a ese: no se queda «Mes» marcado con datos de la semana
            // a media opacidad para siempre.
            if !(error is CancellationError), datos[pedido.rawValue] == nil,
               let otro = datos.keys.compactMap({ DesempenoRules.Periodo(rawValue: $0) }).first {
                periodo = otro
            }
        }
    }
}

struct InicioTuLugar: View {
    /// Sube con cada recarga de Inicio (jalar para refrescar, regresar a la app).
    let refreshToken: Int
    /// Abre Desempeño. nil si el rol no lo tiene: la tarjeta se lee pero no se toca.
    let onAbrir: (() -> Void)?

    @StateObject private var modelo = MiLugarModelo()

    private struct Clave: Equatable {
        let periodo: DesempenoRules.Periodo
        let token: Int
    }

    var body: some View {
        // La tarea cuelga de un ancla que SIEMPRE existe (de alto 0): en un `Group` sin hijos —la tarjeta aún sin datos— SwiftUI
        // no la correría nunca y no habría quien cargara el primer dato.
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .task(id: Clave(periodo: modelo.periodo, token: refreshToken)) {
                    await modelo.cargar()
                }
            if let actual = modelo.actual, let lectura = MiLugarReglas.lectura(actual) {
                tarjeta(actual, lectura)
            }
        }
    }

    // MARK: Tarjeta

    private func tarjeta(_ actual: MiLugar, _ lectura: MiLugarReglas.Lectura) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            encabezado(titulo: actual.tituloGrupo)
            cuerpo(actual, lectura)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .opacity(modelo.enTransicion ? 0.6 : 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-tu-lugar")
    }

    /// «Tu lugar» + el rango («Campo y soporte») y el selector Semana | Mes.
    private func encabezado(titulo: String?) -> some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Tu lugar")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                if let titulo, !titulo.isEmpty {
                    Text(titulo)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            NxSegmented(
                options: DesempenoRules.Periodo.allCases.map { $0.etiqueta },
                selectedIndex: DesempenoRules.Periodo.allCases.firstIndex(of: modelo.periodo) ?? 0,
                fullWidth: false
            ) { indice in
                let todos = DesempenoRules.Periodo.allCases
                guard todos.indices.contains(indice), todos[indice] != modelo.periodo else { return }
                NxHaptics.tick()
                modelo.periodo = todos[indice]
            }
            .accessibilityIdentifier("inicio-tu-lugar-periodo")
        }
    }

    /// Lo que se lee (y, si el rol tiene Desempeño, se toca): la posición, la tendencia, la frase, la barra y las cifras.
    @ViewBuilder
    private func cuerpo(_ actual: MiLugar, _ lectura: MiLugarReglas.Lectura) -> some View {
        let periodo = DesempenoRules.Periodo(rawValue: actual.periodo) ?? .semana
        let voz = MiLugarReglas.etiquetaVoz(lectura, titulo: actual.tituloGrupo, periodo: periodo)
        if let onAbrir {
            Button {
                NxHaptics.tick()
                onAbrir()
            } label: {
                contenido(lectura, conFlecha: true)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(voz)
            .accessibilityHint("Abre Desempeño")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("inicio-tu-lugar-abrir")
        } else {
            contenido(lectura, conFlecha: false)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(voz)
        }
    }

    private func contenido(_ lectura: MiLugarReglas.Lectura, conFlecha: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(lectura.principal)
                    .font(NxV2Type.cifra)
                    .monospacedDigit()
                    .foregroundStyle(lectura.conLugar ? NxColors.fg : NxColors.fg2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                if let tendencia = lectura.tendencia {
                    Text(tendencia.texto)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(color(tendencia.sentido))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
                if conFlecha {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                }
            }
            if let mensaje = lectura.mensaje {
                Text(mensaje)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
            }
            if let motivo = lectura.motivo, !motivo.isEmpty {
                Text(motivo)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
            }
            if let barra = lectura.barra {
                barraDeLugar(barra)
            }
            if !lectura.cifras.isEmpty {
                HStack(alignment: .top, spacing: 16) {
                    ForEach(lectura.cifras, id: \.etiqueta) { cifra in
                        VStack(alignment: .leading, spacing: 0) {
                            Text(cifra.etiqueta)
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                            Text("\(cifra.valor)")
                                .font(NxV2Type.cuerpoFuerte)
                                .monospacedDigit()
                                .foregroundStyle(cifra.destaca ? NxColors.brandText : NxColors.fg)
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func color(_ sentido: MiLugarReglas.Sentido) -> Color {
        switch sentido {
        case .sube: return NxColors.successText
        case .baja: return NxColors.warningText
        case .igual: return NxColors.muted
        }
    }

    // MARK: Barra

    /// Dónde cae tu índice (relleno de marca), el promedio (marca oscura) y el mejor (marca clara). Los anchos ya vienen
    /// calculados (`MiLugarReglas.ancho`: 100 de índice cae a la mitad).
    private func barraDeLugar(_ barra: MiLugarReglas.Barra) -> some View {
        GeometryReader { geo in
            let ancho = geo.size.width
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(NxColors.sunken)
                    .frame(height: 6)
                Capsule()
                    .fill(NxColors.brand)
                    .frame(width: max(6, ancho * CGFloat(barra.indice) / 100), height: 6)
                if let mejor = barra.mejor {
                    marca(NxColors.muted)
                        .offset(x: max(0, min(ancho - 2, ancho * CGFloat(mejor) / 100 - 1)))
                }
                if let promedio = barra.promedio {
                    marca(NxColors.fg)
                        .offset(x: max(0, min(ancho - 2, ancho * CGFloat(promedio) / 100 - 1)))
                }
            }
            .frame(maxHeight: .infinity, alignment: .center)
        }
        .frame(height: 12)
        .accessibilityHidden(true)
    }

    private func marca(_ color: Color) -> some View {
        RoundedRectangle(cornerRadius: 1, style: .continuous)
            .fill(color)
            .frame(width: 2, height: 12)
    }
}
