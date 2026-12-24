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

    private static let letras = ["L", "M", "M", "J", "V", "S", "D"]
    private static let columnas = Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)

    private var hoy: String { AttendanceClock.dayString(NxClock.now) }

    var body: some View {
        VStack(spacing: NxSpacing.s) {
            NxPeriodNavigator(
                titulo: AusenciasReglas.tituloMes(mes),
                puedeIrAtras: minimo.map { mes > AusenciasReglas.mes(de: $0) } ?? true,
                motivoAtras: "Esos días ya pasaron",
                onAtras: { onMes(AusenciasReglas.sumarMeses(mes, -1)) },
                onAdelante: { onMes(AusenciasReglas.sumarMeses(mes, 1)) }
            )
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
        let habilitado = ocupado == nil && (minimo.map { dia >= $0 } ?? true)
        let esHoy = dia == hoy
        let forma = RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        let fondo = elegido ? NxColors.brand : (ocupado != nil ? NxColors.brandSoft : Color.clear)
        let tinta = elegido ? Color.white : (ocupado != nil ? NxColors.brandText : (habilitado ? NxColors.fg : NxColors.muted))
        return Button { onTocar(dia) } label: {
            Text(String(Int(dia.suffix(2)) ?? 0))
                .font(.system(size: 16, weight: elegido || esHoy ? .semibold : .regular))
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

/// Una hora `HH:MM` en un renglón de formulario, con el selector del sistema.
struct FilaDeHora: View {
    let titulo: String
    @Binding var hora: String
    var habilitado: Bool = true

    private static let utc = TimeZone(identifier: "UTC") ?? .current

    private static var calendario: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = utc
        return c
    }

    private var fecha: Binding<Date> {
        Binding(
            get: {
                let p = hora.split(separator: ":").compactMap { Int($0) }
                let minutos = p.count == 2 ? p[0] * 60 + p[1] : 0
                return Date(timeIntervalSince1970: Double(minutos * 60))
            },
            set: { nueva in
                let c = Self.calendario.dateComponents([.hour, .minute], from: nueva)
                hora = String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
            }
        )
    }

    var body: some View {
        NxFormRow(titulo, trailing: {
            DatePicker(titulo, selection: fecha, displayedComponents: .hourAndMinute)
                .labelsHidden()
                .tint(NxColors.brand)
                .environment(\.timeZone, Self.utc)
                // 24 horas, como se dicen los horarios en toda la app.
                .environment(\.locale, Locale(identifier: "es_ES"))
                .disabled(!habilitado)
        })
    }
}
