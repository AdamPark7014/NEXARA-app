import SwiftUI

// Días festivos en «Mi día» (mockup aprobado el 29-10). Espejo de `FestivoSection.kt` de
// Android: `FestivoDescansaContenido` (quien descansa) y `FestivoLaboraTarjeta` (a quien le
// toca laborar). Los textos salen de `FestivoRules`. Superficies planas (SISTEMA-APPS: ningún degradado ni
// sombra): la banda es la tarjeta oscura del token (`nxDarkCard`).

/// Colores del mockup de festivos.
private enum FestivoColor {
    /// Naranja de «festivo trabajado» (tablero «App · a quien le toca laborar»).
    static let trabajadoFondo = NxColors.warningSoft
    static let trabajadoTexto = NxColors.warningText
    /// Fondo casi negro de la banda y del círculo de la nota.
    static let banda = NxTokens.Dark.bg
    /// Texto secundario sobre la banda.
    static let tenue = NxTokens.Dark.fg2
}

/// «Hoy descansas»: la banda oscura con el festivo, el siguiente día de trabajo y los próximos
/// festivos. Sustituye a la tarjeta de la jornada: ese día no se checa.
struct FestivoDescansaContenido: View {
    let festivos: FestivosMio

    var body: some View {
        if let hoy = festivos.festivoHoy {
            VStack(alignment: .leading, spacing: 12) {
                FestivoDescansaBanda(festivo: hoy)
                if let dia = FestivoRules.dia(festivos.hoy),
                   let siguiente = FestivoRules.siguienteDiaDeTrabajo(festivos) {
                    FestivoSiguienteDiaTarjeta(hoy: dia, siguiente: siguiente)
                }
                FestivoProximosTarjeta(proximos: FestivoRules.proximos(festivos))
            }
        }
    }
}

