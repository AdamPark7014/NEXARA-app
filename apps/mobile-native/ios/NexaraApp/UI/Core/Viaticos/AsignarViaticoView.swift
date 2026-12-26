import SwiftUI

/// Asignar el mismo viático a una persona o a toda la cuadrilla, cargado a un proyecto, a un servicio u operativo.
///
/// Abierto desde una actividad, la persona y el trabajo ya vienen puestos y no se pregunta a qué se carga.
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): «Cancelar» arriba a la izquierda y «Asignar» arriba a la
/// derecha, que dice qué falta mientras esté apagado. Persona, destino y tipo de gasto se eligen en una
/// `NxChoiceList` (filas con separador, la elegida con paloma y fondo suave): nada de renglones de texto
/// sueltos ni chips a todo lo ancho.
struct AsignarViaticoView: View {
    var actividad: ActividadFija?
    let onCreado: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var personas: [PersonaAsignable] = []
    @State private var cargandoPersonas = true
    @State private var consulta = ""
    @State private var elegidas: [Int]
    /// Ya se eligió a la gente: la lista se recoge y sigue el resto.
    @State private var genteLista: Bool
    @State private var destino: DestinoGasto?
    @State private var eleccion: OpcionDestino?
    @State private var foraneo = false
    @State private var opciones: OpcionesDestino?
    @State private var rubros: [(clave: String, etiqueta: String)]
    @State private var importe = ""
    @State private var categoriaElegida = "ALIMENTACION"
    @State private var motivo = ""
    @State private var masDatos = false
    @State private var actividades: [OpcionDestino] = []
    @State private var actividadesElegidas: [Int]
    @State private var vehiculos: [OpcionDestino] = []
    @State private var vehiculo: OpcionDestino?
    @State private var desde = ""
    @State private var hasta = ""
    /// Las listas que no se pudieron leer.
    @State private var noCargaron: [String] = []
    @State private var enviando = false
    @State private var error: String?

    init(actividad: ActividadFija? = nil, onCreado: @escaping () -> Void) {
        self.actividad = actividad
        self.onCreado = onCreado
        _elegidas = State(initialValue: [actividad?.responsableId].compactMap { $0 })
        _genteLista = State(initialValue: actividad?.responsableId != nil)
        _actividadesElegidas = State(initialValue: [actividad?.id].compactMap { $0 })
        _rubros = State(initialValue: DestinoGastoRules.rubros(foraneo: actividad != nil))
    }

