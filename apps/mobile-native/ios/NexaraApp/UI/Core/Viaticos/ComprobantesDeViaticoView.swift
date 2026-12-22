import SwiftUI

// Los comprobantes de un viático dentro de la app (Adam, 21-12-2026: «permíteme ver el comprobante embebido»): la lista de
// tickets con sus papeles, el visor de fotos y PDF, y corregir, quitar o juntar mientras nadie los haya revisado. La usan la
// hoja de quien gastó y el detalle de quien revisa; qué se puede hacer con cada ticket lo dice la API.
// Espejo de `ComprobantesDeViatico.kt` (Android).

/// Los papeles de un gasto a pantalla completa. Uno se abre directo; varios, desde una lista corta.
struct VisorDeComprobantes: View {
    let archivos: [String]
    let titulo: String

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if archivos.count == 1 {
                    ComprobanteAbierto(url: archivos[0], titulo: titulo, numero: 1)
                } else {
                    List(Array(archivos.enumerated()), id: \.offset) { indice, url in
                        NavigationLink {
                            ComprobanteAbierto(url: url, titulo: titulo, numero: indice + 1)
                        } label: {
                            Label(
                                ComprobacionTicketsReglas.esPdf(url) ? "Papel \(indice + 1) (PDF)" : "Papel \(indice + 1) (foto)",
                                systemImage: ComprobacionTicketsReglas.esPdf(url) ? "doc.richtext" : "photo"
                            )
                        }
                    }
                    .navigationTitle(titulo)
                    .navigationBarTitleDisplayMode(.inline)
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
            }
        }
    }
}

/// Se baja con la sesión y se abre en Vista Rápida: acercar, guardar y compartir incluidos.
private struct ComprobanteAbierto: View {
    let url: String
    let titulo: String
    let numero: Int

    @State private var archivo: URL?
    @State private var error: String?

    var body: some View {
        Group {
            if let archivo {
                DocumentoScreen(titulo: titulo, url: archivo)
            } else if let error {
                ContentUnavailableView("No se pudo abrir el comprobante", systemImage: "doc", description: Text(error))
            } else {
                ProgressView("Abriendo el comprobante…")
            }
        }
        .navigationTitle(titulo)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: url) { await abrir() }
    }

    @MainActor
    private func abrir() async {
        guard archivo == nil else { return }
        error = nil
        do {
            let datos = try await AuthenticatedAssetLoader.shared.data(for: url)
            archivo = try NxArchivoTemporal.escribir(
                datos,
                nombre: ComprobacionTicketsReglas.nombreArchivo(url, numero: numero),
                extensionPorOmision: ""
            )
        } catch let ApiError.http(code, _) where code == 404 || code == 410 {
            error = "El archivo ya no está en el servidor."
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo descargar") }
        }
    }
}

/// La foto en chico; un PDF se anuncia con su icono. Tocarla abre el visor.
struct MiniaturaDeComprobante: View {
    let url: String
    let descripcion: String
    let onAbrir: () -> Void

