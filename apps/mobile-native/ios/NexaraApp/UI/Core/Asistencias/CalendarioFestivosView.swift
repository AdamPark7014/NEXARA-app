import SwiftUI

/// Pestaña «Festivos» de Asistencias (para quien tiene equipo) — espejo de `CalendarioFestivosPanel.kt`: qué días no se
/// laboran; dirección los cambia. Un fallo al refrescar no borra lo que ya se veía.
struct CalendarioFestivosView: View {
    @State private var datos: FestivosRango?
    @State private var error: String?
    @State private var aviso: String?
    @State private var hecho: String?
    @State private var borrador: BorradorFestivo?

    private var hoy: String { datos?.hoy ?? AttendanceClock.today() }
    private var puede: Bool { datos?.puedeEditar == true }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                cabeza
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { self.aviso = nil })
                }
                if let error, datos == nil {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if datos == nil {
                    NxSkeletonList(itemCount: 6, itemHeight: 64)
                } else {
                    lista
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await cargar() }
        .task { await cargar() }
        .sheet(item: $borrador) { b in
            HojaFestivo(
                inicial: b,
                hoy: hoy,
                personas: datos?.personas ?? [],
                existentes: Set((datos?.items ?? []).compactMap { $0.fecha.map { String($0.prefix(10)) } })
            ) { texto in
                hecho = texto
                Task { await cargar() }
            }
        }
    }

    private var cabeza: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Los de ley ya vienen cargados. Lo que diga aquí lo usan la nómina, el desempeño y el recordatorio de entrada.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if puede {
                NxBotonMarca("Agregar día de la empresa", systemImage: "plus") { abrir(nil) }
            }
            if let hecho {
                Label(hecho, systemImage: "checkmark.circle")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.successText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private var lista: some View {
        let dias = datos?.items ?? []
        if dias.isEmpty {
            NxEmptyState(
                title: "Sin días festivos",
                subtitle: "Aquí aparecen los de los próximos doce meses.",
                systemImage: "calendar.badge.checkmark"
            )
        } else {
            NxFormGroup {
                ForEach(Array(dias.enumerated()), id: \.offset) { indice, dia in
                    if indice > 0 { NxInsetDivider() }
                    fila(dia)
                }
            }
        }
    }

    private func fila(_ f: DiaFestivo) -> some View {
        NxFila(
            titulo: f.nombre ?? "Día festivo",
            subtitulo: "\(CalendarioFestivosReglas.fechaCorta(f.fecha)). \(CalendarioFestivosReglas.quienTrabaja(f)).",
            onClick: puede ? { abrir(f) } : nil,
            trailing: {
                NxStatusChip(
                    text: CalendarioFestivosReglas.comoSeTrabaja(f),
                    tone: CalendarioFestivosReglas.seLabora(f) ? .warning : .neutral
                )
            }
        )
    }

    private func abrir(_ f: DiaFestivo?) {
        hecho = nil
        borrador = CalendarioFestivosReglas.borrador(f, hoy: hoy)
    }

    @MainActor
    private func cargar() async {
        do {
            datos = try await CalendarioFestivosRepository.shared.listar()
            error = nil
            aviso = nil
        } catch is CancellationError {
            return
        } catch {
            let texto = error.toUserMessage(fallback: "No se pudieron cargar los días festivos")
            // Con datos viejos a la vista, una cinta; sin nada que enseñar, el bloque de error.
            if datos != nil { aviso = texto } else { self.error = texto }
        }
    }
}

/// Marcar o cambiar un día. Si el servidor dice que no, se lee aquí y lo escrito se queda.
private struct HojaFestivo: View {
    let hoy: String
    let personas: [PersonaFestivo]
    let existentes: Set<String>
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var b: BorradorFestivo
    @State private var buscar = ""
    @State private var enviando = false
    @State private var confirmando = false
    @State private var error: String?

    init(
        inicial: BorradorFestivo,
        hoy: String,
        personas: [PersonaFestivo],
        existentes: Set<String>,
        onListo: @escaping (String) -> Void
    ) {
        self.hoy = hoy
        self.personas = personas
        self.existentes = existentes
        self.onListo = onListo
        _b = State(initialValue: inicial)
    }

    private var falta: String? { CalendarioFestivosReglas.falta(b, hoy: hoy, existentes: existentes) }
    private var finDeSemana: Bool { GuardiasReglas.esFinDeSemana(b.fecha) }
    private var labora: Bool { !finDeSemana && b.modo != CalendarioFestivosReglas.noSeLabora }

