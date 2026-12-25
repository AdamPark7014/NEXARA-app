import SwiftUI

/// Las solicitudes entre compañeros de quien mira, y la que está mandando o contestando.
@MainActor
final class SolicitudesCompanerosModelo: ObservableObject {
    @Published private(set) var recibidas: [SolicitudCompanero] = []
    @Published private(set) var enviadas: [SolicitudCompanero] = []
    /// nil = todavía no se leen.
    @Published private(set) var companeros: [CompaneroDeSolicitud]?
    @Published private(set) var ocupado = false
    @Published var error: String?
    @Published var aviso: String?

    private let repo = SolicitudesCompanerosRepository.shared

    /// Si falla, Actividades se ve como siempre y se queda lo que ya se veía: esto es un extra.
    func cargar() async {
        guard let r = try? await repo.mias() else { return }
        recibidas = r.received ?? []
        enviadas = r.sent ?? []
    }

    func cargarCompaneros() async {
        error = nil
        do {
            companeros = try await repo.companeros()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo leer la lista de compañeros")
        }
    }

    /// `true` si se mandó.
    func pedir(a para: CompaneroDeSolicitud, titulo: String, detalle: String) async -> Bool {
        let nota = detalle.trimmingCharacters(in: .whitespacesAndNewlines)
        return await enviar(fallo: "No se pudo enviar. Lo que escribiste sigue aquí.", listo: "Solicitud enviada a \(para.nombre ?? "").") {
            try await self.repo.pedir(a: para.id, titulo: titulo.trimmingCharacters(in: .whitespacesAndNewlines), detalle: nota.isEmpty ? nil : nota)
        }
    }

    func cancelar(_ s: SolicitudCompanero) async {
        _ = await enviar(fallo: "No se pudo cancelar", listo: "Solicitud cancelada.") { try await self.repo.cancelar(s.id) }
    }

    func aceptar(_ s: SolicitudCompanero) async -> Bool {
        await enviar(fallo: "No se pudo aceptar", listo: "Aceptada: ya está entre tus actividades.") { try await self.repo.aceptar(s.id) }
    }

    func rechazar(_ s: SolicitudCompanero, motivo: String) async -> Bool {
        await enviar(fallo: "No se pudo rechazar", listo: "Solicitud rechazada.") {
            try await self.repo.rechazar(s.id, motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
        }
    }

    private func enviar(fallo: String, listo: String, _ accion: () async throws -> Void) async -> Bool {
        guard !ocupado else { return false }
        ocupado = true
        error = nil
        aviso = nil
        defer { ocupado = false }
        do {
            try await accion()
            aviso = listo
            await cargar()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: fallo)
            await cargar()
            return false
        }
    }
}

/// El bloque de «Mis actividades»: pedirle algo a un compañero y ver en qué van las solicitudes de uno y otro lado. Android
/// `SolicitudesCompaneros.kt`.
struct SolicitudesCompanerosBloque<Antes: View, Despues: View>: View {
    private enum Hoja: Int, Identifiable {
        case pedir, ver
        var id: Int { rawValue }
    }

    let refreshToken: Int
    let onOpenActivity: (Int) -> Void
    /// Se aceptó una: la cola de actividades cambió.
    let onCambio: () -> Void
    /// Renglones de la misma lista, antes y después: todo lo de vez en cuando va en una sola.
    @ViewBuilder let antes: () -> Antes
    @ViewBuilder let despues: () -> Despues

    @StateObject private var modelo = SolicitudesCompanerosModelo()
    @State private var hoja: Hoja?

