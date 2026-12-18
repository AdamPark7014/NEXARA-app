import SwiftUI

/// «Equipos» en el detalle (f228482a4): quien la hace llena serie, IP, ubicación… de cada unidad en sitio;
/// los demás lo leen. Sin equipos no se pinta.
struct DatosDeEquiposView: View {
    let activityId: Int
    let puedeLlenar: Bool
    let recarga: Int
    @State private var equipos: [EquipoDeActividad] = []
    @State private var borrador: [Int: [[String: String]]] = [:]
    @State private var guardando: Int?
    @State private var aviso: [Int: String] = [:]

    var body: some View {
        Group {
            if !equipos.isEmpty {
                NxAgrupada(
                    titulo: "Equipos",
                    subtitulo: puedeLlenar ? "Llena los datos de cada equipo en sitio." : "Lo que se registró de cada equipo."
                ) {
                    VStack(alignment: .leading, spacing: 16) {
                        ForEach(equipos) { e in equipo(e) }
                    }
                }
            }
        }
        .task(id: "\(activityId)-\(recarga)") { await cargar() }
    }

    @ViewBuilder
    private func equipo(_ e: EquipoDeActividad) -> some View {
        let nombres = EquiposRules.puntosDeEquipo(e.nombre, e.cantidad)
        let filas = borrador[e.id] ?? DatosEquiposRules.filas(e)
        VStack(alignment: .leading, spacing: 8) {
            Text("\(e.nombre) × \(e.cantidad)").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
            ForEach(Array(filas.enumerated()), id: \.offset) { i, f in
                Text(i < nombres.count ? nombres[i] : e.nombre).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                ForEach(e.campos, id: \.clave) { c in
                    if puedeLlenar {
                        TextField(c.etiqueta, text: Binding(
                            get: { (borrador[e.id] ?? filas)[i][c.clave] ?? "" },
                            set: { v in
                                var actual = borrador[e.id] ?? filas
                                actual[i][c.clave] = String(v.prefix(200))
                                borrador[e.id] = actual
                            }
                        ))
                        .keyboardType(c.tipo == "numero" ? .decimalPad : .default)
                        .textFieldStyle(.roundedBorder)
                    } else {
                        Text("\(c.etiqueta): \((f[c.clave] ?? "").isEmpty ? "—" : f[c.clave]!)")
                            .font(NxType.bodySmall).foregroundStyle(NxColors.fg)
                    }
                }
            }
            if puedeLlenar {
                HStack {
                    if let a = aviso[e.id], !a.isEmpty { Text(a).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
                    Spacer()
                    Button(guardando == e.id ? "Guardando…" : "Guardar datos") { Task { await guardar(e) } }
                        .buttonStyle(.bordered)
                        .disabled(guardando != nil)
                }
            }
        }
    }

    @MainActor
    private func cargar() async {
        guard let r = try? await EquiposRepository.deActividad(activityId) else { return }
        equipos = r
        borrador = Dictionary(uniqueKeysWithValues: r.map { ($0.id, DatosEquiposRules.filas($0)) })
    }

    @MainActor
    private func guardar(_ e: EquipoDeActividad) async {
        guardando = e.id
        aviso[e.id] = ""
        defer { guardando = nil }
        do {
            try await EquiposRepository.guardarDatos(
                activityId: activityId,
                filaId: e.id,
                valores: DatosEquiposRules.valores(borrador[e.id] ?? DatosEquiposRules.filas(e))
            )
            aviso[e.id] = "Guardado."
        } catch {
            aviso[e.id] = error.toUserMessage(fallback: "No se pudo guardar.")
        }
    }
}
