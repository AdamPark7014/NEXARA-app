import SwiftUI

// MARK: - Piezas compartidas de las listas agrupadas (05-12-2026)
//
// Aprobaciones, Vehículos y la ficha de cotización salen de las tarjetas con borde: la lista agrupada
// (`NxAgrupada`) es la forma de toda lista, y el único «cuadro» que queda es el protagonista de una pantalla, sin
// borde, con el mismo radio continuo. Aquí viven las tres piezas que esas pantallas comparten.

/// El protagonista de una pantalla: una superficie blanca SIN borde y con el radio continuo de la lista agrupada. Es
/// «la lista agrupada de uno solo»: lleva lo que la pantalla quiere que se atienda primero (el vehículo que traigo,
/// el siguiente paso de una cotización) y nada más. Con `onClick`, toda la superficie se toca.
struct NxProtagonista<Content: View>: View {
    var spacing: CGFloat
    let content: Content

    init(spacing: CGFloat = NxSpacing.xs, @ViewBuilder content: () -> Content) {
        self.spacing = spacing
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
    }
}

/// Esqueleto con la forma real de una lista agrupada de filas con dato a la derecha (aprobaciones, cotizaciones,
/// unidades): dos líneas de texto a la izquierda, cifra y chip a la derecha.
struct NxEsqueletoAgrupada: View {
    var filas: Int = 3

    var body: some View {
        NxAgrupada {
            ForEach(0..<filas, id: \.self) { indice in
                if indice > 0 { NxAgrupadaDivisor() }
                HStack(alignment: .top, spacing: NxSpacing.m) {
                    VStack(alignment: .leading, spacing: 8) {
                        NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 170, alignment: .leading)
                        NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 230, alignment: .leading)
                    }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 8) {
                        NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                            .frame(width: 84)
                        NxSkeletonBlock(height: 20, cornerRadius: NxRadius.m)
                            .frame(width: 64)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.s + 2)
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando")
    }
}

/// Acciones de texto en una línea, al pie de una fila agrupada («Registrar salida · Solicitar»): sin borde ni relleno,
/// en el verde de marca, de 44 pt de alto como mínimo. Con letra muy grande pasan una debajo de la otra.
struct NxAccionesEnFila: View {
    struct Accion: Identifiable {
        let id: String
        let titulo: String
        var etiquetaAccesible: String?
        var habilitada = true
        let accion: () -> Void
    }

    let acciones: [Accion]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: NxSpacing.s) { botones }
            VStack(alignment: .leading, spacing: 0) { botones }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var botones: some View {
        ForEach(acciones) { a in
            Button(action: a.accion) {
                // Pastilla de 44 pt a la vista (el mismo alto que su área tocable): se ve que es un botón y se acierta
                // con el pulgar a la primera. Antes se dibujaba de 36 pt y la revisión la midió por debajo del mínimo.
                Text(a.titulo)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(a.habilitada ? NxColors.brandText : NxColors.muted)
                    .lineLimit(1)
                    .padding(.horizontal, 16)
                    .frame(minHeight: NxMetrics.minTap)
                    // Ola 1: mismo radio que todos los botones (antes una píldora suelta).
                    .background(a.habilitada ? NxColors.brandSoft : Color.clear, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .disabled(!a.habilitada)
            .accessibilityLabel(a.etiquetaAccesible ?? a.titulo)
        }
    }
}
