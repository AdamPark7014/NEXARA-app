import SwiftUI

/// «Pagos a empleados»: pagar un periodo (dirección), la semana por pagar y la lista de siempre — espejo de `PagosEmpleadosConSemana`.
///
/// Un solo segmentado de segmentos iguales que ocupa todo el ancho (SISTEMA-APPS): nada de 20/80. Es la
/// cabecera fija (barra + segmentado); lo demás se desplaza con la lista.
struct PagosEmpleadosConSemana: View {
    @State private var vista = 0
    @ObservedObject private var session = SessionStore.shared

    var body: some View {
        let vePagos = NominaRules.vePagos(
            permisos: session.currentUser?.permissions ?? [],
            isSuperAdmin: session.currentUser?.isSuperAdmin ?? false,
            demo: DemoMode.isActive
        )
        let paga = DemoMode.isActive
            ? DemoMode.rol == nil
            : PagoPeriodoReglas.puedePagar(email: session.currentUser?.email, isSuperAdmin: session.currentUser?.isSuperAdmin ?? false)
        let vistas = NominaRules.vistas(paga: paga, vePagos: vePagos)
        // Quien paga empieza en «Pagar»: semana, quincena, mes o las fechas que elija.
        let actual = vistas[min(vista, vistas.count - 1)]
        Group {
            switch actual {
            case .pagar: PagoPeriodoView()
            case .semana: PagoSemanalView()
            case .lista: PagosEmpleadosView()
            }
        }
        // Ola 2 (19-12-2026): el segmentado queda FIJO bajo la barra (receta de módulo compacto) y el título es grande.
        .nxEncabezadoFijo {
            if vistas.count > 1 {
                NxSegmented(options: vistas.map { $0.rawValue }, selection: $vista)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 4)
                    .padding(.bottom, NxSpacing.xs)
            }
        }
        .nxScreenBackground()
    }
}

/// Quién ve la «Lista de pagos» (web `pestanasDeNomina`, c1102bb): sin `contabilidad.view` el API responde 403, así
/// que RH (Tere) solo ve el control semanal y la lista ni se pide.
enum NominaRules {
    enum Vista: String {
        case pagar = "Pagar"
        case semana = "Semana"
        case lista = "Lista de pagos"
    }

    static func vistas(paga: Bool, vePagos: Bool) -> [Vista] {
        (paga ? [.pagar] : []) + [.semana] + (vePagos ? [.lista] : [])
    }

    static func vePagos(permisos: [String], isSuperAdmin: Bool, demo: Bool) -> Bool {
        demo || isSuperAdmin || permisos.contains("contabilidad.view")
    }
}

/// Pago de la semana: quién falta, cuánto y por qué. Con dinero no se deja un saldo viejo a la vista:
/// si la carga falla, se dice y se reintenta.
struct PagoSemanalView: View {
    /// La semana que se paga es la pasada (contada desde «hoy» del reloj de la app).
    @State private var lunes = HorariosReglas.sumar(
        HorariosReglas.lunes(AttendanceClock.dayString(NxClock.now)), -7
    )
    @State private var datos: PagoSemana?
    @State private var error: String?
    @State private var abierta: Abierta?
    @State private var prenomina = false
    /// Sube al corregir a alguien: la lista de RH se vuelve a leer.
    @State private var corregidas = 0
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles
    @State private var consulta = ""
    /// Los recibos de nómina de la semana (dirección y contabilidad). `nil` = sin permiso, sin señal o aún no llegan: la
    /// lista se pinta igual, sin la marca de recibo.
    @State private var recibos: RecibosDeSemana?

    /// Lo que se abre: la cuenta de alguien o el control de la semana. En iPad va al panel derecho.
    private enum Abierta: Hashable, Identifiable {
        case cuenta(PagoFila), control, persona(Int)
        var id: Self { self }
        /// El control no es de nadie: va con un número negativo.
        var idEnPanel: Int? {
            switch self {
            case .cuenta(let fila): return fila.userId
            case .control: return -1
            case .persona(let id): return id
            }
        }
    }

    private var primera: Abierta? {
        guard let datos else { return nil }
        if datos.montosOcultos == true { return .control }
        let filas = datos.filas ?? []
        return (filas.first { HorariosReglas.centavos($0.saldo?.saldo) > 0 } ?? filas.first).map(Abierta.cuenta)
    }

