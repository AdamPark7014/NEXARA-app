import SwiftUI

private enum HojaIncidencias: Identifiable, Hashable {
    case nuevaIncidencia
    case nuevaRecomendacion
    case incidencia(IncidenciaActividad)
    case recomendacion(RecomendacionActividad)

    var id: String {
        switch self {
        case .nuevaIncidencia: return "nueva-incidencia"
        case .nuevaRecomendacion: return "nueva-recomendacion"
        case .incidencia(let i): return "incidencia-\(i.id)"
        case .recomendacion(let r): return "recomendacion-\(r.id)"
        }
    }
}

/// «Incidencias y recomendaciones» del detalle, como la web (`ActivityIssuesPanel.tsx`): lo que impidió o retrasó el trabajo
/// y lo que conviene venderle al cliente. La incidencia («Faltó material») la registra también quien ejecuta y la resuelve su
/// encargado; las recomendaciones son de quien reparte el trabajo. Los demás las leen. Sin nada que enseñar y sin poder
/// registrar, no se pinta. Android `IncidenciasSection.kt`.
struct IncidenciasSeccion: View {
    let activityId: Int
    let puedeGestionar: Bool
    let puedeRegistrar: Bool
    /// RH no ve ni captura precios (Adam, 18-12-2026).
    let conCostos: Bool
    let refreshToken: Int
    let onAviso: (String) -> Void

    /// nil = no se han leído.
    @State private var incidencias: [IncidenciaActividad]?
    @State private var recomendaciones: [RecomendacionActividad] = []
    @State private var error: String?
    @State private var recarga = 0
    @State private var hoja: HojaIncidencias?
    @State private var guardando = false
    @State private var errorHoja: String?