    /// Con la actividad puesta no se pregunta si es foráneo: se ofrecen todos los rubros.
    private var todosLosRubros: Bool { foraneo || actividad != nil }

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var categoria: String { DestinoGastoRules.rubroVigente(categoriaElegida, en: rubros) }
    private var proyectoId: Int? { destino == .proyecto ? eleccion?.id : nil }
    private var clienteId: Int? { destino == .servicio ? eleccion?.id : nil }
    private var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(destino, proyectoId: proyectoId, clienteId: clienteId, foraneo: foraneo)
    }

    /// Lo primero que falta, en una frase: es lo que dice «Asignar» mientras esté apagado.
    private var falta: String? {
        if actividad == nil, !elegidas.isEmpty, let f = DestinoGastoRules.falta(destino, proyectoId: proyectoId, clienteId: clienteId) { return f }
        return AsignarViaticoRules.falta(personas: elegidas, destino: elegido, centavos: centavos, desde: desde, hasta: hasta, conActividad: actividad != nil)
    }

    var body: some View {
        NxSheet(
            title: "Asignar viático",
            actionLabel: genteLista ? "Asignar" : (elegidas.count > 1 ? "Seguir con \(elegidas.count) personas" : elegidas.count == 1 ? "Seguir con 1 persona" : "Seguir"),
            actionEnabled: genteLista ? falta == nil && !enviando : !elegidas.isEmpty,
            actionLoading: enviando,
            disabledReason: genteLista ? falta : "Elige a quién",
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: {
                if genteLista {
                    asignar()
                } else {
                    genteLista = true
                    consulta = ""
                }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                quien

                if genteLista {
                    if let actividad {
                        CampoActividad(actividades: nil, elegida: AsignarReglas.asignable(actividad), habilitado: false, fija: true) { _ in }
                    } else {
                        SeccionDestinoGasto(
                            destino: $destino,
                            eleccion: $eleccion,
                            foraneo: $foraneo,
                            opciones: opciones,
                            habilitado: !enviando
                        ) { Task { await leerOpciones() } }
                    }

                    VStack(alignment: .leading, spacing: NxSpacing.m) {
                        CampoImporte(titulo: elegidas.count > 1 ? "¿Cuánto recibe cada quien?" : "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
                        CampoDelineado(etiqueta: "Para qué (opcional)", texto: $motivo, error: nil, multilinea: true, minLineas: 2, habilitado: !enviando)
                    }

                    NxFormChips(
                        header: "¿En qué?",
                        opciones: rubros.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                        seleccion: categoria,
                        habilitado: !enviando
                    ) { categoriaElegida = $0 }

                    NxTextButton(textoMasDatos) { masDatos.toggle() }
                    if masDatos { opcionales }

                    if falta == nil {
                        Text(AsignarViaticoRules.cuenta(personas: elegidas.count, centavos: centavos, actividades: actividadesElegidas.count))
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                if let error {
                    NxErrorBlock(message: error)
                }
            }
        }
        .task { await leerPersonas() }
        .task { await leerOpciones() }
        .task { await leerVehiculos() }
        .task { await leerActividades() }
        .task(id: foraneo) { rubros = await ViaticosRepository.shared.rubros(foraneo: todosLosRubros) }
    }

    // MARK: Listas

    @MainActor
    private func leerPersonas() async {
        if personas.isEmpty {
            let leidas = await CoreRepository.shared.personasDeApoyo()
            anotar(ListaDeApoyoRules.personas, llego: leidas != nil)
            personas = (leidas ?? []).sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
        }
        cargandoPersonas = false
    }

    @MainActor
    private func leerOpciones() async { opciones = await ViaticosRepository.shared.opcionesDestino() }

    @MainActor
    private func leerVehiculos() async {
        let leidos = await ViaticosRepository.shared.vehiculosParaAsignar()
        anotar(ListaDeApoyoRules.vehiculos, llego: leidos != nil)
        if let leidos { vehiculos = leidos }
    }

    @MainActor
    private func leerActividades() async {
        let leidas = await ViaticosRepository.shared.actividadesParaAsignar()
        anotar(ListaDeApoyoRules.actividades, llego: leidas != nil)
        if let leidas { actividades = leidas }
    }

    private func anotar(_ lista: String, llego: Bool) {
        noCargaron.removeAll { $0 == lista }
        if !llego { noCargaron.append(lista) }
    }

    /// Solo lo que no llegó.
    private func reintentar() {
        let faltan = noCargaron
        if faltan.contains(ListaDeApoyoRules.personas) { Task { await leerPersonas() } }
        if faltan.contains(ListaDeApoyoRules.vehiculos) { Task { await leerVehiculos() } }
        if faltan.contains(ListaDeApoyoRules.actividades) { Task { await leerActividades() } }
    }

    // MARK: Piezas

    private var textoMasDatos: String {
        if masDatos { return "Ocultar más datos" }
        return actividad == nil ? "Más datos: periodo, actividades y vehículo" : "Más datos: periodo y vehículo"
    }

    /// La gente: mientras se elige, la búsqueda y la lista con palomas; ya elegida, una fila por persona.
    @ViewBuilder
    private var quien: some View {
        if genteLista {
            NxFormGroup(header: elegidas.count > 1 ? "¿A quién? · \(elegidas.count) personas" : "¿A quién?") {
                ForEach(Array(elegidas.enumerated()), id: \.element) { indice, id in
                    if indice > 0 { NxInsetDivider() }
                    NxFormRow(nombre(id)) {
                        NxTextButton("Quitar") {
                            elegidas.removeAll { $0 == id }
                            if elegidas.isEmpty { genteLista = false }
                        }
                    }
                }
                NxInsetDivider()
                NxFormRow("Agregar a alguien más", onClick: { genteLista = false }) { EmptyView() }
            }
            .disabled(enviando)
        } else {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text(elegidas.count > 1 ? "¿A quién? · \(elegidas.count) personas" : "¿A quién?")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                NxAvisoDeApoyo(noCargaron.filter { $0 == ListaDeApoyoRules.personas }, onReintentar: reintentar)
                NxSearchField(text: $consulta, placeholder: "Buscar persona")
                NxFormGroup {
                    let coinciden = AsignarViaticoRules.filtrar(personas, consulta: consulta)
                    if cargandoPersonas {
                        NxSkeletonList(itemCount: 3, itemHeight: 40)
                            .padding(NxSpacing.s)
                    } else if personas.isEmpty {
                        Text("Sin personas que mostrar.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(NxSpacing.screenH)
                    } else if coinciden.isEmpty {
                        Text("Nadie coincide con «\(consulta)».")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .padding(NxSpacing.screenH)
                    } else {
                        ForEach(Array(coinciden.enumerated()), id: \.element.id) { indice, persona in
                            if indice > 0 { NxInsetDivider() }
                            NxFila(
                                titulo: persona.nombre,
                                onClick: { elegidas = AsignarViaticoRules.alternar(elegidas, persona.id) },
                                leading: { NxAvatar(nombre: persona.nombre, url: persona.foto, size: 36, estilo: .persona) },
                                trailing: {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 17, weight: .semibold))
                                        .foregroundStyle(NxColors.brandText)
                                        .opacity(elegidas.contains(persona.id) ? 1 : 0)
                                        .accessibilityLabel(elegidas.contains(persona.id) ? "Elegida" : "Sin elegir")
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    private func nombre(_ id: Int) -> String { personas.first { $0.id == id }?.nombre ?? "Persona \(id)" }

    /// Lo que casi nunca hace falta: el periodo, las actividades que cubre y el vehículo.
    @ViewBuilder
    private var opcionales: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxAvisoDeApoyo(
                noCargaron.filter { $0 == ListaDeApoyoRules.vehiculos || ($0 == ListaDeApoyoRules.actividades && actividad == nil) },
                onReintentar: reintentar
            )
            NxFechaCampo(label: "Desde", value: $desde)
            NxFechaCampo(label: "Hasta", value: $hasta)
            NxTextButton("Esta semana") {
                guard let semana = AsignarViaticoRules.semana(hoy: NxHoraMexico.hoy()) else { return }
                desde = semana.desde
                hasta = semana.hasta
            }
            if actividad == nil { actividadesQueCubre }
            ElegirEnMenu(etiqueta: "Vehículo", valor: vehiculo?.nombre, vacio: "Sin vehículo") {
                Button("Sin vehículo") { vehiculo = nil }
                ForEach(vehiculos) { v in
                    Button(v.nombre) { vehiculo = v }
                }
            }
        }
        .disabled(enviando)
    }

    @ViewBuilder
    private var actividadesQueCubre: some View {
        ElegirEnMenu(etiqueta: "Actividades que cubre", valor: nil, vacio: actividades.isEmpty && !noCargaron.contains(ListaDeApoyoRules.actividades) ? "No hay actividades a la vista" : "Agregar actividad") {
            ForEach(actividades.filter { !actividadesElegidas.contains($0.id) }) { a in
                Button(a.nombre) { actividadesElegidas.append(a.id) }
            }
        }
        if !actividadesElegidas.isEmpty {
            NxFormGroup {
                ForEach(Array(actividadesElegidas.enumerated()), id: \.element) { indice, id in
                    if indice > 0 { NxInsetDivider() }
                    NxFormRow(actividades.first { $0.id == id }?.nombre ?? "Actividad \(id)") {
                        NxTextButton("Quitar") { actividadesElegidas.removeAll { $0 == id } }
                    }
                }
            }
        }
    }

    private func asignar() {
        guard falta == nil else { return }
        let asignacion = AsignacionDeViatico(
            personas: elegidas, destino: elegido, centavos: centavos, categoria: categoria, motivo: motivo,
            actividades: actividadesElegidas, vehiculoId: vehiculo?.id, desde: desde, hasta: hasta
        )
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                let r = try await ViaticosRepository.shared.asignar(asignacion)
                enviando = false
                if !r.ids.isEmpty {
                    DeshacerCentro.shared.ofrecer(
                        AsignarViaticoRules.avisoAsignado(
                            creados: r.ids.count, totalCentavos: r.totalCentavos ?? asignacion.centavos * asignacion.personas.count
                        ),
                        tipo: DeshacerCentro.tipoViatico, ids: r.ids,
                        detalle: AsignarViaticoRules.detalleAsignado(r.estatus)
                    )
                }
                onCreado()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo asignar el viático")
            }
        }
    }
}
