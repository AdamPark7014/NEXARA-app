import SwiftUI

/// Vehículos para el CEO (Android `FlotillaDireccionScreen`): quién trae cada uno, lo que costó el
/// mes y a dónde se fue. Editar la ficha sigue en la web. Lo único que decide aquí son las
/// solicitudes por aprobar; si no hay, la sección no sale.
///
/// Va dentro del `NavigationStack` del shell. `encabezado` es la tarjeta de lo que él traiga, si trae algo.
struct FlotillaDireccionView<Encabezado: View>: View {
    private let encabezado: Encabezado

    init(@ViewBuilder encabezado: () -> Encabezado) {
        self.encabezado = encabezado()
    }

    @State private var mes = FlotillaRules.mesDeHoy()
    @State private var vehiculos: [VehiculoFlota] = []
    @State private var datos: FlotillaMes?
    @State private var cargando = true
    @State private var error: String?
    @State private var abierto: VehiculoFlota?
    @State private var solicitudes: [SolicitudPorAprobar] = []
    /// No poder leer las solicitudes no es «no hay ninguna»: se dice.
    @State private var errorSolicitudes: String?
    @State private var decidiendo = false
    @State private var errorDecision: String?
    /// La solicitud que se está revisando (aprobar o rechazar vive en la hoja, no en la tarjeta).
    @State private var revisando: SolicitudPorAprobar?
    @State private var aviso: String?

