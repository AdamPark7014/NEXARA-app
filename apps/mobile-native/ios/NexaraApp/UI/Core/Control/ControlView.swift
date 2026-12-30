import SwiftUI

/// Estado del Centro de control (espejo de `ControlViewModel.kt`). `cargando`, `error` y `sinPermiso` son
/// estados de pantalla; `avisoRefresco` es un aviso SOBRE lo que ya se ve.
@MainActor
final class ControlModelo: ObservableObject {
    @Published private(set) var cargando = true
    @Published private(set) var resumen: ResumenControl?
    @Published private(set) var error: String?
    @Published private(set) var sinPermiso = false
    @Published var avisoRefresco: String?
    /// Lo que se acaba de cambiar («Hora de entrada: 09:00»): sale abajo, sin importar hasta dónde se había bajado.
    @Published var hecho: String?
    /// Guardando desde una hoja: apaga su botón y evita el doble toque.
    @Published private(set) var guardando = false
    @Published var errorAlGuardar: String?

    // «Empresa»: parámetros, quién firma y llamadas. Cada parte puede faltar sin tumbar a las demás.
    @Published private(set) var parametros: [ParametroEmpresa]?
    @Published private(set) var firmas: [FlujoFirma]?
    @Published private(set) var llamadas: VistaConfigLlamadas?
    @Published private(set) var errorEmpresa: String?
    /// Alguna parte no se pudo leer.
    @Published private(set) var empresaIncompleta = false

    private let repo = ControlRepository.shared
    private var arrancado = false

    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await cargar()
    }

    func refrescar() async { await cargar() }

    func reintentar() { Task { await cargar() } }

    // MARK: Mover y guardar

    func mover(_ regla: ReglasControlRules.Regla, a: ReglasControlRules.Posicion) async -> Bool {
        await guardar("No se pudo mover la regla.") {
            try await self.repo.mover(clave: regla.clave, posicion: a.rawValue)
            return ReglasControlRules.hecho(regla.titulo, a: a) + (await self.releer())
        }
    }

    func pausar(_ si: Bool) async -> Bool {
        await guardar("No se pudo cambiar. Vuelve a intentarlo.") {
            try await self.repo.mover(clave: ReglasControlRules.botonRojo, posicion: si ? "activo" : "apagado")
            let hecho = si ? "Las reglas nuevas quedaron en pausa" : "Las reglas nuevas volvieron a su posición"
            return hecho + (await self.releer())
        }
    }

    func guardarParametro(_ p: ReglasControlRules.Parametro, valor: String) async -> Bool {
        await guardar("No se pudo guardar.") {
            if ReglasControlRules.esDeLlamadas(p.clave) {
                self.llamadas = try await self.repo.cambiarLlamadas { ReglasControlRules.conCambio($0, clave: p.clave, valor: valor) }
            } else {
                // De fábrica se manda vacío: el servidor quita el ajuste en vez de guardar el mismo número.
                let r = try await self.repo.guardarParametro(clave: p.clave, valor: valor == p.fabrica ? "" : valor)
                if let i = self.parametros?.firstIndex(where: { $0.clave == p.clave }) {
                    self.parametros?[i].valor = r.valor ?? ValorDeParametro(valor)
                    self.parametros?[i].esPorOmision = r.esPorOmision
                }
            }
            return "\(p.etiqueta): \(ReglasControlRules.visible(p, valor))"
        }
    }

    /// A quién le suena un área, por tandas. Las demás áreas quedan como estén en el servidor.
    func guardarArea(_ area: ReglasControlRules.Area, tandas: [[Int]]) async -> Bool {
        await guardar("No se pudo guardar a quién le suena.") {
            let vista = try await self.repo.cambiarLlamadas { ReglasControlRules.conTandas($0, area: area.clave, tandas: tandas) }
            self.llamadas = vista
            return "\(area.titulo): \(ReglasControlRules.resumenTandas(vista, tandas))"
        }
    }

    /// Sin `pasos`, la cadena de fábrica.
    func guardarFirma(_ flujo: FlujoFirma, pasos: [ReglasControlRules.Paso]?) async -> Bool {
        await guardar("No se pudo guardar quién firma.") {
            let r = try await self.repo.guardarFirma(flujo: flujo.flujo ?? "", pasos: pasos.map(ReglasControlRules.cuerpo) ?? [])
            if let i = self.firmas?.firstIndex(where: { $0.flujo == flujo.flujo }) { self.firmas?[i] = r }
            let nombre = flujo.etiqueta ?? ""
            return pasos == nil ? "\(nombre): firman los de fábrica" : "\(nombre): aplica a lo que se pida desde ahora"
        }
    }

    /// `true` si quedó: la hoja se cierra. Si no, el porqué se lee en la misma hoja.
    private func guardar(_ fallo: String, _ trabajo: @MainActor () async throws -> String) async -> Bool {
        guard !guardando else { return false }
        guardando = true
        errorAlGuardar = nil
        defer { guardando = false }
        do {
            hecho = try await trabajo()
            return true
        } catch {
            errorAlGuardar = error.toUserMessage(fallback: fallo)
            return false
        }
    }

    /// El cambio ya quedó: si releer falla, se agrega al aviso y no se dice como si no se hubiera guardado.
    private func releer() async -> String {
        guard let r = try? await repo.resumen() else { return ". Jala hacia abajo para actualizar la lista" }
        resumen = r
        avisoRefresco = nil
        return ""
    }

    // MARK: Empresa

    func abrirEmpresa() async {
        if parametros == nil { await cargarEmpresa() }
    }

    func cargarEmpresa() async {
        errorEmpresa = nil
        let f = Task { try? await repo.firmas() }
        let l = Task { try? await repo.llamadas() }
        do {
            parametros = try await repo.parametros()
        } catch {
            errorEmpresa = error.toUserMessage(fallback: "No pudimos leer las reglas de la empresa.")
        }
        let (nuevasFirmas, nuevasLlamadas) = await (f.value, l.value)
        firmas = nuevasFirmas ?? firmas
        llamadas = nuevasLlamadas ?? llamadas
        empresaIncompleta = errorEmpresa == nil && (nuevasFirmas == nil || nuevasLlamadas == nil)
    }

    private func cargar() async {
        let habia = resumen != nil
        if !habia { cargando = true }
        error = nil
        do {
            let r = try await repo.resumen()
            resumen = r
            avisoRefresco = nil
            sinPermiso = false
        } catch {
            if let api = error as? ApiError, case .http(let codigo, _) = api, codigo == 403 || codigo == 404 {
                sinPermiso = true
            } else if habia {
                avisoRefresco = "No se pudo actualizar. Ves lo último que se leyó."
            } else {
                self.error = error.toUserMessage(fallback: "No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde.")
            }
        }
        cargando = false
    }
}