/// «Hoy te toca de 10:00 a 14:00»: el festivo trabajado con su horario y, mientras no haya
/// entrada, el botón «Registrar entrada» (la misma checada con foto y ubicación de la tarjeta de la
/// jornada: quien la usa le pasa el mismo `onMark("entrada")`). Es el ÚNICO primario de la pantalla.
struct FestivoLaboraTarjeta: View {
    let festivo: Festivo
    /// nil = sin botón (ya checó entrada, o su rol no checa).
    let onEntrada: (() -> Void)?
    var loading: Bool = false
    /// Ya checó: basta el chip. Con horario propio la tarjeta se queda, porque dice a qué hora sale.
    var yaEntro = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if yaEntro && FestivoRules.cifras(festivo).isEmpty {
                NxStatusChip(text: FestivoRules.chip(festivo, estado: .labora), tone: .warning)
            } else {
                tarjeta
            }
            notaDeDireccion
        }
    }

    private var tarjeta: some View {
            FestivoTarjeta {
                VStack(alignment: .leading, spacing: 10) {
                    NxStatusChip(text: FestivoRules.chip(festivo, estado: .labora), tone: .warning)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(FestivoRules.tituloLabora(festivo))
                            .font(NxFont.display(size: 19))
                            .tracking(-0.2)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        if let texto = FestivoRules.textoLabora(festivo) {
                            Text(texto)
                                .font(NxV2Type.secundario)
                                .foregroundStyle(NxColors.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    let cifras = FestivoRules.cifras(festivo)
                    if !cifras.isEmpty {
                        HStack(alignment: .top, spacing: 8) {
                            ForEach(cifras, id: \.etiqueta) { cifra in
                                FestivoCifraBaldosa(cifra: cifra)
                            }
                        }
                    }
                    if let onEntrada {
                        FestivoBotonEntrada(loading: loading, action: onEntrada)
                    }
                }
            }
    }

    @ViewBuilder
    private var notaDeDireccion: some View {
            if let nota = FestivoRules.nota(festivo) {
                FestivoTarjeta {
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: "megaphone")
                            .font(.system(size: 15, weight: .regular))
                            .foregroundStyle(Color.white)
                            .frame(width: 34, height: 34)
                            .background(FestivoColor.banda, in: Circle())
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Nota de dirección")
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.muted)
                            Text(nota)
                                .font(NxFont.fijo(size: 15))
                                .lineSpacing(4)
                                .foregroundStyle(NxColors.fg2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
    }
}

// MARK: - Piezas

/// La banda oscura de «Hoy descansas»: chip blanco translúcido, el título en 28 y el texto del descanso
/// pagado, sobre la superficie plana del token oscuro (sin resplandor ni sombra).
private struct FestivoDescansaBanda: View {
    let festivo: Festivo

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            FestivoChip(
                texto: FestivoRules.chip(festivo, estado: .descansa),
                fondo: Color.white.opacity(0.14),
                color: Color.white
            )
            Text(FestivoRules.tituloDescansa)
                .font(NxFont.display(size: 28))
                .tracking(-0.4)
                .foregroundStyle(Color.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Text(FestivoRules.textoDescansa)
                .font(NxType.bodyMedium)
                .lineSpacing(4)
                .foregroundStyle(FestivoColor.tenue)
                .fixedSize(horizontal: false, vertical: true)
        }
        .nxDarkCard(padding: NxSpacing.l)
    }
}

/// «Siguiente día de trabajo»: la baldosa del día (mes, número y día de la semana) y
/// «Vuelves mañana» / «Vuelves el lunes».
private struct FestivoSiguienteDiaTarjeta: View {
    let hoy: Date
    let siguiente: Date

    var body: some View {
        FestivoTarjeta {
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .center, spacing: 0) {
                    Text(FestivoRules.mesCorto(siguiente))
                        .font(NxFont.fijo(size: 12, weight: .bold))
                    Text(verbatim: String(FestivoRules.diaDelMes(siguiente)))
                        .font(NxType.titleMedium)
                        .monospacedDigit()
                    Text(FestivoRules.diaSemanaCorto(siguiente))
                        .font(NxFont.fijo(size: 12))
                }
                .foregroundStyle(NxColors.brandText)
                .lineLimit(1)
                .frame(width: 48, height: 52)
                .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Siguiente día de trabajo")
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                    Text(FestivoRules.vuelves(hoy: hoy, siguiente: siguiente))
                        .font(NxFont.fijo(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// «Próximos festivos»: un renglón por festivo con su día, su nombre y si le toca laborarlo.
private struct FestivoProximosTarjeta: View {
    let proximos: [FestivoRules.Proximo]

    var body: some View {
        if !proximos.isEmpty {
            FestivoTarjeta {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Próximos festivos")
                        .font(NxFont.fijo(size: 13, weight: .bold))
                        .foregroundStyle(NxColors.fg2)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(Array(proximos.enumerated()), id: \.offset) { _, p in
                        HStack(alignment: .center, spacing: 10) {
                            Text(p.dia)
                                .font(NxFont.fijo(size: 15))
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                                .frame(width: 76, alignment: .leading)
                            Text(p.nombre)
                                .font(NxFont.fijo(size: 15, weight: .medium))
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            NxStatusChip(text: p.como, tone: p.labora ? .warning : .neutral)
                                .fixedSize()
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }
}

/// Entrada, salida o jornada del festivo trabajado: etiqueta 12 gris y la cifra en 18,
/// sobre la superficie hundida.
private struct FestivoCifraBaldosa: View {
    let cifra: FestivoRules.Cifra

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(cifra.etiqueta)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
            Text(cifra.valor)
                .font(NxType.titleMedium)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// «Registrar entrada»: el botón primario del sistema (50, radio 12, relleno `brand`) al ancho de la tarjeta.
private struct FestivoBotonEntrada: View {
    let loading: Bool
    let action: () -> Void

    var body: some View {
        NxPrimaryButton(
            "Registrar entrada",
            systemImage: "rectangle.portrait.and.arrow.forward",
            loading: loading,
            action: action
        )
        // El identificador de las pruebas de interfaz se conserva (`festivo-checar-entrada`).
        .accessibilityIdentifier("festivo-checar-entrada")
    }
}

/// Tarjeta blanca que flota (Android `Tarjeta` de `FestivoSection.kt`): radio 20, relleno
/// 18 × 16 por omisión.
private struct FestivoTarjeta<Contenido: View>: View {
    private let radio: CGFloat
    private let relleno: CGFloat
    private let contenido: Contenido

    init(radio: CGFloat = NxRadius.l, relleno: CGFloat = 16, @ViewBuilder contenido: () -> Contenido) {
        self.radio = radio
        self.relleno = relleno
        self.contenido = contenido()
    }

    var body: some View {
        contenido
            .padding(.horizontal, relleno + 2)
            .padding(.vertical, relleno)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface(radius: radio)
    }
}

/// Pastilla de texto 12 SemiBold.
private struct FestivoChip: View {
    let texto: String
    let fondo: Color
    let color: Color
    var chico: Bool = false

    var body: some View {
        Text(texto)
            .font(NxFont.fijo(size: 12, weight: .semibold))
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, chico ? 9 : 10)
            .padding(.vertical, chico ? 3 : 4)
            .background(fondo, in: Capsule())
    }
}