    private var puedeAvanzar: Bool { mes < FlotillaRules.mesDeHoy(NxClock.now) }
    private var ocupados: Int { vehiculos.filter { !($0.conductor?.nombre ?? "").isEmpty }.count }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // Navegador de periodo único: «‹ mes ›» centrado; la flecha apagada se queda a la vista con su motivo.
                NxPeriodNavigator(
                    titulo: FlotillaRules.nombreMes(mes),
                    subtitulo: "Lo que cuesta la flotilla y a dónde se fue",
                    puedeIrAtras: true,
                    puedeIrAdelante: puedeAvanzar,
                    motivoAdelante: "Es el mes más reciente",
                    onAtras: { cambiar(a: FlotillaRules.mesAnterior(mes)) },
                    onAdelante: { cambiar(a: FlotillaRules.mesSiguiente(mes)) }
                )
                encabezado
                seccionSolicitudes
                if cargando && vehiculos.isEmpty {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                }
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                }
                if let resumen = datos?.resumen {
                    cifras(resumen)
                }
                ForEach(datos?.avisos ?? [], id: \.self) { aviso in
                    NxAlertBanner(alert: NxAlert(
                        id: aviso.titulo ?? "aviso",
                        title: aviso.titulo ?? "",
                        subtitle: aviso.texto,
                        tone: aviso.tono == "danger" ? .danger : (aviso.tono == "warning" ? .warning : .info)
                    ))
                }
                let reparto = FlotillaRules.repartoDelMes(datos?.reparto)
                if !reparto.isEmpty {
                    NxPanelShell {
                        TituloPanel(texto: "A dónde se fue")
                        ForEach(reparto) { r in
                            FilaImporte(
                                titulo: r.nombre,
                                detalle: r.nota,
                                importe: FlotillaRules.pesos(r.importe),
                                extra: extra(de: r)
                            )
                        }
                    }
                }
                NxSectionHeader(
                    title: "Flotilla",
                    subtitle: vehiculos.isEmpty ? nil : "\(vehiculos.count) en total, \(ocupados) afuera"
                )
                .padding(.top, NxSpacing.listGap)
                ForEach(vehiculos) { fila($0) }
                if !cargando && error == nil && vehiculos.isEmpty {
                    NxEmptyState(
                        title: "Sin vehículos",
                        subtitle: "Todavía no hay vehículos dados de alta. Cuando estén, aquí ves quién trae cada uno y lo que cuesta.",
                        systemImage: "car"
                    )
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { await cargar() }
        .navigationDestination(item: $abierto) { vehiculo in
            FichaDireccionView(vehiculo: vehiculo)
        }
        .avisoSnackbar($aviso)
        .sheet(item: $revisando, onDismiss: { errorDecision = nil }) { solicitud in
            HojaRevisarSolicitud(
                titulo: "Revisar solicitud",
                pieza: FlotillaRules.vehiculoDe(solicitud),
                persona: FlotillaRules.quienPide(solicitud),
                datos: datosDeRevision(solicitud),
                motivo: solicitud.motivoUso?.nilSiVacio,
                motivoDeRechazoObligatorio: false,
                enviando: decidiendo,
                error: errorDecision,
                onCerrar: { revisando = nil },
                onAprobar: { decidir(solicitud, aprobar: true, nota: nil) },
                onRechazar: { texto in decidir(solicitud, aprobar: false, nota: texto) }
            )
        }
    }

    /// Lo que ayuda a decidir una solicitud: cuándo y para qué actividad.
    private func datosDeRevision(_ solicitud: SolicitudPorAprobar) -> [String] {
        var datos: [String] = []
        if let fechas = FlotillaRules.rango(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada) {
            datos.append(fechas)
        }
        if let actividad = solicitud.actividad?.titulo?.nilSiVacio { datos.append(actividad) }
        return datos
    }

    // MARK: Solicitudes por aprobar

    /// Solo sale si hay algo que decidir, o si no se pudo saber.
    @ViewBuilder
    private var seccionSolicitudes: some View {
        let pendientes = FlotillaRules.porAprobar(solicitudes)
        if let errorSolicitudes {
            NxRefreshErrorBanner(message: errorSolicitudes, onRetry: { Task { await cargarSolicitudes() } })
        }
        if !pendientes.isEmpty {
            // La cuenta va dentro del título, no suelta a la derecha.
            NxSectionHeader(title: "Solicitudes por aprobar · \(pendientes.count)", subtitle: "Quién pide qué y para cuándo")
                .padding(.top, NxSpacing.listGap)
            // Un error sin hoja abierta se cuenta aquí, junto a lo que se intentó decidir.
            if revisando == nil, let errorDecision {
                Text(errorDecision)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(pendientes) { solicitud in
                TarjetaSolicitudVehiculo(
                    solicitud: solicitud,
                    decidiendo: decidiendo,
                    onRevisar: {
                        errorDecision = nil
                        revisando = solicitud
                    }
                )
            }
        }
    }

    /// Nada es optimista: la fila se va cuando el servidor confirma y se relee la lista.
    private func decidir(_ solicitud: SolicitudPorAprobar, aprobar: Bool, nota: String?) {
        guard !decidiendo else { return }
        decidiendo = true
        errorDecision = nil
        let id = solicitud.id
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.decidirSolicitud(id: id, aprobar: aprobar, nota: nota)
                await cargarSolicitudes()
                decidiendo = false
                revisando = nil
                aviso = aprobar ? "Solicitud aprobada." : "Solicitud rechazada."
            } catch {
                decidiendo = false
                // Un 403 («no te toca este paso») lo decide el servidor: se enseña tal cual.
                errorDecision = error.toUserMessage(fallback: "No se pudo decidir la solicitud")
            }
        }
    }

    @MainActor
    private func cargarSolicitudes() async {
        do {
            solicitudes = try await VehiculosRepository.shared.solicitudes()
            errorSolicitudes = nil
        } catch {
            errorSolicitudes = error.toUserMessage(fallback: "No se pudieron leer las solicitudes")
        }
    }

    /// Las cifras del mes. El dinero va con centavos y, en los resúmenes, con la moneda.
    private func cifras(_ r: ResumenMes) -> some View {
        VStack(spacing: NxSpacing.listGap) {
            NxKpiCard(kpi: NxKpi(label: "Costo del mes", value: FlotillaRules.pesosResumen(r.costoMes)))
            HStack(spacing: NxSpacing.listGap) {
                NxKpiCard(kpi: NxKpi(label: "Recorridos", value: FlotillaRules.km(r.km)))
                NxKpiCard(kpi: NxKpi(label: "Por kilómetro", value: FlotillaRules.pesos(r.porKm)))
            }
            NxKpiCard(kpi: NxKpi(
                label: "Gastos generales",
                value: FlotillaRules.pesosResumen(r.aIndirectos),
                hint: "La parte del costo que no es de un proyecto: oficina y vehículos parados.",
                tone: .warning
            ))
        }
    }

    private func extra(de r: FlotillaRules.RenglonGasto) -> String {
        guard let km = r.km, km > 0 else { return "\(r.pct) %" }
        return "\(FlotillaRules.km(km)) · \(r.pct) %"
    }

    /// Una fila de la flotilla con SU chip: el servicio si pide atención; si no, «En uso» (quién la trae) o «Disponible».
    private func fila(_ v: VehiculoFlota) -> some View {
        let delMes = datos?.vehiculos.first(where: { $0.id == v.id })
        let estado = delMes?.proximoServicio?.estado
        var partes: [String] = []
        if let km = delMes?.kmDelMes, km > 0 { partes.append("\(FlotillaRules.km(km)) este mes") }
        if let porKm = delMes?.porKm { partes.append("\(FlotillaRules.pesos(porKm)) por km") }
        let chip: String
        let tono: NxTone
        if estado == "VENCIDO" {
            chip = "Servicio vencido"
            tono = .danger
        } else if estado == "PRONTO" {
            chip = "Servicio pronto"
            tono = .warning
        } else {
            // «En uso» siempre en el verde de marca; «Disponible» neutro (glosario de Vehículos).
            let estadoDeLaUnidad = FlotillaRules.estadoDeFlotilla(v)
            chip = estadoDeLaUnidad.texto
            tono = nxTonoDeFlotilla(estadoDeLaUnidad.tono)
        }
        return NxListRow(
            title: v.titulo,
            subtitle: FlotillaRules.quienLoTrae(v),
            meta: partes.isEmpty ? nil : partes.joined(separator: " · "),
            chipText: chip,
            chipTone: tono,
            onClick: { abierto = v }
        )
    }

    private func cambiar(a nuevo: String) {
        mes = nuevo
        datos = nil
        Task { await cargar() }
    }

    @MainActor
    private func cargar() async {
        cargando = true
        error = nil
        let pedido = mes
        await cargarSolicitudes()
        // Van aparte: si falla el mes, la lista de quién trae qué se sigue viendo.
        do {
            vehiculos = try await VehiculosRepository.shared.flotilla()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar la flotilla")
        }
        do {
            let d = try await VehiculosRepository.shared.flotillaMes(pedido)
            if pedido == mes { datos = d }
        } catch {
            if self.error == nil { self.error = error.toUserMessage(fallback: "No se pudo cargar el mes") }
        }
        cargando = false
    }
}

