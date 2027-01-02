import SwiftUI

/// Desempeño por rango (web `/erp/desempeno`, reestructura 12.3): Semana · Mes, «‹ Esta semana ›», el rango de cada
/// quien («Campo y soporte» / «Administración y mandos»; dirección y RH ven los dos), «Vas en el lugar…», el ranking con
/// su barra contra lo planeado, los que aún no tienen lugar y, al final, «Atención a solicitudes» (Liz).
struct DesempenoView: View {
    /// La persona abierta con el periodo que se mira: al cambiar de semana, el panel del iPad se vuelve a leer.
    private struct Ficha: Hashable {
        let persona: DesempenoPersona
        let periodo: DesempenoRules.Periodo
        let rango: DesempenoRules.Rango
    }

    @State private var ficha: Ficha?
    @State private var periodo: DesempenoRules.Periodo = .semana
    @State private var rango = DesempenoRules.periodoDe(.semana, DesempenoRules.hoyMx())
    @State private var grupo: String?
    @State private var estado = CoreExtrasEstado<DesempenoRanking>()
    @State private var atencion: [AtencionSolicitudes] = []
    @State private var verComo = false
    @State private var verSinNada = false
    @State private var consulta = ""

    /// A partir de cuántas personas con lugar aparece la búsqueda.
    private static let umbralBusqueda = 6

    private var esActual: Bool { rango == DesempenoRules.periodoDe(periodo, DesempenoRules.hoyMx()) }