    private let repo = IncidenciasRepository.shared

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if let lista = incidencias {
                if puedeRegistrar || !lista.isEmpty { grupoIncidencias(lista) }
                if puedeGestionar || !recomendaciones.isEmpty { grupoRecomendaciones }
            } else if puedeRegistrar, let error {
                NxErrorBlock(message: error, onRetry: { recarga += 1 })
            }
        }
        .task(id: "\(activityId)-\(refreshToken)-\(recarga)") { await cargar() }
        .sheet(item: $hoja) { h in contenido(h) }
    }

    private func grupoIncidencias(_ lista: [IncidenciaActividad]) -> some View {
        NxFormGroup(header: "Incidencias · \(lista.count)") {
            ForEach(lista) { i in
                renglon(IncidenciasRules.nombre(IncidenciasRules.tiposIncidencia, i.tipo), i.descripcion, IncidenciasRules.marca(i)) {
                    abrir(.incidencia(i))
                }
                if puedeRegistrar || i.id != lista.last?.id { NxInsetDivider() }
            }
            if puedeRegistrar { NxFila(titulo: "Registrar incidencia", chevron: true, onClick: { abrir(.nuevaIncidencia) }) }
        }
    }

    private var grupoRecomendaciones: some View {
        NxFormGroup(header: "Recomendaciones · \(recomendaciones.count)") {
            ForEach(recomendaciones) { r in
                renglon(IncidenciasRules.nombre(IncidenciasRules.tiposRecomendacion, r.tipo), r.descripcion, IncidenciasRules.marca(r)) {
                    abrir(.recomendacion(r))
                }
                if puedeGestionar || r.id != recomendaciones.last?.id { NxInsetDivider() }
            }
            if puedeGestionar { NxFila(titulo: "Registrar recomendación", chevron: true, onClick: { abrir(.nuevaRecomendacion) }) }
        }
    }

    private func renglon(_ titulo: String, _ detalle: String, _ marca: IncidenciasRules.Marca, onClick: @escaping () -> Void) -> some View {
        NxFila(titulo: titulo, subtitulo: detalle, chevron: true, onClick: onClick, trailing: { NxStatusChip(text: marca.texto, tone: marca.tono) })
    }

    // MARK: Hojas

    @ViewBuilder
    private func contenido(_ h: HojaIncidencias) -> some View {
        switch h {
        case .nuevaIncidencia:
            AltaDeIncidenciaHoja(
                titulo: "Registrar incidencia", nota: "Lo que impidió o retrasó el trabajo.",
                tipos: IncidenciasRules.tiposIncidencia, tipoInicial: "FALTA_MATERIAL",
                etiquetaGrado: "Severidad", grados: IncidenciasRules.severidades,
                pregunta: "¿Qué pasó?", etiquetaNumero: "Horas perdidas (opcional)", que: .horas, conAccion: true,
                guardando: guardando, error: errorHoja, onCerrar: { hoja = nil },
                onGuardar: { d in
                    mandar("Incidencia registrada") {
                        try await repo.registrarIncidencia(activityId, tipo: d.tipo, severidad: d.grado, descripcion: d.texto, accion: d.accion, horas: d.numero)
                    }
                }
            )
        case .nuevaRecomendacion:
            AltaDeIncidenciaHoja(
                titulo: "Registrar recomendación", nota: "Lo que conviene hacer después; Ventas la puede cotizar.",
                tipos: IncidenciasRules.tiposRecomendacion, tipoInicial: "MEJORA",
                etiquetaGrado: "Prioridad", grados: IncidenciasRules.prioridades,
                pregunta: "¿Qué se recomienda y por qué?", etiquetaNumero: conCostos ? "Costo estimado (opcional)" : nil, que: .costo, conAccion: false,
                guardando: guardando, error: errorHoja, onCerrar: { hoja = nil },
                onGuardar: { d in
                    mandar("Recomendación registrada") {
                        try await repo.registrarRecomendacion(activityId, tipo: d.tipo, prioridad: d.grado, descripcion: d.texto, costo: d.numero)
                    }
                }
            )
        case .incidencia(let i):
            IncidenciaHoja(
                incidencia: i, puedeResolver: i.puedeResolver ?? puedeGestionar, guardando: guardando, error: errorHoja, onCerrar: { hoja = nil },
                onResolver: { accion in mandar("Incidencia resuelta") { try await repo.resolver(activityId, incidencia: i.id, accion: accion) } },
                onReabrir: { mandar("Incidencia reabierta") { try await repo.reabrir(activityId, incidencia: i.id) } }
            )
        case .recomendacion(let r):
            RecomendacionHoja(
                recomendacion: r, puedeGestionar: puedeGestionar, guardando: guardando, error: errorHoja, onCerrar: { hoja = nil },
                onEstado: { estado in
                    mandar(estado == "DESCARTADA" ? "Recomendación descartada" : "Recomendación reabierta") {
                        try await repo.cambiarEstado(activityId, recomendacion: r.id, estado: estado)
                    }
                }
            )
        }
    }

    private func abrir(_ h: HojaIncidencias) {
        errorHoja = nil
        hoja = h
    }

    private func mandar(_ aviso: String, _ accion: @escaping () async throws -> Void) {
        guard !guardando else { return }
        guardando = true
        errorHoja = nil
        Task { @MainActor in
            do {
                try await accion()
                hoja = nil
                recarga += 1
                onAviso(aviso)
            } catch let fallo {
                errorHoja = fallo.toUserMessage(fallback: "No se pudo guardar")
            }
            guardando = false
        }
    }

    @MainActor
    private func cargar() async {
        do {
            let i = try await repo.incidencias(activityId)
            let r = try await repo.recomendaciones(activityId)
            incidencias = i
            recomendaciones = r
            error = nil
        } catch let ApiError.http(code, _) where code == 403 || code == 404 {
            // Sin permiso de verlas no es un error del detalle: no va.
            error = nil
        } catch let fallo {
            if Task.isCancelled { return }
            error = fallo.toUserMessage(fallback: "No se pudieron cargar las incidencias")
        }
    }
}

private struct IncidenciaHoja: View {
    let incidencia: IncidenciaActividad
    let puedeResolver: Bool
    let guardando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onResolver: (String?) -> Void
    let onReabrir: () -> Void
    @State private var accion = ""

