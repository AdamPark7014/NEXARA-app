import SwiftUI

/// Reglas del checklist de herramientas del lado de la app (Android
/// `HerramientasChecklistRules`, espejo de `estadoChecklist` y
/// `mensajeChecklistPendiente` en apps/api/src/activities/tools/herramientas-checklist.helpers.ts).
/// El API manda ya `pendientes`/`listos`/`completo`, pero la app los recalcula para
/// pintar sin esperar la respuesta y para decir lo mismo que el servidor sin red.
enum HerramientasChecklistReglas {
    /// Cuántos nombres se enumeran antes de cortar con «y N más».
    static let maxNombresEnMensaje = 4

    /// Descripciones que faltan por revisar o que se marcaron mal. Un renglón cuenta
    /// como listo SOLO con un palomeo en `ok`.
    static func pendientes(_ requisitos: [HerramientaRequisito]) -> [String] {
        requisitos
            .filter { $0.check?.ok != true }
            .map { ($0.descripcion ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    }

    /// Renglones con palomeo «lo traigo y sirve».
    static func listos(_ requisitos: [HerramientaRequisito]) -> Int {
        requisitos.filter { $0.check?.ok == true }.count
    }

    /// true cuando no queda nada pendiente (o cuando la OT no pide nada).
    static func completo(_ requisitos: [HerramientaRequisito]) -> Bool {
        pendientes(requisitos).isEmpty
    }

    /// «3 de 5 listas» para la línea de avance.
    static func progresoTexto(_ requisitos: [HerramientaRequisito]) -> String {
        let total = requisitos.count
        return "\(listos(requisitos)) de \(total) \(total == 1 ? "lista" : "listas")"
    }

    /// El mismo texto, letra por letra, que devuelve el API en el 400 de `iniciar`.
    static func mensajePendiente(_ pendientes: [String]) -> String {
        guard !pendientes.isEmpty else { return "" }
        let muestra = pendientes.prefix(maxNombresEnMensaje).joined(separator: ", ")
        let resto = pendientes.count > maxNombresEnMensaje ? " y \(pendientes.count - maxNombresEnMensaje) más" : ""
        let falta = pendientes.count == 1 ? "Falta" : "Faltan"
        return "\(falta) palomear el checklist de herramientas antes de iniciar: \(muestra)\(resto); "
            + "si algo no lo traes o está dañado, márcalo y avisa a tu supervisor."
    }

    /// «2» en vez de «2.0»; los decimales solo aparecen si los hay (metros de cable).
    static func cantidadTexto(_ cantidad: Double) -> String {
        if cantidad.rounded() == cantidad, abs(cantidad) < 1e15 { return String(Int64(cantidad)) }
        return String(cantidad)
    }

    /// Cantidad, serie y SKU, cada uno en su renglón. Vacío cuando no hay nada que añadir.
    static func lineas(_ req: HerramientaRequisito) -> [String] {
        var partes: [String] = []
        if let cantidad = req.cantidad, cantidad > 0 { partes.append("x\(cantidadTexto(cantidad))") }
        if let serie = req.herramienta?.serie, !serie.trimmingCharacters(in: .whitespaces).isEmpty {
            partes.append("Serie \(serie)")
        }
        if let sku = req.producto?.sku, !sku.trimmingCharacters(in: .whitespaces).isEmpty { partes.append(sku) }
        return partes
    }
}

/// «Herramientas a ocupar» del detalle de la OT (Android `HerramientasChecklistSection`).
///
/// Regla del dueño: antes de atender la instalación o el servicio se palomea el
/// checklist. Mientras quede un renglón sin palomear, `POST me/activities/:id/iniciar`
/// contesta 400 con el texto de `HerramientasChecklistReglas.mensajePendiente`.
///
/// Dibuja su propia tarjeta (`NxPanelShell`). No pinta nada cuando la OT no pide
/// herramientas, salvo a quien puede definirlas (`puedeDefinir`). Quien no la tiene
/// asignada la lee por `activities/:id/herramientas`.
struct ActivityToolChecklistView: View {
    let activityId: Int
    var refreshToken: Int = 0
    /// Mueve actividades: puede palomear aunque no sea suya.
    var puedeGestionar = false
    /// Además, la actividad sigue abierta: puede cambiar la lista.
    var puedeDefinir = false
    var onAviso: (String) -> Void = { _ in }

    @State private var checklist: HerramientasChecklist?
    @State private var ajena = false
    @State private var editando = false
    @State private var cargando = true
    @State private var error: String?
    @State private var oculta = false
    @State private var guardandoId: Int?
    @State private var recarga = 0

    private var taskKey: String { "\(activityId)-\(refreshToken)-\(recarga)" }

    var body: some View {
        contenido
            .task(id: taskKey) { await load() }
            .sheet(isPresented: $editando) {
                if let checklist {
                    HojaHerramientas(activityId: activityId, actual: checklist) { guardada, aviso in
                        self.checklist = guardada
                        onAviso(aviso)
                    }
                }
            }
    }

    private var requisitos: [HerramientaRequisito]? { checklist?.items }

    /// Sin lista no hay tarjeta, salvo para quien la define.
    private var sinNada: Bool {
        if oculta { return true }
        return !puedeDefinir && !cargando && error == nil && (requisitos ?? []).isEmpty
    }

    @ViewBuilder
    private var contenido: some View {
        if puedeDefinir && cargando && checklist == nil && !oculta {
            // Un `Color` de alto cero y no `EmptyView`: si nace vacía, `.task` no corre.
            Color.clear.frame(height: 0)
        } else if sinNada {
            EmptyView()
        } else {
            NxPanelShell {
                NxSectionHeader(title: "Herramientas a ocupar")
                if cargando && requisitos == nil {
                    // Cargando: esqueleto con la forma real de la lista, no un texto suelto.
                    NxSkeletonList(itemCount: 2, itemHeight: 72)
                } else if let error {
                    NxErrorBlock(message: error, onRetry: { recarga += 1 })
                } else if (requisitos ?? []).isEmpty {
                    Text("Nadie ha dicho qué hay que llevar.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .padding(.vertical, 6)
                    NxSecondaryButton("Definir herramientas", enabled: true) { editando = true }
                } else {
                    lista(requisitos ?? [])
                    if puedeDefinir {
                        NxSecondaryButton("Editar herramientas", enabled: guardandoId == nil) { editando = true }
                            .padding(.top, 8)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func lista(_ items: [HerramientaRequisito]) -> some View {
        let faltan = HerramientasChecklistReglas.pendientes(items)
        let avance: Double? = items.isEmpty ? nil : Double(HerramientasChecklistReglas.listos(items)) / Double(items.count)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                Text(HerramientasChecklistReglas.progresoTexto(items))
                    .font(NxType.bodySmall)
                    .foregroundStyle(faltan.isEmpty ? NxColors.successText : NxColors.fg2)
                Spacer(minLength: 0)
                if faltan.isEmpty {
                    NxStatusChip(text: "Listo para iniciar", tone: .success)
                }
            }
            // Barra de un solo color; el número ya lo dice el texto de arriba («3 de 5 listas»).
            NxProgressBar(valor: avance, tint: faltan.isEmpty ? NxColors.success : NxColors.brand, mostrarNumero: false)
        }
        .padding(.top, 6)
        .padding(.bottom, 8)
        ForEach(Array(items.enumerated()), id: \.offset) { indice, req in
            if indice > 0 {
                NxRowDivider().padding(.vertical, 8)
            }
            HerramientaRequisitoFila(
                req: req,
                guardando: guardandoId != nil && guardandoId == req.id,
                puedePalomear: !ajena || puedeGestionar,
                onPalomear: { ok in Task { await palomear(req, ok: ok) } }
            )
        }
    }

    // MARK: Datos

    @MainActor
    private func load() async {
        cargando = true
        error = nil
        do {
            do {
                checklist = try await CoreRepository.shared.herramientasChecklist(activityId: activityId)
                ajena = false
            } catch let ApiError.http(code, _) where code == 403 {
                // No la tengo asignada: la veo como la ve quien la gestiona.
                checklist = try await HerramientasDeActividadRepository.shared.lista(activityId)
                ajena = true
            }
            oculta = false
            cargando = false
        } catch let ApiError.http(code, _) where code == 403 || code == 404 {
            // Sin permiso o sin checklist: no es un error, simplemente no va.
            oculta = true
            cargando = false
        } catch {
            // Cancelada (la vista salió de pantalla): sigue «cargando» para que la
            // tarea vuelva a correr al reaparecer, en vez de quedar oculta sin datos.
            if Task.isCancelled { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar el checklist de herramientas")
            cargando = false
        }
    }

    @MainActor
    private func palomear(_ req: HerramientaRequisito, ok: Bool) async {
        guard let id = req.id else { return }
        guardandoId = id
        error = nil
        defer { guardandoId = nil }
        do {
            checklist = ajena
                ? try await HerramientasDeActividadRepository.shared.palomear(activityId, requirementId: id, ok: ok)
                : try await CoreRepository.shared.palomearHerramienta(activityId: activityId, requirementId: id, ok: ok)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar el palomeo")
        }
    }
}

// MARK: - Renglón

/// Un renglón (Android `HerramientaRequisitoRow`): qué es, cómo está y las dos únicas
/// respuestas posibles, «Lo traigo» y «Falta».
private struct HerramientaRequisitoFila: View {
    let req: HerramientaRequisito
    let guardando: Bool
    let puedePalomear: Bool
    let onPalomear: (Bool) -> Void

    private var ok: Bool? { req.check?.ok }

    private var estado: (texto: String, tono: NxTone) {
        switch ok {
        case .some(true): return ("Lo traigo", .success)
        case .some(false): return ("Falta", .danger)
        case .none: return ("Sin revisar", .neutral)
        }
    }

    private var nombre: String {
        let texto = (req.descripcion ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return texto.isEmpty ? "Renglón sin nombre" : (req.descripcion ?? texto)
    }

    var body: some View {
        let datos = HerramientasChecklistReglas.lineas(req)
        VStack(alignment: .leading, spacing: 4) {
            Color.clear.frame(height: 4)
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(nombre)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(Array(datos.enumerated()), id: \.offset) { _, linea in
                        Text(linea)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: estado.texto, tone: estado.tono)
            }
            // Las dos respuestas, de contorno y del mismo ancho (la acción primaria de la pantalla es
            // el dock): el estado lo dice el chip de arriba. Tocar la que ya está elegida no hace nada.
            if puedePalomear { HStack(alignment: .center, spacing: 8) {
                Button {
                    if ok != true { onPalomear(true) }
                } label: {
                    Text("Lo traigo")
                }
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.successText, border: NxColors.borderStrong, fullWidth: true))
                .disabled(guardando)
                Button {
                    if ok != false { onPalomear(false) }
                } label: {
                    Text("Falta")
                }
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.dangerText, border: NxColors.borderStrong, fullWidth: true))
                .disabled(guardando)
            } }
            if let nota = req.check?.nota, !nota.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
