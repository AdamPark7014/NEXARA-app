import SwiftUI

/// Pestaña «Llamadas»: las propias (dirección, todas), con quién estuvo, cuánto duró y en qué va su minuta. Gemela de
/// `HistorialLlamadasViewModel.kt` y `LlamadasPestana.kt`.
@MainActor
final class HistorialLlamadasModelo: ObservableObject {
    @Published private(set) var filas: [LlamadaHistorial]?
    @Published private(set) var error: String?
    @Published private(set) var hayMas = false
    @Published private(set) var cargandoMas = false
    /// ¿Las llamadas están encendidas en la empresa? `nil` mientras no se sabe: no se afirma nada.
    @Published private(set) var encendidas: Bool?

    private let repo = LlamadasRepository.shared

    func cargar() async {
        let activas = Task { await repo.encendidas() }
        do {
            let nuevas = try await repo.historial()
            let juntas = ReunionesTablero.juntarLlamadas(filas ?? [], nuevas)
            // Con más páginas ya pedidas, si hay más atrás lo sabe la última de ellas.
            if juntas.count <= ReunionesTablero.tandaLlamadas { hayMas = nuevas.count == ReunionesTablero.tandaLlamadas }
            filas = juntas
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron cargar las llamadas.")
        }
        encendidas = await activas.value
    }

    func masAntiguas() async {
        guard let ultima = filas?.last?.id, !cargandoMas else { return }
        cargandoMas = true
        error = nil
        defer { cargandoMas = false }
        do {
            let mas = try await repo.historial(antesDe: ultima)
            filas = (filas ?? []) + mas
            hayMas = mas.count == ReunionesTablero.tandaLlamadas
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron cargar más llamadas.")
        }
    }
}

struct LlamadasPestana: View {
    @ObservedObject var modelo: HistorialLlamadasModelo
    let yo: Int?
    let hoy: String
    @Binding var filtro: ReunionesTablero.FiltroLlamadas
    let onAbrir: (LlamadaHistorial) -> Void

    var body: some View {
        if modelo.encendidas == false {
            NotaDeReunion(texto: "Las llamadas están apagadas. Dirección las prende en Centro de control, en Empresa.")
        }
        if let filas = modelo.filas {
            if let error = modelo.error { NxErrorBlock(message: error, onRetry: reintentar) }
            if filas.isEmpty {
                NxEmptyState(
                    title: "Aún no hay llamadas",
                    subtitle: "Se llama desde el chat o desde el perfil de una persona. Cada llamada deja aquí su minuta.",
                    systemImage: "phone"
                )
            } else {
                lista(filas)
            }
        } else if let error = modelo.error {
            NxEmptyState(title: error, subtitle: "", systemImage: "phone", actionLabel: "Reintentar", onAction: reintentar)
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 72)
        }
    }

    private func reintentar() { Task { await modelo.cargar() } }

    @ViewBuilder
    private func lista(_ filas: [LlamadaHistorial]) -> some View {
        NxEncabezadoDeModulo(
            pastillas: ReunionesTablero.filtrosDeLlamadas(filas, elegido: filtro).map { c in
                PastillaDeConsulta(etiqueta: c.filtro.etiqueta, conteo: c.cuantas, seleccionada: c.filtro == filtro) { filtro = c.filtro }
            },
            comoMenu: true
        )
        ForEach(ReunionesTablero.porDia(filas.filter(filtro.pasa), hoy: hoy) { ReunionesTablero.diaDeLlamada($0.inicio) }) { dia in
            NxAgrupada(titulo: dia.titulo) {
                ForEach(Array(dia.filas.enumerated()), id: \.element.id) { i, f in
                    if i > 0 { NxAgrupadaDivisor() }
                    FilaConSello(
                        medio: selloDeLlamada(f),
                        titulo: ReunionesTablero.tituloDeLlamada(f, yo: yo),
                        linea: ReunionesTablero.lineaDeLlamada(f),
                        insignia: ReunionesTablero.insigniaDeLlamada(f),
                        hora: ReunionesTablero.horaDeLlamada(f.inicio),
                        onAbrir: { onAbrir(f) }
                    )
                    .accessibilityIdentifier("llamada-fila-\(f.id)")
                }
            }
        }
        if modelo.hayMas {
            NxSecondaryButton("Ver más antiguas", loading: modelo.cargandoMas, enabled: !modelo.cargandoMas, fullWidth: true) {
                Task { await modelo.masAntiguas() }
            }
        }
    }
}

