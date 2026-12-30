import SwiftUI

/// «Kits»: lo que cada persona trae siempre, para quien administra. Asignar, revisar, resolver un daño,
/// regresar al almacén, editar y reemplazar. Espejo de `HerramientasKits.kt`; las reglas, en `KitsDeEmpresa`.

// MARK: - La vista

struct SeccionKits: View {
    let kits: [KitAsignacion]
    /// `false` si la lista no llegó: el aviso de arriba ya lo dice y «nadie tiene kit» sería mentira.
    let leidos: Bool
    @Binding var consulta: String
    let hoy: HerramientasReglas.Dia
    let onAbrir: (KitAsignacion) -> Void

    private var buscando: Bool { consulta.nilSiVacio != nil }

    var body: some View {
        if leidos {
            let personas = KitsDeEmpresa.porPersona(kits, consulta: consulta, hoy: hoy)
            let porRevisar = buscando ? [] : KitsDeEmpresa.porRevisar(kits, hoy: hoy)

            if HerramientasReglas.kitActivo(kits).count > 6 {
                NxEncabezadoDeModulo(consulta: $consulta, placeholder: "Persona, herramienta o serie")
            }
            if personas.isEmpty {
                vacio
            }
            if !porRevisar.isEmpty {
                MoreCabecera(
                    titulo: "Por revisar",
                    subtitulo: "Lo atrasado y lo de la próxima semana",
                    trailing: "\(porRevisar.count)"
                )
                NxAgrupadaLista(porRevisar, enParejas: true) { asignacion in
                    FilaDeKit(
                        asignacion: asignacion,
                        chip: KitsDeEmpresa.cuandoToca(asignacion, hoy: hoy),
                        persona: asignacion.user?.nombre,
                        onAbrir: { onAbrir(asignacion) }
                    )
                }
            }
            ForEach(personas) { persona in
                MoreCabecera(
                    titulo: persona.nombre,
                    subtitulo: persona.piezas.count == 1 ? "1 herramienta" : "\(persona.piezas.count) herramientas"
                )
                NxAgrupadaLista(persona.piezas, enParejas: true) { asignacion in
                    FilaDeKit(
                        asignacion: asignacion,
                        chip: KitsDeEmpresa.chip(asignacion, hoy: hoy),
                        persona: nil,
                        onAbrir: { onAbrir(asignacion) }
                    )
                }
            }
        }
    }

    @ViewBuilder
    private var vacio: some View {
        if buscando {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Nadie trae algo que coincida con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nadie tiene kit todavía",
                subtitle: "Con el «+» le asignas a cada quien la herramienta que trae siempre.",
                systemImage: "wrench.and.screwdriver"
            )
        }
    }
}

private struct FilaDeKit: View {
    let asignacion: KitAsignacion
    let chip: KitsDeEmpresa.Chip?
    let persona: String?
    let onAbrir: () -> Void

    var body: some View {
        MoreTarjeta(onClick: onAbrir) {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(HerramientasReglas.tituloPieza(asignacion))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let chip {
                        NxStatusChip(text: chip.texto, tone: chip.tono.nx)
                    }
                }
                if let persona = persona?.nilSiVacio {
                    Text(persona)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                }
                Text(HerramientasReglas.identificacionPieza(asignacion))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

// MARK: - Piezas de las hojas

private struct TituloDeCampo: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.titleSmall)
            .foregroundStyle(NxColors.fg)
            .accessibilityAddTraits(.isHeader)
    }
}

private struct NotaDeKit: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct EncabezadoDePieza: View {
    let asignacion: KitAsignacion

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            TituloDeCampo(texto: HerramientasReglas.tituloPieza(asignacion))
            if let persona = asignacion.user?.nombre?.nilSiVacio {
                NotaDeKit(texto: "En el kit de \(persona)")
            }
        }
    }
}

private struct BotonDeTexto: View {
    let texto: String
    let accion: () -> Void

    var body: some View {
        Button(texto, action: accion)
            .font(NxType.titleSmall)
            .foregroundStyle(NxColors.brandText)
            .buttonStyle(.plain)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
    }
}

private struct ChipsDeCadencia: View {
    let elegida: Int
    let onElegir: (Int) -> Void

