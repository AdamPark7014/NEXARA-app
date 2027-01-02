import SwiftUI

/// Pagar semana, quincena, mes o las fechas que se elijan — espejo de `PagoPeriodoPanel.kt`. Solo dirección llega aquí. Con
/// dinero no se deja una cuenta vieja a la vista: si la carga falla, se dice y se reintenta.
struct PagoPeriodoView: View {
    private enum Hoja: Identifiable {
        case fechas
        case recibo(Int)

        var id: String {
            switch self {
            case .fechas: return "fechas"
            case .recibo(let id): return "recibo-\(id)"
            }
        }
    }

    @State private var tipo = PagoPeriodoReglas.Tipo.semana
    @State private var periodo = PagoPeriodoReglas.periodo(.semana, dia: AttendanceClock.dayString(NxClock.now))
    @State private var datos: EquipoPeriodo?
    @State private var error: String?
    @State private var hoja: Hoja?
    @State private var persona: FilaPeriodo?
    /// El recibo que se pidió desde la cuenta: en el iPhone sale cuando esa hoja ya bajó.
    @State private var reciboPedido: Int?
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles
    @State private var aviso: String?
    /// El pago quedó, pero falta algo: se lee con calma, no en una cinta que se va sola.
    @State private var pendiente: String?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                selector
                if let pendiente { faltaAlgo(pendiente) }
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if let datos {
                    contenido(datos)
                } else {
                    NxSkeletonList(itemCount: 6, itemHeight: 64)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.xs)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task(id: periodo) { await cargar() }
        .avisoSnackbar($aviso, abajo: NxSpacing.screenH)
        .sheet(item: $hoja) { hoja in
            switch hoja {
            case .fechas:
                ElegirFechasView(actual: periodo, onCerrar: { self.hoja = nil }) { elegido in
                    self.hoja = nil
                    desdeLaLista(.fechas, elegido)
                }
            case .recibo(let id):
                NavigationStack {
                    ReciboNominaDetalleView(reciboId: id, onCambio: { Task { await cargar() } })
                        .nxBrandNavBar(title: "Recibo de nómina")
                        .toolbar {
                            ToolbarItem(placement: .topBarLeading) {
                                Button("Cerrar") { self.hoja = nil }
                            }
                        }
                }
            }
        }
        .nxAbrirPrimero(primera?.userId) { _ in persona = primera }
        .nxHojaODetalle(
            item: $persona,
            id: { $0.userId },
            vacio: "Elige a una persona", "Aquí ves su cuenta sin perder la lista.",
            alCerrar: {
                if let id = reciboPedido { hoja = .recibo(id) }
                reciboPedido = nil
            }
        ) { fila in
            PagarPersonaView(
                fila: fila,
                periodo: periodo,
                onCerrar: { persona = nil },
                onPeriodo: { cambiar(.fechas, $0) },
                onCambio: { Task { await cargar() } },
                onHecho: { texto, falta in
                    // Al lado de la lista se pudo abrir a otra persona mientras se registraba este pago.
                    if persona?.userId == fila.userId { persona = nil }
                    if falta { pendiente = texto } else { aviso = texto }
                },
                onRecibo: { id in
                    if anchoDePaneles != nil {
                        hoja = .recibo(id)
                    } else {
                        reciboPedido = id
                        persona = nil
                    }
                }
            )
        }
    }

    /// Lo primero de la lista: a quien falta pagarle.
    private var primera: FilaPeriodo? {
        let filas = datos?.filas ?? []
        return filas.first { $0.pagado == nil && HorariosReglas.centavos($0.total) > 0 } ?? filas.first
    }

    private func faltaAlgo(_ texto: String) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Entendido", fullWidth: true) { pendiente = nil }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }

    private var selector: some View {
        VStack(spacing: NxSpacing.s) {
            NxPeriodNavigator(
                titulo: tipo == .fechas ? PagoPeriodoReglas.titulo(periodo) : "\(tipo.rawValue) · \(PagoPeriodoReglas.titulo(periodo))",
                elegible: true,
                onAtras: { desdeLaLista(tipo, PagoPeriodoReglas.mover(tipo, periodo, hacia: -1)) },
                onAdelante: { desdeLaLista(tipo, PagoPeriodoReglas.mover(tipo, periodo, hacia: 1)) }
            )
            // «Semana · 30 nov – 6 dic ▾»: el tipo de periodo y las fechas se eligen en el mismo lugar, igual que en Android.
            .overlay {
                Menu {
                    ForEach(PagoPeriodoReglas.Tipo.allCases, id: \.rawValue) { t in
                        Button {
                            if t == .fechas {
                                hoja = .fechas
                            } else {
                                desdeLaLista(t, PagoPeriodoReglas.periodo(t, dia: AttendanceClock.dayString(NxClock.now)))
                            }
                        } label: {
                            let nombre = t == .fechas ? "Elegir fechas" : t.rawValue
                            if t == tipo { Label(nombre, systemImage: "checkmark") } else { Text(nombre) }
                        }
                    }
                } label: {
                    Color.clear.contentShape(Rectangle())
                }
                .padding(.horizontal, NxMetrics.minTap)
                .accessibilityLabel("Elegir periodo")
                .accessibilityIdentifier("nomina-periodo")
            }
        }
    }

    /// Otras fechas desde la lista: en el iPad, la cuenta abierta al lado era de las anteriores.
    private func desdeLaLista(_ nuevoTipo: PagoPeriodoReglas.Tipo, _ nuevo: PeriodoNomina) {
        persona = nil
        cambiar(nuevoTipo, nuevo)
    }

    private func cambiar(_ nuevoTipo: PagoPeriodoReglas.Tipo, _ nuevo: PeriodoNomina) {
        tipo = nuevoTipo
        guard nuevo != periodo else { return }
        // Otras fechas, otros montos: lo anterior no se queda en pantalla.
        datos = nil
        error = nil
        periodo = nuevo
    }

    private func cargar() async {
        let p = periodo
        do {
            let r = try await PagosPeriodoRepository.shared.equipo(p)
            guard p == periodo else { return }
            datos = r
            error = nil
        } catch is CancellationError {
            return
        } catch {
            guard p == periodo, !Task.isCancelled else { return }
            datos = nil
            self.error = error.toUserMessage(fallback: "No se pudo cargar la nómina")
        }
    }

    // MARK: La lista

    @ViewBuilder
    private func contenido(_ d: EquipoPeriodo) -> some View {
        let filas = d.filas ?? []
        if filas.isEmpty {
            NxEmptyState(
                title: "Nadie en la nómina",
                subtitle: "Aquí salen las personas con nómina en las fechas que elijas.",
                systemImage: PagosRules.iconoVacio
            )
        } else {
            NxCifrasCompactas(cifras: [
                NxCifraCompacta(id: "porPagar", valor: HorariosReglas.pesos(d.totales?.porPagar), etiqueta: "por pagar"),
                NxCifraCompacta(id: "personas", valor: "\(d.totales?.personas ?? 0)", etiqueta: d.totales?.personas == 1 ? "persona" : "personas"),
                NxCifraCompacta(id: "pagadas", valor: "\(d.totales?.pagadas ?? 0)", etiqueta: "con pago"),
            ])
            let sinPago = filas.filter { $0.pagado == nil }
            let conPago = filas.filter { $0.pagado != nil }
            grupo("Por pagar", sinPago.filter { HorariosReglas.centavos($0.total) > 0 })
            grupo("Pagados en parte", conPago.filter { PagoPeriodoReglas.loQueFalta(periodo, $0.pagado) != nil })
            grupo("Ya pagados", conPago.filter { PagoPeriodoReglas.loQueFalta(periodo, $0.pagado) == nil })
            let sinMonto = sinPago.filter { HorariosReglas.centavos($0.total) <= 0 }
            grupo("Sin monto", sinMonto.filter { $0.sinSueldo != true })
            // El título lo dice una vez para todos; cada renglón ya no lo repite.
            let sinSueldo = sinMonto.filter { $0.sinSueldo == true }
            // Primero lo que resuelve la lista: al final quedaba debajo de todas las rayas.
            if !sinSueldo.isEmpty, abreUsuarios {
                NxAgrupada {
                    NavigationLink {
                        UsuariosView().nxBrandNavBar(title: CoreExtraModule.usuarios.title, modulo: CoreExtraModule.usuarios.rawValue)
                    } label: {
                        NxFila(titulo: "Capturar sueldos en Usuarios", subtitulo: "Sin sueldo no se puede pagar: va en la ficha de cada quien", chevron: true)
                    }
                    .buttonStyle(.plain)
                }
            }
            grupo("Sin sueldo capturado · \(sinSueldo.count)", sinSueldo, pie: abreUsuarios ? nil : "Se captura en Usuarios, en la ficha de cada quien.")
        }
    }

    /// Quien no tiene el módulo solo lee dónde se captura.
    private var abreUsuarios: Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        return CoreNavigation.extraModules(for: user).contains(.usuarios)
    }

    @ViewBuilder
    private func grupo(_ titulo: String, _ filas: [FilaPeriodo], pie: String? = nil) -> some View {
        if !filas.isEmpty {
            NxAgrupada(titulo: titulo, pie: pie) {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, f in
                    if i > 0 { NxInsetDivider() }
                    fila(f).nxRenglonAbierto(f.userId)
                }
            }
        }
    }

    private func fila(_ f: FilaPeriodo) -> some View {
        let detalle = f.pagado?.texto
            ?? PagoPeriodoReglas.asistenciaCorta(f.asistencia)
        let sugeridos = f.sugeridos ?? 0
        let conDinero = f.pago != nil || f.pagado != nil || f.sinSueldo != true
        return NxFila(
            titulo: f.nombre ?? "",
            subtitulo: detalle,
            // Sin nada que enseñar a la derecha va la flecha: el renglón se abre igual que los demás.
            chevron: !conDinero && sugeridos == 0,
            onClick: { persona = f },
            leading: { NxAvatar(nombre: f.nombre ?? "", url: f.avatarUrl, size: 40).nxCaraAbre(f.userId) },
            trailing: {
                VStack(alignment: .trailing, spacing: 4) {
                    // Sin sueldo no se sabe cuánto toca: «$0.00» se leía como si no se le pagara nada, y once rayas no decían nada que
                    // no diga el título.
                    if conDinero {
                        NxDinero.fila(HorariosReglas.pesos(f.pago?.total ?? f.total))
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                    }
                    if let recibo = f.pago?.recibo {
                        let estado = RecibosNominaRules.estado(recibo.estado)
                        NxStatusChip(text: estado.etiqueta, tone: estado.tono)
                    } else if f.pagado == nil && sugeridos > 0 {
                        Text(sugeridos == 1 ? "1 descuento" : "\(sugeridos) descuentos")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
            }
        )
    }
}

// MARK: - Fechas

private struct ElegirFechasView: View {
    let onCerrar: () -> Void
    let onElegir: (PeriodoNomina) -> Void

    @State private var desde: String
    @State private var hasta: String?
    @State private var mes: String

    init(actual: PeriodoNomina, onCerrar: @escaping () -> Void, onElegir: @escaping (PeriodoNomina) -> Void) {
        self.onCerrar = onCerrar
        self.onElegir = onElegir
        _desde = State(initialValue: actual.desde)
        _hasta = State(initialValue: actual.hasta)
        _mes = State(initialValue: AusenciasReglas.mes(de: actual.hasta))
    }

    var body: some View {
        let elegido = PeriodoNomina(desde: desde, hasta: hasta ?? desde)
        let muchos = elegido.dias > PagoPeriodoReglas.maxDias
        NxSheet(
            title: "Elegir fechas",
            actionLabel: "Ver \(AusenciasReglas.cuantos(elegido.dias))",
            actionEnabled: !muchos,
            disabledReason: muchos ? "Se pagan hasta \(PagoPeriodoReglas.maxDias) días a la vez." : nil,
            size: .alta,
            onCancel: onCerrar,
            onAction: { onElegir(elegido) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(hasta == nil ? "Ahora toca el último día." : "Toca el primer día y luego el último.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                CalendarioDeDias(
                    mes: mes,
                    onMes: { mes = $0 },
                    elegidos: Set(AusenciasReglas.dias(desde: elegido.desde, hasta: elegido.hasta)),
                    onTocar: { dia in
                        let r = PagoPeriodoReglas.tocar(desde: desde, hasta: hasta, dia: dia)
                        desde = r.desde
                        hasta = r.hasta
                    }
                )
                Text(PagoPeriodoReglas.titulo(elegido)).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
            }
        }
    }
}

// MARK: - Asistencia

/// Los datos de asistencia del periodo; los usa también el recibo.
struct AsistenciaDeNominaView: View {
    let asistencia: AsistenciaNomina
    var dias: [DiaDeNomina] = []

    var body: some View {
        NxAgrupada(titulo: "Asistencia") {
            ForEach(Array(PagoPeriodoReglas.asistenciaEnDatos(asistencia, dias: dias).enumerated()), id: \.offset) { i, dato in
                if i > 0 { NxAgrupadaDivisor() }
                HStack(spacing: NxSpacing.m) {
                    Text(dato.titulo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(dato.valor)
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.trailing)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 10)
                .accessibilityElement(children: .combine)
            }
        }
    }
}

// MARK: - Una persona

/// La cuenta de una persona: conceptos, descuentos por decidir, ajuste, asistencia y cómo se paga. Si ya se pagó, su recibo,
/// lo que falta y anular.
private struct PagarPersonaView: View {
    let fila: FilaPeriodo
    let onCerrar: () -> Void
    let onPeriodo: (PeriodoNomina) -> Void
    let onCambio: () -> Void
    /// Texto para la persona y si algo quedó pendiente.
    let onHecho: (String, Bool) -> Void
    let onRecibo: (Int) -> Void

    @State private var periodo: PeriodoNomina
    @State private var datos: PersonaPeriodo?
    @State private var falla: String?
    @State private var enviando = false
    @State private var errorEnvio: String?

    @State private var descontar: Set<String> = []
    @State private var ajustando = false
    @State private var resta = 0
    @State private var importe = ""
    @State private var motivo = ""
    @State private var forma = "transferencia"
    @State private var comprobante: ComprobanteAdjunto?
    @State private var camara = false
    @State private var anulando = false
    @State private var motivoAnular = ""
    /// La pantalla donde se captura el sueldo o se aprueban las horas.
    @State private var arreglar: CoreExtraModule?

    init(
        fila: FilaPeriodo,
        periodo: PeriodoNomina,
        onCerrar: @escaping () -> Void,
        onPeriodo: @escaping (PeriodoNomina) -> Void,
        onCambio: @escaping () -> Void,
        onHecho: @escaping (String, Bool) -> Void,
        onRecibo: @escaping (Int) -> Void
    ) {
        self.fila = fila
        self.onCerrar = onCerrar
        self.onPeriodo = onPeriodo
        self.onCambio = onCambio
        self.onHecho = onHecho
        self.onRecibo = onRecibo
        _periodo = State(initialValue: periodo)
    }

    private var ajuste: Int {
        guard ajustando else { return 0 }
        return (Dinero.parsearCentavos(importe) ?? 0) * (resta == 1 ? -1 : 1)
    }

    private var total: Int {
        PagoPeriodoReglas.totalElegido(total: datos?.total, sugeridos: datos?.sugeridos ?? [], descontar: descontar, ajuste: ajuste)
    }

    private var falta: String? {
        PagoPeriodoReglas.faltaParaPagar(
            total: total, forma: forma, conComprobante: comprobante != nil, ajuste: ajustando ? ajuste : nil, motivo: motivo
        )
    }

    private var sePuedePagar: Bool { datos != nil && datos?.pagado == nil }

    /// Sin sueldo no hay nada que pagar: lo que sigue es capturarlo, no un «Pagar $0.00» apagado.
    private var faltaElSueldo: Bool { sePuedePagar && fila.sinSueldo == true && total <= 0 && tiene(.usuarios) }

    private func seguir() {
        if faltaElSueldo { arreglar = .usuarios } else { pagar() }
    }

    private var textoDeAccion: String? {
        guard sePuedePagar else { return nil }
        return faltaElSueldo ? "Capturar sueldo" : "Pagar \(HorariosReglas.pesos(Double(max(total, 0)) / 100))"
    }

    var body: some View {
        NxSheet(
            title: fila.nombre ?? "Pago",
            cancelLabel: sePuedePagar ? "Cancelar" : "Cerrar",
            actionLabel: textoDeAccion,
            actionEnabled: (falta == nil || faltaElSueldo) && !enviando,
            actionLoading: enviando,
            disabledReason: faltaElSueldo ? nil : falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: sePuedePagar ? { seguir() } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text(PagoPeriodoReglas.titulo(periodo)).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                if let datos {
                    if let yaPagado = datos.pagado { pagado(datos, yaPagado) } else { cuenta(datos) }
                } else if let falla {
                    NxErrorBlock(message: falla, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                }
            }
        }
        .task(id: periodo) { await cargar() }
        .sheet(item: $arreglar, onDismiss: { Task { await cargar() } }) { pantallaParaArreglar($0) }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Comprobante",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { foto in
                    comprobante = ComprobanteReglas.desde(foto: foto)
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    // MARK: La cuenta

    private func tiene(_ modulo: CoreExtraModule) -> Bool {
        guard let user = SessionStore.shared.currentUser else { return false }
        return CoreNavigation.extraModules(for: user).contains(modulo)
    }

    /// Su expediente con la captura del sueldo abierta, o Desempeño, encima de la cuenta; al cerrar se vuelve a leer.
    @ViewBuilder
    private func pantallaParaArreglar(_ modulo: CoreExtraModule) -> some View {
        if modulo == .usuarios {
            HojaExpediente(userId: fila.userId, nombre: fila.nombre ?? "", capturarSueldo: true)
        } else {
            NavigationStack {
                KpisEquipoView()
                    .nxBrandNavBar(title: modulo.title, modulo: modulo.rawValue)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) { Button("Cerrar") { arreglar = nil } }
                    }
            }
        }
    }

    @ViewBuilder
    private func cuenta(_ d: PersonaPeriodo) -> some View {
        ForEach(d.avisos ?? [], id: \.self) { texto in
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
        }
        // Lo que falta se resuelve desde aquí: el aviso decía qué faltaba y no a dónde ir. Solo a quien tiene esas pantallas.
        // El sueldo que falta se captura con el botón de abajo.
        if PagoPeriodoReglas.faltanHorasPorAprobar(d.avisos), tiene(.kpisEquipo) {
            NxSecondaryButton("Aprobar horas extra", enabled: !enviando, fullWidth: true) { arreglar = .kpisEquipo }
        }
        ErrorEnHoja(texto: errorEnvio)
        NxFormGroup(header: "Conceptos") {
            ForEach(Array((d.renglones ?? []).enumerated()), id: \.offset) { _, r in
                ReciboFilaDato(titulo: r.concepto, detalle: r.detalle, valor: RecibosNominaRules.dinero(r.importe))
                NxInsetDivider()
            }
            ReciboFilaDato(titulo: "Total", valor: HorariosReglas.pesos(Double(total) / 100), fuerte: true)
        }
        descuentos(d.sugeridos ?? [])
        ajusteManual
        if let asistencia = d.asistencia { AsistenciaDeNominaView(asistencia: asistencia, dias: d.dias ?? []) }
        if total > 0 { comoSePaga }
    }

    @ViewBuilder
    private var comoSePaga: some View {
        NxFormGroup(header: "Cómo se paga") {
            NxChoiceList(
                opciones: PagoPeriodoReglas.formas.map { NxOpcion(id: $0.clave, titulo: $0.texto) },
                seleccion: forma,
                habilitado: !enviando
            ) { forma = $0 }
        }
        if forma != PagoPeriodoReglas.efectivo {
            ComprobanteCampo(
                titulo: "Comprobante",
                pista: "La foto o el PDF de la transferencia o del depósito.",
                adjunto: $comprobante,
                habilitado: !enviando,
                onTomarFoto: { camara = true }
            )
        }
        Text("Queda con fecha de hoy. Se emite su recibo con la firma de Christian y le llega para firmar.")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private func descuentos(_ sugeridos: [DescuentoSugerido]) -> some View {
        if !sugeridos.isEmpty {
            NxFormGroup(header: "Descuentos por decidir", footer: "Marca solo los que quieras descontar.") {
                ForEach(Array(sugeridos.enumerated()), id: \.offset) { i, s in
                    if i > 0 { NxInsetDivider() }
                    let fecha = s.fecha ?? ""
                    let marcado = descontar.contains(fecha)
                    Button {
                        if marcado { descontar.remove(fecha) } else { descontar.insert(fecha) }
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: marcado ? "checkmark.square.fill" : "square")
                                .font(.system(size: 22))
                                .foregroundStyle(marcado ? NxColors.brand : NxColors.borderStrong)
                                .accessibilityHidden(true)
                            Text(s.concepto ?? "")
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            Text(HorariosReglas.pesos(-(s.monto ?? 0)))
                                .font(NxType.bodyMedium)
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg2)
                        }
                        .padding(.horizontal, NxSpacing.screenH)
                        .frame(minHeight: 52)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(enviando)
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(marcado ? .isSelected : [])
                }
            }
        }
    }

    @ViewBuilder
    private var ajusteManual: some View {
        if ajustando {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSegmented(options: ["Sumar", "Restar"], selection: $resta)
                CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
                CampoDelineado(etiqueta: "Motivo del ajuste", texto: $motivo, habilitado: !enviando, maxLargo: 300)
                Text("Se guarda al registrar el pago.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                NxSecondaryButton("Quitar ajuste", enabled: !enviando, fullWidth: true) { ajustando = false }
            }
        } else {
            NxSecondaryButton("Agregar un ajuste", systemImage: "plus", enabled: !enviando, fullWidth: true) { ajustando = true }
        }
    }

    // MARK: Ya pagado

    @ViewBuilder
    private func pagado(_ d: PersonaPeriodo, _ ya: YaPagado) -> some View {
        let pago = ya.tipo == "periodo" ? (d.historial ?? []).first { $0.id != nil && $0.id == ya.id } : nil
        VStack(alignment: .leading, spacing: 4) {
            Label(ya.texto ?? "Ya pagado", systemImage: "checkmark.circle.fill")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.successText)
            Text(comoSePago(ya, pago))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
        }
        if let falta = PagoPeriodoReglas.loQueFalta(periodo, ya) {
            // Lo ya pagado no se toca: se abren los días que faltan de la misma persona.
            NxPrimaryButton("Pagar lo que falta: \(PagoPeriodoReglas.titulo(falta))", enabled: !enviando) {
                datos = nil
                errorEnvio = nil
                descontar = []
                anulando = false
                periodo = falta
                onPeriodo(falta)
            }
        }
        ErrorEnHoja(texto: errorEnvio)
        if let pago, let pagoId = pago.id {
            if let reciboId = pago.recibo?.id {
                NxSecondaryButton("Ver recibo \(pago.recibo?.folio ?? "")", systemImage: "doc.text", enabled: !enviando, fullWidth: true) {
                    onRecibo(reciboId)
                }
            } else {
                NxSecondaryButton("Emitir recibo", systemImage: "doc.badge.plus", loading: enviando && !anulando, enabled: !enviando, fullWidth: true) {
                    enviar("No se pudo emitir el recibo") {
                        try await PagosPeriodoRepository.shared.emitirRecibo(pagoId)
                        return ("Recibo enviado para firma.", false)
                    }
                }
            }
        }
        if let asistencia = d.asistencia { AsistenciaDeNominaView(asistencia: asistencia, dias: d.dias ?? []) }
        if let pagoId = pago?.id { anular(pagoId) }
    }

    private func comoSePago(_ ya: YaPagado, _ pago: PagoDePeriodo?) -> String {
        guard let pago else {
            return ya.tipo == "semana" ? "Se pagó en la pestaña «Semana»." : "Se pagó en la lista de pagos."
        }
        let quien = (pago.pagadoPor ?? "").isEmpty ? "" : " Lo registró \(pago.pagadoPor ?? "")."
        return "\(HorariosReglas.pesos(pago.total)), \(HorariosReglas.forma(pago.forma).lowercased()) del \(NxFormat.fechaLegible(pago.fecha))." + quien
    }

    @ViewBuilder
    private func anular(_ pagoId: Int) -> some View {
        if anulando {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(etiqueta: "Por qué se anula", texto: $motivoAnular, habilitado: !enviando, maxLargo: 500)
                Text("Se anulan también su recibo y su póliza. Esos días se pueden volver a pagar.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxSecondaryButton(
                    "Anular pago",
                    loading: enviando,
                    enabled: !enviando && RecibosNominaRules.motivoValido(motivoAnular),
                    fullWidth: true,
                    tint: NxColors.dangerText
                ) {
                    let porque = motivoAnular
                    enviar("No se pudo anular el pago") {
                        try await PagosPeriodoRepository.shared.anular(pagoId, motivo: porque)
                        return ("Pago anulado. Esos días se pueden volver a pagar.", false)
                    }
                }
                NxSecondaryButton("No anular", enabled: !enviando, fullWidth: true) { anulando = false }
            }
        } else {
            NxSecondaryButton("Anular pago", enabled: !enviando, fullWidth: true, tint: NxColors.dangerText) { anulando = true }
        }
    }

    // MARK: Datos

    private func cargar() async {
        let p = periodo
        do {
            let r = try await PagosPeriodoRepository.shared.persona(fila.userId, p)
            guard p == periodo else { return }
            datos = r
            falla = nil
        } catch is CancellationError {
            return
        } catch {
            // Si ya estaba la cuenta, se queda con lo que se iba llenando: el servidor revisa el total al pagar.
            if p == periodo { falla = error.toUserMessage(fallback: "No se pudo leer la cuenta") }
        }
    }

    private func pagar() {
        guard falta == nil else { return }
        let nombre = fila.nombre ?? "la persona"
        let pago = PagoPorRegistrar(
            userId: fila.userId,
            periodo: periodo,
            forma: forma,
            fecha: AttendanceClock.dayString(NxClock.now),
            centavos: total,
            descontar: descontar,
            ajusteCentavos: ajuste,
            motivoAjuste: motivo,
            comprobante: forma == PagoPeriodoReglas.efectivo ? nil : comprobante
        )
        enviar("No se pudo registrar el pago") {
            if let pendiente = try await PagosPeriodoRepository.shared.pagar(pago) { return (pendiente, true) }
            return ("Pago de \(nombre) registrado. Su recibo ya le llegó para firmar.", false)
        }
    }

    /// Un envío a la vez. Si falla, la hoja sigue abierta y se vuelve a leer: sin señal no se sabe si el pago entró, y otra
    /// persona pudo pagar mientras tanto.
    private func enviar(_ fallo: String, _ hacer: @escaping () async throws -> (String, Bool)) {
        guard !enviando else { return }
        enviando = true
        errorEnvio = nil
        Task { @MainActor in
            do {
                let (texto, pendiente) = try await hacer()
                enviando = false
                NxHaptics.exito()
                onHecho(texto, pendiente)
            } catch {
                enviando = false
                errorEnvio = error.toUserMessage(fallback: fallo)
                NxHaptics.rechazo()
                await cargar()
            }
            onCambio()
        }
    }
}
