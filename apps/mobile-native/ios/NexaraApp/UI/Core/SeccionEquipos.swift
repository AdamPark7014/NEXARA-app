import SwiftUI

/// Equipos de la actividad al asignar (b0a9aa3a7): buscar en el catálogo, cantidad ±, Quitar y «Agregar otro».
struct SeccionEquipos: View {
    @Binding var equipos: [EquipoElegido]
    @State private var q = ""
    @State private var familias: [FamiliaEquipo] = []
    @State private var resultados: [EquipoDelCatalogo] = []
    @State private var buscando = false
    @State private var error: String?
    @State private var agregando = false
    @State private var otroFamilia = ""
    @State private var otroNombre = ""
    @State private var otroMarca = ""
    @State private var otroModelo = ""
    @State private var guardandoOtro = false

    private func nombreFamilia(_ clave: String) -> String { familias.first { $0.clave == clave }?.nombre ?? "Otro" }

    var body: some View {
        Section {
            ForEach(Array(equipos.enumerated()), id: \.offset) { i, e in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(e.nombre).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                        Text(nombreFamilia(e.familia)).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                    Spacer()
                    Stepper("\(e.cantidad)", value: Binding(
                        get: { equipos[i].cantidad },
                        set: { equipos[i].cantidad = max(1, min(200, $0)) }
                    ), in: 1...200)
                    .fixedSize()
                }
                .swipeActions { Button("Quitar", role: .destructive) { equipos.remove(at: i) } }
            }
            TextField("Cámara, impresora, switch, UPS, marca o modelo…", text: $q)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            // Sin búsqueda, solo unas sugerencias: la lista completa saturaba la hoja (capataz 19-12).
            ForEach(resultados.prefix(q.trimmingCharacters(in: .whitespaces).isEmpty ? 4 : 12)) { e in
                Button {
                    equipos = EquiposRules.poner(equipos, e)
                } label: {
                    HStack {
                        Text(EquiposRules.nombre(e)).foregroundStyle(NxColors.fg)
                        Spacer()
                        Text(nombreFamilia(e.familia)).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                }
            }
            if q.trimmingCharacters(in: .whitespaces).isEmpty && resultados.count > 4 {
                Text("Escribe para buscar entre todo el catálogo.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
            if !buscando && resultados.isEmpty && error == nil {
                Text("No está en el catálogo. Agrégalo abajo.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
            if let error { Text(error).nxSeVe(error).foregroundStyle(NxColors.dangerText) }
            if agregando {
                Picker("Familia", selection: $otroFamilia) {
                    ForEach(familias) { Text($0.nombre).tag($0.clave) }
                }
                TextField("Nombre *", text: $otroNombre)
                TextField("Marca", text: $otroMarca)
                TextField("Modelo", text: $otroModelo)
                HStack {
                    Button("Cancelar") { agregando = false }.disabled(guardandoOtro)
                    Spacer()
                    Button(guardandoOtro ? "Agregando…" : "Agregar y poner") { Task { await guardarOtro() } }
                        .disabled(guardandoOtro || otroNombre.trimmingCharacters(in: .whitespaces).count < 2)
                }
                .buttonStyle(.borderless)
            } else {
                Button("Agregar otro") {
                    otroFamilia = familias.last?.clave ?? "otros"
                    otroNombre = q.trimmingCharacters(in: .whitespaces)
                    otroMarca = ""
                    otroModelo = ""
                    agregando = true
                }
            }
        } header: {
            Text("Equipos (opcional)")
        } footer: {
            let u = EquiposRules.unidades(equipos)
            if u > 0 {
                Text("Se pedirá foto de \(u == 1 ? "1 punto" : "\(u) puntos") y, en sitio, sus datos (serie, IP, ubicación…).")
            }
        }
        .task(id: q) { await buscar() }
    }

    @MainActor
    private func buscar() async {
        buscando = true
        try? await Task.sleep(nanoseconds: 250_000_000)
        guard !Task.isCancelled else { return }
        do {
            let r = try await EquiposRepository.buscar(q)
            familias = r.familias
            resultados = r.equipos
            error = nil
        } catch {
            if !Task.isCancelled { self.error = "No se pudo cargar el catálogo. Intenta de nuevo." }
        }
        buscando = false
    }

    @MainActor
    private func guardarOtro() async {
        guardandoOtro = true
        error = nil
        defer { guardandoOtro = false }
        func limpio(_ s: String) -> String? {
            let t = s.trimmingCharacters(in: .whitespaces)
            return t.isEmpty ? nil : t
        }
        do {
            let nuevo = try await EquiposRepository.agregar(
                familia: otroFamilia,
                nombre: String(otroNombre.trimmingCharacters(in: .whitespaces).prefix(120)),
                marca: limpio(otroMarca),
                modelo: limpio(otroModelo)
            )
            equipos = EquiposRules.poner(equipos, nuevo)
            agregando = false
            q = ""
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo agregar el equipo.")
        }
    }
}
