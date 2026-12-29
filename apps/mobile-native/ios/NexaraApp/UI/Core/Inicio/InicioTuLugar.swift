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

    /// Inicio lo pide antes de pintarse; la tarjeta no lo vuelve a pedir al aparecer.
    private var recienLeido = false
    func precargar() async {
        await cargar()
        recienLeido = datos[periodo.rawValue] != nil
    }

    func cargar() async {
        guard !sinPermiso else { return }
        if recienLeido, datos[periodo.rawValue] != nil {
            recienLeido = false
            return
        }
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
    /// Lo comparten los dos sitios de la tarjeta: arriba con lugar, después de «Tu día» sin él.
    @ObservedObject var modelo: MiLugarModelo
    /// Sube con cada recarga de Inicio (jalar para refrescar, regresar a la app).
    let refreshToken: Int
    /// Abre Desempeño. nil si el rol no lo tiene: la tarjeta se lee pero no se toca.
    let onAbrir: (() -> Void)?
    /// El sitio de abajo: solo el renglón de quien aún no tiene lugar; no carga nada.
    var sinLugar = false

    private struct Clave: Equatable {
        let periodo: DesempenoRules.Periodo
        let token: Int
    }

    @ViewBuilder
    var body: some View {
        if sinLugar {
            if let actual = modelo.actual, let lectura = MiLugarReglas.lectura(actual), !lectura.conLugar { compacta(lectura) }
        } else {
            arriba
        }
    }

    private var arriba: some View {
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
                if lectura.conLugar { tarjeta(actual, lectura) }
            }
        }
    }

    // MARK: Tarjeta (maqueta aprobada 21-12: trofeo, «3.º de 9 en Campo y soporte» grande, chip de tendencia, tres cifras)

    private func tarjeta(_ actual: MiLugar, _ lectura: MiLugarReglas.Lectura) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            cuerpo(actual, lectura)
            HStack(spacing: 8) {
                if let mensaje = lectura.mensaje ?? lectura.motivo, !mensaje.isEmpty {
                    Text(mensaje)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    Spacer(minLength: 0)
                }
                selector
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .opacity(modelo.enTransicion ? 0.6 : 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-tu-lugar")
    }

    private func compacta(_ lectura: MiLugarReglas.Lectura) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 12) {
                NxIconoTintado(clave: "desempeno", lado: 36)
                VStack(alignment: .leading, spacing: 0) {
                    Text("Tu lugar").font(NxV2Type.nota).foregroundStyle(NxColors.muted)
                    Text(lectura.principal).font(NxV2Type.cuerpoFuerte).foregroundStyle(NxColors.fg).lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isHeader)
                selector
            }
            if let motivo = lectura.motivo, !motivo.isEmpty {
                Text(motivo)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .opacity(modelo.enTransicion ? 0.6 : 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-tu-lugar")
    }

    /// Semana | Mes, chico, abajo a la derecha.
    private var selector: some View {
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

    /// Lo que se lee (y, si el rol tiene Desempeño, se toca): trofeo, posición, tendencia y las tres cifras.
    @ViewBuilder
    private func cuerpo(_ actual: MiLugar, _ lectura: MiLugarReglas.Lectura) -> some View {
        let periodo = DesempenoRules.Periodo(rawValue: actual.periodo) ?? .semana
        let voz = MiLugarReglas.etiquetaVoz(lectura, titulo: actual.tituloGrupo, periodo: periodo)
        if let onAbrir {
            Button {
                NxHaptics.tick()
                onAbrir()
            } label: {
                contenido(actual, lectura, periodo: periodo)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(voz)
            .accessibilityHint("Abre Desempeño")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("inicio-tu-lugar-abrir")
        } else {
            contenido(actual, lectura, periodo: periodo)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(voz)
        }
    }

    private func contenido(_ actual: MiLugar, _ lectura: MiLugarReglas.Lectura, periodo: DesempenoRules.Periodo) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                NxIconoTintado(clave: "desempeno", lado: 46)
                VStack(alignment: .leading, spacing: 0) {
                    Text(periodo == .mes ? "Tu lugar este mes" : "Tu lugar esta semana")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .accessibilityAddTraits(.isHeader)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(lectura.conLugar ? (actual.posicion.map(MiLugarReglas.ordinal) ?? lectura.principal) : lectura.principal)
                            .font(NxFont.titulo(lectura.conLugar ? 32 : 20, relativeTo: .largeTitle))
                            .monospacedDigit()
                            .foregroundStyle(lectura.conLugar ? NxColors.fg : NxColors.fg2)
                            .lineLimit(1)
                        if lectura.conLugar {
                            Text("de \(actual.total)")
                                .font(NxV2Type.cuerpoFuerte)
                                .foregroundStyle(NxColors.fg2)
                                .lineLimit(1)
                        }
                    }
                    if lectura.conLugar, let rango = actual.tituloGrupo, !rango.isEmpty {
                        Text("en \(rango)")
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                }
                Spacer(minLength: 0)
                if let tendencia = lectura.tendencia, tendencia.sentido != .igual {
                    Text(tendencia.texto)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(color(tendencia.sentido))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(color(tendencia.sentido).opacity(0.12), in: Capsule())
                }
            }
            if !lectura.cifras.isEmpty {
                HStack(spacing: 8) {
                    ForEach(lectura.cifras, id: \.etiqueta) { cifra in
                        VStack(alignment: .leading, spacing: 1) {
                            Text("\(cifra.valor)")
                                .font(NxFont.fijo(size: 19, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(cifra.destaca ? NxColors.brandText : NxColors.fg)
                            Text(cifra.etiqueta.lowercased())
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 9)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(NxColors.borderSubtle, lineWidth: 1))
                    }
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
}
