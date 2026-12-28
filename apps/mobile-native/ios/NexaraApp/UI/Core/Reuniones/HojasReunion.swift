import SwiftUI

// Las hojas de una reunión: pasar lista, acuerdos, invitados, notas y corregir la minuta. Gemelas de `HojasReunion.kt`.

/// Lo que contestó el servidor, dentro de la hoja que lo pidió: el aviso de la pantalla queda tapado.
struct ErrorDeHoja: View {
    let texto: String?

    var body: some View {
        if let texto {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .nxSeVe(texto)
        }
    }
}

private struct ApoyoDeHoja: View {
    let texto: String

    var body: some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
    }
}

/// Quién sí estuvo. Se guarda la lista completa (así lo hace el API: a quien no va en la lista se le quita).
struct HojaAsistencia: View {
    @ObservedObject var modelo: ReunionDetalleModelo
    @ObservedObject var personas: ReunionPersonasFuente
    let onCerrar: () -> Void

    @State private var lista: [ReunionesAccionesRules.RenglonDeLista]
    @State private var eligiendo = false

    init(reunion: ReunionDetalle, modelo: ReunionDetalleModelo, personas: ReunionPersonasFuente, onCerrar: @escaping () -> Void) {
        _modelo = ObservedObject(wrappedValue: modelo)
        _personas = ObservedObject(wrappedValue: personas)
        self.onCerrar = onCerrar
        _lista = State(initialValue: ReunionesAccionesRules.renglones(de: reunion))
    }

