import SwiftUI

/// La cadena de un viático (maqueta tanda 4; web fccbdd5, `apps/web/lib/viatico-cadena.ts`): lo pidió la persona →
/// project manager → dirección → depósito → comprobación (21-12-2026). Con la primera firma ya va en dirección aunque
/// el estatus siga en «Pendiente». Se lee del estatus que ya manda la API (Pendiente → Aprobado_Coordinador → Aprobado → Pagado, o Rechazado en `approvalStep`) y, si el rastro trae quién aprobó, va su
/// primer nombre. Y el estado de cada fila en la bandeja del equipo (`estadoEnBandeja` de `DetalleViatico.tsx`).
enum ViaticoCadena {
    enum Estado: Equatable { case hecho, actual, pendiente, rechazado }

    struct Paso: Equatable, Identifiable {
        let id: String
        let etiqueta: String
        let estado: Estado
    }

    private static func primerNombre(_ n: String?) -> String {
        (n ?? "").split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? ""
    }

    /// El arquitecto al que se espera, por su nombre; vacío si le toca al project manager o a dirección.
    private static func arquitectoQueFalta(_ v: Viatico) -> String {
        let espera = v.puedeDecidir?.espera ?? ""
        guard v.estatus == "Pendiente", !["", "Project manager", "Dirección"].contains(espera) else { return "" }
        return primerNombre(espera)
    }

    /// Con quién está uno por autorizar: «Lo aprueba Proyectos», «Lo aprueba Dirección» o «Lo aprueba Paula».
    static func conQuien(_ v: Viatico) -> String {
        if !v.firmas.isEmpty || v.puedeDecidir?.espera == "Dirección" { return "Lo aprueba Dirección" }
        let arquitecto = arquitectoQueFalta(v)
        return "Lo aprueba " + (arquitecto.isEmpty ? "Proyectos" : arquitecto)
    }

    /// Quien lo pidió también ve con quién está; sin el dato del servidor no se adivina.
    static func conQuienElMio(_ v: Viatico) -> String {
        (v.puedeDecidir?.espera ?? "").isEmpty && v.firmas.isEmpty ? "Por aprobar" : conQuien(v)
    }

    static func pasos(_ v: Viatico) -> [Paso] {
        let st = v.estatus.isEmpty ? "Pendiente" : v.estatus
        let nivel: Int
        switch st {
        case "Pendiente": nivel = v.firmas.isEmpty ? 1 : 2
        case "Aprobado_Coordinador": nivel = 2
        case "Aprobado": nivel = 3
        case "Pagado": nivel = 4
        default: nivel = 0
        }
        let quien = primerNombre(v.usuario?.nombre)
        let firma = { (i: Int) -> String in i < v.firmas.count ? primerNombre(v.firmas[i]) : "" }
        let arquitecto = arquitectoQueFalta(v)
        let primero = arquitecto.isEmpty ? "Encargado de proyectos" : arquitecto
        let base: [(String, String)] = [
            ("pidio", quien.isEmpty ? "Solicitud" : "Lo pidió \(quien)"),
            ("coordinacion", firma(0).isEmpty ? primero : firma(0)),
            ("direccion", firma(1).isEmpty ? "Dirección" : firma(1)),
            ("deposito", "Depósito"),
            ("comprobacion", "Tickets"),
        ]
        if st == "Rechazado" {
            let donde = min(max(v.approvalStep ?? 0, 0), 1) + 1
            return base.enumerated().map { i, p in
                Paso(id: p.0, etiqueta: p.1, estado: i < donde ? .hecho : i == donde ? .rechazado : .pendiente)
            }
        }
        let actual = nivel == 4 && ViaticosBandeja.comprobacion(v) == "COMPLETA" ? 5 : nivel
        return base.enumerated().map { i, p in
            Paso(id: p.0, etiqueta: p.1, estado: i < actual ? .hecho : i == actual ? .actual : .pendiente)
        }
    }

    /// «Te toca a ti», «Lo aprueba Proyectos», «Lo aprueba Dirección», «Falta comprobar», «Por revisar», «Comprobado» o «Rechazado».
    static func estadoEnBandeja(_ v: Viatico, puedeAutorizar: Bool) -> (texto: String, tono: NxTone) {
        if v.estatus == "Rechazado" { return ("Rechazado", .danger) }
        if v.puedeDecidir?.aprobar == true { return ("Te toca a ti", .warning) }
        if v.estatus == "Pendiente" {
            if v.puedeDecidir == nil && puedeAutorizar { return ("Te toca a ti", .warning) }
            return (conQuien(v), .info)
        }
        if v.estatus == "Aprobado_Coordinador" { return ("Lo aprueba Dirección", .info) }
        let va = ViaticosBandeja.comprobacion(v)
        if va == "COMPLETA" { return ("Comprobado", .success) }
        // Quien gastó ya subió todo: falta que administración lo abra y lo apruebe.
        if va == "EN_REVISION" { return ("Por revisar", .warning) }
        if v.estatus == "Pagado" { return ("Falta comprobar", .warning) }
        // Sin depositar todavía no hay nada que comprobar.
        if v.estatus == "Aprobado" { return ("Por depositar", .info) }
        return (NxStatusText.label(v.estatus), .neutral)
    }
}

/// La cadena en el detalle: cinco pasos en fila, con su punto y su nombre.
struct ViaticoCadenaVista: View {
    let pasos: [ViaticoCadena.Paso]

    private func color(_ e: ViaticoCadena.Estado) -> Color {
        switch e {
        case .hecho: return NxColors.successText
        case .actual: return NxColors.fg
        case .pendiente: return NxColors.muted
        case .rechazado: return NxColors.dangerText
        }
    }

    private func simbolo(_ e: ViaticoCadena.Estado) -> String {
        switch e {
        case .hecho: return "checkmark.circle.fill"
        case .actual: return "circle.inset.filled"
        case .pendiente: return "circle"
        case .rechazado: return "xmark.circle.fill"
        }
    }

    private func voz(_ e: ViaticoCadena.Estado) -> String {
        switch e {
        case .hecho: return "hecho"
        case .actual: return "va aquí"
        case .pendiente: return "pendiente"
        case .rechazado: return "rechazado"
        }
    }

    var body: some View {
        NxAgrupada(titulo: "Cómo va") {
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(pasos.enumerated()), id: \.element.id) { i, p in
                    VStack(spacing: 6) {
                        HStack(spacing: 0) {
                            Rectangle()
                                .fill(i == 0 ? Color.clear : (p.estado == .pendiente ? NxColors.border : color(.hecho)))
                                .frame(height: 2)
                            Image(systemName: simbolo(p.estado))
                                .font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(color(p.estado))
                            Rectangle()
                                .fill(i == pasos.count - 1 ? Color.clear
                                      : (pasos[i + 1].estado == .pendiente ? NxColors.border : color(.hecho)))
                                .frame(height: 2)
                        }
                        Text(p.etiqueta)
                            .font(p.estado == .actual ? NxV2Type.notaFuerte : NxV2Type.nota)
                            .foregroundStyle(p.estado == .pendiente ? NxColors.muted : NxColors.fg)
                            .multilineTextAlignment(.center)
                            .lineLimit(2)
                            .minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 14)
            .padding(.horizontal, 8)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(pasos.map { "\($0.etiqueta), \(voz($0.estado))" }.joined(separator: "; "))
        }
        .accessibilityIdentifier("viatico-cadena")
    }
}
