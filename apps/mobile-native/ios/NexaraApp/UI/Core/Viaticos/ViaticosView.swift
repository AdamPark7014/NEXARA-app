import SwiftUI

/// Pestaña de la lista de viáticos.
private enum PestanaViaticos {
    case mios, equipo, facturar, reporte
}

/// Viáticos en un solo lugar (Android `ViaticosScreen`): lo mío y, para quien firma, deposita o revisa, las solicitudes de su
/// gente. En las dos pestañas manda la secuencia de cinco pasos (`PasosViaticosVista`) y abre en el que espera a quien mira. La
/// contadora suma «Por facturar» y quien administra, el reporte (24-12-2026; antes la «Mesa» repetía la bandeja en otra pestaña).
///
/// Un fallo de red se enseña como aviso **encima** de la lista, nunca en su
/// lugar: el técnico que abre esto en un sótano sigue viendo lo último bueno.
///
/// Va dentro del `NavigationStack` de la cubierta del shell: aquí no se crea
/// otro. El título «Viáticos» lo pone quien abre la pantalla.
struct ViaticosView: View {
    /// Viático que abrir en cuanto entre (viene del aviso push).
    var abrirId: Int? = nil

    @State private var todos: [Viatico] = []
    @State private var cargando = true
    @State private var cargado = false
    @State private var error: String?
    @State private var pestana = PestanaViaticos.mios
    @State private var pidiendo = false
    @State private var asignando = false
    @State private var mensaje: String?
    @State private var decision: Viatico?
    @State private var destino: ViaticoDestino?
    /// El aviso push se abre UNA vez: al volver del detalle no se reabre.
    @State private var avisoAbierto = false
    /// Los tickets de la gestora y la contadora; se esconden si el servidor contesta 403.
    @StateObject private var mesa = MesaViaticosModelo()
    /// «Tu saldo de viáticos» (reestructura 7.3); nil = no se pudo leer y no se enseña.
    @State private var saldo: SaldoViaticos?
    /// El paso elegido en cada pestaña; sin elegir, el primero que espera a quien mira.
    @State private var pasoElegido: [PestanaViaticos: PasosViaticosRules.Paso?] = [:]
    /// Búsqueda del sistema (Ronda 3, 19-12-2026): bajo el título grande, escondida hasta jalar la lista.
    @State private var consulta = ""

    /// `Int` no es `Identifiable`, y `navigationDestination(item:)` lo exige.
    private struct ViaticoDestino: Identifiable, Hashable {
        let id: Int
    }

    private var miId: Int? { ViaticoSesion.miId }

    /// Android `ViaticosViewModel.cargar`: lo mío es lo que no trae dueño o es mío.
    private var mios: [Viatico] {
        guard let miId else { return todos }
        return todos.filter { $0.usuarioId == nil || $0.usuarioId == miId }
    }

    private var delEquipo: [Viatico] {
        guard let miId else { return [] }
        return todos.filter { $0.usuarioId != nil && $0.usuarioId != miId }
    }

    private var quien: PasosViaticosRules.Quien { ViaticoSesion.quien }

    private var veMesa: Bool { ViaticoSesion.veMesa && !mesa.sinAcceso }

    private var porFacturar: [FilaMesa] { veMesa ? MesaViaticosRules.porFacturar(mesa.filas) : [] }

    /// Dirección solo ve lo del equipo; los demás mandos, sus pestañas si tienen a alguien.
    private var soloEquipo: Bool { !ViaticoSesion.pide }

    private var hayEquipo: Bool { !soloEquipo && ((ViaticoSesion.administra && !delEquipo.isEmpty) || veMesa) }

