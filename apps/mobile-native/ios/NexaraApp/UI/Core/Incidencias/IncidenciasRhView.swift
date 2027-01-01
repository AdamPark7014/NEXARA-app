import SwiftUI

// Incidencias y sanciones (24-12-2026): la pestaña de Usuarios, «Mis incidencias» del Perfil y la hoja de una incidencia.
// Android `IncidenciasRh.kt`.

private func tono(_ clave: String?) -> NxTone {
    switch clave {
    case "warning": return .warning
    case "info": return .info
    case "success": return .success
    case "danger": return .danger
    default: return .neutral
    }
}

private struct Nota: View {
    let texto: String?

    init(_ texto: String?) { self.texto = texto }

    var body: some View {
        if let texto, !texto.isEmpty {
            Text(texto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// La incidencia que se está viendo.
struct IncidenciaAbierta: Identifiable, Hashable {
    let id: Int
}

private struct GrupoDeIncidencias: View {
    let titulo: String?
    let filas: [IncidenciaFila]
    let propias: Bool
    var conDia = true
    let onAbrir: (Int) -> Void

    var body: some View {
        NxAgrupada(titulo: titulo) {
            ForEach(Array(filas.enumerated()), id: \.element.id) { i, f in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(
                    titulo: propias ? (f.titulo ?? "") : (f.persona?.nombre ?? "Persona"),
                    subtitulo: renglon(f),
                    onClick: { onAbrir(f.id) },
                    leading: { if !propias { NxAvatar(nombre: f.persona?.nombre ?? "Persona", url: f.persona?.avatarUrl, size: 40).nxCaraAbre(f.persona?.id) } },
                    trailing: { NxStatusChip(text: f.situacion?.texto ?? "", tone: tono(f.situacion?.tono)).fixedSize() }
                )
            }
        }
    }

    private func renglon(_ f: IncidenciaFila) -> String {
        var partes: [String] = propias ? [] : [f.titulo ?? ""]
        if conDia { partes.append(IncidenciasRhReglas.cuando(f.fecha, hoy: NxHoraMexico.hoy())) }
        if f.situacion?.clave == IncidenciasRhReglas.porDecidir {
            if propias, f.versionPedida == true, f.conVersion != true { partes.append("Piden tu versión") }
            if !propias, f.conVersion == true { partes.append("Ya contó su versión") }
        }
        return partes.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

private struct Meses: View {
    @Binding var mes: String

    var body: some View {
        let hoy = NxHoraMexico.hoy()
        NxPeriodNavigator(
            titulo: IncidenciasRhReglas.nombreDelMes(mes, hoy: hoy),
            puedeIrAdelante: mes < AusenciasReglas.mes(de: hoy),
            motivoAdelante: "Es el mes de hoy",
            onAtras: { mes = AusenciasReglas.sumarMeses(mes, -1) },
            onAdelante: { mes = AusenciasReglas.sumarMeses(mes, 1) }
        )
    }
}

// MARK: - Quien decide

/// La pestaña «Incidencias» de Usuarios: lo que espera decisión, lo que espera a otra persona y lo cerrado del mes. «Por
/// semana» conserva los totales y el paso a la prenómina. Con un servidor anterior queda solo eso.
struct TableroDeIncidenciasView: View {
    let puedeEscribir: Bool
    let puedeAplicar: Bool

    @State private var mes = AusenciasReglas.mes(de: NxHoraMexico.hoy())
    @State private var tablero: TableroIncidencias?
    @State private var error: String?
    @State private var anterior = false
    @State private var vista = 0
    @State private var recarga = 0
    @State private var nueva = false
    @State private var abierta: IncidenciaAbierta?
    @State private var aviso: String?

    init(puedeEscribir: Bool, puedeAplicar: Bool, abrir: Int? = nil) {
        self.puedeEscribir = puedeEscribir
        self.puedeAplicar = puedeAplicar
        _abierta = State(initialValue: abrir.map { IncidenciaAbierta(id: $0) })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !anterior {
                // Debajo de las pestañas de Usuarios: la vista en un botón (nunca dos filas de chips) y «Registrar» en el renglón.
                HStack(spacing: 8) {
                    NxFiltroEnMenu(pastillas: [
                        PastillaDeConsulta(etiqueta: "Por decidir", seleccionada: vista == 0) { vista = 0 },
                        PastillaDeConsulta(etiqueta: "Por semana", seleccionada: vista == 1) { vista = 1 }
                    ])
                    Spacer(minLength: 0)
                    if puedeEscribir, vista == 0 { NxBotonDeFila(titulo: "Registrar") { nueva = true } }
                }
            }
            if anterior || vista == 1 {
                IncidenciasPersonalView(puedeEscribir: puedeEscribir, puedeAplicar: puedeAplicar)
            } else {
                Meses(mes: $mes)
                Nota(aviso)
                contenido
            }
        }
        .task(id: "\(mes)-\(vista)-\(recarga)") { await cargar() }
        .onChange(of: mes) { _, _ in tablero = nil }
        .sheet(isPresented: $nueva) {
            HojaIncidencia(semana: HorariosReglas.lunes(NxHoraMexico.hoy()), conDecidir: true) {
                nueva = false
                aviso = "Incidencia registrada."
                recarga += 1
            }
        }
        .sheet(item: $abierta) { cual in
            HojaDeIncidenciaRh(id: cual.id) { texto in
                aviso = texto
                recarga += 1
            }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if let error {
            NxErrorBlock(message: error, onRetry: { recarga += 1 })
        } else if let tablero {
            let filas = tablero.incidencias ?? []
            if filas.isEmpty {
                NxEmptyState(
                    title: "Sin incidencias en \(IncidenciasRhReglas.nombreDelMes(mes, hoy: NxHoraMexico.hoy()).lowercased())",
                    subtitle: "Las de Asistencia, Almacén y Actividades llegan solas.",
                    systemImage: CoreExtraModule.usuarios.systemImage
                )
            } else {
                ForEach(IncidenciasRhReglas.grupos(filas, autoriza: tablero.acceso?.autoriza == true, yo: tablero.acceso?.yo).flatMap { IncidenciasRhReglas.porDia($0, hoy: NxHoraMexico.hoy()) }, id: \.titulo) { g in
                    GrupoDeIncidencias(titulo: g.titulo, filas: g.filas, propias: false, conDia: g.conDia) { abierta = IncidenciaAbierta(id: $0) }
                }
            }
        } else {
            NxSkeletonList(itemCount: 4, itemHeight: 64)
        }
    }

    private func cargar() async {
        guard !anterior, vista == 0 else { return }
        error = nil
        do {
            let nuevo = try await IncidenciasRhRepository.tablero(mes: mes)
            if !Task.isCancelled { tablero = nuevo }
        } catch {
            guard !Task.isCancelled else { return }
            if IncidenciasRhRepository.noDisponible(error) {
                anterior = true
            } else {
                self.error = error.toUserMessage(fallback: "No se pudieron cargar las incidencias")
            }
        }
    }
}

/// El aviso «Incidencia por decidir» abre esta pantalla con la incidencia encima.
struct IncidenciasPorDecidirView: View {
    let puedeAplicar: Bool
    let abrir: Int?

    var body: some View {
        ScrollView {
            TableroDeIncidenciasView(puedeEscribir: true, puedeAplicar: puedeAplicar, abrir: abrir)
                .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
    }
}

// MARK: - Las mías

/// «Mis incidencias»: lo que quedó registrado a tu nombre, tu versión y, si llevas gente, lo de ellos para que te enteres.
struct MisIncidenciasView: View {
    @State private var mes = AusenciasReglas.mes(de: NxHoraMexico.hoy())
    @State private var de = 0
    @State private var datos: MisIncidencias?
    @State private var error: String?
    @State private var recarga = 0
    @State private var abierta: IncidenciaAbierta?
    @State private var aviso: String?

    init(abrir: Int? = nil) {
        _abierta = State(initialValue: abrir.map { IncidenciaAbierta(id: $0) })
    }

    private var equipo: Bool { de == 1 && datos?.tieneGente == true }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                if datos?.tieneGente == true { NxSegmented(options: ["Mías", "De mi gente"], selection: $de) }
                if equipo { Meses(mes: $mes) }
                Nota(aviso)
                if let error { NxErrorBlock(message: error, onRetry: { recarga += 1 }) }
                if let datos {
                    lista(datos)
                } else if error == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task(id: "\(mes)-\(recarga)") { await cargar() }
        .sheet(item: $abierta) { cual in
            HojaDeIncidenciaRh(id: cual.id) { texto in
                aviso = texto
                recarga += 1
            }
        }
    }

    @ViewBuilder
    private func lista(_ d: MisIncidencias) -> some View {
        let filas = (equipo ? d.equipo : d.mias) ?? []
        if filas.isEmpty {
            NxEmptyState(
                title: equipo ? "Tu gente no tiene incidencias en este mes" : "No tienes incidencias",
                subtitle: equipo ? "" : "Si algo queda registrado a tu nombre lo ves aquí y puedes contar qué pasó.",
                systemImage: CoreExtraModule.usuarios.systemImage
            )
        } else {
            GrupoDeIncidencias(titulo: nil, filas: filas, propias: !equipo) { abierta = IncidenciaAbierta(id: $0) }
            if equipo { Nota("Para que estés al tanto. Las decide Recursos Humanos.") }
        }
    }

    private func cargar() async {
        error = nil
        do {
            let nuevos = try await IncidenciasRhRepository.mias(mes: mes)
            if !Task.isCancelled { datos = nuevos }
        } catch {
            guard !Task.isCancelled else { return }
            // El servidor anterior no tiene la ruta: se dice en palabras, no «sin permisos».
            self.error = IncidenciasRhRepository.noDisponible(error)
                ? "Tus incidencias todavía no están disponibles."
                : error.toUserMessage(fallback: "No se pudieron cargar tus incidencias")
        }
    }
}

// MARK: - Una incidencia

/// La misma hoja para quien decide, la persona y su jefe: los botones salen de `puede`.
struct HojaDeIncidenciaRh: View {
    let id: Int
    let onCambio: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var session = SessionStore.shared
    @StateObject private var envio = EnvioPersonal()
    @State private var detalle: IncidenciaDetalle?
    @State private var error: String?
    @State private var clave: String?
    @State private var nota = ""
    @State private var monto = ""
    @State private var version = ""
    @State private var pidiendoMotivo = false
    @State private var hecho: String?
    @State private var justificante = false

    private var hoy: String { NxHoraMexico.hoy() }
    private var puede: IncidenciaDetalle.Puede? { detalle?.puede }
    private var mia: Bool {
        guard let persona = detalle?.persona?.id, let yo = session.currentUser.flatMap({ Int($0.id) }) else { return false }
        return persona == yo
    }
    private var elegida: OpcionIncidencia? { clave.flatMap { c in detalle?.opciones?.first { $0.clave == c } } }

    private var falta: String? {
        guard let detalle else { return nil }
        if puede?.escribirVersion == true {
            if let f = IncidenciasRhReglas.faltaVersion(version) { return f }
            return IncidenciasRhReglas.limpio(version) == IncidenciasRhReglas.limpio(detalle.version?.texto) ? "Sin cambios" : nil
        }
        if puede?.decidir == true {
            return IncidenciasRhReglas.falta(elegida, actual: detalle.decision?.clave, nota: nota, monto: monto)
        }
        return nil
    }

    private var accion: String? {
        guard let detalle else { return nil }
        if puede?.escribirVersion == true { return "Mandar mi versión" }
        if puede?.decidir == true { return IncidenciasRhReglas.accion(elegida, autoriza: detalle.autoriza == true) }
        if puede?.autorizar == true { return IncidenciasRhReglas.soloCaptura(detalle) ? "Pasar a la nómina" : "Aprobar" }
        return nil
    }

    var body: some View {
        NxSheet(
            title: detalle?.titulo ?? "Incidencia",
            cancelLabel: "Cerrar",
            actionLabel: accion,
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: accion == nil ? nil : { actuar() }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if let detalle {
                    ficha(detalle)
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .task { if detalle == nil { await cargar() } }
        .sheet(isPresented: $pidiendoMotivo) {
            HojaDeMotivoRh(titulo: destructiva, explica: explica, envio: envio) { motivo in noProcede(motivo) }
        }
        .sheet(isPresented: $justificante) {
            VisorDeComprobantes(archivos: [detalle?.justificanteUrl ?? ""], titulo: "Justificante")
        }
    }

    @ViewBuilder
    private func ficha(_ d: IncidenciaDetalle) -> some View {
        Nota(deQuien(d))
        HStack(spacing: 12) {
            NxStatusChip(text: d.situacion?.texto ?? "", tone: tono(d.situacion?.tono)).fixedSize()
            Nota(IncidenciasRhReglas.cuenta(d))
        }
        Nota(hecho)
        ErrorEnHoja(texto: envio.error)
        if d.situacion?.clave == IncidenciasRhReglas.porDecidir { Nota(d.notaAnterior) }
        hechos(d)
        versionDeLaPersona(d)
        if puede?.decidir == true {
            queProcede(d)
        } else {
            decidido(d)
        }
        if let url = d.justificanteUrl, !url.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Nota("Justificante")
                MiniaturaDeComprobante(url: url, descripcion: "Justificante") { justificante = true }
            }
        }
        botones(d)
        if !mia { Nota(IncidenciasRhReglas.quienesLaVen(d)) }
    }

    private func deQuien(_ d: IncidenciaDetalle) -> String {
        var partes = [IncidenciasRhReglas.cuando(d.fecha, hoy: hoy)]
        if mia {
            let l = d.levanto ?? ""
            partes.append(l.prefix(1).uppercased() + String(l.dropFirst()))
        } else {
            partes.append(d.persona?.nombre ?? "")
            if let jefe = d.persona?.jefe, !jefe.isEmpty { partes.append("con \(jefe)") }
        }
        return partes.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    @ViewBuilder
    private func hechos(_ d: IncidenciaDetalle) -> some View {
        if let lista = d.hechos, !lista.isEmpty {
            NxAgrupada(titulo: "Qué pasó, según los registros") {
                ForEach(Array(lista.enumerated()), id: \.offset) { i, h in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(titulo: h.titulo ?? "", subtitulo: renglon(h))
                }
            }
        }
    }

    private func renglon(_ h: IncidenciaDetalle.Hecho) -> String {
        let cuando = h.at == nil ? IncidenciasRhReglas.cuando(h.dia, hoy: hoy) : IncidenciasRhReglas.momento(h.at, hoy: hoy)
        return [cuando, IncidenciasRhReglas.limpio(h.texto)].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    @ViewBuilder
    private func versionDeLaPersona(_ d: IncidenciaDetalle) -> some View {
        if puede?.escribirVersion == true {
            CampoDelineado(etiqueta: "Cuenta qué pasó", texto: $version, multilinea: true, minLineas: 4, maxLargo: IncidenciasRhReglas.topeVersion)
            Nota("La leen Recursos Humanos y Dirección antes de decidir.")
        } else {
            NxAgrupada(titulo: mia ? "Tu versión" : "Su versión") {
                Text(d.version?.texto ?? IncidenciasRhReglas.sinVersion(d, mia: mia))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 12)
            }
            // Junto a «No se le ha pedido», no debajo de la decisión: primero se oye a la persona.
            if puede?.decidir == true, puede?.pedirVersion == true {
                NxSecondaryButton(d.versionPedida == true ? "Recordarle su versión" : "Pedirle su versión", enabled: !envio.ocupado, fullWidth: true) {
                    envio.enviar("No se pudo mandar el aviso") {
                        llego(
                            try await IncidenciasRhRepository.pedirVersion(id),
                            "\(IncidenciasRhReglas.primerNombre(d.persona?.nombre)) ya tiene el aviso para contar su versión."
                        )
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func queProcede(_ d: IncidenciaDetalle) -> some View {
        let opciones = d.opciones ?? []
        let marcada = clave ?? d.decision?.clave
        NxAgrupada(titulo: "Qué procede", pie: porque(opciones)) {
            ForEach(Array(opciones.enumerated()), id: \.offset) { i, o in
                if i > 0 { NxAgrupadaDivisor() }
                let procede = o.noProcede == nil
                NxFila(
                    titulo: o.titulo ?? "",
                    subtitulo: procede ? o.texto : "Aquí no procede",
                    tituloColor: procede ? NxColors.fg : NxColors.muted,
                    onClick: procede ? { clave = o.clave } : nil
                ) {
                    if o.clave == marcada {
                        Image(systemName: "checkmark").foregroundStyle(NxColors.brandText).accessibilityLabel("Elegida")
                    }
                }
            }
        }
        if let o = elegida, o.clave != d.decision?.clave {
            let campo = IncidenciasRhReglas.campo(o)
            if IncidenciasRhReglas.conMonto(o) {
                CampoDelineado(etiqueta: "De cuánto es", texto: $monto, teclado: .decimalPad)
            }
            CampoDelineado(etiqueta: campo.etiqueta, texto: $nota, multilinea: true, minLineas: 2, maxLargo: 500)
            Nota(campo.pista)
        }
    }

    private func porque(_ opciones: [OpcionIncidencia]) -> String? {
        var lineas: [String] = []
        for o in opciones {
            if let n = o.noProcede, !lineas.contains(n) { lineas.append(n) }
        }
        if puede?.cargoPorPerdida == true { lineas.append("Si se perdió o se dañó, regístralo en la pestaña Cargos.") }
        return lineas.isEmpty ? nil : lineas.joined(separator: "\n")
    }

    @ViewBuilder
    private func decidido(_ d: IncidenciaDetalle) -> some View {
        if let que = IncidenciasRhReglas.decidido(d, pesos: { Dinero.pesos(Int(($0 * 100).rounded())) }) {
            NxAgrupada(titulo: "Qué se decidió") {
                NxFila(
                    titulo: que,
                    subtitulo: [IncidenciasRhReglas.quienDecidio(d, hoy: hoy), IncidenciasRhReglas.hoja(d.medida?.estado)].compactMap { $0 }.joined(separator: " ")
                )
            }
        }
    }

    @ViewBuilder
    private func botones(_ d: IncidenciaDetalle) -> some View {
        if puede?.decidir == true || puede?.autorizar == true {
            NxSecondaryButton(destructiva, enabled: !envio.ocupado, fullWidth: true, tint: NxColors.dangerText) {
                envio.error = nil
                pidiendoMotivo = true
            }
        }
        if puede?.reabrir == true {
            NxSecondaryButton("Abrir de nuevo", enabled: !envio.ocupado, fullWidth: true) {
                envio.enviar("No se pudo abrir de nuevo") {
                    llego(try await IncidenciasRhRepository.reabrir(id), "Está abierta de nuevo: lo decidido ya no cuenta.")
                }
            }
        }
    }

    private var destructiva: String { puede?.decidir == true ? "Dejar sin efecto" : "Rechazar" }

    private var explica: String {
        puede?.decidir == true
            ? "Deja de contar en su expediente. Se puede abrir de nuevo."
            : "Vuelve a quedar por decidir, con tu motivo a la vista."
    }

    // MARK: Datos

    private func cargar() async {
        error = nil
        do {
            let d = try await IncidenciasRhRepository.detalle(id)
            detalle = d
            if version.isEmpty { version = d.version?.texto ?? "" }
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo abrir la incidencia") }
        }
    }

    private func llego(_ d: IncidenciaDetalle, _ texto: String) {
        detalle = d
        clave = nil
        nota = ""
        monto = ""
        pidiendoMotivo = false
        hecho = texto
        onCambio(texto)
    }

    private func actuar() {
        guard falta == nil, let d = detalle else { return }
        if puede?.escribirVersion == true {
            let texto = IncidenciasRhReglas.limpio(version)
            envio.enviar("No se pudo mandar. Lo que escribiste sigue aquí.") {
                llego(try await IncidenciasRhRepository.escribirVersion(id, texto), "Tu versión ya quedó con tu incidencia.")
            }
        } else if puede?.decidir == true, let o = elegida {
            let cuerpo = IncidenciasRhReglas.cuerpo(o, nota: nota, monto: monto)
            envio.enviar("No se pudo guardar. Lo que escribiste sigue aquí.") {
                let r = try await IncidenciasRhRepository.decidir(id, cuerpo)
                llego(r, IncidenciasRhReglas.hecho(o.clave, autoriza: d.autoriza == true))
            }
        } else if puede?.autorizar == true {
            envio.enviar("No se pudo aprobar") {
                llego(try await IncidenciasRhRepository.responder(id, "autorizar"), "Ya está en su nómina.")
            }
        }
    }

    private func noProcede(_ motivo: String) {
        let decide = puede?.decidir == true
        envio.enviar("No se pudo guardar. Lo que escribiste sigue aquí.") {
            if decide {
                llego(try await IncidenciasRhRepository.decidir(id, DecidirIncidenciaBody(medida: "SIN_EFECTO", nota: motivo)), "Quedó sin efecto.")
            } else {
                llego(try await IncidenciasRhRepository.responder(id, "rechazar", motivo: motivo), "No se descuenta. Quedó otra vez por decidir.")
            }
        }
    }
}

private struct HojaDeMotivoRh: View {
    let titulo: String
    let explica: String
    @ObservedObject var envio: EnvioPersonal
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var motivo = ""

    private var falta: String? {
        IncidenciasRhReglas.limpio(motivo).count < IncidenciasRhReglas.minimoMotivo ? "Escribe por qué" : nil
    }

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: titulo,
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: { onListo(IncidenciasRhReglas.limpio(motivo)) }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                ErrorEnHoja(texto: envio.error)
                Nota(explica)
                CampoDelineado(etiqueta: "Por qué", texto: $motivo, multilinea: true, minLineas: 3, maxLargo: 400)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }
}