    var body: some View {
        // Ola 2 (19-12-2026): UN solo segmentado (Semana | Mes) fijo bajo la barra, con el navegador de periodo; el grupo
        // («Campo y soporte» / «Administración y mandos») ya no es un segundo segmentado sino un menú en la línea de abajo.
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = estado.avisoDesactualizado {
                    MoreAvisoDesactualizado(mensaje: aviso) { estado.avisoDesactualizado = nil }
                }
                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 6, itemHeight: 64)
                } else if let error = estado.error {
                    NxErrorBlock(message: error) { Task { await cargar() } }
                } else if let datos = estado.datos {
                    contenido(datos)
                }
                ForEach(atencion) { AtencionSolicitudesCard(a: $0) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
        }
        .nxRecargable { await cargar() }
        .nxEncabezadoFijo { cabecera }
        .background(NxFondoProfundo().ignoresSafeArea())
        .nxAbrirPrimero(primera?.id) { _ in
            if let primera { abrir(primera) }
        }
        // En el iPad acostado el ranking se queda a la izquierda y la persona abre a su derecha.
        .nxDetalle(item: $ficha, id: { $0.persona.id }, activo: !sinNadie, vacio: "Elige a una persona", "Aquí ves sus actividades medidas sin perder la lista.") { f in
            DesempenoPersonaView(persona: f.persona, periodo: f.periodo, rango: f.rango)
        }
        .onChange(of: rango) { _, _ in if let persona = ficha?.persona { abrir(persona) } }
        .task(id: "\(rango.desde)|\(grupo ?? "")") { await cargar() }
        .task { atencion = (try? await DesempenoRepository.atencion()) ?? [] }
        .sheet(isPresented: $verComo) {
            NxSheet(title: "Cómo se calcula", onCancel: { verComo = false }) {
                VStack(alignment: .leading, spacing: 10) {
                    if estado.datos?.equipoForma != nil {
                        Text("La misma regla para todos").font(NxV2Type.cuerpoFuerte).foregroundStyle(NxColors.fg)
                        Text(DesempenoForma.laMismaRegla)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    ForEach(estado.datos?.comoSeCalcula ?? [], id: \.self) { linea in
                        Label(linea, systemImage: "circle.fill")
                            .labelStyle(VinetaLabelStyle())
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
        }
    }

    private func abrir(_ persona: DesempenoPersona) { ficha = Ficha(persona: persona, periodo: periodo, rango: rango) }

    private var primera: DesempenoPersona? {
        guard let d = estado.datos else { return nil }
        return (d.conLugar.first ?? d.sinLugar.first { !DesempenoRules.sinNada($0) })?.persona
    }

    /// Sin nadie que abrir, la lista usa todo el ancho.
    private var sinNadie: Bool { estado.datos.map { $0.conLugar.isEmpty && $0.sinLugar.isEmpty } ?? false }

    private var cabecera: some View {
        // Ronda 3: segmentado + navegador de periodo pegados (el navegador mide 40 y no suma una fila holgada).
        VStack(spacing: NxSpacing.xs) {
            NxSegmented(
                options: DesempenoRules.Periodo.allCases.map(\.etiqueta),
                selectedIndex: DesempenoRules.Periodo.allCases.firstIndex(of: periodo) ?? 0
            ) { i in
                let nuevo = DesempenoRules.Periodo.allCases[i]
                guard nuevo != periodo else { return }
                periodo = nuevo
                rango = DesempenoRules.periodoDe(nuevo, DesempenoRules.hoyMx())
            }
            NxPeriodNavigator(
                titulo: esActual ? (periodo == .semana ? "Esta semana" : "Este mes") : DesempenoRules.etiqueta(periodo, rango),
                subtitulo: esActual ? DesempenoRules.etiqueta(periodo, rango) : nil,
                puedeIrAtras: true,
                puedeIrAdelante: !esActual,
                motivoAdelante: esActual ? (periodo == .semana ? "Es la semana más reciente" : "Es el mes más reciente") : nil,
                onAtras: { rango = DesempenoRules.mover(periodo, rango.desde, -1) },
                onAdelante: { if !esActual { rango = DesempenoRules.mover(periodo, rango.desde, 1) } }
            )
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 4)
        .padding(.bottom, NxSpacing.xs)
    }

    /// «Campo y soporte ▾»: el grupo del ranking. Con un solo grupo es texto; con dos (dirección y RH) abre el menú.
    @ViewBuilder
    private func selectorDeGrupo(_ d: DesempenoRanking) -> some View {
        let titulo = d.tituloGrupo ?? "Todos"
        if d.grupos.count > 1 {
            Menu {
                ForEach(d.grupos, id: \.id) { g in
                    Button {
                        grupo = g.id
                    } label: {
                        if g.id == d.grupo {
                            Label(g.titulo, systemImage: "checkmark")
                        } else {
                            Text(g.titulo)
                        }
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Text(titulo)
                        .font(NxV2Type.notaFuerte)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 10, weight: .semibold))
                        .accessibilityHidden(true)
                }
                .foregroundStyle(NxColors.brandText)
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .accessibilityLabel("Grupo: \(titulo)")
            .accessibilityIdentifier("desempeno-rango")
        } else {
            Text(titulo)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
        }
    }

    @ViewBuilder
    private func contenido(_ d: DesempenoRanking) -> some View {
        HStack {
            selectorDeGrupo(d)
            Spacer(minLength: 0)
            if !d.comoSeCalcula.isEmpty {
                Button("¿Cómo se calcula?") { verComo = true }
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.brandText)
            }
        }
        if d.soloMiGente {
            Text("Solo tu gente; el lugar es entre todos los de su rango.")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
        }
        if let e = d.equipoForma, e.total >= max(1, d.minimoMedidas) { NxCifrasCompactas(cifras: Self.cifras(e)) }
        if let yo = d.yo {
            TuLugarCard(fila: yo, total: d.conLugar.count, minimo: d.minimoMedidas)
        }
        // Con gente en «Sin lugar todavía» esa lista ya lo dice; el aviso grande encima solo la empujaba.
        if d.conLugar.isEmpty, !d.sinLugar.isEmpty {
            EmptyView()
        } else if d.conLugar.isEmpty {
            NxEmptyState(
                title: d.sinLugar.contains { $0.resumen.medidas > 0 } ? "Todavía nadie completa el mínimo" : "Sin actividades terminadas en este periodo",
                subtitle: "Para entrar al ranking hacen falta \(d.minimoMedidas) actividades terminadas con horas planeadas y tiempo registrado.",
                systemImage: "chart.bar.xaxis",
                actionLabel: esActual ? (periodo == .semana ? "Ver la semana pasada" : "Ver el mes pasado") : nil,
                onAction: esActual ? { rango = DesempenoRules.mover(periodo, rango.desde, -1) } : nil
            )
        } else {
            let texto = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
            if d.conLugar.count > Self.umbralBusqueda {
                NxEncabezadoDeModulo(consulta: $consulta, placeholder: "Buscar persona")
            }
            let filas = texto.isEmpty ? d.conLugar : d.conLugar.filter { $0.persona.nombre.localizedCaseInsensitiveContains(texto) }
            if filas.isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Nadie del ranking se llama «\(texto)».",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { consulta = "" }
                )
            } else {
                NxAgrupadaLista(filas, vidrio: true) { fila in
                    Button { abrir(fila.persona) } label: { FilaRankingView(fila: fila) }
                        .buttonStyle(.plain)
                        .nxRenglonAbierto(fila.persona.id)
                        // Pulsación larga: escribirle sin abrir su desempeño.
                        .escribirMenu(userId: fila.persona.id)
                }
            }
        }
        if !d.sinLugar.isEmpty {
            NxSeccionMaqueta("Sin lugar todavía") {
                // Quien no ha entregado nada no gasta un renglón: van juntos en uno solo, que se abre.
                let sinNada = d.sinLugar.filter(DesempenoRules.sinNada)
                let conAlgo = d.sinLugar.filter { !DesempenoRules.sinNada($0) }
                let visibles = verSinNada ? d.sinLugar : conAlgo
                // Si él tampoco tiene lugar, «Te faltan 3…» ya lo dijo arriba.
                NxAgrupada(pie: d.sinLugar.contains { $0.soyYo } ? nil : "Para entrar hacen falta \(d.minimoMedidas) terminadas con horas planeadas y tiempo registrado; las demás no cuentan aquí.", vidrio: true) {
                    ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, f in
                        if indice > 0 { NxAgrupadaDivisor() }
                        filaSinLugar(f, minimo: d.minimoMedidas)
                    }
                    if !verSinNada, !sinNada.isEmpty {
                        if !conAlgo.isEmpty { NxAgrupadaDivisor() }
                        Button { verSinNada = true } label: {
                            NxFilaMaqueta(
                                .ninguna,
                                titulo: DesempenoRules.sinNadaTexto(sinNada.count, hayOtros: !conAlgo.isEmpty),
                                subtitulo: "Sin actividades terminadas"
                            ) {
                                Image(systemName: "chevron.down")
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("Muestra a cada persona")
                    }
                }
            }
        }
    }

    /// Sin porcentaje: lo que aún no cuenta no se califica.
    private func filaSinLugar(_ f: DesempenoFila, minimo: Int) -> some View {
        Button { abrir(f.persona) } label: {
            NxFilaMaqueta(
                .persona(nombre: f.persona.nombre, url: f.persona.avatarUrl, punto: nil),
                titulo: f.persona.nombre + (f.soyYo ? " (tú)" : ""),
                subtitulo: DesempenoForma.cuenta(f.forma) ?? DesempenoRules.lectura(f.resumen)
            ) {
                ValorDeFila(texto: DesempenoRules.faltanParaLugar(minimo: minimo, medidas: f.resumen.medidas))
            }
        }
        .buttonStyle(.plain)
        .nxRenglonAbierto(f.persona.id)
    }

    /// Las cifras del grupo: lo mismo que encabeza la web. Sin estrellas para quien no debe verlas.
    private static func cifras(_ e: ResumenForma) -> [NxCifraCompacta] {
        var lista = [NxCifraCompacta(id: "forma", valor: DesempenoForma.pct(e.enFormaPct), etiqueta: "en tiempo y forma")]
        if let estrellas = DesempenoForma.estrellas(e.estrellas) {
            lista.append(NxCifraCompacta(id: "estrellas", valor: estrellas, etiqueta: "estrellas promedio"))
        }
        lista.append(NxCifraCompacta(id: "evidencia", valor: DesempenoForma.pct(e.evidenciaPct), etiqueta: "con evidencia"))
        lista.append(NxCifraCompacta(id: "no", valor: "\(e.noCumplidas)", etiqueta: e.noCumplidas == 1 ? "no cumplida" : "no cumplidas"))
        return lista
    }

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await DesempenoRepository.ranking(desde: rango.desde, hasta: rango.hasta, grupo: grupo))
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudo cargar el desempeño."))
        }
    }
}

