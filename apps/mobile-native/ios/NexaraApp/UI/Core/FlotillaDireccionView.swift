import SwiftUI

/// Vehículos para el CEO (Android `FlotillaDireccionScreen`): quién trae cada uno, lo que costó el
/// mes y a dónde se fue. Los datos de cada unidad se corrigen desde su ficha. Lo único que decide aquí son las
/// solicitudes por aprobar; si no hay, la sección no sale.
///
/// Va dentro del `NavigationStack` del shell. `encabezado` es la tarjeta de lo que él traiga, si trae algo.
struct FlotillaDireccionView<Encabezado: View>: View {
    private let encabezado: Encabezado
    /// Sube cada vez que la pantalla relee (asignar, prestar, regresar): la flotilla se lee por su cuenta y seguía diciendo «Disponible».
    private let vuelta: Int
    /// Lo de arriba (`encabezado`) todavía no termina de leer: se espera para pintar la pantalla de una vez.
    private let esperando: Bool

    init(vuelta: Int = 0, esperando: Bool = false, @ViewBuilder encabezado: () -> Encabezado) {
        self.vuelta = vuelta
        self.esperando = esperando
        self.encabezado = encabezado()
    }

    @State private var mes = FlotillaRules.mesDeHoy()
    @State private var vehiculos: [VehiculoFlota] = []
    @State private var datos: FlotillaMes?
    @State private var cargando = true
    /// Ya terminó la primera lectura, bien o mal: antes de eso solo se ve el esqueleto.
    @State private var leida = false
    @State private var error: String?
    @State private var abierto: VehiculoFlota?
    @State private var solicitudes: [SolicitudPorAprobar] = []
    /// No poder leer las solicitudes no es «no hay ninguna»: se dice.
    @State private var errorSolicitudes: String?
    @State private var decidiendo = false
    @State private var errorDecision: String?
    @State private var consulta = ""
    /// La solicitud que se está rechazando: el motivo se pide en la hoja.
    @State private var revisando: SolicitudPorAprobar?
    @State private var aviso: String?

