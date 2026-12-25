import SwiftUI

/// Las hojas de Herramientas: pedir préstamo, dar de alta una pieza y las decisiones que
/// piden una línea de texto (revisar, reportar un daño, entregar y recibir).
///
/// Todas son `NxSheet` (la hoja única de las apps): «Cancelar» arriba a la izquierda, la acción arriba
/// a la derecha —apagada con su motivo cuando falta algo— y margen de 16. Las cámaras siguen a
/// pantalla completa.

/// Qué hoja está abierta. Lleva el registro completo porque la hoja lo necesita entero.
enum HojaDeHerramientas: Identifiable {
    case pedir
    case nueva
    case reportar(KitAsignacion)
    case revisar(PrestamoHerramienta)
    case revisarRenovacion(RenovacionHerramienta)
    case entregar(PrestamoHerramienta)
    case recibir(PrestamoHerramienta)
    case renovar(PrestamoHerramienta)
    case otraFecha(PrestamoHerramienta)
    case asignarKit
    /// Por id: la hoja sigue lo que cambie en la lista mientras está abierta.
    case piezaDeKit(Int)
    case revisarKit(KitAsignacion)
    case resolverDanio(KitAsignacion, KitEvento)
    case editar(PiezaDeInventario)
    case reemplazar(PiezaDeInventario)

    var id: String {
        switch self {
        case .pedir: return "pedir"
        case .nueva: return "nueva"
        case .reportar(let asignacion): return "reportar-\(asignacion.id)"
        case .revisar(let prestamo): return "revisar-\(prestamo.id)"
        case .revisarRenovacion(let renovacion): return "revisar-renovacion-\(renovacion.id)"
        case .entregar(let prestamo): return "entregar-\(prestamo.id)"
        case .recibir(let prestamo): return "recibir-\(prestamo.id)"
        case .renovar(let prestamo): return "renovar-\(prestamo.id)"
        case .otraFecha(let prestamo): return "otra-fecha-\(prestamo.id)"
        case .asignarKit: return "asignar-kit"
        case .piezaDeKit(let id): return "pieza-de-kit-\(id)"
        case .revisarKit(let asignacion): return "revisar-kit-\(asignacion.id)"
        case .resolverDanio(let asignacion, let evento): return "resolver-\(asignacion.id)-\(evento.id ?? 0)"
        case .editar(let pieza): return "editar-\(pieza.id)"
        case .reemplazar(let pieza): return "reemplazar-\(pieza.id)"
        }
    }
}

// MARK: - Hoja con un motivo

/// Una decisión con una línea de texto: qué y de quién arriba, el campo y la acción en la barra.
/// La usan Herramientas (reportar un daño) y las solicitudes de Vehículos.
struct HojaConMotivo: View {
    /// El título de la hoja, en minúsculas salvo la primera: «Reportar daño».
    let sobretitulo: String
    let titulo: String
    var explicacion: String? = nil
    let etiqueta: String
    let confirmar: String
    /// `false` = se puede mandar sin escribir nada.
    var obligatorio: Bool = true
    let enviando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onConfirmar: (String) -> Void

    @State private var texto = ""

    private var listo: Bool { !obligatorio || texto.nilSiVacio != nil }

