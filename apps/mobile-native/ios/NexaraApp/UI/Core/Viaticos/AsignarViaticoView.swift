import SwiftUI

/// Asignar el mismo viático a una persona o a toda la cuadrilla, siempre ligado a una actividad: de ella sale a qué se carga.
///
/// Abierto desde una actividad, la persona y el trabajo ya vienen puestos.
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
    @State private var foraneo = false
    @State private var rubros: [(clave: String, etiqueta: String)]
    @State private var importe = ""
    @State private var categoriaElegida = "ALIMENTACION"
    @State private var motivo = ""
    @State private var masDatos = false
    @State private var actividades: [ActividadAsignable]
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
        _actividades = State(initialValue: [actividad.map(AsignarReglas.asignable)].compactMap { $0 })
        _rubros = State(initialValue: DestinoGastoRules.rubros(foraneo: false))
    }

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var categoria: String { DestinoGastoRules.rubroVigente(categoriaElegida, en: rubros) }

    /// Lo primero que falta, en una frase: es lo que dice «Asignar» mientras esté apagado.
    private var falta: String? {
        AsignarViaticoRules.falta(personas: elegidas, actividades: actividades.map(\.id), centavos: centavos, desde: desde, hasta: hasta)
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
                        CampoActividadDelGasto(elegidas: $actividades, habilitado: !enviando, varias: true, terminadas: true)
                    }
                    NxFormGroup { FilaForaneo(foraneo: $foraneo, habilitado: !enviando) }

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
                        Text(AsignarViaticoRules.cuenta(personas: elegidas.count, centavos: centavos, actividades: actividades.count))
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
        .task { await leerVehiculos() }
        .task(id: foraneo) { rubros = await ViaticosRepository.shared.rubros(foraneo: foraneo) }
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
    private func leerVehiculos() async {
        let leidos = await ViaticosRepository.shared.vehiculosParaAsignar()
        anotar(ListaDeApoyoRules.vehiculos, llego: leidos != nil)
        if let leidos { vehiculos = leidos }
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
    }

    // MARK: Piezas

    private var textoMasDatos: String {
        masDatos ? "Ocultar más datos" : "Más datos: periodo y vehículo"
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

    /// Lo que casi nunca hace falta: el periodo y el vehículo.
    @ViewBuilder
    private var opcionales: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxAvisoDeApoyo(
                noCargaron.filter { $0 == ListaDeApoyoRules.vehiculos },
                onReintentar: reintentar
            )
            NxFechaCampo(label: "Desde", value: $desde)
            NxFechaCampo(label: "Hasta", value: $hasta)
            NxTextButton("Esta semana") {
                guard let semana = AsignarViaticoRules.semana(hoy: NxHoraMexico.hoy()) else { return }
                desde = semana.desde
                hasta = semana.hasta
            }
            ElegirEnMenu(etiqueta: "Vehículo", valor: vehiculo?.nombre, vacio: "Sin vehículo") {
                Button("Sin vehículo") { vehiculo = nil }
                ForEach(vehiculos) { v in
                    Button(v.nombre) { vehiculo = v }
                }
            }
        }
        .disabled(enviando)
    }

    private func asignar() {
        guard falta == nil else { return }
        let asignacion = AsignacionDeViatico(
            personas: elegidas, actividades: actividades.map(\.id), centavos: centavos, categoria: categoria, motivo: motivo,
            foraneo: foraneo, vehiculoId: vehiculo?.id, desde: desde, hasta: hasta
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