private struct VinetaLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            configuration.icon.font(.system(size: 5)).foregroundStyle(NxColors.muted)
            configuration.title
        }
    }
}

private struct TuLugarCard: View {
    let fila: DesempenoFila
    let total: Int
    let minimo: Int

    var body: some View {
        let r = fila.resumen
        HStack(spacing: 14) {
            if let lugar = fila.lugar {
                Text("#\(lugar)")
                    .font(NxV2Type.cifraGrande)
                    .foregroundStyle(NxColors.fg)
                    .monospacedDigit()
            } else {
                NxIconoColorCuadro(clave: "desempeno", lado: 40)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(DesempenoRules.tuLugar(fila, total: total, minimo: minimo))
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                Text(DesempenoRules.tuLugarDetalle(r))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
            if let n = DesempenoRules.nivel(r.nivel) { NxStatusChip(text: n.texto, tone: n.tono) }
        }
        .nxCard()
        .accessibilityElement(children: .combine)
    }
}

private struct FilaRankingView: View {
    let fila: DesempenoFila

    var body: some View {
        let r = fila.resumen
        let nivel = DesempenoRules.nivel(r.nivel)
        HStack(spacing: 12) {
            Text("\(fila.lugar ?? 0)")
                .font(NxFont.fijo(size: 15, weight: .bold))
                .monospacedDigit()
                .foregroundStyle((fila.lugar ?? 99) <= 3 ? NxColors.brandText : NxColors.fg2)
                .frame(width: 20)
            NxAvatar(nombre: fila.persona.nombre, url: fila.persona.avatarUrl, size: 36, estilo: .persona)
            // Dos líneas y la barra; la evidencia y las estrellas de cada quien van en su ficha.
            VStack(alignment: .leading, spacing: 2) {
                Text(fila.persona.nombre + (fila.soyYo ? " (tú)" : ""))
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Text(DesempenoForma.hechas(fila.forma) ?? DesempenoRules.lectura(r))
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(NxColors.border)
                        Capsule().fill(nivel?.tono.fg ?? NxColors.infoText)
                            .frame(width: geo.size.width * DesempenoRules.ancho(r.indice))
                        // La marca del plan (índice 100) a la mitad.
                        Rectangle().fill(NxColors.fg2).frame(width: 1.5, height: 4).offset(x: geo.size.width * 0.5)
                    }
                }
                .frame(height: 4)
                .padding(.top, 3)
                .accessibilityHidden(true)
            }
            VStack(alignment: .trailing, spacing: 0) {
                ValorDeFila(texto: r.indice.map(String.init) ?? "—")
                if let nivel {
                    Text(nivel.texto).font(NxFont.fijo(size: 13, weight: .medium)).foregroundStyle(nivel.tono.fg)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(fila.soyYo ? NxColors.brandSoft : Color.clear)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(lectura)
    }

    private var lectura: String {
        let indice = fila.resumen.indice.map(String.init) ?? "sin dato"
        return [
            "Lugar \(fila.lugar ?? 0): \(fila.persona.nombre)", "índice \(indice)", DesempenoRules.nivel(fila.resumen.nivel)?.texto,
            DesempenoForma.hechas(fila.forma), DesempenoForma.apoyo(fila),
        ].compactMap { $0 }.joined(separator: ", ")
    }
}

/// El dato de la derecha de una fila: en negritas, con cifras del mismo ancho.
private struct ValorDeFila: View {
    let texto: String
    var color: Color = NxColors.fg