    var body: some View {
        Button(action: onAbrir) {
            if ComprobacionTicketsReglas.esPdf(url) {
                Label("Ver el PDF", systemImage: "doc.richtext")
                    .font(NxType.bodyMedium.weight(.medium))
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            } else {
                AuthenticatedImage(url: url, contentMode: .fit)
                    .frame(maxWidth: .infinity)
                    .frame(height: 180)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(descripcion)
        .accessibilityHint("Abre el comprobante")
    }
}

/// El detalle del viático: los comprobantes con su foto, para quien revisa y para quien gastó. Sin permiso o sin tickets, no sale.
struct BloqueComprobantesView: View {
    let viaticoId: Int
    /// Cambia con cada lectura del viático: se vuelve a leer con él.
    let lectura: Int
    let onCambio: () -> Void

    @State private var datos: ComprobacionViatico?
    @State private var error: String?
    @State private var hecho: String?
    @State private var ocupado = false
    /// Con cuál se repite la foto suelta: se contesta antes de aprobarla.
    @State private var fotoRepetida: String?

    private let repo = ComprobacionTicketsRepository.shared

    var body: some View {
        Group {
            if let datos, !datos.tickets.isEmpty || !(datos.fotoDeAntes ?? "").isEmpty {
                NxPanelShell {
                    VStack(alignment: .leading, spacing: NxSpacing.m) {
                        NxSectionHeader(title: "Comprobantes")
                        if let desglose = datos.avance.desglose {
                            Text(desglose)
                                .font(NxType.bodyLarge.weight(.semibold))
                                .foregroundStyle(NxColors.fg)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        if let mensaje = datos.avance.mensaje {
                            Text(mensaje)
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.fg)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        if let hecho {
                            Text(hecho).font(NxType.bodyMedium).foregroundStyle(NxColors.successText)
                        }
                        if let error { NxErrorBlock(message: error) }
                        if let foto = datos.fotoDeAntes, !foto.isEmpty {
                            FotoDeAntes(url: foto, viaticoId: viaticoId, puedeRegistrar: datos.puedeRegistrarFoto, ocupado: ocupado, repetida: $fotoRepetida, onCambiar: cambiar)
                        }
                        ListaDeComprobantes(datos: datos, ocupado: ocupado, onCambiar: cambiar)
                    }
                }
            } else if datos == nil, let error {
                NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
            } else {
                // Algo que pintar mientras llega: sin vista, `.task` no arranca.
                Color.clear.frame(height: 0)
            }
        }
        .task(id: lectura) { await cargar() }
    }

    private func cargar() async {
        // La demostración no trae tickets.
        if DemoMode.isActive { return }
        do {
            datos = try await repo.comprobacion(viaticoId: viaticoId)
            error = nil
        } catch ApiError.http(403, _) {
            // Su rol no ve la comprobación de otros: el bloque no sale.
            datos = nil
            error = nil
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudieron cargar los comprobantes") }
        }
    }

    private func cambiar(_ cambio: CambioDeTicket) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        hecho = nil
        Task {
            do {
                datos = try await repo.cambiar(cambio, viaticoId: viaticoId)
                hecho = cambio.hecho
                ocupado = false
                onCambio()
            } catch {
                let texto = error.toUserMessage(fallback: "No se pudo cambiar el ticket")
                if case .aprobarFoto = cambio, ComprobacionTicketsReglas.preguntaMismoGasto(error) {
                    fotoRepetida = texto
                    ocupado = false
                    return
                }
                // Quizá alguien lo revisó mientras tanto: se enseña cómo quedó.
                if let ahora = try? await repo.comprobacion(viaticoId: viaticoId) { datos = ahora }
                self.error = texto
                ocupado = false
            }
        }
    }
}

/// Los viáticos de antes traen una sola foto sin importe: la IA lee el total y quien revisa lo aprueba, lo corrige o rechaza la foto (22-12-2026).
private struct FotoDeAntes: View {
    let url: String
    let viaticoId: Int
    let puedeRegistrar: Bool
    let ocupado: Bool
    /// Con cuál se repite, si la API preguntó al aprobar.
    @Binding var repetida: String?
    let onCambiar: (CambioDeTicket) -> Void

    @State private var total = ""
    @State private var leyendo = false
    @State private var lectura: LecturaDeFoto?
    @State private var abierta = false
    @State private var rechazando = false

    private var centavos: Int { Dinero.parsearCentavos(total) ?? 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            Text(puedeRegistrar
                 ? "Este viático trae una foto suelta, sin importe registrado. La IA lee el total: revísalo contra la foto."
                 : "Este viático trae una foto suelta, sin importe registrado. Administración la revisa.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            MiniaturaDeComprobante(url: url, descripcion: "Foto del gasto") { abierta = true }
            if puedeRegistrar {
                CampoImporte(
                    titulo: "Total del ticket",
                    crudo: $total,
                    ayuda: ComprobacionTicketsReglas.notaDeLectura(leyendo: leyendo, lectura: lectura, centavos: centavos),
                    error: nil
                )
                HStack(spacing: NxSpacing.m) {
                    NxSecondaryButton("Rechazar", enabled: !ocupado, fullWidth: true, tint: NxColors.dangerText) { rechazando = true }
                    NxPrimaryButton("Aprobar", loading: ocupado, enabled: !ocupado && centavos > 0) {
                        onCambiar(.aprobarFoto(viaticoId: viaticoId, centavos: centavos))
                    }
                }
            }
        }
        .task(id: url) { await leer() }
        .sheet(isPresented: $abierta) { VisorDeComprobantes(archivos: [url], titulo: "Foto del gasto") }
        .confirmationDialog(
            "¿Es el mismo ticket?",
            isPresented: Binding(get: { repetida != nil }, set: { if !$0 { repetida = nil } }),
            titleVisibility: .visible,
            presenting: repetida
        ) { aviso in
            Button("Es el mismo: rechazar", role: .destructive) {
                onCambiar(.rechazarFoto(viaticoId: viaticoId, motivo: ComprobacionTicketsReglas.motivoDeRepetido(aviso)))
            }
            Button("Es otro gasto: aprobar") { onCambiar(.aprobarFoto(viaticoId: viaticoId, centavos: centavos, distinto: true)) }
            Button("Volver", role: .cancel) {}
        } message: { aviso in
            Text(aviso)
        }
        .sheet(isPresented: $rechazando) {
            HojaRechazarComprobante(titulo: "Rechazar la foto", detalle: "Quien gastó tendrá que subir otra.", onCancelar: { rechazando = false }) { motivo in
                rechazando = false
                onCambiar(.rechazarFoto(viaticoId: viaticoId, motivo: motivo))
            }
        }
    }

    private func leer() async {
        guard puedeRegistrar, lectura == nil, !leyendo else { return }
        leyendo = true
        let leida = await ComprobacionTicketsRepository.shared.leerFoto(viaticoId: viaticoId)
        leyendo = false
        guard !Task.isCancelled else { return }
        lectura = leida
        // Lo que ya escribió quien revisa no lo pisa una lectura que llega después.
        if let importe = leida.importe, total.isEmpty { total = Dinero.textoApi(Dinero.deApi(importe)) }
    }
}

/// El motivo de un rechazo, que lee quien subió el ticket.
private struct HojaRechazarComprobante: View {
    let titulo: String
    let detalle: String
    let onCancelar: () -> Void
    let onRechazar: (String) -> Void

    @State private var motivo = ""

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: "Rechazar",
            actionEnabled: ComprobacionTicketsReglas.motivoValido(motivo),
            disabledReason: "Escribe el motivo",
            onCancel: onCancelar,
            onAction: { onRechazar(motivo.trimmingCharacters(in: .whitespacesAndNewlines)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(detalle)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxOutlinedCampo(
                    label: "Motivo del rechazo",
                    text: $motivo,
                    multiline: true,
                    minLines: 2,
                    fondoEtiqueta: NxColors.surface
                )
            }
        }
    }
}

/// La lista de gastos con sus papeles y lo que se puede hacer con cada uno.
struct ListaDeComprobantes: View {
    let datos: ComprobacionViatico
    let ocupado: Bool
    let onCambiar: (CambioDeTicket) -> Void