    /// Las pestañas que tocan, con los nombres de la web.
    private var pestanas: [NxUnderlineTab<PestanaViaticos>] {
        var out: [NxUnderlineTab<PestanaViaticos>] = []
        if !soloEquipo { out.append(NxUnderlineTab(id: .mios, title: "Míos")) }
        if soloEquipo || hayEquipo {
            // Cuántos esperan a quien mira, en cualquier paso: va dentro del nombre de la pestaña.
            let teTocan = PasosViaticosRules.resumen(delEquipo, quien).reduce(0) { $0 + $1.teTocan }
            out.append(NxUnderlineTab(id: .equipo, title: teTocan > 0 ? "Solicitudes · \(NxFormat.integer(teTocan))" : "Solicitudes"))
        }
        if !porFacturar.isEmpty { out.append(NxUnderlineTab(id: .facturar, title: "Por facturar · \(porFacturar.count)")) }
        if veMesa { out.append(NxUnderlineTab(id: .reporte, title: "Reporte")) }
        return out
    }

    /// «Por facturar» aparece y se va: si la elegida ya no está, la primera.
    private var actual: PestanaViaticos {
        let ids = pestanas.map(\.id)
        return ids.contains(pestana) ? pestana : (ids.first ?? .mios)
    }

    private var enEquipo: Bool { actual == .equipo }

    private var enLista: Bool { actual == .equipo || actual == .mios }

    private var base: [Viatico] { enEquipo ? delEquipo : mios }

    private var pasos: [PasosViaticosRules.Resumen] { PasosViaticosRules.resumen(base, quien) }

    private var paso: PasosViaticosRules.Paso? {
        if let elegido = pasoElegido[actual] { return elegido }
        return PasosViaticosRules.inicial(pasos)
    }

    /// En «Tickets por revisar» cada ticket se aprueba en su tarjeta.
    private var tickets: [FilaMesa] {
        guard enEquipo, veMesa, paso == .revisar else { return [] }
        return MesaViaticosRules.buscar(MesaViaticosRules.porRevisar(mesa.filas), textoBusqueda)
    }

    private var asignar: Bool { enEquipo && ViaticoSesion.administra }

    private var lista: [Viatico] {
        // El viático que ya sale por su ticket no se repite.
        let conTicket = Set(tickets.compactMap(MesaViaticosRules.viaticoDe))
        let delPaso = PasosViaticosRules.enPaso(base, paso, quien).filter { !conTicket.contains($0.id) }
        let q = textoBusqueda
        guard !q.isEmpty else { return delPaso }
        return delPaso.filter { viatico in
            [viatico.titulo, ViaticoTextos.persona(viatico), ViaticoTextos.meta(viatico, mostrarPersona: true)]
                .joined(separator: " ")
                .localizedCaseInsensitiveContains(q)
        }
    }

    private var textoBusqueda: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var vacio: Bool { todos.isEmpty }

    /// Con la lista vacía el propio estado vacío ya ofrece «Pedir un viático»:
    /// dos primarios para la misma acción sobran (Android, regla 4).
    private var vacioYaInvita: Bool { !cargando && mios.isEmpty && !enEquipo && textoBusqueda.isEmpty }

