import SwiftUI

/// La hoja de lectura, siempre en blanco también en tema oscuro: es papel. El PDF que recibe el cliente lleva además la
/// portada de las cotizaciones (Android `HojaDocumento`).
struct HojaDocumento: View {
    let d: DocumentoFila

    private static let tinta = Color(red: 0.08, green: 0.10, blue: 0.12)
    private static let suave = Color(red: 0.36, green: 0.40, blue: 0.45)

    static func fecha(_ d: DocumentoFila) -> String { HerramientasReglas.fechaCorta(d.emitidoAt ?? d.updatedAt) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image("LogoNexaraEmblema")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 24, height: 24)
                    .accessibilityHidden(true)
                Text("NEXARA").font(NxV2Type.cuerpoFuerte)
                Spacer(minLength: 8)
                Text([d.folio.nilSiVacio, d.emitido ? nil : "BORRADOR"].compactMap { $0 }.joined(separator: " · "))
                    .font(NxV2Type.nota)
                    .foregroundStyle(Self.suave)
            }
            Text(Self.fecha(d)).font(NxV2Type.nota).foregroundStyle(Self.suave)
            if d.destinatario?.nilSiVacio != nil || d.atencion?.nilSiVacio != nil {
                VStack(alignment: .leading, spacing: 2) {
                    if let para = d.destinatario?.nilSiVacio { Text(para).font(NxV2Type.cuerpoFuerte) }
                    if let atencion = d.atencion?.nilSiVacio { Text("Atención: \(atencion)").font(NxV2Type.cuerpo) }
                }
            }
            Text("Asunto: \(d.titulo.nilSiVacio ?? "sin escribir")").font(NxV2Type.cuerpoFuerte)
            ForEach(Array(DocumentosRules.bloques(d.cuerpo).enumerated()), id: \.offset) { _, b in
                bloque(b)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(d.autor?.nilSiVacio ?? "Quien lo elabora").font(NxV2Type.cuerpoFuerte)
                if let puesto = d.puesto?.nilSiVacio { Text(puesto).font(NxV2Type.nota).foregroundStyle(Self.suave) }
            }
            .padding(.top, 12)
        }
        .foregroundStyle(Self.tinta)
        .fixedSize(horizontal: false, vertical: true)
        .textSelection(.enabled)
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
    }

    @ViewBuilder
    private func bloque(_ b: DocumentosRules.Bloque) -> some View {
        switch b.tipo {
        case .titulo:
            Text(b.texto).font(NxV2Type.cuerpoFuerte).padding(.top, 4)
        case .parrafo:
            Text(b.texto).font(NxV2Type.cuerpo)
        case .vineta:
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("•").accessibilityHidden(true)
                Text(b.texto)
            }
            .font(NxV2Type.cuerpo)
        }
    }
}
