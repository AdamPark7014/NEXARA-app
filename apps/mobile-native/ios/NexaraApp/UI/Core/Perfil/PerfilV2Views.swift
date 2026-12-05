import SwiftUI

// MARK: - Perfil v2: las piezas de la pantalla (dirección v2, punto 6)
//
// Cabecera con foto grande, la semana en barras L–V (40 pt), el impacto de dirección y el tamaño de letra con
// vista previa en vivo. Todo con tipografía de sistema (`NxV2Type`, Dynamic Type), listas agrupadas sin borde
// (`NxAgrupada`) y los cuatro estados: esqueleto con la forma real, listo, error con «Reintentar» y sin conexión.
// Las reglas viven en `PerfilV2Rules` (sin pantalla, con pruebas).

// MARK: Cabecera

/// Foto grande (iniciales de respaldo sobre una de ocho tintas apagadas), nombre, puesto y equipo. Sin banda, sin
/// hexágonos, sin etiquetas «Dirección» ni «Puebla».
struct PerfilHeroView: View {
    let nombre: String
    var fotoUrl: String? = nil
    let puesto: String
    var equipo: String? = nil

    var body: some View {
        VStack(spacing: 4) {
            NxAvatar(nombre: nombre, url: fotoUrl, size: 112, estilo: .persona)
            Text(nombre.isEmpty ? "Usuario" : nombre)
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
                .padding(.top, 8)
            Text(puesto)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                .multilineTextAlignment(.center)
            if let equipo, !equipo.isEmpty {
                Text(equipo)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(PerfilV2Rules.descripcionHero(nombre: nombre, puesto: puesto, equipo: equipo))
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("perfil-hero")
    }
}

// MARK: Tu semana

/// Cómo va la carga de la semana.
enum PerfilSemanaEstado: Equatable {
    case cargando
    case listo([PerfilV2Rules.DiaSemana])
    case error(String)
}

/// La semana en barras L–V de 40 pt: cuánto checó cada día, hoy en la tinta de marca y los días cerrados a media
/// fuerza (se leen igual en claro y en oscuro). Desde letra AX1 pasa a una lista de renglones.
struct PerfilSemanaView: View {
    let estado: PerfilSemanaEstado
    var onReintentar: () -> Void = {}

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        NxAgrupada(titulo: "Tu semana") {
            contenido
        }
    }

    @ViewBuilder
    private var contenido: some View {
        switch estado {
        case .cargando:
            esqueleto
        case .listo(let semana):
            semanaLista(semana)
        case .error(let mensaje):
            semanaConError(mensaje)
        }
    }

    // Listo

    private func semanaLista(_ semana: [PerfilV2Rules.DiaSemana]) -> some View {
        let maximo = semana.map { $0.minutos }.max() ?? 0
        let total = PerfilV2Rules.totalMinutos(semana)
        return VStack(alignment: .leading, spacing: 12) {
            if tamano.isAccessibilitySize {
                listaDeDias(semana, maximo: maximo)
            } else {
                barras(semana, maximo: maximo)
            }
            Text(PerfilV2Rules.textoTotal(total))
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(PerfilV2Rules.descripcionSemana(semana))
        .accessibilityIdentifier("perfil-semana")
    }

    private func barras(_ semana: [PerfilV2Rules.DiaSemana], maximo: Int) -> some View {
        HStack(alignment: .top, spacing: 10) {
            ForEach(Array(semana.enumerated()), id: \.offset) { _, dia in
                columna(dia, maximo: maximo)
            }
        }
    }

    private func columna(_ dia: PerfilV2Rules.DiaSemana, maximo: Int) -> some View {
        let altura = PerfilV2Rules.alturaBarra(dia.minutos, maximo: maximo)
        return VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                Capsule()
                    .fill(NxColors.border)
                    .frame(height: 4)
                if altura > 0 {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(dia.esHoy ? NxColors.brand : NxColors.brand.opacity(0.5))
                        .frame(height: CGFloat(max(6.0, 40.0 * altura)))
                }
            }
            .frame(height: 40, alignment: .bottom)
            Text(dia.letra)
                .font(dia.esHoy ? NxV2Type.notaFuerte : NxV2Type.nota)
                .foregroundStyle(dia.esHoy ? NxColors.brandText : NxColors.muted)
            Text(PerfilV2Rules.horasCorto(dia.minutos))
                .font(NxV2Type.nota)
                .monospacedDigit()
                .foregroundStyle(dia.esHoy ? NxColors.fg : NxColors.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
    }

    /// Con letra muy grande cinco columnas no caben: un renglón por día, con su barra horizontal.
    private func listaDeDias(_ semana: [PerfilV2Rules.DiaSemana], maximo: Int) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(semana.enumerated()), id: \.offset) { _, dia in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(dia.nombre)
                            .font(dia.esHoy ? NxV2Type.cuerpoFuerte : NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                        Spacer(minLength: 8)
                        Text(PerfilV2Rules.horasCorto(dia.minutos))
                            .font(NxV2Type.cuerpo)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg2)
                    }
                    NxProgressBar(
                        valor: maximo > 0 ? Double(dia.minutos) / Double(maximo) : 0,
                        tint: dia.esHoy ? NxColors.brand : NxColors.brand.opacity(0.5),
                        mostrarNumero: false,
                        altura: 8
                    )
                }
            }
        }
    }

    // Cargando: la forma real (cinco barras y el total)

    private var esqueleto: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(0..<5, id: \.self) { indice in
                    NxSkeletonBlock(height: CGFloat(14 + (indice % 3) * 10), cornerRadius: 6)
                }
            }
            .frame(height: 40, alignment: .bottom)
            NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                .frame(maxWidth: 160, alignment: .leading)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando tu semana")
    }

    // Error y sin conexión

    private func semanaConError(_ mensaje: String) -> some View {
        let sinConexion = NxEstadoDeRed.esSinConexion(mensaje)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: sinConexion ? "wifi.slash" : "icloud.slash")
                    .foregroundStyle(NxColors.dangerText)
                    .accessibilityHidden(true)
                Text(sinConexion ? "Sin conexión" : "No se pudo cargar tu semana")
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
            }
            Text(NxFriendlyError.text(mensaje))
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", action: onReintentar)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }
}