    private var puedeAvanzar: Bool { mes < FlotillaRules.mesDeHoy(NxClock.now) }
    private var ocupados: Int { vehiculos.filter { !($0.conductor?.nombre ?? "").isEmpty }.count }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if esperando || !leida {
                    // Todo junto o nada: las solicitudes, lo prestado y las cifras llegan en lecturas aparte y, pintadas
                    // conforme llegaban, recorrían lo que ya se iba a tocar.
                    NxEsqueletoAgrupada(filas: 4)
                } else {
                    // Primero lo que se decide y lo que está afuera; el mes va pegado a las cifras que mueve.
                    seccionSolicitudes
                    encabezado
                    // Navegador de periodo único: «‹ mes ›» centrado; la flecha apagada se queda a la vista con su motivo.
                    NxPeriodNavigator(
                        titulo: FlotillaRules.nombreMes(mes),
                        puedeIrAtras: true,
                        puedeIrAdelante: puedeAvanzar,
                        motivoAdelante: "Es el mes más reciente",
                        onAtras: { cambiar(a: FlotillaRules.mesAnterior(mes)) },
                        onAdelante: { cambiar(a: FlotillaRules.mesSiguiente(mes)) }
                    )
                    if cargando && vehiculos.isEmpty {
                        NxEsqueletoAgrupada(filas: 3)
                    }
                    if let error {
                        NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                    }
                    if let resumen = datos?.resumen {
                        cifras(resumen)
                    }
                    porAtender
                    let reparto = FlotillaRules.repartoDelMes(datos?.reparto)
                    if !reparto.isEmpty {
                        NxAgrupada(titulo: "A dónde se fue") {
                            ForEach(Array(reparto.enumerated()), id: \.element.id) { indice, r in
                                if indice > 0 { NxAgrupadaDivisor() }
                                FilaImporte(
                                    titulo: r.nombre,
                                    detalle: r.nota,
                                    importe: FlotillaRules.pesos(r.importe),
                                    extra: extra(de: r)
                                )
                            }
                        }
                    }
                    if !vehiculos.isEmpty {
                        let texto = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
                        let vistos = texto.isEmpty ? vehiculos : vehiculos.filter { $0.titulo.localizedCaseInsensitiveContains(texto) }
                        VStack(alignment: .leading, spacing: 8) {
                            NxTituloConLupa(
                                titulo: "Flotilla",
                                subtitulo: "\(vehiculos.count) en total, \(ocupados) afuera",
                                consulta: vehiculos.count > 6 ? $consulta : nil,
                                placeholder: "Buscar por nombre o placas"
                            )
                            if vistos.isEmpty {
                                NxEmptyState(
                                    title: "Sin coincidencias",
                                    subtitle: "Prueba con otro nombre o con las placas.",
                                    systemImage: "magnifyingglass",
                                    actionLabel: "Limpiar búsqueda",
                                    onAction: { consulta = "" }
                                )
                            } else {
                                NxAgrupada {
                                    ForEach(Array(vistos.enumerated()), id: \.element.id) { indice, v in
                                        if indice > 0 { NxAgrupadaDivisor() }
                                        fila(v)
                                    }
                                }
                            }
                        }
                    }
                    if !cargando && error == nil && vehiculos.isEmpty {
                        NxEmptyState(
                            title: "Sin vehículos",
                            subtitle: "Todavía no hay vehículos dados de alta. Cuando estén, aquí ves quién trae cada uno y lo que cuesta.",
                            systemImage: "car"
                        )
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task(id: vuelta) { await cargar() }
        .nxAbrirPrimero(vehiculos.first?.id) { _ in abierto = vehiculos.first }
        .nxDetalle(item: $abierto, id: { $0.id }, activo: !vehiculos.isEmpty, vacio: "Elige un vehículo", "Aquí ves su ficha sin perder la lista.") { vehiculo in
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
                empiezaRechazando: true,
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

    /// Todos los avisos del mes juntos en un grupo: el punto de color dice cuánto urge cada uno.
    @ViewBuilder
    private var porAtender: some View {
        let avisos = datos?.avisos ?? []
        if !avisos.isEmpty {
            NxAgrupada(titulo: "Por atender · \(avisos.count)") {
                ForEach(Array(avisos.enumerated()), id: \.offset) { indice, aviso in
                    if indice > 0 { NxAgrupadaDivisor() }
                    // Se abre la unidad: ahí se corrige lo que el aviso pide.
                    if let vehiculo = vehiculos.first(where: { $0.id == aviso.vehicleId }) {
                        Button { abierto = vehiculo } label: { filaDeAviso(aviso, abre: true) }.buttonStyle(.plain)
                    } else {
                        filaDeAviso(aviso, abre: false)
                    }
                }
            }
        }
    }

    private func filaDeAviso(_ aviso: AvisoFlotilla, abre: Bool) -> some View {
        HStack(alignment: .center, spacing: 12) {
            Circle()
                .fill(aviso.tono == "danger" ? NxColors.rojo : (aviso.tono == "warning" ? NxColors.naranja : NxColors.azul))
                .frame(width: 10, height: 10)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(aviso.titulo ?? "")
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                if let texto = aviso.texto, !texto.isEmpty {
                    Text(texto)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            if abre {
                Image(systemName: "chevron.right")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s + 2)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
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
            // Un error sin hoja abierta se cuenta aquí, junto a lo que se intentó decidir.
            if revisando == nil, let errorDecision {
                Text(errorDecision)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // La cuenta va dentro del título, no suelta a la derecha.
            NxAgrupada(titulo: "Solicitudes por aprobar · \(pendientes.count)") {
                ForEach(Array(pendientes.enumerated()), id: \.element.id) { indice, solicitud in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaSolicitudVehiculo(
                        solicitud: solicitud,
                        decidiendo: decidiendo,
                        onRechazar: {
                            errorDecision = nil
                            revisando = solicitud
                        },
                        onAprobar: {
                            NxHaptics.exito()
                            decidir(solicitud, aprobar: true, nota: nil)
                        }
                    )
                }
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

    /// Las cifras del mes, como filas de una lista agrupada (etiqueta a la izquierda, cifra tabular a la derecha). El
    /// dinero va con centavos y, en los resúmenes, con la moneda.
    private func cifras(_ r: ResumenMes) -> some View {
        let hayCosto = (r.costoMes ?? 0) > 0
        let hayKm = (r.km ?? 0) > 0
        let hayGenerales = (r.aIndirectos ?? 0) > 0
        // Solo las cifras que ya existen: a principio de mes eran cuatro renglones de rayas.
        return NxAgrupada(titulo: "Este mes") {
            if !hayCosto && !hayKm && r.porKm == nil && !hayGenerales {
                NxFila(titulo: "Todavía no hay gastos ni recorridos")
            }
            if hayCosto {
                FilaCifra(etiqueta: "Costo del mes", valor: FlotillaRules.pesos(r.costoMes))
                if hayKm || r.porKm != nil || hayGenerales { NxAgrupadaDivisor() }
            }
            if hayKm {
                FilaCifra(etiqueta: "Recorridos", valor: FlotillaRules.km(r.km))
                if r.porKm != nil || hayGenerales { NxAgrupadaDivisor() }
            }
            if r.porKm != nil {
                FilaCifra(etiqueta: "Por kilómetro", valor: FlotillaRules.pesos(r.porKm))
                if hayGenerales { NxAgrupadaDivisor() }
            }
            if hayGenerales {
                FilaCifra(
                    etiqueta: "Gastos generales",
                    valor: FlotillaRules.pesos(r.aIndirectos),
                    nota: "La parte del costo que no es de un proyecto: oficina y vehículos parados."
                )
            }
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
        let delMesTexto: String? = partes.isEmpty ? nil : partes.joined(separator: " · ")
        return Button {
            NxHaptics.tick()
            abierto = v
        } label: {
            FilaDeVehiculo(
                titulo: v.titulo,
                detalles: [FlotillaRules.quienLoTrae(v), delMesTexto].compactMap { $0 }.filter { $0 != chip },
                chipTexto: chip,
                chipTono: tono
            )
            // La pidieron para una hora que ya pasó: se dice aquí, no solo en su solicitud.
            .conAviso(FlotillaRules.avisoDePedida(v))
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .nxRenglonAbierto(v.id)
        .accessibilityHint("Abre la ficha del vehículo")
        .accessibilityIdentifier("flotilla-unidad-\(v.id)")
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
        // Las tres lecturas salen a la vez: la pantalla espera a tenerlas todas para pintarse, y en fila tardaba la suma.
        let solicitudesEnCamino = Task { await cargarSolicitudes() }
        let mesEnCamino = Task { try await VehiculosRepository.shared.flotillaMes(pedido) }
        // Van aparte: si falla el mes, la lista de quién trae qué se sigue viendo.
        do {
            vehiculos = try await VehiculosRepository.shared.flotilla()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar la flotilla")
        }
        do {
            let d = try await mesEnCamino.value
            if pedido == mes { datos = d }
        } catch {
            if self.error == nil { self.error = error.toUserMessage(fallback: "No se pudo cargar el mes") }
        }
        await solicitudesEnCamino.value
        cargando = false
        if !leida { leida = true }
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

/// Una solicitud de otra persona, igual que en Android (`FilaSolicitud`): el vehículo, quién lo pide, cuándo, para qué y con qué
/// palabras; «Rechazar» (pide el motivo en su hoja) y «Aprobar» en la misma fila.
private struct FilaSolicitudVehiculo: View {
    let solicitud: SolicitudPorAprobar
    private var faltaLaFinal: Bool { (solicitud.approvalStep ?? 0) > 0 }
    let decidiendo: Bool
    let onRechazar: () -> Void
    let onAprobar: () -> Void

    private var detalles: [String] {
        [
            faltaLaFinal ? "Ya tiene la primera firma: falta la final" : nil,
            FlotillaRules.quienPide(solicitud),
            FlotillaRules.rango(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada),
            solicitud.actividad?.titulo?.nilSiVacio,
            solicitud.motivoUso?.nilSiVacio.map { "«\($0)»" },
        ].compactMap { $0 }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            FilaDeVehiculo(titulo: FlotillaRules.vehiculoDe(solicitud), detalles: detalles, lineasPorDetalle: 1) { EmptyView() }
                .accessibilityElement(children: .combine)
            // En ámbar, como en Inicio y en Aprobaciones: es lo que cambia la decisión.
            if let vencida = FlotillaRules.fechasVencidas(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada, ahora: NxClock.now) {
                Text(vencida)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.warningText)
                    .padding(.horizontal, NxSpacing.screenH)
            }
            HStack(spacing: 12) {
                Spacer(minLength: 0)
                Button(action: onRechazar) {
                    Text("Rechazar")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(decidiendo ? NxColors.muted : NxColors.dangerText)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(decidiendo)
                .accessibilityIdentifier("flotilla-rechazar-\(solicitud.id)")
                if let texto = FlotillaRules.textoAprobar(
                    inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada, ahora: NxClock.now, faltaLaFinal: faltaLaFinal
                ) {
                    NxBotonDeFila(titulo: decidiendo ? "Enviando…" : texto, habilitado: !decidiendo, accion: onAprobar)
                        .accessibilityIdentifier("flotilla-aprobar-\(solicitud.id)")
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.bottom, 6)
        }
    }
}

/// La ficha de un vehículo para el CEO: en qué se va cada kilómetro, gasolina, viajes y mantenimiento.
struct FichaDireccionView: View {
    let vehiculo: VehiculoFlota

    @State private var ficha: FichaDireccion?
    @State private var cargando = true
    @State private var error: String?
    @State private var unidad = false
    @State private var aviso: String?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(vehiculo.titulo)
                        .font(NxV2Type.titulo)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    Text(FlotillaRules.quienLoTrae(vehiculo))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                    if let pedidaVencida = FlotillaRules.avisoDePedida(vehiculo) {
                        Text(pedidaVencida)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.warningText)
                    }
                }
                .padding(.horizontal, 4)
                if vehiculo.id > 0 { NxSecondaryButton("Datos, servicios y papeles", fullWidth: true) { unidad = true } }
                if cargando && ficha == nil {
                    NxEsqueletoAgrupada(filas: 3)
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
        .nxRecargable { await cargar() }
        .task { await cargar() }
        .avisoSnackbar($aviso)
        .sheet(isPresented: $unidad) {
            HojaDeLaUnidad(vehiculoId: vehiculo.id) { texto in
                aviso = texto
                Task { await cargar() }
            }
        }
    }

    @ViewBuilder
    private func contenido(_ f: FichaDireccion) -> some View {
        NxAgrupada {
            // Lo que no se sabe no se pinta: tres rayas seguidas no dicen nada.
            if let porKm = f.costos?.porKm {
                FilaCifra(etiqueta: "Cada kilómetro", valor: FlotillaRules.pesos2(porKm))
                NxAgrupadaDivisor()
            }
            if let usado = f.rendimiento?.usado {
                FilaCifra(etiqueta: "Rendimiento", valor: FlotillaRules.kmPorLitro(usado))
                NxAgrupadaDivisor()
            }
            if let km = f.odometro?.km {
                FilaCifra(etiqueta: "Odómetro", valor: FlotillaRules.km(km))
                NxAgrupadaDivisor()
            }
            FilaCifra(etiqueta: "Próximo servicio", valor: FlotillaRules.textoServicio(f.proximoServicio))
        }
        if let partes = f.costos?.desglose, !partes.isEmpty {
            NxAgrupada(titulo: "En qué se va cada kilómetro") {
                ForEach(Array(partes.enumerated()), id: \.offset) { indice, p in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaImporte(titulo: p.nombre ?? "", detalle: nil, importe: FlotillaRules.pesos2(p.importe))
                }
            }
        }
        NxAgrupada(titulo: "Gasolina") {
            if let g = f.gasolina {
                // 7.5: el versus en dinero contra el rendimiento oficial (solo llega a quien ve costos).
                Text(FlotillaRules.gasolinaContraOficial(g))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(g.diferencia > 0 ? NxColors.warningText : NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, NxSpacing.s + 2)
                if !f.cargas.isEmpty { NxAgrupadaDivisor() }
            }
            if f.cargas.isEmpty { TextoVacio(texto: "Sin cargas todavía.") }
            ForEach(Array(f.cargas.enumerated()), id: \.offset) { indice, c in
                if indice > 0 { NxAgrupadaDivisor() }
                FilaImporte(
                    titulo: FlotillaRules.fechaCorta(c.fecha),
                    detalle: detalle(de: c),
                    importe: FlotillaRules.pesos2(c.importe)
                )
            }
        }
        NxAgrupada(titulo: "Viajes") {
            if f.viajes.isEmpty { TextoVacio(texto: "Sin viajes registrados.") }
            ForEach(Array(f.viajes.enumerated()), id: \.offset) { indice, t in
                if indice > 0 { NxAgrupadaDivisor() }
                NxAbreFicha(ficha: t.actividad?.id.map { .actividad($0) }) { _ in
                    FilaImporte(
                        titulo: t.destino?.nombre ?? t.actividad?.titulo ?? "Sin ligar",
                        detalle: detalle(de: t),
                        importe: FlotillaRules.pesos(t.importe)
                    )
                }
            }
        }
        NxAgrupada(titulo: "Mantenimiento") {
            if let m = f.costos?.mantenimiento {
                FilaImporte(titulo: "Gastado", detalle: "Reservado: \(FlotillaRules.pesos(m.apartado))", importe: FlotillaRules.pesos(m.gastado))
                NxAgrupadaDivisor()
            }
            if f.servicios.isEmpty { TextoVacio(texto: "Sin servicios registrados.") }
            ForEach(Array(f.servicios.enumerated()), id: \.offset) { indice, s in
                if indice > 0 { NxAgrupadaDivisor() }
                FilaImporte(
                    titulo: s.concepto ?? "",
                    detalle: detalle(de: s),
                    importe: FlotillaRules.pesos(s.costo)
                )
            }
        }
        if f.costos == nil {
            Text("Falta su precio de compra para calcular lo que cuesta: ponlo en «Datos, servicios y papeles».")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .padding(.horizontal, 4)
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
                NxAgrupada {
                    NxFila(
                        titulo: "Quién cambió qué",
                        subtitulo: "Cambios, notas y lo que Nexara hace sola.",
                        chevron: true
                    )
                }
            }
            .buttonStyle(.plain)
            .accessibilityHint("Abre el historial de cambios y notas")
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

private struct TextoVacio: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxV2Type.secundario)
            .foregroundStyle(NxColors.muted)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s + 2)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
    }
}

/// Una cifra de la lista agrupada: etiqueta a la izquierda (17), cifra tabular a la derecha (22 seminegrita) y, si hace
/// falta, una nota de 13 debajo de la etiqueta. Con letra muy grande, una debajo de la otra.
private struct FilaCifra: View {
    let etiqueta: String
    let valor: String
    var nota: String? = nil

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    textos
                    cifra
                }
            } else {
                HStack(alignment: .center, spacing: NxSpacing.m) {
                    textos
                    cifra
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s + 2)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var textos: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(etiqueta)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg)
            if let nota, !nota.isEmpty {
                Text(nota)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var cifra: some View {
        Text(valor)
            .font(NxV2Type.cuerpoFuerte)
            .monospacedDigit()
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .layoutPriority(1)
    }
}

/// Un renglón con su importe a la derecha. El nombre va en su propia línea, como en toda la app.
private struct FilaImporte: View {
    let titulo: String
    let detalle: String?
    let importe: String
    var extra: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                if let detalle, !detalle.isEmpty {
                    Text(detalle)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 2) {
                Text(importe)
                    .font(NxV2Type.cuerpoFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                if let extra, !extra.isEmpty {
                    Text(extra)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s + 2)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