/// Del vocabulario de las reglas al tono de color de la fila (`En uso` = verde de marca).
private func nxTonoDeFlotilla(_ tono: FlotillaRules.Tono) -> NxTone {
    switch tono {
    case .exito: return .success
    case .aviso: return .warning
    case .info: return .info
    case .marca: return .brand
    case .neutro: return .neutral
    }
}

/// Una solicitud de otra persona: quién, qué vehículo, para qué y cuándo. La tarjeta solo lleva «Revisar ›»;
/// aprobar y rechazar viven en la hoja de revisión.
private struct TarjetaSolicitudVehiculo: View {
    let solicitud: SolicitudPorAprobar
    let decidiendo: Bool
    let onRevisar: () -> Void

    private var fechas: String? {
        FlotillaRules.rango(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada)
    }

    var body: some View {
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(FlotillaRules.vehiculoDe(solicitud))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: "Por aprobar", tone: .warning)
                }
                Text(FlotillaRules.quienPide(solicitud))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                if let fechas {
                    Text(fechas)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if let actividad = solicitud.actividad?.titulo?.nilSiVacio {
                    Text(actividad)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if let motivo = solicitud.motivoUso?.nilSiVacio {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)

            NxSecondaryButton("Revisar ›", enabled: !decidiendo, fullWidth: true, action: onRevisar)
                .accessibilityLabel("Revisar la solicitud de \(FlotillaRules.quienPide(solicitud))")
        }
    }
}

/// La ficha de un vehículo para el CEO: en qué se va cada kilómetro, gasolina, viajes y mantenimiento.
struct FichaDireccionView: View {
    let vehiculo: VehiculoFlota

