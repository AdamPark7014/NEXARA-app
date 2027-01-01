import SwiftUI

/// «Para cerrar el proyecto» (maqueta de la ficha, tanda 2; web 03d2397, `apps/web/lib/proyecto-para-cerrar.ts`): lo
/// que tiene que estar listo antes de entregar. Los requerimientos que aplican más las dos reglas de cierre que ya
/// exige la API: todo el trabajo cerrado y el acta de entrega. Solo enseña; quien decide el cierre es la API.
enum ProyectoParaCerrar {
    enum Destino: String { case requerimientos, actividades, documentos }

    struct Item: Equatable, Identifiable {
        let id: String
        let titulo: String
        let detalle: String
        let hecho: Bool
        let ir: Destino
    }

    struct Lista: Equatable {
        let items: [Item]
        var listos: Int { items.filter(\.hecho).count }
        var total: Int { items.count }
        var texto: String {
            listos == total ? "Todo listo para cerrar" : "\(listos) de \(total) · no se puede cerrar con pendientes"
        }
    }

    /// «12 dic» del día de calendario (UTC, como la web); sin punto final.
    private static func dia(_ iso: String?) -> String {
        let t = ProyectosRules.fechaCorta(iso) ?? "—"
        return t.hasSuffix(".") ? String(t.dropLast()) : t
    }

    /// Mismo criterio que la API para reconocer el acta: por tipo o por el nombre del archivo.
    static func esActa(_ d: ProyectoDocumento) -> Bool {
        if (d.kind ?? "").uppercased() == "ACTA" { return true }
        let texto = [d.kind, d.nombre].compactMap { $0 }.joined(separator: " ")
        return texto.range(of: #"\b(acta|entrega|cierre|acceptance)\b"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    static func lista(_ p: ProyectoDetalle) -> Lista {
        var items: [Item] = []
        for r in p.requirements ?? [] where r.status != "NO_APLICA" {
            let hecho = r.status == "CUMPLIDO"
            let detalle: String
            if hecho {
                let partes = [r.responsable?.nombre.nilSiVacio, r.completedAt.map { dia($0) }].compactMap { $0 }
                detalle = partes.isEmpty ? "Listo" : partes.joined(separator: " · ")
            } else if let due = r.dueDate, !due.isEmpty {
                detalle = "Para el \(dia(due))"
            } else {
                detalle = r.responsable?.nombre.nilSiVacio ?? "Pendiente"
            }
            items.append(Item(id: "req-\(r.id)", titulo: r.titulo ?? "Requerimiento", detalle: detalle, hecho: hecho, ir: .requerimientos))
        }

        let total = p.resumen?.avance?.total ?? 0
        let cerradas = p.resumen?.avance?.cerradas ?? 0
        let trabajoCerrado = total > 0 && cerradas >= total
        let porRevisar = p.resumen?.avance?.porRevisar ?? 0
        let van = porRevisar > 0 ? "Van \(cerradas) de \(total), \(porRevisar) por revisar" : "Van \(cerradas) de \(total)"
        items.append(Item(
            id: "trabajo",
            titulo: "Todas las actividades cerradas",
            detalle: total == 0 ? "Todavía no hay actividades" : trabajoCerrado ? "Las \(total) cerradas" : van,
            hecho: trabajoCerrado,
            ir: .actividades
        ))

        let acta = (p.documents ?? []).first(where: esActa)
        items.append(Item(
            id: "acta",
            titulo: "Acta de entrega firmada",
            detalle: acta.map { "Subida el \(dia($0.createdAt))" } ?? "Súbela en Documentos",
            hecho: acta != nil,
            ir: .documentos
        ))
        return Lista(items: items)
    }
}

/// La tarjeta del Resumen: encabezado con cuántos van listos y un renglón por cosa, que lleva a su sección.
struct ProyectoParaCerrarCard: View {
    let lista: ProyectoParaCerrar.Lista
    let ir: (String) -> Void

    var body: some View {
        NxAgrupada(titulo: "Para cerrar el proyecto", subtitulo: lista.texto) {
            VStack(spacing: 0) {
                ForEach(Array(lista.items.enumerated()), id: \.element.id) { i, item in
                    if i > 0 { NxAgrupadaDivisor() }
                    Button {
                        NxHaptics.tick()
                        ir(item.ir.rawValue)
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: item.hecho ? "checkmark.circle.fill" : "circle")
                                .font(.system(size: 20, weight: .regular))
                                .foregroundStyle(item.hecho ? NxColors.successText : NxColors.muted)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.titulo)
                                    .font(NxV2Type.cuerpo)
                                    .foregroundStyle(NxColors.fg)
                                    .lineLimit(2)
                                Text(item.detalle)
                                    .font(NxV2Type.nota)
                                    .foregroundStyle(NxColors.fg2)
                                    .lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.muted)
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(item.titulo), \(item.hecho ? "listo" : "pendiente"), \(item.detalle)")
                    .accessibilityIdentifier("para-cerrar-\(item.id)")
                }
            }
        }
        .accessibilityIdentifier("proyecto-para-cerrar")
    }
}