    var body: some View {
        NxSheet(
            title: sobretitulo,
            actionLabel: enviando ? "Enviando…" : confirmar,
            actionEnabled: listo && !enviando,
            actionLoading: enviando,
            disabledReason: "Escribe el motivo para continuar.",
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: { onConfirmar(texto) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    if let explicacion {
                        Text(explicacion)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .accessibilityElement(children: .combine)

                CampoDelineado(
                    etiqueta: etiqueta,
                    texto: $texto,
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !enviando,
                    maxLargo: 500
                )

                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

/// `HojaConMotivo` unida al estado vivo del VM (enviando, error) mientras está abierta.
struct HojaDeHerramientaConMotivo: View {
    @ObservedObject var vm: HerramientasViewModel
    let sobretitulo: String
    let titulo: String
    let explicacion: String
    let etiqueta: String
    let confirmar: String
    let onCerrar: () -> Void
    let onConfirmar: (String) -> Void

    var body: some View {
        HojaConMotivo(
            sobretitulo: sobretitulo,
            titulo: titulo,
            explicacion: explicacion,
            etiqueta: etiqueta,
            confirmar: confirmar,
            enviando: vm.estado.enviando,
            error: vm.estado.accionError,
            onCerrar: onCerrar,
            onConfirmar: onConfirmar
        )
    }
}

// MARK: - Revisar una solicitud (aprobar o rechazar)

/// Una solicitud por decidir —un préstamo, una prórroga, un vehículo—: los datos y la decisión.
/// SISTEMA-APPS: la tarjeta de la lista solo lleva «Revisar ›»; Aprobar y Rechazar viven AQUÍ.
/// «Aprobar» es la acción de la barra; «Rechazar» abre, en la misma hoja, el campo del motivo.
struct HojaRevisarSolicitud: View {
    /// «Revisar préstamo», «Revisar prórroga», «Revisar solicitud».
    let titulo: String
    /// Qué se pide: la herramienta o el vehículo.
    let pieza: String
    /// Quién lo pide.
    let persona: String
    /// Los datos que ayudan a decidir, un renglón cada uno.
    var datos: [String] = []
    /// Para qué lo pide, con sus palabras.
    var motivo: String? = nil
    /// `false` = el rechazo se manda sin escribir nada.
    var motivoDeRechazoObligatorio: Bool = true
    /// La hoja se abre ya pidiendo el motivo: quien la abrió tocó «Rechazar» y «Aprobar» está en la fila.
    var empiezaRechazando: Bool = false
    let enviando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onAprobar: () -> Void
    let onRechazar: (String) -> Void

    @State private var rechazando = false
    @State private var textoRechazo = ""

    private var rechazoListo: Bool { !motivoDeRechazoObligatorio || textoRechazo.nilSiVacio != nil }

    var body: some View {
        NxSheet(
            title: rechazando ? "Rechazar" : titulo,
            cancelLabel: rechazando && !empiezaRechazando ? "Atrás" : "Cerrar",
            actionLabel: enviando ? "Enviando…" : (rechazando ? "Rechazar" : "Aprobar"),
            actionEnabled: !enviando && (!rechazando || rechazoListo),
            actionLoading: enviando,
            disabledReason: "Escribe por qué no, para que \(persona) lo sepa.",
            dismissDisabled: enviando,
            onCancel: {
                if enviando { return }
                if rechazando && !empiezaRechazando { rechazando = false } else { onCerrar() }
            },
            onAction: {
                if rechazando { onRechazar(textoRechazo) } else { onAprobar() }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(pieza)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(persona)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                    ForEach(Array(datos.enumerated()), id: \.offset) { _, linea in
                        Text(linea)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let motivo, !motivo.isEmpty {
                        Text(motivo)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)

                if rechazando {
                    CampoDelineado(
                        etiqueta: motivoDeRechazoObligatorio ? "¿Por qué no?" : "¿Por qué no? (opcional)",
                        texto: $textoRechazo,
                        ayuda: "\(persona) verá este motivo.",
                        multilinea: true,
                        minLineas: 3,
                        habilitado: !enviando,
                        maxLargo: 500
                    )
                } else {
                    // Destructivo = texto `danger-text`; la primaria de la hoja es «Aprobar».
                    Button("Rechazar…") { rechazando = true }
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.dangerText)
                        .buttonStyle(.plain)
                        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap, alignment: .leading)
                        .contentShape(Rectangle())
                        .disabled(enviando)
                }

                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

// MARK: - Entregar y recibir

/// Registrar la salida: el código de quien la recoge y las fotos de cómo sale.
struct HojaEntregarHerramienta: View {
    @ObservedObject var vm: HerramientasViewModel
    let prestamo: PrestamoHerramienta
    let onCerrar: () -> Void

    var body: some View {
        HojaDeEntrega(
            titulo: HerramientasReglas.tituloPrestamo(prestamo),
            persona: HerramientasReglas.nombreDe(prestamo),
            pideCodigo: HerramientasReglas.pideCodigoAlEntregar(prestamo),
            enviando: vm.estado.enviando,
            error: vm.estado.accionError,
            onCerrar: onCerrar,
            onEntregar: { codigo, fotos in
                Task { if await vm.entregar(prestamo, codigo: codigo, fotos: fotos) { onCerrar() } }
            }
        )
    }
}

/// Registrar la entrada: cómo volvió, qué le pasó y las fotos de después.
struct HojaRecibirHerramienta: View {
    @ObservedObject var vm: HerramientasViewModel
    let prestamo: PrestamoHerramienta
    let onCerrar: () -> Void

    var body: some View {
        HojaDeEntrada(
            titulo: HerramientasReglas.tituloPrestamo(prestamo),
            persona: HerramientasReglas.nombreDe(prestamo),
            fotosDeSalida: EvidenciaPrestamoReglas.urls(prestamo.deliveryPhotos),
            enviando: vm.estado.enviando,
            error: vm.estado.accionError,
            onCerrar: onCerrar,
            onRecibir: { condicion, descripcion, fotos in
                Task {
                    if await vm.recibir(prestamo, condicion: condicion, descripcion: descripcion, fotos: fotos) {
                        onCerrar()
                    }
                }
            }
        )
    }
}

// MARK: - Otra fecha

/// «Otra fecha» (quien administra): un toque para lo de siempre, calendario para lo demás.
struct HojaOtraFecha: View {
    @ObservedObject var vm: HerramientasViewModel
    let prestamo: PrestamoHerramienta
    let onCerrar: () -> Void

    @State private var texto: String

    init(vm: HerramientasViewModel, prestamo: PrestamoHerramienta, onCerrar: @escaping () -> Void) {
        self.vm = vm
        self.prestamo = prestamo
        self.onCerrar = onCerrar
        _texto = State(initialValue: SeguimientoHerramientas.atajos(prestamo, hoy: vm.hoy).first?.fecha.iso ?? "")
    }

    var body: some View {
        let dia = HerramientasReglas.fecha(texto)
        let falla = SeguimientoHerramientas.fallaDeFecha(dia, prestamo: prestamo, hoy: vm.hoy)
        let enviando = vm.estado.enviando
        let atajos = SeguimientoHerramientas.atajos(prestamo, hoy: vm.hoy)

        NxSheet(
            title: "Otra fecha",
            actionLabel: enviando ? "Guardando…" : "Guardar fecha",
            actionEnabled: falla == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falla,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: {
                guard let dia else { return }
                Task { if await vm.moverFecha(prestamo, dia: dia) { onCerrar() } }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(HerramientasReglas.tituloPrestamo(prestamo))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    if let vigente = HerramientasReglas.fecha(prestamo.expectedReturnDate) {
                        Text("\(HerramientasReglas.nombreDe(prestamo)) la devolvería \(SeguimientoHerramientas.elDia(vigente, hoy: vm.hoy)). Le llega un aviso con el día nuevo.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .accessibilityElement(children: .combine)

                OpcionesEnChips(
                    opciones: atajos.map { (valor: $0.fecha.iso, texto: $0.etiqueta) },
                    elegida: texto,
                    onElegir: { if !enviando { texto = $0 } }
                )
                NxFechaCampo(label: "Se devuelve el", value: $texto, permitirLimpiar: false)

                if let error = vm.estado.accionError {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

// MARK: - Pedir préstamo

/// Un resultado de la búsqueda: nombre y datos, con su flecha. El nombre es lo que lee VoiceOver.
struct FilaDeResultado: View {
    let titulo: String
    let detalle: String?
    /// Por qué no se puede elegir; con texto, la fila se ve pero no se toca.
    var impedimento: String? = nil
    let onClick: () -> Void

    var body: some View {
        Button(action: onClick) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let detalle, !detalle.isEmpty {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let impedimento {
                        Text(impedimento)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.warningText)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if impedimento == nil {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(impedimento != nil)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(impedimento.map { "\(titulo). \($0)" } ?? titulo)
        .accessibilityHint(detalle ?? "")
    }
}

/// «Pedir préstamo»: busca la pieza, di hasta cuándo y para qué. Queda por aprobar.
///
/// Una sola hoja: primero la búsqueda (un solo campo, resultados con separador); al elegir, el
/// formulario. La acción es «Pedir» arriba a la derecha y dice por qué está apagada.
struct PedirPrestamoView: View {
    let usuarioId: Int?
    let hoy: HerramientasReglas.Dia
    let onCreado: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var consulta = ""
    @State private var resultados: [PiezaDeInventario] = []
    @State private var buscando = false
    /// Ya contestó el servidor para lo que está escrito: antes de eso, «sin resultados» sería falso.
    @State private var contesto = false
    @State private var errorBusqueda: String?
    @State private var pieza: PiezaDeInventario?
    /// `AAAA-MM-DD` en que la regresa: un plazo de un toque o la del calendario.
    @State private var regreso = ""
    @State private var motivo = ""
    @State private var actividades: [ActividadDeSolicitud] = []
    @State private var actividadId: Int?
    @State private var enviando = false
    @State private var error: String?
    /// Reestructura 10.5: para qué se pide (proyecto, servicio u operativo).
    @State private var proposito: DestinoGasto?
    @State private var propositoLiga: OpcionDestino?
    @State private var sinForaneo = false
    @State private var opcionesProposito: OpcionesDestino?

    private var plazos: [HerramientasReglas.OpcionPlazo] { HerramientasReglas.plazosParaPedir(hoy: hoy) }

    private var fecha: HerramientasReglas.Dia? { HerramientasReglas.fecha(regreso) }

    private var escrito: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var falta: String? {
        HerramientasReglas.faltaParaPedir(tienePieza: pieza != nil, motivo: motivo)
            ?? DestinoGastoRules.falta(proposito, proyectoId: propositoLiga?.id, clienteId: propositoLiga?.id)
                .map { _ in "Di para qué es: un proyecto, un servicio u operativo" }
    }

    var body: some View {
        NxSheet(
            title: "Pedir préstamo",
            actionLabel: "Pedir préstamo",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { dismiss() } },
            onAction: { pedir() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let pieza {
                    elegida(pieza)
                    formulario
                } else {
                    busqueda
                }
            }
        }
        .onAppear {
            if regreso.isEmpty { regreso = plazos[HerramientasReglas.plazoPorOmision].fecha.iso }
        }
        .task(id: consulta) { await buscar() }
        .task { await cargarActividades() }
        .task { opcionesProposito = await HerramientasRepository.shared.destinosParaPedir() ?? OpcionesDestino() }
    }

    // MARK: Buscar

    @ViewBuilder
    private var busqueda: some View {
        NxSearchField(text: $consulta, placeholder: "Buscar herramienta")

        if escrito.isEmpty {
            Text("Escribe el nombre, el modelo o la serie. Solo salen las que están libres.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else if buscando && !contesto {
            NxSkeletonList(itemCount: 3, itemHeight: 56)
        } else if let errorBusqueda {
            NxErrorBlock(message: errorBusqueda, onRetry: { Task { await buscar() } })
        } else if contesto && resultados.isEmpty {
            NxEmptyState(
                title: HerramientasReglas.vacioBusquedaTitulo,
                subtitle: HerramientasReglas.vacioBusquedaTexto(consulta: escrito),
                systemImage: "wrench.and.screwdriver"
            )
        } else {
            NxFormGroup(header: resultados.count == 1 ? "1 herramienta libre" : "\(resultados.count) herramientas libres") {
                ForEach(Array(resultados.enumerated()), id: \.element.id) { indice, opcion in
                    if indice > 0 { NxInsetDivider() }
                    FilaDeResultado(
                        titulo: HerramientasReglas.tituloPieza(opcion),
                        detalle: HerramientasReglas.renglonesPieza(opcion).joined(separator: " · "),
                        // El servidor no acepta dos solicitudes de la misma pieza: se dice antes de llenar la hoja.
                        impedimento: opcion.yaPedida ? "Alguien ya la pidió" : nil,
                        onClick: { pieza = opcion }
                    )
                }
            }
        }
    }

    // MARK: Formulario

    private func elegida(_ opcion: PiezaDeInventario) -> some View {
        NxFormGroup {
            NxFormRow(
                HerramientasReglas.tituloPieza(opcion),
                detalle: HerramientasReglas.renglonesPieza(opcion).joined(separator: " · "),
                trailing: {
                    Button("Cambiar") { pieza = nil }
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.brandText)
                        .buttonStyle(.plain)
                        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                        .disabled(enviando)
                        .accessibilityLabel("Cambiar de herramienta")
                }
            )
        }
    }

    @ViewBuilder
    private var formulario: some View {
        OpcionesEnChips(
            opciones: plazos.map { (valor: $0.fecha.iso, texto: $0.etiqueta) },
            elegida: regreso,
            onElegir: { if !enviando { regreso = $0 } }
        )
        NxFechaCampo(
            label: "¿Cuándo la regresas?", value: $regreso,
            permitirLimpiar: false, desde: NxHoraMexico.fecha(hoy.iso), fondoEtiqueta: NxColors.elevada
        )
        .disabled(enviando)

        CampoDelineado(
            etiqueta: "¿Por qué la necesitas?",
            texto: $motivo,
            multilinea: true,
            minLineas: 2,
            habilitado: !enviando,
            maxLargo: 500
        )

        SeccionDestinoGasto(
            destino: $proposito,
            eleccion: $propositoLiga,
            foraneo: $sinForaneo,
            opciones: opcionesProposito,
            habilitado: !enviando,
            conForaneo: false,
            titulo: "¿Para qué es?"
        )

        selectorActividad

        if let error {
            Text(error).nxSeVe(error)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }

        Text("Queda por aprobar. Cuando te la aprueben, tu código para recogerla sale en «Mis préstamos».")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }

    /// Opcional: la actividad para la que se pide. Sin actividades abiertas no se ofrece.
    @ViewBuilder
    private var selectorActividad: some View {
        if !actividades.isEmpty {
            let elegida = actividades.first { $0.id == actividadId }
            NxFormGroup {
                NxFormRow("Para una actividad", detalle: "Opcional", trailing: {
                    Menu {
                        Button("Sin actividad") { actividadId = nil }
                        ForEach(actividades) { actividad in
                            Button(HerramientasReglas.etiquetaActividad(actividad)) { actividadId = actividad.id }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(elegida.map { HerramientasReglas.etiquetaActividad($0) } ?? "Ninguna")
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.brandText)
                                .lineLimit(1)
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(NxColors.muted)
                                .accessibilityHidden(true)
                        }
                        .frame(maxWidth: 190, minHeight: NxMetrics.minTap, alignment: .trailing)
                        .contentShape(Rectangle())
                    }
                    .disabled(enviando)
                })
            }
        }
    }

    // MARK: Datos

    /// Espera a que se deje de teclear. El vacío se decide con la respuesta, no con un cero inicial.
    @MainActor
    private func buscar() async {
        let q = escrito
        contesto = false
        errorBusqueda = nil
        guard !q.isEmpty else {
            resultados = []
            buscando = false
            return
        }
        buscando = true
        try? await Task.sleep(nanoseconds: 350_000_000)
        guard !Task.isCancelled else { return }
        do {
            let lista = try await HerramientasRepository.shared.buscarInventario(q)
            guard !Task.isCancelled else { return }
            resultados = lista
            contesto = true
        } catch {
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            resultados = []
            errorBusqueda = error.toUserMessage(fallback: "No se pudo buscar la herramienta")
        }
        buscando = false
    }

    /// Aparte: sin actividades se puede pedir igual un préstamo suelto.
    @MainActor
    private func cargarActividades() async {
        actividades = (try? await HerramientasRepository.shared.misActividades()) ?? []
    }

    private func pedir() {
        guard let pieza, let fecha, !enviando else { return }
        guard let usuarioId else {
            error = "No se pudo leer tu usuario. Cierra sesión y vuelve a entrar."
            return
        }
        enviando = true
        error = nil
        let inventarioId = pieza.id
        let actividad = actividadId
        let texto = motivo
        let desde = hoy
        let elegido = DestinoGastoRules.elegido(proposito, proyectoId: propositoLiga?.id, clienteId: propositoLiga?.id, foraneo: false)
        Task { @MainActor in
            do {
                try await HerramientasRepository.shared.pedirPrestamo(
                    usuarioId: usuarioId,
                    inventarioId: inventarioId,
                    motivo: texto,
                    desde: desde,
                    hasta: fecha,
                    actividadId: actividad,
                    proposito: elegido
                )
                enviando = false
                onCreado()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo pedir el préstamo")
            }
        }
    }
}

// MARK: - Nueva herramienta

/// «Nueva herramienta»: nombre, modelo, serie y las dos fotos que el servidor exige.
/// El código interno y la etiqueta los calcula él.
struct NuevaHerramientaView: View {
    /// Con una pieza, la que entra en su lugar: mismos datos, más por qué se retira la anterior.
    private let reemplaza: PiezaDeInventario?
    /// Recibe el nombre con que quedó.
    private let onCreada: (String) -> Void

    private enum Foto: String, Identifiable {
        case panoramica, serie

        var id: String { rawValue }

        var titulo: String {
            self == .panoramica ? "Foto de la herramienta completa" : "Foto del modelo y la serie"
        }
    }

    @Environment(\.dismiss) private var dismiss

    @State private var nombre: String
    @State private var modelo: String
    @State private var serie = ""
    @State private var motivo = ""
    @State private var panoramica: CapturedGeoPhoto?
    @State private var fotoDeSerie: CapturedGeoPhoto?
    @State private var camara: Foto?
    @State private var enviando = false
    @State private var error: String?

    init(reemplaza: PiezaDeInventario? = nil, onCreada: @escaping (String) -> Void) {
        self.reemplaza = reemplaza
        self.onCreada = onCreada
        _nombre = State(initialValue: reemplaza?.toolName ?? "")
        _modelo = State(initialValue: reemplaza?.model ?? "")
    }

    private var falta: String? {
        HerramientasReglas.faltaParaAlta(
            nombre: nombre,
            modelo: modelo,
            serie: serie,
            conPanoramica: panoramica != nil,
            conFotoDeSerie: fotoDeSerie != nil
        )
    }

    var body: some View {
        NxSheet(
            title: reemplaza == nil ? "Nueva herramienta" : "Reemplazar por otra",
            actionLabel: enviando ? "Guardando…" : (reemplaza == nil ? "Dar de alta" : "Reemplazar"),
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { dismiss() } },
            onAction: { darDeAlta() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let reemplaza {
                    Text("Se da de baja \(HerramientasReglas.tituloPieza(reemplaza)), serie \(reemplaza.serialNumber ?? ""), y entra esta en su lugar.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                CampoDelineado(etiqueta: "Nombre", texto: $nombre, habilitado: !enviando, maxLargo: 200)
                CampoDelineado(etiqueta: "Modelo", texto: $modelo, habilitado: !enviando, maxLargo: 200)
                CampoDelineado(etiqueta: "Número de serie", texto: $serie, mayusculas: true, habilitado: !enviando, maxLargo: 200)
                if reemplaza != nil {
                    CampoDelineado(
                        etiqueta: "¿Por qué se retira la anterior? (opcional)",
                        texto: $motivo,
                        habilitado: !enviando,
                        maxLargo: 300
                    )
                }

                FotoDeFormulario(
                    titulo: Foto.panoramica.titulo,
                    pista: "Que se vea entera: con esta se reconoce.",
                    foto: panoramica,
                    habilitado: !enviando,
                    onTomar: { camara = .panoramica }
                )
                FotoDeFormulario(
                    titulo: Foto.serie.titulo,
                    pista: "La placa o etiqueta, que se lea.",
                    foto: fotoDeSerie,
                    habilitado: !enviando,
                    onTomar: { camara = .serie }
                )

                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .fullScreenCover(item: $camara) { cual in
            GeoPhotoCaptureView(
                title: cual.titulo,
                confirmLabel: "Usar esta foto",
                // Se toma en el almacén, a veces sin GPS: la ubicación no bloquea el alta.
                requireLocation: false,
                onConfirm: { foto in
                    if cual == .panoramica {
                        panoramica = foto
                    } else {
                        fotoDeSerie = foto
                    }
                    camara = nil
                    return nil
                },
                onCancel: { camara = nil }
            )
        }
    }

    private func darDeAlta() {
        guard falta == nil, let panoramica, let fotoDeSerie, !enviando else { return }
        enviando = true
        error = nil
        let nombreLimpio = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let modeloLimpio = modelo
        let serieLimpia = serie
        Task { @MainActor in
            do {
                if let anterior = reemplaza {
                    try await HerramientasRepository.shared.reemplazarHerramienta(
                        id: anterior.id,
                        nombre: nombreLimpio,
                        modelo: modeloLimpio,
                        serie: serieLimpia,
                        motivo: motivo,
                        panoramica: panoramica,
                        fotoDeSerie: fotoDeSerie
                    )
                } else {
                    try await HerramientasRepository.shared.nuevaHerramienta(
                        nombre: nombreLimpio,
                        modelo: modeloLimpio,
                        serie: serieLimpia,
                        panoramica: panoramica,
                        fotoDeSerie: fotoDeSerie
                    )
                }
                enviando = false
                onCreada(nombreLimpio)
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(
                    fallback: reemplaza == nil ? "No se pudo dar de alta la herramienta" : "No se pudo reemplazar la herramienta"
                )
            }
        }
    }
}

// MARK: - Foto de un formulario

/// Una foto de un formulario, con la misma cámara en vivo de las evidencias: la vista
/// previa si ya hay y el botón para tomarla. La usan Herramientas y Pagos.
struct FotoDeFormulario: View {
    let titulo: String
    var pista: String? = nil
    let foto: CapturedGeoPhoto?
    var habilitado: Bool = true
    let onTomar: () -> Void

    /// Dos fotos en el mismo formulario: VoiceOver y las pruebas dicen de cuál se trata.
    private var etiquetaDelBoton: String {
        let accion = foto == nil ? "Tomar foto" : "Tomar otra"
        return "\(accion): \(titulo)"
    }

    var body: some View {
        NxPanelShell {
            VStack(alignment: .leading, spacing: 10) {
                NxSectionHeader(title: titulo, subtitle: pista)
                if let foto {
                    Color.clear
                        .frame(maxWidth: .infinity)
                        .frame(height: 160)
                        .overlay {
                            Image(uiImage: foto.image)
                                .resizable()
                                .scaledToFill()
                        }
                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        .accessibilityElement()
                        .accessibilityLabel("Foto tomada: \(titulo)")
                }
                Button(action: onTomar) {
                    HStack(spacing: 8) {
                        Image(systemName: "camera.fill")
                            .font(.system(size: 15, weight: .semibold))
                            .frame(width: 18, height: 18)
                            .accessibilityHidden(true)
                        Text(foto == nil ? "Tomar foto" : "Tomar otra")
                    }
                }
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                .disabled(!habilitado)
                .accessibilityLabel(etiquetaDelBoton)
            }
        }
    }
}
