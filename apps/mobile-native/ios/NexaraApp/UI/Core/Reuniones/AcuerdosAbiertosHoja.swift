import SwiftUI

/// Los acuerdos que siguen abiertos (los propios y los de las reuniones que se pueden ver) y las lecciones que dejaron. Gemela
/// de `AcuerdosAbiertosViewModel.kt` y `AcuerdosAbiertosHoja.kt`.
@MainActor
final class AcuerdosAbiertosModelo: ObservableObject {
    @Published private(set) var acuerdos: [AcuerdoReunion]?
    @Published private(set) var error: String?
    /// El acuerdo que se está moviendo (evita el doble toque).
    @Published private(set) var moviendo: Int?
    /// Lo que se dijo del último cambio: «Acuerdo cumplido», o por qué no se pudo.
    @Published private(set) var dicho: String?
    @Published private(set) var fallo = false

    @Published private(set) var lecciones: [AcuerdoReunion]?
    @Published private(set) var errorLecciones: String?

    private let repo = ReunionesRepository.shared

    func cargar() async {
        error = nil
        dicho = nil
        await traer()
    }

    private func traer() async {
        do {
            acuerdos = try await repo.acuerdosAbiertos().acuerdos ?? []
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los acuerdos.")
        }
    }

    /// Lo suyo cada quien lo mueve por su lado; lo ajeno, quien conduce la reunión.
    func mover(_ a: AcuerdoReunion, _ opcion: AcuerdosReunionRules.Opcion) async -> Bool {
        guard let estado = opcion.estado else { return false }
        return await hacer(a, listo: opcion.listo) {
            let reunion = a.meetingId ?? a.meeting?.id
            if a.mio != true, let reunion {
                return try await self.repo.editarAcuerdo(reunionId: reunion, acuerdoId: a.id, ReunionAcuerdoCambio(estado: estado))
            }
            return try await self.repo.cambiarMiAcuerdo(id: a.id, estado: estado)
        }
    }

    func crearActividad(_ a: AcuerdoReunion) async -> Bool {
        guard let reunion = a.meetingId ?? a.meeting?.id else { return false }
        return await hacer(a, listo: "Ya es actividad") { try await self.repo.actividadParaAcuerdo(reunionId: reunion, acuerdoId: a.id) }
    }

    /// `true` si cambió: la lista de reuniones se vuelve a leer.
    private func hacer(_ a: AcuerdoReunion, listo: String, _ paso: () async throws -> AcuerdoReunion) async -> Bool {
        guard moviendo == nil else { return false }
        moviendo = a.id
        dicho = nil
        defer { moviendo = nil }
        do {
            let nuevo = try await paso()
            await traer()
            dicho = nuevo.avisoActividad ?? listo
            fallo = nuevo.avisoActividad != nil && nuevo.solicitada != true
            if fallo { NxHaptics.rechazo() } else { NxHaptics.exito() }
            return true
        } catch {
            dicho = error.toUserMessage(fallback: "No se pudo actualizar el acuerdo.")
            fallo = true
            NxHaptics.rechazo()
            return false
        }
    }

    /// Se busca al dejar de escribir.
    func buscarLecciones(_ texto: String) async {
        if texto.nilSiVacio != nil { try? await Task.sleep(nanoseconds: 300_000_000) }
        if Task.isCancelled { return }
        errorLecciones = nil
        do {
            let lista = try await repo.lecciones(texto)
            if !Task.isCancelled { lecciones = lista }
        } catch {
            if !Task.isCancelled { errorLecciones = error.toUserMessage(fallback: "No se pudieron cargar las lecciones.") }
        }
    }
}

/// Los acuerdos que siguen sin cumplirse: los propios y los de las reuniones que se pueden ver.
struct HojaAcuerdosAbiertos: View {
    let onCerrar: () -> Void
    let onAbrirReunion: (Int) -> Void
    let onAbrirActividad: (Int) -> Void
    let onCambio: () -> Void

    @StateObject private var modelo = AcuerdosAbiertosModelo()
    @State private var filtro = AcuerdosReunionRules.Filtro.todos