    var body: some View {
        Group {
            if actual == .reporte {
                // Solicitado contra comprobado, por mes o fechas y por persona (Adam, 18-12-2026).
                ReporteViaticosView()
            } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    if let error {
                        NxAlertBanner(
                            alert: NxAlert(
                                id: "viaticos-error",
                                title: error,
                                subtitle: vacio ? nil : "Abajo sigue lo último que se pudo leer.",
                                tone: .danger
                            ),
                            actionLabel: "Reintentar",
                            onAction: { Task { await cargar() } }
                        )
                    }

                    if cargando && vacio {
                        NxSkeletonList(itemCount: 4, itemHeight: 96)
                    }

                    if actual == .mios, !ViaticoSesion.administra, let saldo {
                        TiraSaldoViaticos(saldo: saldo)
                    }

                    if actual == .facturar {
                        Text(MesaViaticosRules.limite)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                        ticketsDeMesa(porFacturar)
                    }

                    if enEquipo, let errorMesa = mesa.error {
                        NxAlertBanner(
                            alert: NxAlert(
                                id: "mesa-error",
                                title: errorMesa,
                                subtitle: "Los tickets por revisar pueden no estar completos.",
                                tone: .danger
                            ),
                            actionLabel: "Reintentar",
                            onAction: { Task { await mesa.cargar() } }
                        )
                    }

                    if enLista && !base.isEmpty {
                        PasosViaticosVista(resumen: pasos, elegido: paso, pie: enEquipo ? PasosViaticosRules.pie(base) : nil) {
                            pasoElegido[actual] = .some($0)
                        }
                    }

                    if enLista {
                        if !tickets.isEmpty { ticketsDeMesa(tickets) }
                        ForEach(lista) { viatico in
                            tarjeta(viatico)
                        }
                    }

                    if enLista, !cargando, lista.isEmpty, tickets.isEmpty {
                        if !textoBusqueda.isEmpty {
                            NxEmptyState(
                                title: "Sin coincidencias",
                                subtitle: "Ningún viático coincide con «\(textoBusqueda)».",
                                systemImage: "magnifyingglass",
                                actionLabel: "Limpiar búsqueda",
                                onAction: { consulta = "" }
                            )
                        } else if !base.isEmpty {
                            NxEmptyState(
                                title: PasosViaticosRules.vacio(paso),
                                subtitle: "Toca otro paso para ver los demás.",
                                systemImage: "checkmark.circle"
                            )
                        } else if enEquipo {
                            // Sin acción aquí: asignar un viático es el «+» de la barra.
                            NxEmptyState(
                                title: PasosViaticosRules.vacio(nil),
                                subtitle: "Lo que pidan aparecerá aquí, en el paso en que vaya.",
                                systemImage: "checkmark.circle"
                            )
                        } else {
                            NxEmptyState(
                                title: "Todavía no pides viáticos",
                                subtitle: "Pídelo antes de gastar: di cuánto y para qué. El ticket se sube después, cuando ya gastaste.",
                                systemImage: "banknote",
                                actionLabel: "Pedir un viático",
                                accionPrimaria: true,
                                onAction: { pidiendo = true }
                            )
                        }
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.listGap)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .refreshable { await recargarTodo() }
            }
        }
        // Ola 1 (19-12-2026): las pestañas van FIJAS bajo la barra y no apiladas sobre el scroll: así el título grande del
        // módulo se encoge con la lista. Pestañas únicas (≤ 4 se reparten por igual); la cuenta va dentro del nombre.
        .nxEncabezadoFijo {
            if pestanas.count > 1 {
                NxUnderlineTabs(tabs: pestanas, selection: Binding(get: { actual }, set: { pestana = $0 }), scrollable: pestanas.count > 3)
            }
        }
        .nxScreenBackground()
        .nxBuscar($consulta, prompt: "Buscar por concepto, persona o folio", aplica: enLista && !todos.isEmpty)
        // Pedir o asignar es la acción de esta pantalla: un «+» en la barra, sin botón flotante que tape
        // la última tarjeta. Con la lista vacía, el aviso de «Pedir un viático» ya lo ofrece.
        .nxAddButton(asignar ? "Asignar viático" : "Pedir viático", visible: !vacioYaInvita && (asignar || actual == .mios)) {
            if asignar { asignando = true } else { pidiendo = true }
        }
        .avisoSnackbar($mensaje, abajo: NxSpacing.screenH)
        .task {
            if !cargado { await recargarTodo() }
        }
        .onChange(of: mesa.mensaje) { _, texto in
            guard let texto else { return }
            mensaje = texto
            mesa.mensaje = nil
        }
        // Se deshizo un viático desde el aviso de abajo: la lista se vuelve a leer.
        .onReceive(NotificationCenter.default.publisher(for: DeshacerCentro.deshecho)) { nota in
            if nota.object as? String == DeshacerCentro.tipoViatico { Task { await cargar() } }
        }
        // Asignar y pedir son formularios: hojas (`NxSheet`), no pantallas apiladas.
        .sheet(isPresented: $asignando) {
            AsignarViaticoView(onCreado: {
                // Con id, el aviso de abajo ya dice «Viático asignado» con su «Deshacer».
                mensaje = DeshacerCentro.shared.oferta == nil ? "Viático asignado" : nil
                Task { await cargar() }
            })
        }
        .sheet(isPresented: $pidiendo) {
            NuevoViaticoView(onCreado: { texto in
                mensaje = texto.isEmpty ? nil : texto
                Task { await cargar() }
            })
        }
        .navigationDestination(item: $destino) { item in
            ViaticoDetalleView(
                viaticoId: item.id,
                onCambio: { Task { await cargar() } },
                onAviso: { texto in mensaje = texto }
            )
                .nxBrandNavBar(title: "Viático")
        }
        .sheet(item: $decision) { viatico in
            HojaDecisionViatico(viatico: viatico) { texto in
                mensaje = texto
                decision = nil
                Task { await cargar() }
            }
        }
        .onAppear {
            // El aviso push trae el id: se abre ESE viático, no la lista. Una sola vez.
            if let abrirId, !avisoAbierto {
                avisoAbierto = true
                destino = ViaticoDestino(id: abrirId)
            }
        }
    }

    private func ticketsDeMesa(_ filas: [FilaMesa]) -> some View {
        TicketsDeMesaView(
            modelo: mesa,
            filas: filas,
            onAbrirViatico: { destino = ViaticoDestino(id: $0) },
            onCambio: { Task { await cargar() } }
        )
    }

    /// La tarjeta; a un viático del equipo que espera tu aprobación se le pone «Aprobar» a la vista (capataz 13-12:
    /// la pulsación larga nadie la descubre) y abre la hoja de decisión, que permite recortar la cifra o rechazar.
    @ViewBuilder
    private func tarjeta(_ viatico: Viatico) -> some View {
        let decide = enEquipo && PasosViaticosRules.teTocaEn(viatico, .autorizar, quien)
        let base = TarjetaViatico(viatico: viatico, mostrarPersona: enEquipo, mostrarPaso: paso == nil, conAccion: decide) {
            destino = ViaticoDestino(id: viatico.id)
        }
        if decide {
            base
            .overlay(alignment: .bottomTrailing) {
                Button("Aprobar") { decision = viatico }
                    .font(NxType.labelLarge)
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 36)
                    // Ola 1: el mismo radio que todos los botones (antes una píldora suelta).
                    .background(NxColors.brandDeep, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                    .buttonStyle(NxPressableStyle())
                    .padding(.trailing, NxSpacing.m)
                    .padding(.bottom, 6)
                    .accessibilityLabel("Aprobar \(viatico.titulo)")
                    .accessibilityIdentifier("viatico-aprobar-\(viatico.id)")
            }
            .contextMenu {
                Button {
                    decision = viatico
                } label: {
                    Label("Aprobar o rechazar", systemImage: "checkmark.circle")
                }
            }
        } else {
            base
        }
    }

    private func recargarTodo() async {
        guard ViaticoSesion.veMesa else { return await cargar() }
        async let deMesa: Void = mesa.cargar()
        await cargar()
        await deMesa
    }

    private func cargar() async {
        if todos.isEmpty { cargando = true }
        // El saldo va a la par de la lista; si falla se queda el último (o no sale).
        let saldoEnCamino = Task { () -> SaldoViaticos? in
            ViaticoSesion.administra ? nil : await ViaticosRepository.shared.miSaldo()
        }
        do {
            todos = try await ViaticosRepository.shared.lista()
            error = nil
            cargado = true
        } catch {
            // Se conserva lo que ya estaba: el aviso va arriba, no en su lugar.
            self.error = error.toUserMessage(fallback: "No se pudieron cargar tus viáticos")
        }
        if let nuevo = await saldoEnCamino.value { saldo = nuevo }
        cargando = false
    }
}