    @State private var viendo: TicketComprobacion?
    @State private var corrigiendo: TicketComprobacion?
    @State private var quitando: TicketComprobacion?
    @State private var rechazando: TicketComprobacion?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            ForEach(ComprobacionTicketsReglas.gastos(datos.tickets)) { gasto in
                Rectangle().fill(NxColors.border).frame(height: 1)
                fila(gasto)
            }
        }
        .sheet(item: $viendo) { t in
            VisorDeComprobantes(
                archivos: [t.fotoUrl ?? ""],
                titulo: "\(ComprobacionTicketsReglas.nombre(t)) · \(ComprobacionTicketsReglas.pesos(t.monto))"
            )
        }
        .sheet(item: $corrigiendo) { t in
            HojaCorregirImporte(ticket: t, onCancelar: { corrigiendo = nil }) { centavos in
                corrigiendo = nil
                onCambiar(.corregir(id: t.id, centavos: centavos))
            }
        }
        .sheet(item: $rechazando) { t in
            HojaRechazarComprobante(
                titulo: "Rechazar ticket",
                detalle: "\(ComprobacionTicketsReglas.nombre(t)) · \(ComprobacionTicketsReglas.pesos(t.monto))",
                onCancelar: { rechazando = nil }
            ) { motivo in
                rechazando = nil
                onCambiar(.rechazar(id: t.id, motivo: motivo))
            }
        }
        .confirmationDialog(
            "¿Quitar este ticket?",
            isPresented: Binding(get: { quitando != nil }, set: { if !$0 { quitando = nil } }),
            titleVisibility: .visible,
            presenting: quitando
        ) { t in
            Button("Quitar", role: .destructive) { onCambiar(.quitar(id: t.id)) }
            Button("Cancelar", role: .cancel) { quitando = nil }
        } message: { t in
            Text("\(ComprobacionTicketsReglas.nombre(t)) por \(ComprobacionTicketsReglas.pesos(t.monto)) deja de contar en este viático.")
        }
    }

    @ViewBuilder
    private func fila(_ gasto: ComprobacionTicketsReglas.Gasto) -> some View {
        let t = gasto.ticket
        let estado = ComprobacionTicketsReglas.estado(t.estado)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(ComprobacionTicketsReglas.pesos(t.monto))
                    .font(NxType.bodyLarge.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                Text(ComprobacionTicketsReglas.nombre(t))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                Spacer()
                NxStatusChip(text: estado.texto, tone: estado.tono)
            }
            if let folio = t.folio, !folio.isEmpty {
                Text("Núm. \(folio)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            if let nota = ComprobacionTicketsReglas.nota(t) {
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle((t.estado ?? "").uppercased() == "RECHAZADO" ? NxColors.dangerText : NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let url = t.fotoUrl, !url.isEmpty {
                MiniaturaDeComprobante(url: url, descripcion: "Foto del ticket de \(ComprobacionTicketsReglas.nombre(t))") { viendo = t }
            }
            if t.puedeCorregir || t.puedeQuitar {
                HStack(spacing: NxSpacing.m) {
                    if t.puedeCorregir { accion("Corregir importe") { corrigiendo = t } }
                    if t.puedeQuitar { accion("Quitar") { quitando = t } }
                }
            }
            // Con la foto a la vista: antes solo se podía desde la mesa, sin verla (22-12-2026).
            if t.puedeAprobar {
                HStack(spacing: NxSpacing.m) {
                    NxSecondaryButton("Rechazar", enabled: !ocupado, fullWidth: true, tint: NxColors.dangerText) { rechazando = t }
                    NxPrimaryButton("Aprobar", enabled: !ocupado) { onCambiar(.aprobar(id: t.id)) }
                }
            }
            if let pregunta = ComprobacionTicketsReglas.pregunta(t, datos.tickets) {
                Text(pregunta)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: NxSpacing.m) {
                    accion("Es el mismo gasto") { onCambiar(.mismoGasto(id: t.id, otroId: t.mismoGastoQue)) }
                    if datos.puedeRevisar { accion("Son dos gastos") { onCambiar(.otroGasto(id: t.id)) } }
                }
            }
            ForEach(gasto.respaldos) { r in
                respaldo(r)
            }
        }
    }

    @ViewBuilder
    private func respaldo(_ r: TicketComprobacion) -> some View {
        let comercio = (r.comercio ?? "").isEmpty ? "" : " (\(r.comercio ?? ""))"
        VStack(alignment: .leading, spacing: 2) {
            Text("Otro papel del mismo gasto\(comercio): no se suma.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: NxSpacing.m) {
                if let url = r.fotoUrl, !url.isEmpty {
                    Button(ComprobacionTicketsReglas.esPdf(url) ? "Ver PDF" : "Ver foto") { viendo = r }
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: 44)
                }
                if r.puedeSeparar { accion("Es otro gasto") { onCambiar(.otroGasto(id: r.id)) } }
                if r.puedeQuitar { accion("Quitar") { quitando = r } }
            }
        }
        .padding(.leading, 12)
    }

    private func accion(_ texto: String, _ hacer: @escaping () -> Void) -> some View {
        Button(texto, action: hacer)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.brandText)
            .frame(minHeight: 44)
            .disabled(ocupado)
    }
}

/// Corregir el total de un ticket sin revisar.
private struct HojaCorregirImporte: View {
    let ticket: TicketComprobacion
    let onCancelar: () -> Void
    let onGuardar: (Int) -> Void

    @State private var total: String

    init(ticket: TicketComprobacion, onCancelar: @escaping () -> Void, onGuardar: @escaping (Int) -> Void) {
        self.ticket = ticket
        self.onCancelar = onCancelar
        self.onGuardar = onGuardar
        _total = State(initialValue: Dinero.textoApi(Dinero.deApi(ticket.monto)))
    }

    private var centavos: Int { Dinero.parsearCentavos(total) ?? 0 }

    var body: some View {
        NxSheet(
            title: "Corregir importe",
            actionLabel: "Guardar",
            actionEnabled: centavos > 0,
            disabledReason: "Escribe el total del ticket",
            onCancel: onCancelar,
            onAction: { onGuardar(centavos) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Escribe el total que dice el ticket. Administración lo revisa contra la foto.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                CampoImporte(titulo: "Total del ticket", crudo: $total, ayuda: nil, error: nil)
            }
        }
    }
}
