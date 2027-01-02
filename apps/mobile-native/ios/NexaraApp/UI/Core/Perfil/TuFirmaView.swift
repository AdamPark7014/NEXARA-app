import SwiftUI

// MARK: - «Tus aprobaciones» en el Perfil (dirección v2, punto 6)
//
// La frase de la semana con las cifras reales de `GET workflow/mi-firma` («Esta semana aprobaste 12 y rechazaste 2.
// Destrabaste a 7 personas.»), cuánto tarda en responder, las barras de las últimas semanas, el resumen de esta
// semana y la anterior y, SIEMPRE, el pie «Aprobaciones del flujo» (la API declara que lo aprobado por
// las rutas directas de gastos y viáticos todavía no entra).
//
// Quien no aprueba (todo en ceros) no ve el bloque. Sin red o con error no se pinta ni se inventa nada: solo dirección
// ve un «Reintentar» discreto. Las reglas viven en `TuFirmaRules` (sin pantalla, con pruebas); la carga la pide
// `MyProfileView` (como la semana) con `TuFirmaView.cargar()` y le pasa el estado.

struct TuFirmaView: View {
    let estado: TuFirmaEstado
    var onReintentar: () -> Void = {}

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        contenido
    }

    @ViewBuilder
    private var contenido: some View {
        switch estado {
        case .cargando:
            esqueleto
        case .oculto:
            EmptyView()
        case .listo(let firma):
            tarjeta(firma)
        case .error(let mensaje):
            conError(mensaje)
        }
    }

    // MARK: Carga

    /// Lo pide a la API y lo deja en el estado que toca. `nil` = se canceló la pantalla a medias: se conserva lo que
    /// había (no es un error y no se vuelve a pintar «Reintentar»).
    static func cargar() async -> TuFirmaEstado? {
        do {
            let firma = try await PerfilV2Repository.shared.miFirma()
            return .listo(firma)
        } catch {
            if Task.isCancelled { return nil }
            return TuFirmaRules.estado(trasError: error)
        }
    }

    // MARK: Listo

    private func tarjeta(_ firma: MiFirma) -> some View {
        let actual = TuFirmaRules.estaSemana(firma)
        let barras = TuFirmaRules.barras(firma.semanas)
        let resumen = TuFirmaRules.resumenDeDosSemanas(firma)
        return NxAgrupada(titulo: TuFirmaRules.titulo, pie: TuFirmaRules.pie(truncado: firma.truncado)) {
            VStack(alignment: .leading, spacing: 12) {
                Text(TuFirmaRules.fraseSemana(actual))
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let respuesta = TuFirmaRules.lineaRespuesta(horas: actual?.esperaPromedioHoras) {
                    Text(respuesta)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                grafica(barras, leyenda: TuFirmaRules.leyendaDeGrafica(barras, firma: firma))
                resumenDeSemanas(resumen)
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(TuFirmaRules.descripcion(firma))
            .accessibilityIdentifier("perfil-tu-firma")
        }
    }

    private func grafica(_ barras: [TuFirmaRules.Barra], leyenda: String?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if tamano.isAccessibilitySize {
                listaDeSemanas(barras)
            } else {
                columnas(barras)
            }
            if let leyenda {
                Text(leyenda)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func columnas(_ barras: [TuFirmaRules.Barra]) -> some View {
        HStack(alignment: .bottom, spacing: 8) {
            ForEach(Array(barras.enumerated()), id: \.offset) { _, barra in
                columna(barra)
            }
        }
    }

    private func columna(_ barra: TuFirmaRules.Barra) -> some View {
        VStack(spacing: 4) {
            Text("\(barra.valor)")
                .font(barra.esActual ? NxV2Type.notaFuerte : NxV2Type.nota)
                .monospacedDigit()
                .foregroundStyle(barra.esActual ? NxColors.fg : NxColors.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            ZStack(alignment: .bottom) {
                Capsule()
                    .fill(NxColors.border)
                    .frame(height: 4)
                if barra.altura > 0 {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(barra.esActual ? NxColors.brand : NxColors.brand.opacity(0.8))
                        .frame(height: CGFloat(max(6.0, 40.0 * barra.altura)))
                }
            }
            .frame(height: 40, alignment: .bottom)
            Text(barra.etiqueta)
                .font(barra.esActual ? NxV2Type.notaFuerte : NxV2Type.nota)
                .monospacedDigit()
                .foregroundStyle(barra.esActual ? NxColors.brandText : NxColors.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    /// Con letra muy grande ocho columnas no caben: un renglón por semana, con su barra horizontal.
    private func listaDeSemanas(_ barras: [TuFirmaRules.Barra]) -> some View {
        let maximo = barras.map { $0.valor }.max() ?? 0
        return VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(barras.enumerated()), id: \.offset) { _, barra in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(barra.rotulo)
                            .font(barra.esActual ? NxV2Type.cuerpoFuerte : NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                        Spacer(minLength: 8)
                        Text("\(barra.valor)")
                            .font(NxV2Type.cuerpo)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg2)
                    }
                    NxProgressBar(
                        valor: maximo > 0 ? Double(barra.valor) / Double(maximo) : 0,
                        tint: barra.esActual ? NxColors.brand : NxColors.brand.opacity(0.8),
                        mostrarNumero: false,
                        altura: 8
                    )
                }
            }
        }
    }

    /// «24 aprobaciones · $184,500.50» con su leyenda y, pequeño, lo que no entra en el dinero.
    private func resumenDeSemanas(_ resumen: TuFirmaRules.Resumen) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let linea = TuFirmaRules.lineaAprobaciones(resumen) {
                Text(linea)
                    .font(NxV2Type.cuerpoFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(TuFirmaRules.leyendaDeResumen(resumen))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let sinImporte = TuFirmaRules.lineaDeSinImporte(resumen) {
                Text(sinImporte)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let enNombre = TuFirmaRules.lineaEnNombreDe(resumen) {
                Text(enNombre)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: Cargando

    private var esqueleto: some View {
        NxAgrupada(titulo: TuFirmaRules.titulo) {
            VStack(alignment: .leading, spacing: 12) {
                NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 280, alignment: .leading)
                NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 200, alignment: .leading)
                HStack(alignment: .bottom, spacing: 8) {
                    ForEach(0..<TuFirmaRules.semanasEnGrafica, id: \.self) { indice in
                        NxSkeletonBlock(height: CGFloat(14 + (indice % 3) * 10), cornerRadius: 6)
                    }
                }
                .frame(height: 40, alignment: .bottom)
                NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 180, alignment: .leading)
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Cargando tus aprobaciones")
        }
    }

    // MARK: Error (discreto: no se inventa nada)

    private func conError(_ mensaje: String) -> some View {
        let sinConexion = NxEstadoDeRed.esSinConexion(mensaje)
        let texto = sinConexion ? "Sin conexión. No se pudieron cargar tus aprobaciones." : "No se pudieron cargar tus aprobaciones."
        return NxAgrupada(titulo: TuFirmaRules.titulo) {
            HStack(alignment: .center, spacing: 8) {
                Image(systemName: sinConexion ? "wifi.slash" : "icloud.slash")
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
                Text(texto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                // Un toque vuelve a leer todo lo que falló en la pantalla, y al volver la señal se lee solo.
                Button(action: NxReintento.pedir) {
                    Text("Reintentar")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .nxTapTarget()
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .accessibilityIdentifier("perfil-tu-firma")
            .nxReintentaSolo(onReintentar)
        }
    }
}