    var body: some View {
        let hay = !modelo.recibidas.isEmpty || !modelo.enviadas.isEmpty
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            if hoja == nil, let aviso = modelo.aviso {
                MoreAvisoHecho(mensaje: aviso) { modelo.aviso = nil }
            }
            NxAgrupada(vidrio: true) {
                antes()
                fila("usuarios", titulo: "Pedirle algo a un compañero", subtitulo: "Si acepta, la actividad queda a su nombre") {
                    abrir(.pedir)
                    Task { await modelo.cargarCompaneros() }
                }
                if hay {
                    NxAgrupadaDivisor()
                    fila(
                        "chat",
                        titulo: "Solicitudes entre compañeros",
                        subtitulo: SolicitudesCompanerosRules.resumen(recibidas: modelo.recibidas, enviadas: modelo.enviadas)
                    ) { abrir(.ver) }
                }
                despues()
            }
        }
        .padding(.top, NxSpacing.xs)
        .task(id: refreshToken) { await modelo.cargar() }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .pedir:
                HojaPedirAlCompanero(modelo: modelo) { hoja = nil }
            case .ver:
                HojaSolicitudes(
                    modelo: modelo,
                    onOpenActivity: { id in
                        hoja = nil
                        onOpenActivity(id)
                    },
                    onCambio: onCambio,
                    onCerrar: { hoja = nil }
                )
            }
        }
    }

    private func fila(_ dibujo: String, titulo: String, subtitulo: String, _ accion: @escaping () -> Void) -> some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            NxFilaMaqueta(.dibujo(dibujo), titulo: titulo, subtitulo: subtitulo)
        }
        .buttonStyle(NxPressableStyle())
    }

    private func abrir(_ cual: Hoja) {
        modelo.error = nil
        modelo.aviso = nil
        hoja = cual
    }
}

private struct HojaPedirAlCompanero: View {
    @ObservedObject var modelo: SolicitudesCompanerosModelo
    let onCerrar: () -> Void

    @State private var para: CompaneroDeSolicitud?
    @State private var eligiendo = false
    @State private var buscar = ""
    @State private var titulo = ""
    @State private var detalle = ""

    var body: some View {
        if eligiendo { elegir } else { formulario }
    }

    private var formulario: some View {
        let falta = SolicitudesCompanerosRules.faltaPedir(para: para, titulo: titulo)
        return NxSheet(
            title: "Pedirle algo a un compañero",
            actionLabel: "Enviar",
            actionEnabled: falta == nil && !modelo.ocupado,
            actionLoading: modelo.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: onCerrar,
            onAction: {
                guard let para else { return }
                Task { if await modelo.pedir(a: para, titulo: titulo, detalle: detalle) { onCerrar() } }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text("Si acepta, la actividad queda a su nombre y tú la sigues.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                ErrorEnHoja(texto: modelo.error)
                NxFormGroup {
                    NxFila(titulo: para?.nombre ?? "Elige a quién", subtitulo: para?.puesto, chevron: true, onClick: {
                        eligiendo = true
                        if modelo.companeros == nil { Task { await modelo.cargarCompaneros() } }
                    })
                }
                CampoDelineado(etiqueta: "¿Qué le pides?", texto: $titulo, habilitado: !modelo.ocupado, maxLargo: 200)
                CampoDelineado(
                    etiqueta: "Cuándo, dónde y qué hace falta (opcional)", texto: $detalle, multilinea: true, minLineas: 3,
                    habilitado: !modelo.ocupado, maxLargo: 2000
                )
            }
        }
    }

    private var elegir: some View {
        NxSheet(title: "¿A quién?", cancelLabel: "Volver", size: .alta, onCancel: { eligiendo = false }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let lista = modelo.companeros {
                    NxSearchField(text: $buscar, placeholder: "Nombre o puesto")
                    hallados(SolicitudesCompanerosRules.buscar(lista, buscar))
                } else if let error = modelo.error {
                    NxErrorState(message: error, retry: { Task { await modelo.cargarCompaneros() } })
                } else {
                    NxSkeletonList(itemCount: 6, itemHeight: 56)
                }
            }
        }
    }

    @ViewBuilder
    private func hallados(_ lista: [CompaneroDeSolicitud]) -> some View {
        if lista.isEmpty {
            Text("Nadie con esa búsqueda.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
        } else {
            NxFormGroup {
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, c in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: c.nombre ?? "", subtitulo: c.puesto, onClick: {
                        para = c
                        eligiendo = false
                    })
                }
            }
        }
    }
}