/// Un viático en la lista (Android `TarjetaViatico`): primero el concepto (15 seminegrita) y la cifra con
/// centavos, luego quién, qué y cuándo (13 secundario, con el folio de la actividad al final), y abajo su
/// ÚNICO chip de estado. Toda la tarjeta es un solo objetivo de toque (con su chevron) y se lee de una vez
/// con VoiceOver.
private struct TarjetaViatico: View {
    let viatico: Viatico
    let mostrarPersona: Bool
    /// «Paso 3 de 5 · Por comprobar»; sobra cuando la lista ya es de un solo paso.
    var mostrarPaso = true
    /// Lleva el botón «Aprobar» encima, abajo a la derecha: deja ese hueco y quita el chevron.
    var conAccion = false
    let onClick: () -> Void

    private var meta: String {
        ViaticoTextos.meta(viatico, mostrarPersona: mostrarPersona)
    }

    /// En la lista del equipo, el estado de la bandeja de la web («Te toca a ti», «Con dirección»…).
    private var estado: (texto: String, tono: NxTone) {
        mostrarPersona
            ? ViaticoCadena.estadoEnBandeja(viatico, puedeAutorizar: ViaticoSesion.administra)
            : ViaticoTextos.estado(viatico)
    }

    /// Cuánto va de cuánto, igual que en la web (22-12-2026). Solo con el dinero ya entregado.
    private var desglose: String? { viatico.estaPagado ? viatico.liquidacion?.desglose : nil }

