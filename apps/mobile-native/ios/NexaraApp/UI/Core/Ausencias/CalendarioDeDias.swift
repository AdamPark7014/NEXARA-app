import SwiftUI

/// Un mes para tocar días sueltos o un rango — espejo de `CalendarioDeDias.kt`. Lo usan vacaciones, permisos y el periodo de la
/// nómina. `ocupados` son los días que ya tienen algo, con su nombre: se ven marcados y no se tocan.
struct CalendarioDeDias: View {
    /// `AAAA-MM`.
    let mes: String
    let onMes: (String) -> Void
    let elegidos: Set<String>
    let onTocar: (String) -> Void
    /// Antes de este día no se puede tocar.
    var minimo: String? = nil
    var ocupados: [String: String] = [:]
    /// Después de este día no se puede tocar.
    var maximo: String? = nil
    /// Con `onElegirMes`, el mes se toca y salen las ruedas de mes y año.
    var eligeMes: Bool = false
    var onElegirMes: (() -> Void)? = nil

    private static let letras = ["L", "M", "M", "J", "V", "S", "D"]
    private static let columnas = Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)

    private var hoy: String { AttendanceClock.dayString(NxClock.now) }

    var body: some View {
        VStack(spacing: NxSpacing.s) {
            NxPeriodNavigator(
                titulo: AusenciasReglas.tituloMes(mes),
                puedeIrAtras: minimo.map { mes > AusenciasReglas.mes(de: $0) } ?? true,
                puedeIrAdelante: maximo.map { mes < AusenciasReglas.mes(de: $0) } ?? true,
                motivoAtras: "Esos días ya pasaron",
                motivoAdelante: "Todavía no se puede elegir",
                elegible: onElegirMes != nil,
                onAtras: { onMes(AusenciasReglas.sumarMeses(mes, -1)) },
                onAdelante: { onMes(AusenciasReglas.sumarMeses(mes, 1)) }
            )
            .overlay {
                // El título, entre las dos flechas, abre las ruedas.
                if let onElegirMes {
                    Button(action: onElegirMes) { Color.clear.contentShape(Rectangle()) }
                        .buttonStyle(.plain)
                        .padding(.horizontal, 48)
                        .accessibilityLabel("Elegir mes y año")
                }
            }
            if eligeMes { ruedas } else { dias }
        }
    }

    private var ruedas: some View {
        let anio = Int(mes.prefix(4)) ?? 2000
        let numero = Int(mes.suffix(2)) ?? 1
        return HStack(spacing: 0) {
            Picker("Mes", selection: Binding(get: { numero }, set: { onMes(String(format: "%04d-%02d", anio, $0)) })) {
                ForEach(1...12, id: \.self) { Text(AusenciasReglas.nombreMes($0)).tag($0) }
            }
            Picker("Año", selection: Binding(get: { anio }, set: { onMes(String(format: "%04d-%02d", $0, numero)) })) {
                ForEach(NxCuandoReglas.anios(hoy: hoy, desde: minimo, hasta: maximo), id: \.self) { Text(String($0)).tag($0) }
            }
        }
        .pickerStyle(.wheel)
        .frame(height: 200)
    }

    private var dias: some View {
        VStack(spacing: NxSpacing.s) {
            LazyVGrid(columns: Self.columnas, spacing: 4) {
                ForEach(Self.letras.indices, id: \.self) { i in
                    Text(Self.letras[i])
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            LazyVGrid(columns: Self.columnas, spacing: 4) {
                ForEach(Array(AusenciasReglas.celdas(mes).enumerated()), id: \.offset) { _, dia in
                    if let dia { celda(dia) } else { Color.clear.frame(height: 44) }
                }
            }
        }
    }

    private func celda(_ dia: String) -> some View {
        let elegido = elegidos.contains(dia)
        let ocupado = ocupados[dia]
        let habilitado = ocupado == nil && (minimo.map { dia >= $0 } ?? true) && (maximo.map { dia <= $0 } ?? true)
        let esHoy = dia == hoy
        let forma = RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        let fondo = elegido ? NxColors.brand : (ocupado != nil ? NxColors.brandSoft : Color.clear)
        let tinta = elegido ? Color.white : (ocupado != nil ? NxColors.brandText : (habilitado ? NxColors.fg : NxColors.muted))
        return Button { onTocar(dia) } label: {
            Text(String(Int(dia.suffix(2)) ?? 0))
                .font(NxFont.fijo(size: 16, weight: elegido || esHoy ? .semibold : .regular))
                .monospacedDigit()
                .foregroundStyle(tinta)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(fondo, in: forma)
                .overlay {
                    if esHoy && !elegido { forma.strokeBorder(NxColors.borderStrong, lineWidth: 1) }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado)
        .accessibilityLabel(HorariosReglas.dia(dia) + (ocupado.map { ", \($0)" } ?? ""))
        .accessibilityAddTraits(elegido ? .isSelected : [])
    }
}