    var body: some View {
        NxSheet(
            title: b.nuevo ? "Agregar día" : "Día festivo",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                encabezado
                modo
                if labora { quien }
                extras
                ErrorEnHoja(texto: error)
                if b.guardado {
                    NxSecondaryButton(CalendarioFestivosReglas.etiquetaQuitar(deLey: b.deLey), enabled: !enviando, fullWidth: true) {
                        confirmando = true
                    }
                }
            }
        }
        .alert(CalendarioFestivosReglas.etiquetaQuitar(deLey: b.deLey), isPresented: $confirmando) {
            Button(b.deLey ? "Volver" : "Quitar", role: .destructive) { quitar() }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text(CalendarioFestivosReglas.textoQuitar(b))
        }
    }

    @ViewBuilder
    private var encabezado: some View {
        if b.nuevo {
            NxFechaCampo(label: "Fecha", value: $b.fecha, permitirLimpiar: false)
            CampoDelineado(etiqueta: "Nombre del día", texto: $b.nombre, habilitado: !enviando, maxLargo: CalendarioFestivosReglas.nombreMax)
        } else {
            VStack(alignment: .leading, spacing: 2) {
                Text(b.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(CalendarioFestivosReglas.fechaLarga(b.fecha))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    @ViewBuilder
    private var modo: some View {
        if finDeSemana {
            Text("Cae en fin de semana: ya es descanso. Quien trabaje necesita una guardia.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            NxFormGroup(header: "¿Se labora ese día?") {
                NxChoiceList(
                    opciones: CalendarioFestivosReglas.modos.map { NxOpcion(id: $0.modo, titulo: $0.titulo, detalle: $0.detalle) },
                    seleccion: b.modo,
                    habilitado: !enviando,
                    onSelect: { b.modo = $0 }
                )
            }
            if b.modo == CalendarioFestivosReglas.horario {
                HStack(spacing: NxSpacing.s) {
                    NxHoraCampo(label: "Entrada", value: $b.horaEntrada, fondoEtiqueta: NxColors.elevada)
                    NxHoraCampo(label: "Salida", value: $b.horaSalida, fondoEtiqueta: NxColors.elevada)
                }
                .disabled(enviando)
            }
        }
    }

    @ViewBuilder
    private var quien: some View {
        Text("¿Quién trabaja?")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
        NxSegmented(
            options: ["Todo el equipo", "Solo algunos"],
            selectedIndex: b.soloAlgunos ? 1 : 0,
            onSelect: { b.soloAlgunos = $0 == 1 }
        )
        if b.soloAlgunos {
            if personas.count > 8 {
                CampoDelineado(etiqueta: "Buscar por nombre", texto: $buscar, habilitado: !enviando)
            }
            NxFormGroup(footer: visibles.isEmpty ? "Nadie con ese nombre" : nil) {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, persona in
                    if indice > 0 { NxInsetDivider() }
                    filaPersona(persona)
                }
            }
        }
    }

    private var visibles: [PersonaFestivo] {
        let q = buscar.trimmingCharacters(in: .whitespacesAndNewlines)
        return personas.filter { q.isEmpty || ($0.nombre ?? "").localizedCaseInsensitiveContains(q) }
    }

    private func filaPersona(_ p: PersonaFestivo) -> some View {
        let va = b.personas.contains(p.id)
        return NxFila(
            titulo: p.nombre ?? "",
            subtitulo: p.puesto,
            onClick: {
                guard !enviando else { return }
                if va { b.personas.remove(p.id) } else { b.personas.insert(p.id) }
            },
            trailing: {
                Image(systemName: va ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(va ? NxColors.brand : NxColors.muted)
                    .accessibilityLabel(va ? "Trabaja" : "Descansa")
            }
        )
    }

    @ViewBuilder
    private var extras: some View {
        interruptor("Pagar como festivo trabajado", "Salario doble además del sueldo del día, para quien trabaje.", $b.pagoDoble)
        interruptor("Avisar al equipo", "Por la app, \(CalendarioFestivosReglas.diasDeAviso) días antes.", $b.avisar)
        CampoDelineado(
            etiqueta: "Nota para quien trabaja (opcional)",
            texto: $b.nota,
            multilinea: true,
            habilitado: !enviando,
            maxLargo: CalendarioFestivosReglas.notaMax
        )
    }

    private func interruptor(_ titulo: String, _ detalle: String, _ valor: Binding<Bool>) -> some View {
        Toggle(isOn: valor) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .tint(NxColors.brand)
        .frame(minHeight: NxMetrics.minTap)
        .disabled(enviando)
    }

    private func guardar() {
        guard falta == nil else { return }
        let dia = b
        mandar("No se pudo guardar el día", listo: "Listo: el \(CalendarioFestivosReglas.fechaLarga(dia.fecha)) quedó guardado.") {
            try await CalendarioFestivosRepository.shared.guardar(fecha: dia.fecha, body: CalendarioFestivosReglas.cuerpo(dia))
        }
    }

    private func quitar() {
        let dia = b
        mandar("No se pudo quitar el día", listo: CalendarioFestivosReglas.textoQuitar(dia)) {
            try await CalendarioFestivosRepository.shared.quitar(fecha: dia.fecha)
        }
    }

    private func mandar(_ fallo: String, listo: String, accion: @escaping () async throws -> Void) {
        guard !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await accion()
                enviando = false
                onListo(listo)
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: fallo)
            }
        }
    }
}
