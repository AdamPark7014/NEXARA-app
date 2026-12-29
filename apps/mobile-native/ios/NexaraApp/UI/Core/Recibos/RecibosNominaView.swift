import SwiftUI

/// «Mis recibos de nómina» (Perfil → Mi nómina): lo que dirección emitió a esta persona, con lo que falta por firmar
/// primero. Cada fila abre el recibo (`ReciboNominaDetalleView`).
///
/// Estados: cargando, vacío, error (con «Reintentar»), sin conexión y sin permiso (el API contesta solo con lo propio, así
/// que «sin permiso» llega como el mensaje del servidor).
struct RecibosNominaView: View {
    @State private var datos: MisRecibosNomina?
    @State private var falla: String?
    @State private var avisoStale: String?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let datos {
                    contenido(datos)
                } else if let falla {
                    NxErrorState(
                        title: NxEstadoDeRed.esSinConexion(falla) ? "Sin conexión" : "No se pudieron cargar tus recibos",
                        message: falla,
                        systemImage: NxEstadoDeRed.esSinConexion(falla) ? "wifi.slash" : "icloud.slash",
                        retry: { Task { await cargar() } }
                    )
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 72)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        .task { await cargar() }
        // Al volver de un recibo (firmado, anulado…) la lista se pone al día.
        .onAppear {
            if datos != nil { Task { await cargar() } }
        }
    }

    @ViewBuilder
    private func contenido(_ d: MisRecibosNomina) -> some View {
        let todos = RecibosNominaRules.ordenar(d.items)
        let porFirmar = todos.filter { RecibosNominaRules.estado($0) == .pendienteFirma }
        let anteriores = todos.filter { RecibosNominaRules.estado($0) != .pendienteFirma }
        if let avisoStale {
            NxStaleBanner(message: avisoStale, retry: { Task { await cargar() } })
        }
        if todos.isEmpty {
            NxEmptyState(
                title: "Aún no tienes recibos",
                subtitle: "Cuando te paguen la nómina, aquí aparece tu recibo para que lo revises y lo firmes.",
                systemImage: "doc.text"
            )
        } else {
            if !porFirmar.isEmpty {
                NxSectionHeader(title: "Por firmar · \(NxFormat.integer(porFirmar.count))")
                    .padding(.top, NxSpacing.xs)
                grupo(porFirmar)
            }
            if !anteriores.isEmpty {
                NxSectionHeader(title: porFirmar.isEmpty ? "Tus recibos" : "Anteriores")
                    .padding(.top, NxSpacing.xs)
                grupo(anteriores)
            }
        }
    }

    private func grupo(_ recibos: [ReciboNomina]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(recibos.enumerated()), id: \.element.id) { indice, recibo in
                if indice > 0 { NxInsetDivider() }
                NavigationLink {
                    ReciboNominaDetalleView(reciboId: recibo.id, onCambio: { Task { await cargar() } })
                        .nxBrandNavBar(title: recibo.folio ?? "Recibo")
                } label: {
                    ReciboFilaLista(recibo: recibo)
                }
                .buttonStyle(NxPressableStyle())
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .nxCardSurface()
    }

    private func cargar() async {
        do {
            let r = try await RecibosNominaRepository.shared.mios()
            datos = r
            falla = nil
            avisoStale = nil
        } catch is CancellationError {
            return
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar tus recibos")
            // Con la lista ya en pantalla, un refresco fallido avisa y no la borra.
            if datos == nil { falla = mensaje } else { avisoStale = mensaje }
        }
    }
}

/// Una fila de la lista: las fechas y el folio a la izquierda; el total y el estado a la derecha.
struct ReciboFilaLista: View {
    let recibo: ReciboNomina

    var body: some View {
        let estado = RecibosNominaRules.estado(recibo)
        let periodo = RecibosNominaRules.periodoCorto(inicio: recibo.semana, fin: recibo.fin)
        HStack(spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 4) {
                Text(periodo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if let folio = recibo.folio, !folio.isEmpty {
                    Text(folio)
                        .font(NxV2Type.nota)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 4) {
                NxDinero.texto(
                    RecibosNominaRules.dinero(recibo.total),
                    fuente: NxV2Type.cuerpoFuerte,
                    centavos: NxFont.texto(13, weight: .semibold, relativeTo: .footnote)
                )
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                NxStatusChip(text: estado.etiqueta, tone: estado.tono)
            }
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(minHeight: NxMetrics.minTap + 12)
        .background(NxColors.card)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            "Recibo \(recibo.folio ?? ""), \(periodo), \(RecibosNominaRules.dinero(recibo.total)), \(estado.etiqueta)"
        )
        .accessibilityHint("Abrir el recibo")
    }
}

/// El renglón de Perfil: «Mis recibos de nómina», con cuántos faltan por firmar.
struct PerfilFilaRecibos: View {
    /// `nil` = aún no se sabe (cargando o sin señal): la fila se pinta igual, sin número.
    let porFirmar: Int?

    var body: some View {
        NavigationLink {
            RecibosNominaView()
                .nxBrandNavBar(title: "Mis recibos de nómina")
        } label: {
            NxFila(
                titulo: "Mis recibos de nómina",
                subtitulo: subtitulo,
                chevron: true,
                trailing: {
                    if let n = porFirmar, n > 0 {
                        NxStatusChip(text: "\(n) por firmar", tone: .warning)
                    }
                }
            )
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("perfil-recibos-nomina")
    }

    private var subtitulo: String {
        guard let n = porFirmar else { return "Tus pagos de nómina, firmados" }
        if n == 0 { return "Nada por firmar" }
        return n == 1 ? "Tienes 1 recibo por firmar" : "Tienes \(n) recibos por firmar"
    }
}
