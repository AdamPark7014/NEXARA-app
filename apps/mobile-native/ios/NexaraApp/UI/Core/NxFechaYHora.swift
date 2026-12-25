import SwiftUI

// Fecha y hora de toda la app, gemelo de `NxFechaYHora.kt`: el mismo campo, el mismo calendario y la misma rueda.
// Los días son `AAAA-MM-DD` y las horas `HH:mm`, en hora de México. Con un `Date` se usan `$fecha.comoDia` y `$fecha.comoHora`.

// MARK: Campos

/// El día, en un campo que abre el calendario. `value` puede ir vacío; `permitirLimpiar` pone la «✕» para quitarlo.
struct NxFechaCampo: View {
    let label: String
    @Binding var value: String
    var permitirLimpiar: Bool = true
    var desde: Date? = nil
    /// Última fecha elegible (p. ej. hoy para la fecha de nacimiento).
    var hasta: Date? = nil
    var fondoEtiqueta: Color = NxColors.card

    @State private var eligiendo = false

    /// Lo que se ve: «25 dic», nunca la fecha ISO.
    private var mostrado: String {
        let iso = String(value.prefix(10))
        return iso.isEmpty ? "" : NxFormat.fechaLegible(iso)
    }

    var body: some View {
        CampoQueAbre(
            etiqueta: label,
            mostrado: mostrado,
            icono: "calendar",
            vacio: "sin fecha",
            fondoEtiqueta: fondoEtiqueta,
            onLimpiar: permitirLimpiar && !value.isEmpty ? { value = "" } : nil
        ) { eligiendo = true }
        .sheet(isPresented: $eligiendo) {
            NxHojaCuando(
                titulo: label,
                dia: value,
                hora: nil,
                desde: desde.map(NxHoraMexico.dia),
                hasta: hasta.map(NxHoraMexico.dia),
                onCancelar: { eligiendo = false },
                onListo: { dia, _ in
                    value = dia
                    eligiendo = false
                }
            )
        }
    }
}

/// La hora, en un campo que abre la rueda de 24 horas. `porOmision`: dónde abre la rueda sin valor.
struct NxHoraCampo: View {
    let label: String
    @Binding var value: String
    var permitirLimpiar: Bool = false
    var porOmision: String = NxCuandoReglas.hora
    var fondoEtiqueta: Color = NxColors.card

    @State private var eligiendo = false

    var body: some View {
        CampoQueAbre(
            etiqueta: label,
            mostrado: value,
            icono: "clock",
            vacio: "sin hora",
            fondoEtiqueta: fondoEtiqueta,
            onLimpiar: permitirLimpiar && !value.isEmpty ? { value = "" } : nil
        ) { eligiendo = true }
        .sheet(isPresented: $eligiendo) {
            NxHojaCuando(
                titulo: label,
                dia: nil,
                hora: value.isEmpty ? porOmision : value,
                onCancelar: { eligiendo = false },
                onListo: { _, hora in
                    value = hora
                    eligiendo = false
                }
            )
        }
    }
}

/// Día y hora en un solo campo: «25 dic, 10:00».
struct NxFechaHoraCampo: View {
    let label: String
    @Binding var fecha: Date?
    var permitirLimpiar: Bool = false
    var fondoEtiqueta: Color = NxColors.card

    @State private var eligiendo = false

    init(label: String, fecha: Binding<Date?>, permitirLimpiar: Bool = false, fondoEtiqueta: Color = NxColors.card) {
        self.label = label
        _fecha = fecha
        self.permitirLimpiar = permitirLimpiar
        self.fondoEtiqueta = fondoEtiqueta
    }

    init(label: String, fecha: Binding<Date>, fondoEtiqueta: Color = NxColors.card) {
        self.init(
            label: label,
            fecha: Binding<Date?>(get: { fecha.wrappedValue }, set: { nueva in if let nueva { fecha.wrappedValue = nueva } }),
            fondoEtiqueta: fondoEtiqueta
        )
    }