    var body: some View {
        Text(texto).font(NxFont.fijo(size: 15, weight: .bold)).monospacedDigit().foregroundStyle(color).lineLimit(1)
    }
}

/// «Atención a solicitudes» (Liz): la persona con su cumplimiento a la derecha y sus cifras en filas, igual que en Android.
struct AtencionSolicitudesCard: View {
    let a: AtencionSolicitudes

    var body: some View {
        NxSeccionMaqueta("Solicitudes, últimos 30 días") {
            NxAgrupada(pie: "Viáticos y vehículos: qué tan rápido los aprueba o rechaza. Meta: \(Int(a.metaHoras)) h.", vidrio: true) {
                NxFilaMaqueta(.persona(nombre: a.nombre, url: a.avatarUrl, punto: nil), titulo: a.nombre, subtitulo: DesempenoRules.respuestas(a.atendidas)) {
                    VStack(alignment: .trailing, spacing: 0) {
                        ValorDeFila(texto: a.dentroDeMetaPct.flatMap { DesempenoRules.bastan(a.atendidas) ? $0 : nil }.map { "\(Int($0.rounded())) %" } ?? "—", color: DesempenoRules.tonoAtencion(a).fg)
                        Text(DesempenoRules.bastan(a.atendidas) ? "a tiempo" : "pocas para medir").font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.muted)
                    }
                }
                // Con pocas solicitudes tampoco se mide la rapidez: «pocas para medir» junto a «< 1 min» se contradecía.
                if DesempenoRules.bastan(a.atendidas) {
                    NxAgrupadaDivisor()
                    cifra("Responde en", DesempenoRules.horasCortas(a.medianaHoras), nil)
                }
                NxAgrupadaDivisor()
                cifra("Atendidas", "\(a.atendidas)", "\(a.aprobadas) \(a.aprobadas == 1 ? "aprobada" : "aprobadas") · \(a.rechazadas) \(a.rechazadas == 1 ? "rechazada" : "rechazadas")")
                NxAgrupadaDivisor()
                cifra("Esperando", "\(a.pendientes)", esperando, a.pendientesFueraDeMeta > 0 ? NxColors.dangerText : NxColors.fg)
            }
        }
    }