private func selloDeLlamada(_ f: LlamadaHistorial) -> String { f.origen == "REUNION" ? "VIDEO" : "LLAMADA" }

/// Una llamada de cerca: quiénes, si contestaron, y volver a llamar o ver su minuta.
struct HojaLlamada: View {
    let f: LlamadaHistorial
    let yo: Int?
    let hoy: String
    /// Las llamadas están encendidas y este teléfono no está en otra.
    let puedeLlamar: Bool
    let onCerrar: () -> Void
    let onLlamar: ([Int], Bool) -> Void
    let onVerReunion: (Int) -> Void

    private var aQuien: [Int] { puedeLlamar ? ReunionesTablero.aQuienRegresar(f, yo: yo) : [] }
    private var reunion: Int? { f.contestadaAt == nil ? nil : f.meetingId }
    private var icono: String { f.video == true ? "video" : "phone" }

    var body: some View {
        NxSheet(title: "Llamada", cancelLabel: "Cerrar", size: .alta, pieAlto: pieAlto, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                HStack(alignment: .center, spacing: 12) {
                    SelloReunion(medio: selloDeLlamada(f), lado: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ReunionesTablero.deQueLlamada(f)).font(NxType.labelLarge).foregroundStyle(NxColors.muted)
                        Text(ReunionesTablero.tituloDeLlamada(f, yo: yo))
                            .font(NxType.titleMedium)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    ChipDeReunion(insignia: ReunionesTablero.insigniaDeLlamada(f))
                }
                Text(ReunionesTablero.lineaCompletaDeLlamada(f, hoy: hoy)).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                if let motivo = f.motivo?.nilSiVacio {
                    Text(motivo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                }
                quienes
                if f.contestadaAt == nil, !ReunionesTablero.viva(f) {
                    Text("Nadie contestó, así que no tiene minuta.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                }
            }
        }
        .safeAreaInset(edge: .bottom) { pie }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-llamada")
    }

    @ViewBuilder
    private var quienes: some View {
        let personas = f.personas ?? []
        if !personas.isEmpty {
            NxAgrupada(titulo: "Quiénes") {
                ForEach(Array(personas.enumerated()), id: \.offset) { i, p in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(titulo: p.nombre?.nilSiVacio ?? "Alguien", leading: {
                        NxAvatar(nombre: p.nombre ?? "", url: p.foto, size: 32, estilo: .persona)
                    }, trailing: {
                        ChipDeReunion(insignia: ReunionesTablero.estadoEnLlamada(p.estado))
                    })
                }
            }
        }
    }

    private var pieAlto: CGFloat { CGFloat([reunion != nil, !aQuien.isEmpty].filter { $0 }.count) * 62 }

    @ViewBuilder
    private var pie: some View {
        if reunion != nil || !aQuien.isEmpty {
            VStack(spacing: 8) {
                if let reunion {
                    NxPrimaryButton(f.minuta == "POR_APROBAR" ? "Revisar la minuta" : "Ver la reunión") { onVerReunion(reunion) }
                }
                if !aQuien.isEmpty {
                    if reunion == nil {
                        NxPrimaryButton("Volver a llamar", systemImage: icono) { onLlamar(aQuien, f.video == true) }
                    } else {
                        NxSecondaryButton("Volver a llamar", systemImage: icono, fullWidth: true) { onLlamar(aQuien, f.video == true) }
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .background(NxColors.elevada)
        }
    }
}