    var body: some View {
        NxSheet(
            title: IncidenciasRules.nombre(IncidenciasRules.tiposIncidencia, incidencia.tipo), cancelLabel: "Cerrar",
            size: .alta, dismissDisabled: guardando, onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                ErrorEnHoja(texto: error)
                Texto(incidencia.descripcion, pie: IncidenciasRules.pie(incidencia))
                if let hecho = incidencia.accionTomada, !hecho.isEmpty {
                    Text("Qué se hizo: \(hecho)")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if puedeResolver && incidencia.resuelta {
                    NxSecondaryButton("Reabrir", loading: guardando, enabled: !guardando, fullWidth: true) { onReabrir() }
                } else if puedeResolver {
                    CampoDelineado(etiqueta: "¿Cómo se resolvió? (opcional)", texto: $accion, multilinea: true, minLineas: 2, maxLargo: 4000)
                    NxPrimaryButton("Resolver", loading: guardando, enabled: !guardando) { onResolver(accion.sinVacio) }
                }
            }
        }
    }
}

private struct RecomendacionHoja: View {
    let recomendacion: RecomendacionActividad
    let puedeGestionar: Bool
    let guardando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onEstado: (String) -> Void

    var body: some View {
        NxSheet(
            title: IncidenciasRules.nombre(IncidenciasRules.tiposRecomendacion, recomendacion.tipo), cancelLabel: "Cerrar",
            size: .corta, dismissDisabled: guardando, onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                ErrorEnHoja(texto: error)
                Texto(recomendacion.descripcion, pie: IncidenciasRules.pie(recomendacion))
                if puedeGestionar, let sigue = IncidenciasRules.siguienteEstado(recomendacion) {
                    NxSecondaryButton(sigue == "DESCARTADA" ? "Descartar" : "Reabrir", loading: guardando, enabled: !guardando, fullWidth: true) { onEstado(sigue) }
                }
            }
        }
    }
}

private struct Texto: View {
    let texto: String
    let pie: String

    init(_ texto: String, pie: String) {
        self.texto = texto
        self.pie = pie
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(texto).font(NxType.bodyLarge).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
            Text(pie).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// El alta de las dos cosas: tipo, grado, qué pasó y un número opcional. Un error del servidor no borra lo escrito.
private struct AltaDeIncidenciaHoja: View {
    struct Datos {
        let tipo: String
        let grado: String
        let texto: String
        let numero: Double?
        let accion: String?
    }

    let titulo: String
    let nota: String
    let tipos: [IncidenciasRules.Opcion]
    let tipoInicial: String
    let etiquetaGrado: String
    let grados: [IncidenciasRules.Opcion]
    let pregunta: String
    /// nil = no se pide.
    let etiquetaNumero: String?
    let que: IncidenciasRules.Numero
    let conAccion: Bool
    let guardando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onGuardar: (Datos) -> Void

    /// nil = el que viene puesto.
    @State private var tipo: String?
    @State private var grado = "MEDIA"
    @State private var texto = ""
    @State private var numero = ""
    @State private var accion = ""

    var body: some View {
        let falta = IncidenciasRules.falta(descripcion: texto, numero: numero, que: que)
        NxSheet(
            title: titulo,
            cancelLabel: "Cancelar",
            actionLabel: "Registrar",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: guardando,
            onCancel: onCerrar,
            onAction: {
                onGuardar(Datos(
                    tipo: tipo ?? tipoInicial, grado: grado, texto: texto.trimmingCharacters(in: .whitespacesAndNewlines),
                    numero: IncidenciasRules.numero(numero), accion: accion.sinVacio
                ))
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(nota).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                ErrorEnHoja(texto: error)
                ElegirEnMenu(etiqueta: "Tipo", valor: IncidenciasRules.nombre(tipos, tipo ?? tipoInicial), vacio: "Elige") {
                    ForEach(tipos) { o in Button(o.nombre) { tipo = o.clave } }
                }
                ElegirEnMenu(etiqueta: etiquetaGrado, valor: IncidenciasRules.nombre(grados, grado), vacio: "Elige") {
                    ForEach(grados) { o in Button(o.nombre) { grado = o.clave } }
                }
                CampoDelineado(etiqueta: pregunta, texto: $texto, multilinea: true, minLineas: 3, maxLargo: 4000)
                if conAccion {
                    CampoDelineado(etiqueta: "¿Qué se hizo en el momento? (opcional)", texto: $accion, multilinea: true, minLineas: 2, maxLargo: 4000)
                }
                if let etiquetaNumero {
                    CampoDelineado(etiqueta: etiquetaNumero, texto: $numero, teclado: .decimalPad, maxLargo: 14)
                }
            }
        }
    }
}

private extension String {
    var sinVacio: String? {
        let t = trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