    var body: some View {
        // Una cadencia puesta en otro lado (45 días) también se ve elegida.
        let opciones = Set(KitsDeEmpresa.cadencias + [elegida]).sorted()
        OpcionesEnChips(
            opciones: opciones.map { (valor: $0, texto: KitsDeEmpresa.etiquetaCadencia($0)) },
            elegida: elegida,
            onElegir: { if $0 != elegida { onElegir($0) } }
        )
    }
}

// MARK: - La pieza del kit de alguien

/// Lo que reportó, cada cuánto se revisa y lo que se puede hacer con ella.
struct HojaPiezaDeKit: View {
    @ObservedObject var vm: HerramientasViewModel
    let asignacionId: Int
    /// Cambia a otra hoja (revisar, resolver, editar).
    let onIr: (HojaDeHerramientas) -> Void
    let onCerrar: () -> Void

    @State private var revisiones: [RevisionDeKit] = []
    @State private var confirmando = false

    private var asignacion: KitAsignacion? {
        HerramientasReglas.kitActivo(vm.estado.kitsEmpresa).first { $0.id == asignacionId }
    }

    var body: some View {
        if let asignacion {
            hoja(asignacion)
                .task { revisiones = await vm.revisionesDeKit(asignacionId) }
        } else {
            // Ya no está en su kit (la regresaron desde otro lado): no hay nada que enseñar.
            Color.clear.onAppear(perform: onCerrar)
        }
    }