    var body: some View {
        NxSheet(
            title: "Pasar lista",
            actionLabel: "Guardar",
            actionEnabled: modelo.ocupado == nil,
            actionLoading: modelo.ocupado == .lista,
            size: .completa,
            onCancel: onCerrar,
            onAction: { Task { if await modelo.pasarLista(ReunionesAccionesRules.cuerpoDeLista(lista)) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                ApoyoDeHoja(texto: "Marca a quien sí estuvo.")
                ErrorDeHoja(texto: modelo.avisoError)
                if lista.isEmpty {
                    ApoyoDeHoja(texto: "Nadie convocado todavía.")
                } else {
                    NxAgrupada {
                        ForEach(Array(lista.enumerated()), id: \.element.id) { i, r in
                            if i > 0 { NxAgrupadaDivisor() }
                            InterruptorDeReunion(r.nombre, encendido: r.asistio, onCambio: { lista[i].asistio = $0 }) {
                                NxAvatar(nombre: r.nombre, url: foto(r.id), size: 32, estilo: .persona)
                            }
                        }
                    }
                }
                BotonDeTextoReunion(titulo: "Agregar o quitar personas", icono: "plus") { eligiendo = true }
            }
        }
        .task { await personas.cargar() }
        .sheet(isPresented: $eligiendo) {
            HojaPersonas(
                titulo: "Quiénes estuvieron", fuente: personas, elegidas: Set(lista.map(\.id)),
                onCerrar: { eligiendo = false },
                onConfirmar: { ids in
                    lista = ReunionesAccionesRules.renglones(lista, elegidos: ids, equipo: personas.personas)
                    eligiendo = false
                }
            )
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-asistencia")
    }

    private func foto(_ id: Int) -> String? {
        modelo.reunion?.asistentes?.first { $0.userId == id }?.user?.avatarUrl ?? personas.personas.first { $0.id == id }?.avatarUrl
    }
}

/// Registrar a mano un acuerdo, una lección o un riesgo de la reunión, o corregir uno ya guardado.
struct HojaAcuerdo: View {
    /// Con él se corrige; sin él es uno nuevo.
    let acuerdo: AcuerdoReunion?
    @ObservedObject var modelo: ReunionDetalleModelo
    @ObservedObject var personas: ReunionPersonasFuente
    let onCerrar: () -> Void

    @State private var tipo: String
    @State private var descripcion: String
    @State private var responsableId: Int?
    @State private var fecha: String
    @State private var crear = true
    @State private var eligiendo = false

    init(acuerdo: AcuerdoReunion?, modelo: ReunionDetalleModelo, personas: ReunionPersonasFuente, onCerrar: @escaping () -> Void) {
        self.acuerdo = acuerdo
        _modelo = ObservedObject(wrappedValue: modelo)
        _personas = ObservedObject(wrappedValue: personas)
        self.onCerrar = onCerrar
        _tipo = State(initialValue: acuerdo?.tipo ?? "ACUERDO")
        _descripcion = State(initialValue: acuerdo?.descripcion ?? "")
        _responsableId = State(initialValue: acuerdo?.responsableId ?? acuerdo?.responsable?.id)
        _fecha = State(initialValue: ReunionesTablero.claveDia(acuerdo?.fechaCompromiso))
    }

    private var tipos: [ReunionClave] { ReunionesAccionesRules.tiposDeAcuerdo }
    private var quien: PersonaBreve? {
        guard let responsableId else { return nil }
        if let p = personas.personas.first(where: { $0.id == responsableId }) { return PersonaBreve(id: p.id, nombre: p.nombre, avatarUrl: p.avatarUrl) }
        return acuerdo?.responsable
    }
    private var etiqueta: String {
        switch tipo {
        case "LECCION": return "Qué aprendimos"
        case "RIESGO": return "Qué puede salir mal"
        default: return "Qué se acordó"
        }
    }

    var body: some View {
        let falta = ReunionesAccionesRules.motivoAcuerdo(tipo: tipo, descripcion: descripcion, responsableId: responsableId)
        NxSheet(
            title: acuerdo == nil ? "Registrar en la reunión" : "Corregir el acuerdo",
            actionLabel: "Guardar",
            actionEnabled: modelo.ocupado == nil && falta == nil,
            actionLoading: modelo.ocupado == .acuerdo,
            disabledReason: falta,
            size: .completa,
            onCancel: onCerrar,
            onAction: { Task { if await guardar() { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorDeHoja(texto: modelo.avisoError)
                if acuerdo == nil {
                    NxSegmented(options: tipos.map(\.nombre), selectedIndex: tipos.firstIndex { $0.clave == tipo } ?? 0) { tipo = tipos[$0].clave }
                }
                NxOutlinedCampo(label: etiqueta, text: $descripcion, multiline: true, minLines: 3, fondoEtiqueta: NxColors.elevada)
                if tipo == "ACUERDO" { deUnAcuerdo }
            }
        }
        .task { await personas.cargar() }
        .sheet(isPresented: $eligiendo) {
            HojaPersonas(
                titulo: "A quién le toca", fuente: personas, elegidas: Set([responsableId].compactMap { $0 }), varias: false,
                onCerrar: { eligiendo = false },
                onConfirmar: { responsableId = $0.first; eligiendo = false }
            )
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-acuerdo")
    }

    @ViewBuilder
    private var deUnAcuerdo: some View {
        CampoPersona(etiqueta: "A quién le toca", quien: quien) { eligiendo = true }
        NxFechaCampo(label: "Para cuándo", value: $fecha, fondoEtiqueta: NxColors.elevada)
        if acuerdo == nil {
            let solicita = SoloSusTareasRules.solicita(SessionStore.shared.currentUser, para: responsableId)
            NxAgrupada {
                InterruptorDeReunion(
                    solicita ? "Solicitar su actividad" : "Crear su actividad",
                    detalle: solicita ? "Se le pide a tu superior, que la crea y la asigna." : "Le llega a quien le toca, para ese día.", encendido: crear
                ) { crear = $0 }
            }
        } else if let actividad = acuerdo?.activity {
            Text("Su actividad \(actividad.anNumber ?? "") ya está creada. Si cambia de persona o de día, muévela también en Actividades.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func guardar() async -> Bool {
        guard let acuerdo else {
            return await modelo.registrar(
                ReunionesAccionesRules.cuerpoAcuerdo(tipo: tipo, descripcion: descripcion, responsableId: responsableId, fecha: fecha, comoActividad: crear)
            )
        }
        return await modelo.corregir(
            acuerdo.id, ReunionesAccionesRules.correccion(tipo: tipo, descripcion: descripcion, responsableId: responsableId, fecha: fecha)
        )
    }
}

/// Invitados de fuera de una reunión que ya existe (la lista completa se reemplaza al guardar).
struct HojaInvitados: View {
    @ObservedObject var modelo: ReunionDetalleModelo
    let onCerrar: () -> Void

    @State private var lista: [ReunionesAccionesRules.InvitadoEditable]
    @State private var intentado = false

    init(actuales: [InvitadoExterno], modelo: ReunionDetalleModelo, onCerrar: @escaping () -> Void) {
        _modelo = ObservedObject(wrappedValue: modelo)
        self.onCerrar = onCerrar
        _lista = State(initialValue: actuales.map {
            ReunionesAccionesRules.InvitadoEditable(nombre: $0.nombre ?? "", empresa: $0.empresa ?? "", puesto: $0.puesto ?? "", correo: $0.correo ?? "")
        })
    }

    var body: some View {
        NxSheet(
            title: "Invitados de fuera",
            actionLabel: "Guardar",
            actionEnabled: modelo.ocupado == nil,
            actionLoading: modelo.ocupado == .invitados,
            size: .completa,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 12) {
                ApoyoDeHoja(texto: "Gente de otra empresa. No necesita cuenta; sale en la minuta.")
                ErrorDeHoja(texto: modelo.avisoError)
                InvitadosEditor(lista: $lista, mostrarErrores: intentado)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-invitados")
    }

    private func guardar() {
        intentado = true
        guard !lista.contains(where: { !$0.vacio && ReunionesAccionesRules.errorDeInvitado($0) != nil }) else { return }
        Task { if await modelo.guardarInvitados(ReunionesAccionesRules.invitadosParaEnviar(lista)) { onCerrar() } }
    }
}

/// La minuta de una reunión que no se grabó: con la transcripción pegada, o con lo que se escriba o dicte.
struct HojaMisNotas: View {
    @ObservedObject var modelo: ReunionDetalleModelo
    let onCerrar: () -> Void

    @State private var texto = ""

    var body: some View {
        let falta = GrabacionReglas.errorDeTexto(texto)
        NxSheet(
            title: "Usar mis notas",
            actionLabel: "Escribir la minuta",
            actionEnabled: modelo.ocupado == nil && falta == nil,
            actionLoading: modelo.ocupado == .texto,
            disabledReason: falta,
            size: .completa,
            // Lo pegado no se pierde por deslizar la hoja sin querer.
            swipeDisabled: !texto.isEmpty,
            onCancel: onCerrar,
            onAction: { Task { if await modelo.minutaDesdeTexto(texto) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                ApoyoDeHoja(texto: "Pega la transcripción, escribe o dicta con el teclado. NEXARA la ordena y la revisas antes de repartirla.")
                ErrorDeHoja(texto: modelo.avisoError)
                NxOutlinedCampo(label: "Qué se habló, qué se decidió y a quién le toca qué", text: $texto, multiline: true, minLines: 8, fondoEtiqueta: NxColors.elevada)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-mis-notas")
    }
}

/// La transcripción completa, para leerla.
struct HojaTranscripcion: View {
    let texto: String
    let onCerrar: () -> Void

    var body: some View {
        NxSheet(title: "Transcripción", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 12) {
                ApoyoDeHoja(texto: "Se hizo en nuestro servidor; el audio ya se borró.")
                Text(texto)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// Lo que NEXARA fue anotando mientras hablaban, de unos minutos en otros.
struct HojaNotasPorTramo: View {
    let notas: [GrabacionNota]
    let onCerrar: () -> Void

    var body: some View {
        let tramos = MinutaReglas.tramos(notas)
        NxSheet(title: "Notas por tramo", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 20) {
                ApoyoDeHoja(texto: "Lo que NEXARA fue anotando mientras hablaban.")
                if tramos.isEmpty { ApoyoDeHoja(texto: "Esta reunión no tiene notas por tramo.") }
                ForEach(Array(tramos.enumerated()), id: \.offset) { _, t in tramo(t) }
            }
        }
    }

    private func tramo(_ t: MinutaReglas.Tramo) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t.rango).font(NxType.labelLarge).foregroundStyle(NxColors.muted).accessibilityAddTraits(.isHeader)
            if t.vacio { ApoyoDeHoja(texto: "Sin asuntos de trabajo en este tramo.") }
            ForEach(Array(t.temas.enumerated()), id: \.offset) { _, tema in
                VStack(alignment: .leading, spacing: 4) {
                    Text(tema.titulo).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    ForEach(Array(tema.puntos.enumerated()), id: \.offset) { _, p in
                        Text("• \(p)").font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            ForEach(Array(t.marcas.enumerated()), id: \.offset) { _, m in
                VStack(alignment: .leading, spacing: 2) {
                    Text(m.tipo).font(NxType.labelMedium).foregroundStyle(m.tipo == "Riesgo" ? NxColors.warningText : NxColors.brandText)
                    Text(m.texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                    if let dato = m.dato { Text(dato).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Corregir a mano lo que escribió la IA. Los temas van por posición (no se agregan ni se quitan). Un punto por renglón.
struct HojaEditarMinuta: View {
    @ObservedObject var modelo: ReunionDetalleModelo
    let onCerrar: () -> Void

    private let original: MinutaReglas.Borrador
    @State private var b: MinutaReglas.Borrador

    init(minuta: MinutaIA, modelo: ReunionDetalleModelo, onCerrar: @escaping () -> Void) {
        _modelo = ObservedObject(wrappedValue: modelo)
        self.onCerrar = onCerrar
        original = MinutaReglas.borrador(de: minuta)
        _b = State(initialValue: original)
    }

    var body: some View {
        let falta = MinutaReglas.motivoSinGuardar(b)
        NxSheet(
            title: "Editar la minuta",
            actionLabel: "Guardar",
            actionEnabled: modelo.ocupado == nil && falta == nil && b != original,
            actionLoading: modelo.ocupado == .editarMinuta,
            disabledReason: falta,
            size: .completa,
            swipeDisabled: b != original,
            onCancel: onCerrar,
            onAction: { Task { if await modelo.editarMinuta(b) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                ApoyoDeHoja(texto: "Lo que guardes es lo que sale en el PDF y en el correo. En las listas, un renglón por punto.")
                ErrorDeHoja(texto: modelo.avisoError)
                campo("Resumen", $b.resumen, 3)
                campo("Lo más importante", $b.loMasImportante)
                campo("Decisiones", $b.decisiones)
                campo("Pendientes sin responsable", $b.pendientes)
                campo("Preguntas abiertas", $b.preguntas)
                campo("Lo que sigue", $b.proximosPasos)
                ForEach(b.temas.indices, id: \.self) { i in
                    Text("Tema \(i + 1)").font(NxType.labelLarge).foregroundStyle(NxColors.muted).padding(.top, 8).accessibilityAddTraits(.isHeader)
                    NxOutlinedCampo(label: "Título", text: $b.temas[i].titulo, fondoEtiqueta: NxColors.elevada)
                    campo("Qué se planteó", $b.temas[i].resumen)
                    campo("Puntos", $b.temas[i].puntos)
                    campo("Cómo quedó", $b.temas[i].conclusion)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-editar-minuta")
    }

    private func campo(_ etiqueta: String, _ valor: Binding<String>, _ minimo: Int = 2) -> some View {
        NxOutlinedCampo(label: etiqueta, text: valor, multiline: true, minLines: minimo, fondoEtiqueta: NxColors.elevada)
    }
}