    @State private var ficha: FichaDireccion?
    @State private var cargando = true
    @State private var error: String?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSectionHeader(title: vehiculo.titulo, subtitle: FlotillaRules.quienLoTrae(vehiculo))
                if cargando && ficha == nil {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                }
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                }
                if let ficha { contenido(ficha) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        // Volver = solo la flecha, sin el nombre de la pantalla anterior (`toolbarRole(.editor)` de la barra única).
        .nxBrandNavBar(title: "Ficha")
        .refreshable { await cargar() }
        .task { await cargar() }
    }

    @ViewBuilder
    private func contenido(_ f: FichaDireccion) -> some View {
        VStack(spacing: NxSpacing.listGap) {
            HStack(spacing: NxSpacing.listGap) {
                NxKpiCard(kpi: NxKpi(label: "Cada kilómetro", value: FlotillaRules.pesos2(f.costos?.porKm)))
                NxKpiCard(kpi: NxKpi(label: "Rendimiento", value: FlotillaRules.kmPorLitro(f.rendimiento?.usado)))
            }
            HStack(spacing: NxSpacing.listGap) {
                NxKpiCard(kpi: NxKpi(label: "Odómetro", value: FlotillaRules.km(f.odometro?.km)))
                NxKpiCard(kpi: NxKpi(label: "Próximo servicio", value: FlotillaRules.textoServicio(f.proximoServicio)))
            }
        }
        if let partes = f.costos?.desglose, !partes.isEmpty {
            NxPanelShell {
                TituloPanel(texto: "En qué se va cada kilómetro")
                ForEach(partes, id: \.self) { p in
                    FilaImporte(titulo: p.nombre ?? "", detalle: nil, importe: FlotillaRules.pesos2(p.importe))
                }
            }
        }
        NxPanelShell {
            TituloPanel(texto: "Gasolina")
            if f.cargas.isEmpty { TextoVacio(texto: "Sin cargas todavía.") }
            ForEach(f.cargas, id: \.self) { c in
                FilaImporte(
                    titulo: FlotillaRules.fechaCorta(c.fecha),
                    detalle: detalle(de: c),
                    importe: FlotillaRules.pesos2(c.importe)
                )
            }
        }
        NxPanelShell {
            TituloPanel(texto: "Viajes")
            if f.viajes.isEmpty { TextoVacio(texto: "Sin viajes registrados.") }
            ForEach(f.viajes, id: \.self) { t in
                FilaImporte(
                    titulo: t.destino?.nombre ?? t.actividad?.titulo ?? "Sin ligar",
                    detalle: detalle(de: t),
                    importe: FlotillaRules.pesos(t.importe)
                )
            }
        }
        NxPanelShell {
            TituloPanel(texto: "Mantenimiento")
            if let m = f.costos?.mantenimiento {
                FilaImporte(titulo: "Gastado", detalle: "Reservado: \(FlotillaRules.pesos(m.apartado))", importe: FlotillaRules.pesos(m.gastado))
            }
            if f.servicios.isEmpty { TextoVacio(texto: "Sin servicios registrados.") }
            ForEach(f.servicios, id: \.self) { s in
                FilaImporte(
                    titulo: s.concepto ?? "",
                    detalle: detalle(de: s),
                    importe: FlotillaRules.pesos(s.costo)
                )
            }
        }
        if f.costos == nil {
            Text("Falta llenar su ficha de costos: se hace en la web, en Vehículos.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
        // «Quién cambió qué» del vehículo: cambios con su antes y su después, notas y lo que Nexara hace sola.
        if vehiculo.id > 0 {
            NavigationLink {
                ExpedienteHistorialView(
                    tipo: "VehicleAsset",
                    registroId: vehiculo.id,
                    encabezado: vehiculo.titulo,
                    etiquetaRegistro: "este vehículo"
                )
                .nxBrandNavBar(title: "Historial")
            } label: {
                HistorialEnlaceTarjeta()
            }
            .buttonStyle(.plain)
        }
    }

    private func detalle(de c: CargaDireccion) -> String {
        let tanque = c.tanqueLleno == true ? "Lleno" : "Parcial"
        return "\(FlotillaRules.litros(c.litros)) · \(FlotillaRules.km(c.odometro)) · \(tanque)"
    }

    private func detalle(de t: ViajeFicha) -> String {
        let base = "\(FlotillaRules.fechaCorta(t.fecha)) · \(FlotillaRules.km(t.km))"
        return t.sinFoto == true ? "\(base) · Sin foto" : base
    }

    private func detalle(de s: ServicioFicha) -> String {
        let fecha = FlotillaRules.fechaCorta(s.fecha)
        guard let proveedor = s.proveedor, !proveedor.isEmpty else { return fecha }
        return "\(fecha) · \(proveedor)"
    }

    @MainActor
    private func cargar() async {
        cargando = true
        error = nil
        do {
            ficha = try await VehiculosRepository.shared.fichaDireccion(vehicleId: vehiculo.id)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir la ficha del vehículo")
        }
        cargando = false
    }
}

private struct TituloPanel: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.titleMedium)
            .foregroundStyle(NxColors.fg)
            .padding(.bottom, 2)
    }
}

private struct TextoVacio: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
    }
}

/// Un renglón con su importe a la derecha. El nombre va en su propia línea, como en toda la app.
private struct FilaImporte: View {
    let titulo: String
    let detalle: String?
    let importe: String
    var extra: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                if let detalle, !detalle.isEmpty {
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 2) {
                Text(importe)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                if let extra, !extra.isEmpty {
                    Text(extra)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
        }
        .padding(.vertical, 6)
    }
}