    var body: some View {
        CampoQueAbre(
            etiqueta: label,
            mostrado: fecha.map { "\(NxFormat.fechaLegible(NxHoraMexico.dia($0))), \(NxHoraMexico.hora($0))" } ?? "",
            icono: "calendar",
            vacio: "sin fecha",
            fondoEtiqueta: fondoEtiqueta,
            onLimpiar: permitirLimpiar && fecha != nil ? { fecha = nil } : nil
        ) { eligiendo = true }
        .sheet(isPresented: $eligiendo) {
            NxHojaCuando(
                titulo: label,
                dia: fecha.map(NxHoraMexico.dia) ?? "",
                hora: fecha.map(NxHoraMexico.hora) ?? NxCuandoReglas.hora,
                onCancelar: { eligiendo = false },
                onListo: { dia, hora in
                    fecha = NxCuandoReglas.instante(dia: dia, hora: hora)
                    eligiendo = false
                }
            )
        }
    }
}

/// El campo de solo lectura que abre su selector con un toque en cualquier parte.
struct CampoQueAbre: View {
    let etiqueta: String
    let mostrado: String
    let icono: String
    let vacio: String
    var fondoEtiqueta: Color = NxColors.card
    var onLimpiar: (() -> Void)? = nil
    let onAbrir: () -> Void

    @Environment(\.isEnabled) private var habilitado

    var body: some View {
        let arriba = !mostrado.isEmpty
        ZStack(alignment: .topLeading) {
            HStack(spacing: 0) {
                Text(mostrado.isEmpty ? " " : mostrado)
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let onLimpiar {
                    Button(action: onLimpiar) {
                        Image(systemName: "xmark")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: 40, height: 48)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Limpiar")
                }
                Image(systemName: icono)
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: 40, height: 48)
                    .accessibilityHidden(true)
            }
            .padding(.leading, 16)
            .padding(.trailing, 4)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)

            Text(etiqueta)
                .font(.system(size: arriba ? 12 : 16, weight: .regular))
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
                .padding(.horizontal, arriba ? 4 : 0)
                .background(arriba ? fondoEtiqueta : Color.clear)
                .padding(.leading, arriba ? 12 : 16)
                .offset(y: arriba ? -8 : 18)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .background(
            RoundedRectangle(cornerRadius: NxRadius.campo, style: .continuous)
                .strokeBorder(NxColors.campo, lineWidth: 1)
        )
        .opacity(habilitado ? 1 : 0.5)
        .contentShape(Rectangle())
        .onTapGesture { if habilitado { onAbrir() } }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(etiqueta): \(mostrado.isEmpty ? vacio : mostrado)")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { if habilitado { onAbrir() } }
    }
}

// MARK: La hoja

/// La hoja para elegir cuándo: el calendario si `dia` no es nulo y la rueda si `hora` no es nula. Tocar el mes abre las
/// ruedas de mes y año, para no pasar mes por mes hasta una fecha de nacimiento. `motivo` dice por qué no se puede aceptar.
struct NxHojaCuando: View {
    let titulo: String
    private let conDia: Bool
    private let conHora: Bool
    private let desde: String?
    private let hasta: String?
    private let motivo: (String, String) -> String?
    private let onCancelar: () -> Void
    private let onListo: (String, String) -> Void

    @State private var elegido: String
    @State private var mes: String
    @State private var eligeMes = false
    @State private var horas: Int
    @State private var minutos: Int

    init(
        titulo: String,
        dia: String?,
        hora: String?,
        desde: String? = nil,
        hasta: String? = nil,
        motivo: @escaping (_ dia: String, _ hora: String) -> String? = { _, _ in nil },
        onCancelar: @escaping () -> Void,
        onListo: @escaping (_ dia: String, _ hora: String) -> Void
    ) {
        self.titulo = titulo
        conDia = dia != nil
        conHora = hora != nil
        self.desde = desde
        self.hasta = hasta
        self.motivo = motivo
        self.onCancelar = onCancelar
        self.onListo = onListo
        let inicial = NxCuandoReglas.acotar(NxCuandoReglas.dia(dia) ?? NxHoraMexico.hoy(), desde: desde, hasta: hasta)
        let (h, m) = NxCuandoReglas.partes(hora)
        _elegido = State(initialValue: inicial)
        _mes = State(initialValue: String(inicial.prefix(7)))
        _horas = State(initialValue: h)
        _minutos = State(initialValue: m)
    }

    private var reloj: String { String(format: "%02d:%02d", horas, minutos) }