    private func hoja(_ asignacion: KitAsignacion) -> some View {
        let enviando = vm.estado.enviando
        let nombre = asignacion.user?.nombre?.nilSiVacio ?? "la persona"
        let desde = HerramientasReglas.fechaCorta(asignacion.assignedAt, hoy: vm.hoy)
        return NxSheet(
            title: HerramientasReglas.tituloPieza(asignacion),
            cancelLabel: "Cerrar",
            actionLabel: enviando ? "Guardando…" : "Revisar",
            actionEnabled: !enviando,
            actionLoading: enviando,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: { onIr(.revisarKit(asignacion)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("En el kit de \(nombre)")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                    NotaDeKit(texto: HerramientasReglas.identificacionPieza(asignacion))
                    if !desde.isEmpty { NotaDeKit(texto: "Asignada desde el \(desde)") }
                }

                ForEach(KitsDeEmpresa.reportesPendientes(asignacion), id: \.self) { evento in
                    reporte(evento, de: asignacion)
                }

                cadencia(asignacion)
                if !revisiones.isEmpty { historial }
                CorregirBoton(
                    modulo: .kit,
                    registro: String(asignacion.id),
                    version: "\(KitsDeEmpresa.reportesPendientes(asignacion).count)",
                    onHecho: {
                        Task {
                            revisiones = await vm.revisionesDeKit(asignacionId)
                            await vm.refrescar()
                        }
                    }
                )
                ErrorEnHoja(texto: vm.estado.accionError)
                acciones(asignacion, nombre: nombre)
            }
            .disabled(enviando)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func reporte(_ evento: KitEvento, de asignacion: KitAsignacion) -> some View {
        let fecha = HerramientasReglas.fechaCorta(evento.reportedAt, hoy: vm.hoy)
        return VStack(alignment: .leading, spacing: 4) {
            Text(fecha.isEmpty ? "Reportó un daño" : "Reportó un daño · \(fecha)")
                .font(NxType.labelMedium)
                .foregroundStyle(NxTone.warning.fg)
            Text(evento.description ?? "")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            BotonDeTexto(texto: "Resolver") { onIr(.resolverDanio(asignacion, evento)) }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxTone.warning.bg, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }

    private func cadencia(_ asignacion: KitAsignacion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            TituloDeCampo(texto: "¿Cada cuánto se revisa?")
            if let toca = KitsDeEmpresa.cuandoToca(asignacion, hoy: vm.hoy) {
                NotaDeKit(texto: "Próxima revisión: \(HerramientasReglas.fechaCorta(asignacion.proximaInspeccion, hoy: vm.hoy)) · \(toca.texto.lowercased())")
            }
            ChipsDeCadencia(elegida: asignacion.inspeccionCadaDias ?? 0) { dias in
                Task { await vm.programarRevision(asignacion, cadaDias: dias) }
            }
        }
    }

    private var historial: some View {
        VStack(alignment: .leading, spacing: 6) {
            TituloDeCampo(texto: "Revisiones anteriores")
            ForEach(Array(revisiones.prefix(5))) { revision in
                let estado = KitsDeEmpresa.Estado.de(revision.estado)
                let fecha = HerramientasReglas.fechaCorta(revision.fecha, hoy: vm.hoy)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: NxSpacing.s) {
                        NotaDeKit(texto: [fecha.nilSiVacio, revision.inspector?.nombre].compactMap { $0 }.joined(separator: " · "))
                            .frame(maxWidth: .infinity, alignment: .leading)
                        NxStatusChip(text: estado.etiqueta, tone: estado.tono.nx)
                    }
                    if let notas = revision.notas?.nilSiVacio {
                        Text(notas)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func acciones(_ asignacion: KitAsignacion, nombre: String) -> some View {
        if confirmando {
            VStack(alignment: .leading, spacing: 8) {
                Text("Sale del kit de \(nombre) y queda disponible para alguien más.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: NxSpacing.m) {
                    Button("Sí, regresarla") {
                        Task { if await vm.regresarKit(asignacion) { onCerrar() } }
                    }
                    .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                    BotonDeTexto(texto: "No") { confirmando = false }
                }
            }
        } else {
            HStack(spacing: NxSpacing.m) {
                // El kit no dice quién trae la pieza dentro de la pieza misma: el inventario sí.
                if let pieza = vm.estado.inventario.first(where: { $0.id == asignacion.inventoryItem?.id }) {
                    BotonDeTexto(texto: "Editar") { onIr(.editar(pieza)) }
                }
                if KitsDeEmpresa.puedeRegresar(asignacion) {
                    BotonDeTexto(texto: "Regresar al almacén") { confirmando = true }
                }
            }
        }
    }
}

// MARK: - Revisar

struct HojaRevisarKit: View {
    @ObservedObject var vm: HerramientasViewModel
    let asignacion: KitAsignacion
    let onCerrar: () -> Void

    @State private var estado: KitsDeEmpresa.Estado = .ok
    @State private var notas = ""
    @State private var fotos: [CapturedGeoPhoto] = []
    @State private var camara = false

    var body: some View {
        let enviando = vm.estado.enviando
        let falta = KitsDeEmpresa.faltaParaRevision(estado, notas: notas)
        NxSheet(
            title: "Revisar",
            actionLabel: enviando ? "Guardando…" : "Registrar revisión",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: {
                Task { if await vm.revisarKit(asignacion, estado: estado, notas: notas, fotos: fotos) { onCerrar() } }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                EncabezadoDePieza(asignacion: asignacion)
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Cómo está?")
                    OpcionesEnChips(
                        opciones: KitsDeEmpresa.Estado.allCases.map { (valor: $0, texto: $0.etiqueta) },
                        elegida: estado,
                        onElegir: { estado = $0 }
                    )
                }
                CampoDelineado(
                    etiqueta: estado == .ok ? "Notas (opcional)" : "¿Qué observaste?",
                    texto: $notas,
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !enviando,
                    maxLargo: 2000
                )
                FotosDeEvidencia(
                    titulo: "Fotos (opcional)",
                    fotos: fotos,
                    maximo: KitsDeEmpresa.maxFotosRevision,
                    habilitado: !enviando,
                    onTomar: { camara = true },
                    onQuitar: { quitada in fotos.removeAll { $0.id == quitada.id } }
                )
                ErrorEnHoja(texto: vm.estado.accionError)
            }
            .disabled(enviando)
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Cómo está",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { foto in
                    if fotos.count < KitsDeEmpresa.maxFotosRevision { fotos.append(foto) }
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }
}

// MARK: - Resolver un daño

struct HojaResolverDanio: View {
    @ObservedObject var vm: HerramientasViewModel
    let asignacion: KitAsignacion
    let evento: KitEvento
    let onCerrar: () -> Void

    @State private var causa: KitsDeEmpresa.Causa?
    @State private var notas = ""
    @State private var monto = ""

    var body: some View {
        let enviando = vm.estado.enviando
        let falta = KitsDeEmpresa.faltaParaResolver(causa, monto: monto)
        NxSheet(
            title: "Resolver daño",
            actionLabel: enviando ? "Guardando…" : "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                EncabezadoDePieza(asignacion: asignacion)
                Text(evento.description ?? "")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Qué pasó?")
                    OpcionesEnChips(
                        opciones: KitsDeEmpresa.Causa.allCases.map { (valor: Optional($0), texto: $0.etiqueta) },
                        elegida: causa,
                        onElegir: { causa = $0 }
                    )
                    if let causa { NotaDeKit(texto: causa.queSigue) }
                }
                if causa == .malUso {
                    CampoDelineado(
                        etiqueta: "Monto de la multa",
                        texto: $monto,
                        teclado: .decimalPad,
                        habilitado: !enviando,
                        maxLargo: 12
                    )
                }
                CampoDelineado(
                    etiqueta: "Notas (opcional)",
                    texto: $notas,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: 500
                )
                ErrorEnHoja(texto: vm.estado.accionError)
            }
            .disabled(enviando)
        }
    }

    private func guardar() {
        guard let causa, let eventoId = evento.id else { return }
        let multa = causa == .malUso ? KitsDeEmpresa.monto(monto) : nil
        Task {
            if await vm.resolverDanio(eventoId: eventoId, causa: causa, notas: notas, multa: multa) { onCerrar() }
        }
    }
}

// MARK: - Editar

struct HojaEditarHerramienta: View {
    @ObservedObject var vm: HerramientasViewModel
    let pieza: PiezaDeInventario
    let onReemplazar: () -> Void
    let onCerrar: () -> Void

    @State private var nombre: String
    @State private var modelo: String
    @State private var serie: String
    @State private var estado: String

    init(
        vm: HerramientasViewModel,
        pieza: PiezaDeInventario,
        onReemplazar: @escaping () -> Void,
        onCerrar: @escaping () -> Void
    ) {
        self.vm = vm
        self.pieza = pieza
        self.onReemplazar = onReemplazar
        self.onCerrar = onCerrar
        _nombre = State(initialValue: pieza.toolName ?? "")
        _modelo = State(initialValue: pieza.model ?? "")
        _serie = State(initialValue: pieza.serialNumber ?? "")
        _estado = State(initialValue: pieza.status ?? "")
    }

    var body: some View {
        let enviando = vm.estado.enviando
        let falta = KitsDeEmpresa.faltaParaEditar(nombre: nombre, modelo: modelo, serie: serie)
        let estados = KitsDeEmpresa.estadosEditables(pieza)
        NxSheet(
            title: "Editar herramienta",
            actionLabel: enviando ? "Guardando…" : "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(etiqueta: "Nombre", texto: $nombre, habilitado: !enviando, maxLargo: 120)
                CampoDelineado(etiqueta: "Modelo", texto: $modelo, habilitado: !enviando, maxLargo: 120)
                CampoDelineado(etiqueta: "Número de serie", texto: $serie, mayusculas: true, habilitado: !enviando, maxLargo: 120)
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Dónde está?")
                    if !estados.isEmpty {
                        OpcionesEnChips(opciones: estados, elegida: estado, onElegir: { estado = $0 })
                    }
                    NotaDeKit(texto: KitsDeEmpresa.ayudaDeEstado(pieza))
                }
                if KitsDeEmpresa.puedeReemplazar(pieza) {
                    BotonDeTexto(texto: "Reemplazar por otra…", accion: onReemplazar)
                }
                ErrorEnHoja(texto: vm.estado.accionError)
            }
            .disabled(enviando)
        }
    }

    private func guardar() {
        let nuevo = estado == (pieza.status ?? "") ? nil : estado
        Task {
            if await vm.editarHerramienta(id: pieza.id, nombre: nombre, modelo: modelo, serie: serie, estado: nuevo) {
                onCerrar()
            }
        }
    }
}

// MARK: - Asignar

/// «Agregar al kit»: qué pieza, a quién y cada cuánto se revisa.
struct HojaAsignarKit: View {
    @ObservedObject var vm: HerramientasViewModel
    let onCerrar: () -> Void