// MARK: Impacto de dirección

/// «Esta semana destrabaste a 11 personas. Nadie esperó más de 2 h.» y debajo lo que se aprobó y lo que se tardó.
/// Solo se dibuja cuando hay dato: sin él no se inventa una frase.
struct PerfilImpactoView: View {
    let impacto: PerfilV2Rules.ImpactoSemana

    var body: some View {
        NxAgrupada(titulo: "Tu impacto") {
            VStack(alignment: .leading, spacing: 6) {
                Text(PerfilV2Rules.fraseImpacto(impacto))
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let aprobaciones = PerfilV2Rules.lineaAprobaciones(impacto) {
                    Text(aprobaciones)
                        .font(NxV2Type.secundario)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let respuesta = PerfilV2Rules.lineaRespuesta(impacto) {
                    Text(respuesta)
                        .font(NxV2Type.secundario)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("perfil-impacto")
        }
    }
}

// MARK: Tamaño de letra

/// «Tamaño de letra»: cinco pasos con una vista previa que cambia al arrastrar. El cambio se guarda al soltar (si
/// se aplicara a toda la app mientras el dedo está encima, la pantalla se movería bajo el deslizador).
struct PerfilTamanoDeLetraView: View {
    @ObservedObject private var almacen = TamanoDeLetraStore.shared
    @Environment(\.nxTamanoDelSistema) private var delSistema
    @State private var borrador: Double
    @State private var arrastrando = false

    init() {
        _borrador = State(initialValue: Double(TamanoDeLetraStore.shared.paso))
    }

    private var pasoBorrador: Int {
        PerfilV2Rules.pasoValido(Int(borrador.rounded()))
    }

    var body: some View {
        NxAgrupada(titulo: "Tamaño de letra", pie: "Se suma al tamaño de letra de tu iPhone.") {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    Text("A")
                        .font(.system(size: 13, weight: .regular))
                        .foregroundStyle(NxColors.fg2)
                        .accessibilityHidden(true)
                    Slider(
                        value: $borrador,
                        in: 0...Double(PerfilV2Rules.etiquetasEscala.count - 1),
                        step: 1,
                        onEditingChanged: { editando in
                            arrastrando = editando
                            if !editando { almacen.cambiar(pasoBorrador) }
                        }
                    )
                    .tint(NxColors.brand)
                    .accessibilityLabel("Tamaño de letra")
                    .accessibilityValue(PerfilV2Rules.etiquetaDeEscala(pasoBorrador))
                    .accessibilityIdentifier("perfil-tamano-letra")
                    Text("A")
                        .font(.system(size: 22, weight: .regular))
                        .foregroundStyle(NxColors.fg)
                        .accessibilityHidden(true)
                }
                Text(PerfilV2Rules.etiquetaDeEscala(pasoBorrador))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .frame(maxWidth: .infinity)
                    .accessibilityHidden(true)
                vistaPrevia
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        // Los cambios que no vienen del dedo (VoiceOver ajusta el valor sin «soltar») también se guardan.
        .onChange(of: borrador) { _, _ in
            NxHaptics.tick()
            if !arrastrando { almacen.cambiar(pasoBorrador) }
        }
    }

    /// Un renglón de muestra con los mismos estilos de la app: se ve exactamente cómo quedará.
    private var vistaPrevia: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Revisión de cámaras")
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
            Text("Clínica Santa Elena · hoy, 09:00")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg2)
            Text("Así se leerá el texto de la app.")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.surface, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .dynamicTypeSize(TamanoDeLetra.tamano(sistema: delSistema, paso: pasoBorrador))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Vista previa: Revisión de cámaras, Clínica Santa Elena, hoy a las 09:00")
    }
}

// MARK: Esqueleto del perfil

/// Lo que se ve mientras llega el perfil: el recuadro de «Perfil completo» y un grupo de filas, con la forma real.
struct PerfilEsqueleto: View {
    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            NxAgrupada {
                VStack(alignment: .leading, spacing: 12) {
                    NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 140, alignment: .leading)
                    NxSkeletonBlock(height: 6, cornerRadius: 3)
                    NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 220, alignment: .leading)
                }
                .padding(NxSpacing.screenH)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            NxAgrupada {
                VStack(alignment: .leading, spacing: 8) {
                    NxSkeletonBlock(height: 17, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 120, alignment: .leading)
                    NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 240, alignment: .leading)
                }
                .padding(NxSpacing.screenH)
                .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando tu perfil")
    }
}