/// Centro de control en el teléfono, completo: el resumen, las reglas que se prenden y se apagan, y los parámetros de la empresa
/// con quién firma y las llamadas (Adam, 25-12-2026: «que todos los parámetros los contenga la aplicación embebidos»). Cada fila
/// abre su propia hoja; nada manda a la computadora. Mismas secciones y palabras que Android (`ControlScreen.kt`).
struct ControlView: View {
    @StateObject private var modelo = ControlModelo()
    /// Una fila abierta a la vez: enseña sus casos debajo, sin salir de aquí.
    @State private var abierta: String?
    @State private var pestana = 0

    var body: some View {
        ScrollViewReader { lector in
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                if modelo.sinPermiso {
                    NxEmptyState(
                        title: "Esta pantalla es de la plataforma",
                        subtitle: "Tu cuenta no la puede abrir. Si crees que deberías verla, pídelo a la plataforma.",
                        systemImage: CoreExtraModule.control.systemImage
                    )
                } else if let r = modelo.resumen {
                    switch pestana {
                    case 1: ReglasPestana(modelo: modelo, r: r)
                    case 2: EmpresaPestana(modelo: modelo, r: r)
                    default: contenido(r, irA: { seccion in withAnimation { lector.scrollTo(seccion, anchor: .top) } })
                    }
                } else if modelo.cargando {
                    NxSkeletonList(itemCount: 6)
                } else {
                    NxErrorState(message: modelo.error ?? "No pudimos leer el estado de Nexara.", retry: { modelo.reintentar() })
                }
            }
            .padding(NxSpacing.screenH)
        }
        }
        .nxRecargable { if pestana == 2 { await modelo.cargarEmpresa() } else { await modelo.refrescar() } }
        .nxScreenBackground()
        .nxEncabezadoFijo {
            if modelo.resumen != nil, !modelo.sinPermiso {
                NxSegmented(options: ["Resumen", "Reglas", "Empresa"], selection: $pestana)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 4)
                    .padding(.bottom, NxSpacing.xs)
            }
        }
        .avisoSnackbar($modelo.hecho, abajo: NxSpacing.screenH)
        .navigationTitle("Centro de control")
        .task { await modelo.arrancar() }
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ r: ResumenControl, irA: @escaping (String) -> Void) -> some View {
        // El reloj de la app (en el demo, la mañana fija de las 09:41), no `Date()`.
        let ahora = ControlRules.instante(r.generadoAt) ?? NxClock.now
        let tres = ControlRules.tres(r, ahora: ahora)
        let fallas = ControlRules.fallas(r)

        Text("Actualizado \(ControlRules.diaCorto(ahora, ahora: NxClock.now)), \(ControlRules.horaCorta(ahora))")
            .font(NxFont.fijo(size: 13))
            .foregroundStyle(NxColors.muted)
        if let aviso = modelo.avisoRefresco {
            MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.avisoRefresco = nil })
        }
        if ControlRules.botonRojo(r) {
            NxAlertBanner(alert: NxAlert(
                id: "boton-rojo",
                title: "Nexara está en pausa",
                subtitle: "Las funciones automáticas nuevas están apagadas. Se reanudan en Reglas.",
                tone: .warning
            ))
        }
        NxCifrasCompactas(cifras: [
            NxCifraCompacta(id: "espera", valor: tres.espera?.cifra ?? "—", etiqueta: "por aprobar", color: tres.espera?.alerta == true ? NxColors.warningText : nil, onTap: { irA("detenidas") }),
            NxCifraCompacta(id: "encontro", valor: tres.encontro?.cifra ?? "—", etiqueta: "temas por corregir", color: tres.encontro?.alerta == true ? NxColors.warningText : nil, onTap: { irA("corregir") }),
            fallas > 0
                ? NxCifraCompacta(id: "fallas", valor: "\(fallas)", etiqueta: "con falla", color: NxColors.dangerText, onTap: {
                    abierta = "salud"
                    irA("salud")
                })
                : NxCifraCompacta(id: "hizo", valor: tres.hizo?.cifra ?? "—", etiqueta: "automáticas", onTap: { pestana = 1 }),
        ])

        // Con algo caído, eso va primero; sin fallas, hasta abajo.
        if fallas > 0 { NxSeccionMaqueta("Cómo está Nexara") { comoEsta(r) }.id("salud") }
        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        NxSeccionMaqueta("Aprobaciones detenidas") {
            switch ControlRules.bloque(r.escalacion) {
            case .caido(let e): NxErrorBlock(message: e)
            case .listo(let datos): atoradas(ControlRules.atoradas(datos))
            }
        }
        .id("detenidas")
        NxSeccionMaqueta("Por corregir") {
            switch ControlRules.bloque(r.hallazgos) {
            case .caido(let e): NxErrorBlock(message: e)
            case .listo(let datos): hallazgos(ControlRules.hallazgos(datos, ahora: ahora), apagado: datos.modo == "apagado")
            }
        }
        .id("corregir")
        if fallas == 0 { NxSeccionMaqueta("Cómo está Nexara") { comoEsta(r) }.id("salud") }
    }

    // MARK: Piezas

    private func comoEsta(_ r: ResumenControl) -> some View {
        let salud = ControlRules.bloque(r.salud).datos.map { ControlRules.salud($0) } ?? []
        let resumen = ControlRules.resumenSalud(salud)
        return NxAgrupada(
            pie: "Nexara nunca cambia sola pagos, nómina, horas trabajadas ni facturas, y nunca escribe a clientes. Borrar datos y publicar las apps siempre pide tu aprobación.",
            vidrio: true
        ) {
            fila(
                "Servidor y servicios",
                estado: resumen.texto,
                tinta: ControlRules.fallas(r) > 0 ? NxColors.dangerText : (resumen.alerta ? NxColors.warningText : NxColors.muted),
                detalle: "",
                clave: "salud",
                casos: salud.map {
                    ControlRules.Caso(id: $0.id, titulo: $0.titulo, detalle: [$0.palabra, $0.detalle].filter { !$0.isEmpty }.joined(separator: " · "), ruta: nil)
                }
            )
        }
    }

    private func atoradas(_ a: ControlRules.Atoradas) -> some View {
        NxAgrupada(pie: ControlRules.explicacionAvisos(a), vidrio: true) {
            if a.grupos.isEmpty { NxFilaMaqueta(.ninguna, titulo: "Ninguna aprobación detenida") { EmptyView() } }
            ForEach(Array(a.grupos.enumerated()), id: \.element.id) { i, g in
                if i > 0 { NxAgrupadaDivisor() }
                let plazo = ControlRules.plazo(masVieja: g.masVieja, horasAviso: a.horasAviso, horasSuperior: a.horasSuperior)
                fila(
                    g.titulo,
                    estado: plazo.texto,
                    tinta: plazo.nivel == .vencido ? NxColors.dangerText : (plazo.nivel == .aviso ? NxColors.warningText : NxColors.muted),
                    detalle: g.soloSeCuenta ? "\(g.nota) · de pagos y nómina no se avisa a nadie" : g.nota,
                    clave: "espera-\(g.fuente)",
                    casos: g.casos
                )
            }
        }
    }

    private func hallazgos(_ h: ControlRules.Hallazgos, apagado: Bool) -> some View {
        let pie: String
        if !h.filas.isEmpty {
            pie = "Datos que Nexara encontró mal."
        } else if apagado {
            pie = "La revisión automática de datos está apagada: nadie los revisa."
        } else {
            pie = "Se revisaron \(h.reglas) puntos."
        }
        return NxAgrupada(pie: pie, vidrio: true) {
            if h.filas.isEmpty { NxFilaMaqueta(.ninguna, titulo: "Nada por corregir") { EmptyView() } }
            ForEach(Array(h.filas.enumerated()), id: \.element.id) { i, f in
                if i > 0 { NxAgrupadaDivisor() }
                fila(
                    f.titulo,
                    estado: f.importante ? "Importante" : "Por revisar",
                    tinta: f.importante ? NxColors.warningText : NxColors.muted,
                    detalle: [f.area, f.registros.isEmpty ? "" : "\(f.registros) \(f.registros == "1" ? "registro" : "registros")", f.hace].filter { !$0.isEmpty }.joined(separator: " · "),
                    clave: "dato-\(f.id)",
                    casos: f.casos
                )
            }
        }
    }

    /// Una fila de este centro, igual que en Android: qué es (hasta tres líneas) y, abajo, su estado en color con el detalle.
    /// Tocarla abre sus casos ahí mismo; cada caso con pantalla en la app lleva a ella. Sin casos, la fila solo se lee.
    @ViewBuilder
    private func fila(_ titulo: String, estado: String, tinta: Color, detalle: String, clave: String, casos: [ControlRules.Caso]) -> some View {
        let desplegada = abierta == clave
        VStack(spacing: 0) {
            if casos.isEmpty {
                renglon(titulo, estado: estado, tinta: tinta, detalle: detalle, flecha: nil)
                    .accessibilityElement(children: .combine)
            } else {
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) { abierta = desplegada ? nil : clave }
                } label: {
                    renglon(titulo, estado: estado, tinta: tinta, detalle: detalle, flecha: desplegada ? "chevron.up" : "chevron.down")
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityElement(children: .combine)
                .accessibilityValue(desplegada ? "Abierta" : "Cerrada")
                if desplegada {
                    VStack(spacing: 0) { ForEach(casos) { caso($0) } }
                        .padding(.bottom, 6)
                }
            }
        }
    }

    private func renglon(_ titulo: String, estado: String, tinta: Color, detalle: String, flecha: String?) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(3)
                (Text(estado).foregroundColor(tinta).fontWeight(.medium) + Text(detalle.isEmpty ? "" : " · \(detalle)").foregroundColor(NxColors.muted))
                    .font(NxFont.fijo(size: 13))
                    .lineLimit(2)
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            if let flecha {
                Image(systemName: flecha)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
    }

    /// Un caso dentro de su fila: más pequeño y sangrado, para que se lea como parte de ella.
    @ViewBuilder
    private func caso(_ c: ControlRules.Caso) -> some View {
        if let ruta = c.ruta {
            Button {
                if let destino = DeepLinkParser.parseWebPath(ruta) { DeepLinkCoordinator.shared.ingest(destination: destino) }
            } label: {
                renglonDeCaso(c, abre: true)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .combine)
        } else if let persona = c.persona {
            renglonDeCaso(c, abre: true)
                .nxAbrePersona(persona, c.titulo)
        } else {
            renglonDeCaso(c, abre: false)
                .accessibilityElement(children: .combine)
        }
    }

    private func renglonDeCaso(_ c: ControlRules.Caso, abre: Bool) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(c.titulo)
                    .font(NxFont.fijo(size: 14, weight: .medium))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                if !c.detalle.isEmpty {
                    Text(c.detalle)
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            if abre { NxChevronMaqueta() }
        }
        .padding(.leading, 28)
        .padding(.trailing, 14)
        .padding(.vertical, 6)
        .frame(minHeight: 48)
        .contentShape(Rectangle())
    }
}