    @State private var consulta = ""
    @State private var resultados: [PiezaDeInventario]?
    @State private var pieza: PiezaDeInventario?
    @State private var personas: [PersonaParaKit]?
    @State private var persona: PersonaParaKit?
    @State private var tipo = "KIT"
    @State private var cadaDias = 0
    @State private var fallo: String?

    var body: some View {
        let enviando = vm.estado.enviando
        let falta = KitsDeEmpresa.faltaParaAsignar(piezaId: pieza?.id, personaId: persona?.id)
        NxSheet(
            title: "Agregar al kit",
            actionLabel: enviando ? "Asignando…" : "Asignar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: { asignar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Qué herramienta?")
                    if let pieza { elegida(pieza) } else { buscador }
                }
                aQuien
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Cómo se la queda?")
                    OpcionesEnChips(
                        opciones: [(valor: "KIT", texto: "La trae siempre"), (valor: "LOAN", texto: "Préstamo")],
                        elegida: tipo,
                        onElegir: { tipo = $0 }
                    )
                }
                VStack(alignment: .leading, spacing: 8) {
                    TituloDeCampo(texto: "¿Cada cuánto se revisa?")
                    ChipsDeCadencia(elegida: cadaDias) { cadaDias = $0 }
                }
                ErrorEnHoja(texto: fallo)
                if fallo != nil, personas == nil {
                    BotonDeTexto(texto: "Reintentar") { Task { await cargarPersonas() } }
                }
                ErrorEnHoja(texto: vm.estado.accionError)
            }
            .disabled(enviando)
        }
        .task { await cargarPersonas() }
        // Cambiar la consulta cancela la búsqueda en curso: siempre gana la última letra.
        .task(id: consulta) { await buscar() }
    }

    private func elegida(_ pieza: PiezaDeInventario) -> some View {
        HStack(spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text(HerramientasReglas.tituloPieza(pieza))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                NotaDeKit(texto: HerramientasReglas.renglonesPieza(pieza).joined(separator: " · "))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            BotonDeTexto(texto: "Cambiar") { self.pieza = nil }
        }
    }

    @ViewBuilder
    private var buscador: some View {
        NxSearchField(text: $consulta, placeholder: "Buscar herramienta")
        if let resultados {
            if resultados.isEmpty {
                NotaDeKit(texto: "Sin coincidencias")
            }
            ForEach(resultados) { opcion in
                VStack(alignment: .leading, spacing: 0) {
                    FilaDeResultado(
                        titulo: HerramientasReglas.tituloPieza(opcion),
                        detalle: HerramientasReglas.renglonesPieza(opcion).joined(separator: " · "),
                        onClick: { pieza = opcion }
                    )
                    if opcion.yaPedida {
                        Text(HerramientasReglas.yaPedida(opcion))
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxTone.warning.fg)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var aQuien: some View {
        if let personas, personas.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                TituloDeCampo(texto: "¿A quién?")
                NotaDeKit(texto: "No hay personal de campo activo.")
            }
        } else {
            ElegirEnMenu(etiqueta: "¿A quién?", valor: persona?.nombre, vacio: "Elegir a la persona") {
                ForEach(personas ?? []) { opcion in
                    Button([opcion.nombre, opcion.puesto?.nilSiVacio].compactMap { $0 }.joined(separator: " · ")) {
                        persona = opcion
                    }
                }
            }
        }
    }

    @MainActor
    private func cargarPersonas() async {
        fallo = nil
        do {
            personas = try await HerramientasRepository.shared.personasParaKit()
        } catch {
            guard !Task.isCancelled else { return }
            fallo = error.toUserMessage(fallback: "No se pudo cargar la lista de personas")
        }
    }

    @MainActor
    private func buscar() async {
        guard let texto = consulta.nilSiVacio else {
            resultados = nil
            return
        }
        try? await Task.sleep(nanoseconds: 350_000_000)
        guard !Task.isCancelled else { return }
        do {
            let lista = try await HerramientasRepository.shared.buscarInventario(texto)
            guard !Task.isCancelled else { return }
            resultados = lista
            // El fallo de la lista de personas no se borra con una búsqueda que sí salió.
            if personas != nil { fallo = nil }
        } catch {
            guard !Task.isCancelled else { return }
            resultados = nil
            fallo = error.toUserMessage(fallback: "No se pudo buscar en el inventario")
        }
    }

    private func asignar() {
        guard let pieza, let persona else { return }
        Task { if await vm.asignarKit(pieza, a: persona, tipo: tipo, cadaDias: cadaDias) { onCerrar() } }
    }
}