private struct HojaSolicitudes: View {
    @ObservedObject var modelo: SolicitudesCompanerosModelo
    let onOpenActivity: (Int) -> Void
    let onCambio: () -> Void
    let onCerrar: () -> Void

    @State private var rechazando: Int?
    @State private var motivo = ""

    var body: some View {
        NxSheet(title: "Solicitudes entre compañeros", cancelLabel: "Cerrar", size: .alta, dismissDisabled: modelo.ocupado, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                if let aviso = modelo.aviso {
                    Text(aviso).font(NxType.bodyMedium).foregroundStyle(NxTone.success.fg).fixedSize(horizontal: false, vertical: true)
                }
                if !modelo.recibidas.isEmpty { titulo("Te pidieron") }
                ForEach(modelo.recibidas) { s in
                    FichaDeSolicitud(solicitud: s, recibida: true, onOpenActivity: onOpenActivity) { contestar(s) }
                }
                if !modelo.enviadas.isEmpty { titulo("Pediste") }
                ForEach(modelo.enviadas) { s in
                    FichaDeSolicitud(solicitud: s, recibida: false, onOpenActivity: onOpenActivity) {
                        NxTextButton("Cancelar solicitud", tint: NxColors.dangerText) { Task { await modelo.cancelar(s) } }
                            .disabled(modelo.ocupado)
                    }
                }
            }
        }
    }

    private func titulo(_ texto: String) -> some View {
        Text(texto).font(NxType.titleSmall).foregroundStyle(NxColors.muted).accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder
    private func contestar(_ s: SolicitudCompanero) -> some View {
        if rechazando == s.id {
            CampoDelineado(etiqueta: "¿Por qué no puedes?", texto: $motivo, multilinea: true, minLineas: 2, habilitado: !modelo.ocupado, maxLargo: 500)
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Volver", fullWidth: true) { rechazando = nil }
                NxPrimaryButton("Rechazar", enabled: !modelo.ocupado && SolicitudesCompanerosRules.faltaRechazar(motivo) == nil) {
                    Task { if await modelo.rechazar(s, motivo: motivo) { rechazando = nil } }
                }
            }
        } else {
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Rechazar", enabled: !modelo.ocupado, fullWidth: true) {
                    motivo = ""
                    rechazando = s.id
                }
                NxPrimaryButton("Aceptar", enabled: !modelo.ocupado) {
                    Task { if await modelo.aceptar(s) { onCambio() } }
                }
            }
        }
    }
}

/// Una solicitud; `acciones` solo sale mientras nadie la contesta.
private struct FichaDeSolicitud<Acciones: View>: View {
    let solicitud: SolicitudCompanero
    let recibida: Bool
    let onOpenActivity: (Int) -> Void
    @ViewBuilder let acciones: () -> Acciones

    private var quienYCuando: String {
        let otro = recibida ? solicitud.fromUser : solicitud.toUser
        return [otro?.nombre, NxFormat.parseISO(solicitud.createdAt).map { NxFormat.day($0) }].compactMap { $0 }.joined(separator: " · ")
    }

    var body: some View {
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(solicitud.title ?? "").font(NxType.titleSmall).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                Text(quienYCuando).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                if let detalle = solicitud.description, !detalle.isEmpty {
                    Text(detalle).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                }
                NxStatusChip(text: SolicitudesCompanerosRules.estado(solicitud), tone: SolicitudesCompanerosRules.tono(solicitud, recibida: recibida))
                if let motivo = solicitud.rejectReason, !motivo.isEmpty {
                    Text("Motivo: \(motivo)").font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                }
                if SolicitudesCompanerosRules.pendiente(solicitud) {
                    acciones()
                } else if let actividad = solicitud.activity {
                    NxTextButton("Ver \(actividad.anNumber ?? "la actividad")") { onOpenActivity(actividad.id) }
                }
            }
        }
    }
}
