"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import PanToolOutlinedIcon from "@mui/icons-material/PanToolOutlined";
import { Button, FormSection, PageHead, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import {
  ACTIVITY_KINDS,
  kindsForAssignment,
  metaForKind,
  type ActivityKind,
} from "@/lib/activity-kinds";
import { resolveV2RoleKey } from "@/lib/user-access";
import IconoColor from "@/components/ui/IconoColor";
import ActivityKindIcon from "@/components/ops/ActivityKindIcon";
import { ID_TIPOS, mostrarTipos, OpcionTarjeta, RejillaOpciones } from "@/components/pizarra/Opciones";
import {
  obtenerTiposActividad,
  pideProyecto,
  tiposPermitidos,
  type AreaClave,
  type CatalogoTipos,
  type TipoActividad,
} from "@/lib/tipos-actividad";
import s from "./nueva.module.css";

const OpsActivityForm = dynamic(() => import("@/components/ops/OpsActivityForm"), {
  ssr: false,
  loading: () => <SkeletonRows rows={3} label="Cargando formulario" />,
});

/** Cualquier persona del equipo: auto-asignarse una actividad (solo a sí misma, ejecución directa). */
export default function AutoAsignarmePage() {
  const router = useRouter();
  const { user, token } = useUser();
  const [kind, setKind] = useState<ActivityKind | null>(null);
  // Modelo único (Adam, 18-12-2026): igual que «Asignar», primero el área y luego su tipo.
  const [catalogo, setCatalogo] = useState<CatalogoTipos | null>(null);
  const [catalogoListo, setCatalogoListo] = useState(false);
  const [area, setArea] = useState<AreaClave | null>(null);
  const [tipo, setTipo] = useState<TipoActividad | null>(null);
  const [cambiandoTipo, setCambiandoTipo] = useState(false);

  const v2 = useMemo(() => resolveV2RoleKey(user), [user]);
  const allowedKinds = useMemo(
    () =>
      kindsForAssignment({
        creatorEmail: user?.email,
        targetEmail: user?.email,
        v2Role: v2,
        isSuperAdmin: user?.isSuperAdmin,
      }),
    [user?.email, user?.isSuperAdmin, v2],
  );

  const permitidos = useMemo(() => tiposPermitidos(catalogo, allowedKinds), [catalogo, allowedKinds]);
  const conTipos = permitidos.tipos.length > 0;
  const tiposDelArea = permitidos.tipos.filter((t) => t.area === area);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    obtenerTiposActividad(token)
      .then((c) => vivo && setCatalogo(c))
      .catch(() => vivo && setCatalogo(null))
      .finally(() => vivo && setCatalogoListo(true));
    return () => {
      vivo = false;
    };
  }, [token]);

  useEffect(() => {
    if (conTipos) {
      if (tipo && !permitidos.tipos.some((t) => t.clave === tipo.clave)) setTipo(null);
      if (!area && permitidos.areas.length === 1) setArea(permitidos.areas[0].clave);
      if (!tipo && permitidos.tipos.length === 1) {
        setArea(permitidos.tipos[0].area);
        setTipo(permitidos.tipos[0]);
      }
      return;
    }
    if (allowedKinds.length === 1) setKind(allowedKinds[0]);
    else if (kind && !allowedKinds.includes(kind)) setKind(null);
  }, [allowedKinds, kind, conTipos, permitidos, tipo, area]);

  useEffect(() => {
    if (conTipos) setKind(tipo?.coreKind ?? null);
  }, [conTipos, tipo]);

  const back = () => router.push("/erp/pizarra?vista=mias");

  if (!user || !catalogoListo) {
    return (
      <div className={s.pagina}>
        <SkeletonRows rows={4} label="Cargando" />
      </div>
    );
  }

  const kindMeta = kind ? metaForKind(kind) : null;

  return (
    <div className={s.pagina}>
      <PageHead
        breadcrumbs={[
          { label: "Actividades", href: "/erp/pizarra" },
          { label: "Mis actividades", href: "/erp/pizarra?vista=mias" },
          { label: "Auto-asignarme" },
        ]}
        back={{ href: "/erp/pizarra?vista=mias", label: "Volver a Mis actividades" }}
        icon={<PanToolOutlinedIcon />}
        title="Auto-asignarme una actividad"
        description="Queda solo a tu nombre, como ejecución directa. Ponle día, hora y cuánto te va a tomar; después la acomodas en tu cola."
      />

      <div className={s.pasos}>
        <FormSection step={1} done={Boolean(kind)} title={conTipos ? "¿De qué área y qué tipo es?" : "¿Qué tipo de actividad es?"}>
          {conTipos && tipo && !cambiandoTipo ? (
            <div className={s.resumenPaso}>
              <IconoColor clave={tipo.area} size={32} />
              <span className={s.resumenTexto}>
                <b>{tipo.nombre}</b>
                <span>
                  {permitidos.areas.find((x) => x.clave === tipo.area)?.nombre ?? ""} · se termina con: {tipo.cierre.charAt(0).toLowerCase()}
                  {tipo.cierre.slice(1)}
                </span>
              </span>
              {permitidos.tipos.length > 1 ? (
                <Button variant="tertiary" size="sm" onClick={() => setCambiandoTipo(true)}>
                  Cambiar
                </Button>
              ) : null}
            </div>
          ) : conTipos ? (
            <div className={s.areaTipo}>
              <div className={s.areas}>
                <RejillaOpciones ariaLabel="Área" min={220} ayudaLegible>
                  {permitidos.areas.map((x) => (
                    <OpcionTarjeta
                      key={x.clave}
                      selected={area === x.clave}
                      onClick={() => {
                        setArea(x.clave);
                        if (tipo?.area !== x.clave) setTipo(null);
                        mostrarTipos();
                      }}
                      icon={<IconoColor clave={x.clave} size={36} />}
                      title={x.nombre}
                      help={x.ayuda}
                    />
                  ))}
                </RejillaOpciones>
              </div>
              {area ? (
                <div id={ID_TIPOS} className={s.tiposDelArea} role="group" aria-label={`Tipos de ${permitidos.areas.find((x) => x.clave === area)?.nombre ?? ""}`}>
                  <p className={s.areaTipoTitulo}>¿Qué tipo?</p>
                  <RejillaOpciones ariaLabel="Tipo" min={220} ayudaLegible>
                    {tiposDelArea.map((x) => (
                      <OpcionTarjeta
                        key={x.clave}
                        selected={tipo?.clave === x.clave}
                        onClick={() => {
                          setTipo(x);
                          setCambiandoTipo(false);
                        }}
                        icon={<ActivityKindIcon kind={ACTIVITY_KINDS[x.coreKind].icon} variant="badge" size={32} />}
                        title={x.nombre}
                        help={x.ayuda}
                      />
                    ))}
                  </RejillaOpciones>
                  {tipo ? <p className={s.areaTipoCierre}>Se da por terminada con: {tipo.cierre.toLowerCase()}.</p> : null}
                </div>
              ) : null}
            </div>
          ) : (
          <RejillaOpciones ariaLabel="Tipo de actividad">
            {allowedKinds.map((id) => {
              const opt = ACTIVITY_KINDS[id];
              return (
                <OpcionTarjeta
                  key={id}
                  selected={kind === id}
                  onClick={() => setKind(id)}
                  icon={<ActivityKindIcon kind={opt.icon} variant="badge" size={36} />}
                  title={opt.title}
                  help={opt.help}
                />
              );
            })}
          </RejillaOpciones>
          )}
        </FormSection>

        {kindMeta && kind ? (
          <div className={s.formulario}>
            <OpsActivityForm
              key={tipo?.clave ?? kind}
              tone="core"
              coreKind={kind}
              assignmentCharge="ejecucion"
              selfAssign
              initialResponsableId={Number(user.id)}
              hideResponsableSelect
              forcedProjectMode={pideProyecto(tipo) ? "with_project" : kindMeta.projectMode}
              hideProjectModePicker
              forcedTicketType={tipo?.ticketType ?? kindMeta.ticketType}
              forcedTicketTypeCustom={tipo ? tipo.ticketTypeCustom ?? undefined : kindMeta.ticketTypeCustom}
              requireSchedule={Boolean(kindMeta.requiresSchedule) || Boolean(tipo?.pide.includes("horario"))}
              tipoClave={tipo?.clave}
              tituloInicial={tipo?.titulo ?? undefined}
              pideSistema={Boolean(tipo?.pideSistema)}
              sistemas={catalogo?.sistemas}
              pideEquipos={Boolean(tipo?.pide.includes("equipos"))}
              lugarTipo={tipo?.lugar}
              onCancel={back}
              onSuccess={(id) => router.push(`/erp/pizarra?vista=mias&nueva=${id}`)}
              onDeshecho={() => router.push("/erp/pizarra?vista=mias")}
            />
          </div>
        ) : (
          <p className={s.siguiente}>{conTipos ? "Elige el área y el tipo para continuar." : "Elige un tipo para continuar."}</p>
        )}
      </div>
    </div>
  );
}