    var body: some View {
        let falta = motivo(elegido, reloj)
        NxSheet(
            title: titulo,
            actionLabel: "Aceptar",
            actionEnabled: falta == nil,
            disabledReason: falta,
            size: .alta,
            onCancel: onCancelar,
            onAction: { onListo(elegido, reloj) }
        ) {
            VStack(spacing: NxSpacing.m) {
                if conDia {
                    CalendarioDeDias(
                        mes: mes,
                        onMes: { mes = $0 },
                        elegidos: [elegido],
                        onTocar: { elegido = $0 },
                        minimo: desde,
                        maximo: hasta,
                        eligeMes: eligeMes,
                        onElegirMes: { eligeMes.toggle() }
                    )
                }
                if conHora && !eligeMes { NxRuedaDeHora(horas: $horas, minutos: $minutos) }
            }
        }
    }
}

/// Horas y minutos en dos ruedas, 24 horas.
struct NxRuedaDeHora: View {
    @Binding var horas: Int
    @Binding var minutos: Int

    var body: some View {
        HStack(spacing: 4) {
            rueda("Hora", $horas, 24)
            Text(":").font(NxType.titleLarge).foregroundStyle(NxColors.fg).accessibilityHidden(true)
            rueda("Minutos", $minutos, 60)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 200)
    }

    private func rueda(_ nombre: String, _ valor: Binding<Int>, _ tope: Int) -> some View {
        Picker(nombre, selection: valor) {
            ForEach(0..<tope, id: \.self) { Text(String(format: "%02d", $0)).tag($0) }
        }
        .pickerStyle(.wheel)
        .frame(maxWidth: 120)
        .clipped()
    }
}

// MARK: Reglas

/// Reglas puras de la fecha y la hora elegidas (Android: `NxCuandoRules`).
enum NxCuandoReglas {
    /// Dónde abre la rueda cuando no hay hora.
    static let hora = "09:00"

    /// Los años de la rueda: un siglo atrás y diez adelante, sin salir de lo que se puede elegir.
    static func anios(hoy: String, desde: String?, hasta: String?) -> [Int] {
        let actual = Int(hoy.prefix(4)) ?? 2026
        let primero = desde.flatMap { Int($0.prefix(4)) } ?? actual - 100
        let ultimo = hasta.flatMap { Int($0.prefix(4)) } ?? actual + 10
        return primero <= ultimo ? Array(primero...ultimo) : [actual]
    }

    /// `AAAA-MM-DD` si se puede leer; si no, nada.
    static func dia(_ texto: String?) -> String? {
        guard let texto, NxHoraMexico.fecha(texto) != nil else { return nil }
        return String(texto.trimmingCharacters(in: .whitespacesAndNewlines).prefix(10))
    }

    static func acotar(_ dia: String, desde: String?, hasta: String?) -> String {
        if let desde, dia < desde { return desde }
        if let hasta, dia > hasta { return hasta }
        return dia
    }

    static func partes(_ texto: String?) -> (Int, Int) {
        let p = (texto ?? "").split(separator: ":").compactMap { Int($0.trimmingCharacters(in: .whitespaces).prefix(2)) }
        guard p.count >= 2 else { return (9, 0) }
        return (min(max(p[0], 0), 23), min(max(p[1], 0), 59))
    }

    /// El instante de un día y una hora de México.
    static func instante(dia: String, hora: String) -> Date? {
        guard let base = NxHoraMexico.fecha(dia) else { return nil }
        let (h, m) = partes(hora)
        return NxHoraMexico.calendario.date(bySettingHour: h, minute: m, second: 0, of: base)
    }
}

extension Binding where Value == Date {
    /// El día de este `Date` como `AAAA-MM-DD`; al cambiarlo se conserva la hora.
    var comoDia: Binding<String> {
        Binding<String>(
            get: { NxHoraMexico.dia(wrappedValue) },
            set: { nuevo in
                if let d = NxCuandoReglas.instante(dia: nuevo, hora: NxHoraMexico.hora(wrappedValue)) { wrappedValue = d }
            }
        )
    }

    /// La hora de este `Date` como `HH:mm`; al cambiarla se conserva el día.
    var comoHora: Binding<String> {
        Binding<String>(
            get: { NxHoraMexico.hora(wrappedValue) },
            set: { nueva in
                if let d = NxCuandoReglas.instante(dia: NxHoraMexico.dia(wrappedValue), hora: nueva) { wrappedValue = d }
            }
        )
    }
}