    private var esperando: String {
        if a.pendientes == 0 { return "nada pendiente" }
        let vieja = "la más vieja \(DesempenoRules.horasCortas(a.masAntiguaHoras))"
        if a.pendientesFueraDeMeta > 0 {
            return "\(a.pendientesFueraDeMeta) \(a.pendientesFueraDeMeta == 1 ? "pasada" : "pasadas") de la meta · \(vieja)"
        }
        return vieja
    }

    private func cifra(_ titulo: String, _ valor: String, _ pie: String?, _ color: Color = NxColors.fg) -> some View {
        NxFilaMaqueta(.ninguna, titulo: titulo, subtitulo: pie) { ValorDeFila(texto: valor, color: color) }
            .accessibilityElement(children: .combine)
    }
}

/// Una persona: cada actividad del periodo contra sus horas planeadas.
struct DesempenoPersonaView: View {
    let persona: DesempenoPersona
    let periodo: DesempenoRules.Periodo
    let rango: DesempenoRules.Rango

    @State private var estado = CoreExtrasEstado<DesempenoDetalle>()
    @ObservedObject private var sesion = SessionStore.shared

    /// «Escribir» a la persona del desempeño (no a uno mismo, y solo con el módulo Chat).
    private var puedeEscribir: Bool {
        ChatAtajos.puedeEscribir(
            a: persona.id,
            miId: sesion.currentUser.flatMap { Int($0.id) },
            tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser)
        )
    }