    /// A partir de cuántas personas aparece la búsqueda.
    private static let umbralBusqueda = 6

    private var hoy: String { AttendanceClock.dayString(NxClock.now) }
    private var haySiguiente: Bool { HorariosReglas.sumar(lunes, 7) <= hoy }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                selectorDeSemana
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if let datos {
                    contenido(datos)
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                }
            }
            // Ronda 3: el navegador de semana va pegado al segmentado de arriba (sin 16 pt de aire extra).
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.xs)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task(id: lunes) { await cargar() }
        .sheet(isPresented: $prenomina) {
            PrenominaView(desde: lunes, hasta: min(HorariosReglas.sumar(lunes, 6), hoy), onCreados: { Task { await cargar() } })
        }
        // En iPad el panel derecho no se queda vacío: RH entra al control de la semana; dirección, a la primera cuenta por pagar.
        .nxAbrirPrimero(primera?.idEnPanel, filtro: lunes) { _ in abierta = primera }
        .nxHojaODetalle(
            item: $abierta,
            id: { $0.idEnPanel },
            vacio: "Elige a una persona", "Aquí ves su cuenta sin perder la lista."
        ) { que in
            switch que {
            case .control:
                // Al cambiar de semana se lee la nueva desde cero.
                ControlSemanaView(lunes: lunes, onCambio: { Task { await cargar() } }).id(lunes)
            case .persona(let id):
                ControlSemanaView(lunes: lunes, personaInicial: id, onCambio: { corregidas += 1 }).id("\(lunes)-\(id)")
            case .cuenta(let fila):
                DetallePagoView(
                    lunes: lunes,
                    fila: fila,
                    reciboInicial: RecibosNominaRules.vigente(de: fila.userId, en: recibos?.items ?? []),
                    puedeEmitirRecibo: recibos?.puedeEmitir == true,
                    onPagado: { Task { await cargar() } }
                )
            }
        }
    }

    /// «‹ 30 nov al 6 dic ›» y, junto, qué semana es («Semana pasada»): así la semana anterior
    /// nunca dice «esta semana». Es el navegador de periodo ÚNICO: flechas de 44, la de adelante se queda
    /// visible en gris cuando no hay más semanas y dice por qué.
    private var selectorDeSemana: some View {
        NxPeriodNavigator(
            titulo: PagosRules.tituloSemana(lunes: lunes, hoy: hoy),
            subtitulo: PagosRules.etiquetaSemana(lunes: lunes, hoy: hoy),
            puedeIrAtras: true,
            puedeIrAdelante: haySiguiente,
            motivoAdelante: "No hay semanas por delante",
            onAtras: { mover(-7) },
            onAdelante: { mover(7) }
        )
    }

    @ViewBuilder
    private func contenido(_ d: PagoSemana) -> some View {
        let todas = d.filas ?? []
        let texto = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        let filas = texto.isEmpty ? todas : todas.filter { ($0.nombre ?? "").localizedCaseInsensitiveContains(texto) }
        if d.montosOcultos == true {
            // RH revisa y corrige los días aunque no vea dinero: la gente va aquí mismo, con quien faltó primero. En el iPad
            // esa lista ya está en el panel de al lado.
            if anchoDePaneles == nil {
                EquipoDeLaSemana(lunes: lunes, vuelta: corregidas) { abierta = .persona($0) }.id(lunes)
            } else {
                NxFormGroup { filaDeControl }
            }
            Text("Los montos los ven dirección y contabilidad.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else if todas.isEmpty {
            NxEmptyState(
                title: "Nadie en esta semana",
                subtitle: "Aparecen las personas con nómina en la semana elegida.",
                systemImage: PagosRules.iconoVacio
            )
        } else {
            resumen(d)
            if filas.isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Nadie se llama «\(texto)» en esta semana.",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { consulta = "" }
                )
            } else {
                grupo(titulo: "Faltan por pagar", repite: "Por pagar", filas: filas.filter { HorariosReglas.centavos($0.saldo?.saldo) > 0 })
                grupo(titulo: "Ya pagados", repite: "Pagado", filas: filas.filter { HorariosReglas.centavos($0.saldo?.saldo) <= 0 })
            }
            // Una vez por semana y de golpe: va al final, después de lo que se paga a diario.
            NxFormGroup {
                filaDeControl
                NxInsetDivider()
                NxFila(
                    titulo: "Prenómina",
                    subtitulo: "Crea los pagos en borrador de todo el equipo",
                    chevron: true,
                    onClick: { prenomina = true }
                )
            }
        }
    }

    private var filaDeControl: some View {
        NxFila(
            titulo: "Control de la semana",
            subtitulo: "Días, descuentos y cierre de cada persona",
            chevron: true,
            onClick: { abierta = .control }
        )
    }

    /// Lo que falta y lo ya pagado de la semana, con la lupa si la plantilla es grande, y la barra de avance debajo.
    private func resumen(_ d: PagoSemana) -> some View {
        let total = NxDinero.partir(HorariosReglas.pesos(d.totales?.final)).entero
        let cifras = [
            NxCifraCompacta(id: "por-pagar", valor: HorariosReglas.pesos(d.totales?.saldo), etiqueta: "Por pagar", color: NxColors.naranja),
            NxCifraCompacta(id: "pagado", valor: HorariosReglas.pesos(d.totales?.pagado), etiqueta: "Pagado de \(total)"),
        ]
        let avance = PagosRules.avanceDePago(pagado: d.totales?.pagado, total: d.totales?.final)
        return VStack(alignment: .leading, spacing: 8) {
            NxEncabezadoDeModulo(
                cifras: cifras,
                consulta: (d.filas?.count ?? 0) > Self.umbralBusqueda ? $consulta : nil,
                placeholder: "Buscar persona"
            )
            // Sin total no hay avance que dibujar (no es «0 %»).
            if avance != nil {
                NxProgressBar(valor: avance, tint: NxColors.brand)
            }
        }
    }

    /// `repite` es la palabra del chip que el título del grupo ya dice («Por pagar» en «Faltan por pagar»): no se repite fila
    /// por fila; solo sale el chip que agrega algo («Pago parcial»).
    @ViewBuilder
    private func grupo(titulo: String, repite: String, filas: [PagoFila]) -> some View {
        if !filas.isEmpty {
            // La cuenta va dentro del título («Faltan por pagar · 3»), sin número suelto.
            NxSectionHeader(title: "\(titulo) · \(NxFormat.integer(filas.count))")
                .padding(.top, NxSpacing.xs)
            // UNA tarjeta con las filas separadas por una línea; cada fila se abre (chevron).
            VStack(spacing: 0) {
                ForEach(Array(filas.enumerated()), id: \.element.id) { indice, fila in
                    if indice > 0 { NxInsetDivider() }
                    filaDe(fila, repite: repite)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .nxCardSurface()
        }
    }

    private func filaDe(_ fila: PagoFila, repite: String) -> some View {
        let debe = HorariosReglas.centavos(fila.saldo?.saldo) > 0
        let estado = PagosRules.estadoSemana(fila.estado)
        let importe = HorariosReglas.pesos(debe ? fila.saldo?.saldo : fila.saldo?.final)
        // Recibo de nómina de la persona en la semana (el vigente: uno anulado no cuenta).
        let recibo = RecibosNominaRules.vigente(de: fila.userId, en: recibos?.items ?? [])
        let estadoRecibo = recibo.map { RecibosNominaRules.estado($0) }
        return Button { abierta = .cuenta(fila) } label: {
            HStack(spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(fila.nombre ?? "")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    if estado.texto != repite || estadoRecibo != nil {
                        HStack(spacing: 6) {
                            if estado.texto != repite {
                                NxStatusChip(text: estado.texto, tone: estado.tono)
                            }
                            if let estadoRecibo {
                                NxStatusChip(
                                    text: "Recibo: \(estadoRecibo.etiqueta.lowercased())",
                                    tone: estadoRecibo.tono,
                                    systemImage: estadoRecibo.systemImage
                                )
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                // Los centavos más chicos (`NxDinero`).
                NxDinero.fila(importe)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
            .frame(minHeight: NxMetrics.minTap)
            .nxRenglonAbierto(fila.userId)
            .background(NxColors.card)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(
            "\(fila.nombre ?? ""), \(estado.texto), \(importe)"
                + (estadoRecibo.map { ", recibo \($0.etiqueta.lowercased())" } ?? "")
        )
        .accessibilityHint("Ver cómo se calculó")
    }

    private func mover(_ dias: Int) {
        // Otra semana, otros montos: lo anterior no se queda en pantalla.
        datos = nil
        recibos = nil
        error = nil
        // En el iPad la cuenta abierta al lado era de la otra semana.
        abierta = nil
        lunes = HorariosReglas.sumar(lunes, dias)
    }

    private func cargar() async {
        let semana = lunes
        do {
            let r = try await PagoSemanalRepository.shared.semana(semana)
            guard semana == lunes else { return }
            datos = r
            error = nil
            // Los recibos de la semana llegan aparte y sin estorbar: si no hay permiso o señal, la lista sigue igual.
            if r.montosOcultos != true {
                let lista = try? await RecibosNominaRepository.shared.deLaSemana(semana)
                if semana == lunes { recibos = lista }
            }
        } catch is CancellationError {
            return
        } catch {
            guard semana == lunes else { return }
            datos = nil
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los pagos")
        }
    }
}

/// Un renglón de la hoja de «cómo se calculó»: título y detalle a la izquierda, valor a la derecha.
private struct RenglonDePago: View {
    let titulo: String
    let detalle: String?
    let valor: String
    var enNegritas: Bool = false

    var body: some View {
        HStack(alignment: .center, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                if let detalle, !detalle.isEmpty {
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(valor)
                .font(NxFont.fijo(size: 15, weight: enNegritas ? .bold : .semibold))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(minHeight: 52)
        .accessibilityElement(children: .combine)
    }
}

/// Un renglón ya armado de «cómo se calculó» (para separarlos con `NxInsetDivider`).
private struct DatoDeCalculo: Identifiable {
    let id: Int
    let titulo: String
    let detalle: String?
    let valor: String
    var enNegritas: Bool = false
}

/// Cómo se calculó y, si es dirección y hay saldo, registrar el pago. Es una `NxSheet`: «Cerrar» arriba a la
/// izquierda y, en «Registrar pago», «Registrar» arriba a la derecha, que dice por qué está apagado.
struct DetallePagoView: View {
    let lunes: String
    let fila: PagoFila
    /// El recibo de nómina vigente de la persona en esa semana (si ya se emitió).
    var reciboInicial: ReciboNomina? = nil
    /// Solo el director general emite recibos (`RecibosDeSemana.puedeEmitir`).
    var puedeEmitirRecibo: Bool = false
    let onPagado: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var datos: PagoDetalle?
    @State private var falla: String?
    @State private var vista = 0
    @State private var importe = ""
    @State private var forma = "transferencia"
    @State private var comprobante: ComprobanteAdjunto?
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?
    @State private var aviso: String?
    /// El recibo que se emitió desde esta hoja (o el que ya había).
    @State private var reciboEmitido: ReciboNomina?
    @State private var emitiendo = false
    @State private var confirmandoEmision = false
    @State private var verRecibo = false
    @State private var corrigiendo = false
    @State private var errorDeRecibo: String?
    /// «Recibo enviado para firma»: buena noticia, aparte del aviso de la póliza (que sí pide acción).
    @State private var avisoDeRecibo: String?

    private var reciboActual: ReciboNomina? {
        if let reciboEmitido, RecibosNominaRules.estado(reciboEmitido) != .anulado { return reciboEmitido }
        return reciboInicial.flatMap { RecibosNominaRules.estado($0) == .anulado ? nil : $0 }
    }

    /// «Emitir recibo»: solo el director general, con la semana de la persona ya pagada y sin recibo vigente.
    private var puedeEmitirAhora: Bool {
        RecibosNominaRules.puedeEmitir(
            puedeEmitirRol: puedeEmitirRecibo,
            estadoPago: fila.estado,
            reciboVigente: reciboActual
        )
    }

    private var puede: Bool {
        datos?.puedeRegistrar == true && HorariosReglas.centavos(datos?.saldo?.saldo) > 0
    }

    private var registrando: Bool { puede && vista == 1 }

    private var falta: String? { HorariosReglas.faltaParaPagar(importe: importe, saldo: datos?.saldo?.saldo) }

    var body: some View {
        NxSheet(
            title: fila.nombre ?? "Pago",
            cancelLabel: registrando ? "Cancelar" : "Cerrar",
            actionLabel: registrando ? "Registrar" : nil,
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: registrando ? { registrar() } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let datos {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Saldo por pagar")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(HorariosReglas.pesos(datos.saldo?.saldo))
                                .font(NxFont.fijo(size: 28, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg)
                            Text("MXN")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    if puede {
                        NxSegmented(options: ["Cómo se calculó", "Registrar pago"], selection: $vista)
                    }
                    if let aviso {
                        Text(aviso)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let avisoDeRecibo {
                        Label(avisoDeRecibo, systemImage: "checkmark.circle.fill")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.successText)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("pago-aviso-recibo")
                    }
                    if registrando { formulario } else {
                        calculo(datos)
                        NxSecondaryButton("Corregir días y descuentos", fullWidth: true) { corrigiendo = true }
                        seccionRecibo
                    }
                } else if let falla {
                    NxErrorBlock(message: falla, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 48)
                }
            }
        }
        .task { await cargar() }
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
        .sheet(isPresented: $corrigiendo) {
            ControlSemanaView(lunes: lunes, personaInicial: fila.userId, onCambio: {
                onPagado()
                Task { await cargar() }
            })
        }
        .sheet(isPresented: $verRecibo) {
            if let recibo = reciboActual {
                NavigationStack {
                    ReciboNominaDetalleView(reciboId: recibo.id, onCambio: { onPagado() })
                        .nxBrandNavBar(title: recibo.folio ?? "Recibo")
                        .toolbar {
                            ToolbarItem(placement: .topBarLeading) {
                                Button("Cerrar") { verRecibo = false }
                            }
                        }
                }
            }
        }
        .confirmationDialog(
            "¿Emitir el recibo de \(fila.nombre ?? "la persona")?",
            isPresented: $confirmandoEmision,
            titleVisibility: .visible
        ) {
            Button("Emitir y enviar para firma") { emitirRecibo() }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Le llega por correo y como aviso para que lo revise y lo firme con el dedo.")
        }
    }

    /// El recibo de nómina de la semana: su estado y «Ver recibo»; «Emitir recibo» si ya se pagó toda y no hay uno vigente.
    @ViewBuilder
    private var seccionRecibo: some View {
        if reciboActual != nil || puedeEmitirAhora {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                NxSectionHeader(title: "Recibo de nómina")
                if let recibo = reciboActual {
                    let estadoRecibo = RecibosNominaRules.estado(recibo)
                    HStack(spacing: NxSpacing.s) {
                        NxStatusChip(text: estadoRecibo.etiqueta, tone: estadoRecibo.tono, systemImage: estadoRecibo.systemImage)
                        if let folio = recibo.folio, !folio.isEmpty {
                            Text(folio)
                                .font(NxType.bodySmall)
                                .monospacedDigit()
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    NxSecondaryButton("Ver recibo", systemImage: "doc.text", fullWidth: true) { verRecibo = true }
                        .accessibilityIdentifier("pago-ver-recibo")
                }
                if puedeEmitirAhora {
                    Text("La semana ya está pagada. Emite el recibo para que \(fila.nombre ?? "la persona") lo firme.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    NxPrimaryButton(
                        "Emitir recibo",
                        systemImage: "doc.badge.plus",
                        loading: emitiendo,
                        enabled: !emitiendo,
                        fullWidth: true
                    ) { confirmandoEmision = true }
                        .accessibilityIdentifier("pago-emitir-recibo")
                }
                if let errorDeRecibo {
                    Text(errorDeRecibo).nxSeVe(errorDeRecibo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func emitirRecibo() {
        guard !emitiendo else { return }
        emitiendo = true
        errorDeRecibo = nil
        let semana = lunes
        let persona = fila.userId
        Task { @MainActor in
            do {
                let nuevo = try await RecibosNominaRepository.shared.emitir(semana: semana, userId: persona)
                emitiendo = false
                reciboEmitido = nuevo
                avisoDeRecibo = "Recibo enviado para firma."
                NxHaptics.exito()
                onPagado()
            } catch {
                emitiendo = false
                errorDeRecibo = error.toUserMessage(fallback: "No se pudo emitir el recibo")
                NxHaptics.rechazo()
            }
        }
    }

    /// Los renglones de «cómo se calculó», en orden: lo que suma, los ajustes, «A pagar» y lo ya pagado.
    private func renglones(_ d: PagoDetalle) -> [DatoDeCalculo] {
        let movs = d.movimientos ?? []
        var salida: [DatoDeCalculo] = []
        func agregar(_ titulo: String, _ detalle: String?, _ valor: String, negritas: Bool = false) {
            salida.append(DatoDeCalculo(id: salida.count, titulo: titulo, detalle: detalle, valor: valor, enNegritas: negritas))
        }
        for r in d.comoSeCalculo ?? [] {
            agregar(r.titulo ?? "", r.detalle, HorariosReglas.pesos(r.monto))
        }
        for m in movs.filter({ $0.tipo == "ajuste" }) {
            agregar(
                "Ajuste manual",
                [m.motivo, m.autorNombre.map { "Lo puso \($0)" }].compactMap { $0 }.joined(separator: ". "),
                HorariosReglas.ajuste(m.monto)
            )
        }
        agregar("A pagar", nil, HorariosReglas.pesos(d.saldo?.final), negritas: true)
        for m in movs.filter({ $0.tipo == "pago" }) {
            agregar(
                HorariosReglas.forma(m.forma),
                [NxFormat.fechaLegible(m.fecha), m.autorNombre.map { "la registró \($0)" } ?? ""]
                    .filter { !$0.isEmpty && $0 != "—" }
                    .joined(separator: ", "),
                HorariosReglas.pesos(-(m.monto ?? 0))
            )
        }
        return salida
    }

    @ViewBuilder
    private func calculo(_ d: PagoDetalle) -> some View {
        let filas = renglones(d)
        NxFormGroup(header: "Cómo se calculó") {
            ForEach(filas) { dato in
                if dato.id > 0 { NxInsetDivider() }
                RenglonDePago(titulo: dato.titulo, detalle: dato.detalle, valor: dato.valor, enNegritas: dato.enNegritas)
            }
        }
        if let m = d.extraPendienteMin, m > 0 {
            Text("Hay \(NxFormat.duracion(minutos: m)) extra por aprobar; ese tiempo no se paga hasta que su jefe decida.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var formulario: some View {
        CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
        NxFormGroup(header: "Forma de pago") {
            NxChoiceList(
                opciones: HorariosReglas.formas.map { NxOpcion(id: $0.clave, titulo: $0.texto) },
                seleccion: forma,
                habilitado: !enviando
            ) { forma = $0 }
        }
        ComprobanteCampo(
            titulo: "Comprobante (opcional)",
            pista: "La foto o el PDF de la transferencia o el recibo.",
            adjunto: $comprobante,
            habilitado: !enviando,
            onTomarFoto: { camara = true }
        )
        if let error {
            Text(error).nxSeVe(error)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        Text("Queda con fecha de hoy. Puedes pagar una parte; al completar se marca pagado en la lista.")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func cargar() async {
        do {
            let r = try await PagoSemanalRepository.shared.detalle(lunes, userId: fila.userId)
            datos = r
            falla = nil
            if importe.isEmpty {
                let c = HorariosReglas.centavos(r.saldo?.saldo)
                if c > 0 { importe = Dinero.formatear(c) }
            }
        } catch is CancellationError {
            return
        } catch {
            if datos == nil { falla = error.toUserMessage(fallback: "No se pudo leer el pago") }
        }
    }

    private func registrar() {
        guard falta == nil, !enviando, let centavos = Dinero.parsearCentavos(importe) else { return }
        enviando = true
        error = nil
        let modo = forma
        let adjunto = comprobante
        Task { @MainActor in
            do {
                let hecho = try await PagoSemanalRepository.shared.registrar(
                    lunes: lunes,
                    userId: fila.userId,
                    centavos: centavos,
                    forma: modo,
                    fecha: AttendanceClock.dayString(NxClock.now),
                    comprobante: adjunto
                )
                enviando = false
                onPagado()
                // El pago sí quedó; si falta su póliza o se emitió el recibo, se lee antes de cerrar.
                if let reciboId = hecho.reciboId {
                    // Con este pago se completó la semana y el servidor emitió el recibo: se dice que ya va a firma y se
                    // trae para poder abrirlo desde aquí.
                    avisoDeRecibo = "Recibo enviado para firma."
                    vista = 0
                    reciboEmitido = try? await RecibosNominaRepository.shared.detalle(id: reciboId)
                }
                if let nota = hecho.aviso {
                    aviso = nota
                }
                if hecho.aviso != nil || hecho.reciboId != nil {
                    await cargar()
                } else {
                    dismiss()
                }
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo registrar el pago")
                // Otra persona pudo pagar mientras tanto: se vuelve a leer el saldo.
                await cargar()
            }
        }
    }
}