    var body: some View {
        NxSheet(title: "Acuerdos abiertos", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Lo que se quedó de hacer en una reunión y sigue sin cumplirse.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let error = modelo.error { NxErrorBlock(message: error, onRetry: { Task { await modelo.cargar() } }) }
                if let lista = modelo.acuerdos {
                    contenido(lista)
                } else if modelo.error == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 88)
                }
            }
        }
        .task { await modelo.cargar() }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-acuerdos-abiertos")
    }

    @ViewBuilder
    private func contenido(_ lista: [AcuerdoReunion]) -> some View {
        if !lista.isEmpty {
            FilaDePastillasDeConsulta(pastillas: AcuerdosReunionRules.Filtro.allCases.map { f in
                PastillaDeConsulta(etiqueta: f.etiqueta, conteo: lista.filter(f.pasa).count, seleccionada: f == filtro) { filtro = f }
            })
        }
        if let dicho = modelo.dicho {
            Text(dicho)
                .font(NxType.bodyMedium)
                .foregroundStyle(modelo.fallo ? NxColors.dangerText : NxColors.successText)
                .fixedSize(horizontal: false, vertical: true)
        }
        let visibles = lista.filter(filtro.pasa)
        if visibles.isEmpty {
            NxEmptyState(title: filtro.vacio, subtitle: "", systemImage: "checkmark.circle")
        } else {
            NxAgrupada {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { NxAgrupadaDivisor() }
                    fila(a)
                }
            }
        }
    }

    private func fila(_ a: AcuerdoReunion) -> some View {
        let mueve = a.puede?.mover == true
        var abrir: (() -> Void)?
        if a.puede?.abrirReunion == true, let id = a.meetingId ?? a.meeting?.id { abrir = { onAbrirReunion(id) } }
        return FilaAcuerdo(
            a: a,
            mueve: mueve,
            conduce: mueve && a.mio != true,
            ocupado: modelo.moviendo == a.id,
            bloqueado: modelo.moviendo != nil,
            puedeCrear: a.puede?.crearActividad == true,
            onMover: { o in Task { if await modelo.mover(a, o) { onCambio() } } },
            onActividad: { Task { if await modelo.crearActividad(a) { onCambio() } } },
            onAbrirActividad: onAbrirActividad,
            deReunion: AcuerdosReunionRules.reunion(a).nilSiVacio,
            onAbrirReunion: abrir
        )
    }
}

/// Lo que se dijo en una reunión para no repetirlo: lecciones y riesgos guardados al aprobar las minutas.
struct HojaLecciones: View {
    let onCerrar: () -> Void
    let onAbrirReunion: (Int) -> Void

    @StateObject private var modelo = AcuerdosAbiertosModelo()
    @State private var texto = ""

    var body: some View {
        NxSheet(title: "Lecciones aprendidas", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Lo que se dijo en una reunión para no repetirlo.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                NxSearchField(text: $texto, placeholder: "Buscar lecciones")
                if let error = modelo.errorLecciones { NxErrorBlock(message: error, onRetry: { Task { await modelo.buscarLecciones(texto) } }) }
                if let lista = modelo.lecciones {
                    if lista.isEmpty { vacio } else { ForEach(lista) { leccion($0) } }
                } else if modelo.errorLecciones == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 72)
                }
            }
        }
        .task(id: texto) { await modelo.buscarLecciones(texto) }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-lecciones")
    }

    private var vacio: some View {
        let buscando = texto.nilSiVacio != nil
        return NxEmptyState(
            title: buscando ? "Ninguna coincide" : "Aún no hay lecciones",
            subtitle: buscando ? "Prueba con otra palabra." : "Al aprobar una minuta puedes guardar las que NEXARA encontró.",
            systemImage: "lightbulb"
        )
    }

    private func leccion(_ a: AcuerdoReunion) -> some View {
        NxAgrupada {
            VStack(alignment: .leading, spacing: 4) {
                if a.tipo == "RIESGO" { NxStatusChip(text: "Riesgo", tone: .warning) }
                Text(a.descripcion?.nilSiVacio ?? "").font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                if let de = AcuerdosReunionRules.reunion(a).nilSiVacio, let id = a.meetingId ?? a.meeting?.id {
                    EnlaceAReunion(texto: de) { onAbrirReunion(id) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }
}