    private var descripcion: String {
        var partes: [String] = []
        let persona = ViaticoTextos.persona(viatico)
        if mostrarPersona, !persona.isEmpty { partes.append(persona) }
        partes.append(viatico.titulo)
        partes.append(Dinero.pesos(viatico.vigenteCentavos))
        partes.append(PasosViaticosRules.cargo(viatico))
        if mostrarPaso { partes.append(PasosViaticosRules.enQueVa(viatico)) }
        partes.append(estado.texto)
        if let desglose { partes.append(desglose) }
        return partes.joined(separator: ". ")
    }

    var body: some View {
        NxPanelShell(onClick: onClick) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: NxSpacing.m) {
                    Text(viatico.titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .trailing, spacing: 2) {
                        // Los centavos más chicos (`NxDinero`).
                        NxDinero.texto(
                            Dinero.pesos(viatico.vigenteCentavos),
                            fuente: .system(size: 15, weight: .bold),
                            centavos: .system(size: 12, weight: .bold)
                        )
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        if viatico.fueRecortado {
                            // El jefe recortó la cifra: se dice, no se esconde.
                            Text("Solicitado \(Dinero.pesos(viatico.solicitadoCentavos))")
                                .font(NxType.labelMedium)
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                }
                if !meta.isEmpty {
                    Text(meta)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                if mostrarPaso {
                    Text(PasosViaticosRules.enQueVa(viatico))
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.brandText)
                }
                if let desglose {
                    Text(desglose)
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(alignment: .center, spacing: NxSpacing.s) {
                    NxStatusChip(text: estado.texto, tone: estado.tono)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if conAccion {
                        Color.clear.frame(width: 96, height: NxMetrics.minTap - 8)
                    } else {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .accessibilityLabel(descripcion)
        .accessibilityHint("Abre el viático")
    }
}


/// «Tu saldo de viáticos» (reestructura 7.3, espejo de la tira web): lo que tiene para gastar en grande y, al lado, lo
/// que está por recibir y por aprobar, que todavía no se puede gastar.
struct TiraSaldoViaticos: View {
    let saldo: SaldoViaticos

    var body: some View {
        let cifras = SaldoViaticosRules.cifras(saldo)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text("Tu saldo de viáticos")
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.muted)
            HStack(alignment: .top, spacing: NxSpacing.m) {
                ForEach(Array(cifras.enumerated()), id: \.offset) { indice, cifra in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(cifra.titulo)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        Text(cifra.monto)
                            .font(.system(size: indice == 0 ? 22 : 16, weight: .bold).monospacedDigit())
                            .foregroundStyle(indice == 0 ? NxColors.brandText : NxColors.fg)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        if let detalle = cifra.detalle {
                            Text(detalle)
                                .font(NxV2Type.secundario)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .padding(NxSpacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .fill(NxColors.card)
        )
    }
}