    /// El teléfono que se puede marcar: el del detalle y, si falta, el de la fila. El API solo lo manda a dirección, RH o a la
    /// propia persona; a los demás llega vacío y el botón no sale.
    private var telefonoParaLlamar: String? {
        LlamarPersonaRules.telefonoMarcable([estado.datos?.persona.telefono, persona.telefono])
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                HStack(spacing: 12) {
                    NxAvatar(nombre: persona.nombre, url: persona.avatarUrl, size: 48, estilo: .persona).nxCaraAbre(persona.id)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(persona.nombre).font(NxV2Type.titulo).foregroundStyle(NxColors.fg)
                        Text([persona.puesto, estado.datos?.jefe?.nilSiVacio.map { "con \($0)" }, DesempenoRules.etiqueta(periodo, rango)].compactMap { $0 }.joined(separator: " · "))
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.fg2)
                        if puedeEscribir || telefonoParaLlamar != nil {
                            // «Escribir» y «Llamar» (tanda 2): se acomodan en renglones si no caben juntos en 360 pt.
                            AsisFlowLayout(horizontal: 8, vertical: 8) {
                                if puedeEscribir {
                                    EscribirBoton(userId: persona.id, contorno: true)
                                }
                                if telefonoParaLlamar != nil {
                                    LlamarBoton(telefono: telefonoParaLlamar, contorno: true)
                                }
                            }
                            .padding(.top, 6)
                        }
                    }
                    Spacer(minLength: 0)
                    if let n = DesempenoRules.nivel(estado.datos?.resumen.nivel) { NxStatusChip(text: n.texto, tone: n.tono) }
                }
                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                } else if let error = estado.error {
                    NxErrorBlock(message: error) { Task { await cargar() } }
                } else if let d = estado.datos {
                    let r = d.resumen
                    NxCifrasCompactas(cifras: cifras(d))
                    if d.forma != nil {
                        if r.horasPlan > 0 || r.horasReales > 0 {
                            Text("\(horas(r.horasPlan)) h planeadas, \(horas(r.horasReales)) h reales")
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.fg2)
                        }
                    }
                    if let nota = DesempenoRules.noCuentan(r) {
                        Text(nota)
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if d.forma != nil, !d.actividades.isEmpty {
                        comoLeFue(d)
                    }
                    if d.actividades.isEmpty {
                        NxEmptyState(title: "Sin actividades terminadas en este periodo", subtitle: "Aquí salen las que se terminen con horas planeadas.", systemImage: "checklist")
                    } else {
                        VStack(spacing: 0) {
                            ForEach(Array(d.actividades.enumerated()), id: \.element.id) { i, a in
                                if i > 0 { NxAgrupadaDivisor() }
                                if d.veDetalle {
                                    NavigationLink {
                                        ActivityCoreDetailView(activityId: a.id, initialTab: nil)
                                            .nxBrandNavBar(title: "Actividad")
                                    } label: {
                                        actividad(a)
                                    }
                                    .buttonStyle(.plain)
                                } else {
                                    actividad(a)
                                }
                            }
                        }
                        .nxCard(padding: 0)
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle("Desempeño")
        .navigationBarTitleDisplayMode(.inline)
        .task { await cargar() }
        .nxRecargable { await cargar() }
    }

    private func cifras(_ d: DesempenoDetalle) -> [NxCifraCompacta] {
        let r = d.resumen
        var lista = [NxCifraCompacta(id: "indice", valor: r.indice.map(String.init) ?? "—", etiqueta: "índice")]
        if let f = d.forma {
            let rotulo = DesempenoForma.rotuloEnForma(porRevisar: DesempenoForma.porRevisar(d.actividades))
            lista.append(NxCifraCompacta(id: "forma", valor: DesempenoForma.enFormaTexto(f), etiqueta: rotulo))
            if let estrellas = DesempenoForma.estrellas(f.estrellas) {
                lista.append(NxCifraCompacta(id: "estrellas", valor: estrellas, etiqueta: "estrellas"))
            } else if DesempenoForma.porRevisar(d.actividades) > 0 {
                lista.append(NxCifraCompacta(id: "revisar", valor: "\(DesempenoForma.porRevisar(d.actividades))", etiqueta: "por revisar"))
            } else {
                lista.append(NxCifraCompacta(id: "evidencia", valor: DesempenoForma.pct(f.evidenciaPct), etiqueta: "con evidencia"))
            }
        } else {
            lista.append(NxCifraCompacta(id: "plan", valor: horas(r.horasPlan), etiqueta: "horas planeadas"))
            lista.append(NxCifraCompacta(id: "reales", valor: horas(r.horasReales), etiqueta: "horas reales"))
        }
        let no = d.forma?.noCumplidas ?? r.noCumplidas
        lista.append(NxCifraCompacta(id: "no", valor: "\(no)", etiqueta: no == 1 ? "no cumplida" : "no cumplidas"))
        return lista
    }

    /// Día por día, qué bajó el periodo (solo quien puede ver el detalle) y la frase que lo resume.
    @ViewBuilder
    private func comoLeFue(_ d: DesempenoDetalle) -> some View {
        let motivos = DesempenoForma.motivos(d.actividades)
        let soyYo = sesion.currentUser.flatMap { Int($0.id) } == persona.id
        DesempenoDiaPorDia(
            titulo: periodo == .semana ? "Día por día" : "Semana por semana",
            columnas: DesempenoForma.columnas(periodo, rango, d.actividades)
        )
        if d.veDetalle, !motivos.isEmpty || !d.herramientasTarde.isEmpty {
            DesempenoQueBajo(
                titulo: DesempenoForma.tituloDeMotivos(periodo, soyYo: soyYo),
                motivos: motivos,
                herramientas: d.herramientasTarde
            )
        }
        if let frase = d.lectura?.nilSiVacio {
            Text(frase)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func horas(_ h: Double) -> String {
        h == h.rounded() ? "\(Int(h))" : String(format: "%.1f", h)
    }

    private func actividad(_ a: DesempenoActividad) -> some View {
        let res = DesempenoRules.resultado(a.resultado)
        var tiempos = DesempenoRules.diaCorto(a.dia)
        // Ya cuenta, pero su jefe todavía no la aprueba: el detalle dice «En revisión» y aquí parecía cerrada.
        if a.estatus == "Por Validar" { tiempos += " · Por revisar" }
        if let plan = a.planMin, plan > 0 { tiempos += " · Plan \(DesempenoRules.minutos(plan))" }
        // «Real 0 min» parecía trabajo hecho en cero minutos: sin reloj se dice, y si ya lo dice la etiqueta no se repite.
        if let real = a.realMin, real.rounded() > 0 {
            tiempos += " · Real \(DesempenoRules.minutos(real))"
            if let d = a.desviacionPct, a.resultado != "NO_CUMPLIDA" {
                tiempos += " · \(d > 0 ? "+" : "")\(Int(d.rounded())) %"
            }
        } else if a.resultado != "SIN_TIEMPO" {
            tiempos += " · sin tiempo registrado"
        }
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text("\(a.folio) · \(a.titulo)")
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                NxStatusChip(text: res.texto, tone: res.tono)
            }
            Text(tiempos).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
            if let faltas = DesempenoForma.faltas(a) {
                Text(faltas).font(NxV2Type.nota).foregroundStyle(NxColors.warningText)
            }
        }
        .multilineTextAlignment(.leading)
        .padding(14)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await DesempenoRepository.detalle(persona: persona.id, desde: rango.desde, hasta: rango.hasta))
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudo cargar el desempeño de esta persona."))
        }
    }
}
