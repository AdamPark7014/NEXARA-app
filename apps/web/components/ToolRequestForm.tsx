"use client";
import { buildApiUrl, getSocketBaseUrl } from "@/lib/api-base";
import { resolveAssetUrl } from "@/lib/evidence-display";
import React, { useEffect, useId, useState, useCallback } from 'react';
import SearchIcon from '@mui/icons-material/Search';
import { useUser } from './UserContext';
import styles from './ToolRequestForm.module.css';
import { FotoAlmacen } from '@/components/almacen/PiezasAlmacen';
import { Socket } from 'socket.io-client';
import { createRealtimeSocket } from '@/lib/realtime-socket';
import { diaParaApi } from '@/lib/dia-pactado';
import {
  listarMisActividadesParaHerramienta,
  type ActividadSolicitable,
} from '@/lib/almacen-api';
import {
  ETIQUETA_DESTINO_HERRAMIENTA,
  fetchDestinosHerramienta,
  propositoParaEnviar,
  type DestinoHerramienta,
  type DestinosHerramienta,
} from '@/lib/tool-requests-api';
import {
  Alert,
  Badge,
  Button,
  DateInput,
  Field,
  FormFooter,
  FormSection,
  Input,
  RequiredMark,
  Select,
  Textarea,
  focusField,
} from '@/components/base';

interface ToolRequestFormProps {
  onSuccess?: () => void;
}

interface InventoryOption {
  id: number;
  toolName: string;
  model: string;
  serialNumber: string;
  status: 'AVAILABLE' | 'ASSIGNED' | 'IN_REPAIR' | 'RETIRED';
  panoramicPhotoUrl?: string | null;
  serialPhotoUrl?: string | null;
  /** Está en almacén, pero otra persona ya la pidió: el servidor no acepta una segunda solicitud. */
  yaPedida?: boolean;
}

/** Campo al que pertenece el error de validación: ahí se pinta, en lugar de la ayuda. */
type CampoConError = 'tool' | 'destino' | 'proyecto' | 'servicio' | 'reason' | 'startDate' | 'expectedReturnDate';

const DESTINOS = Object.keys(ETIQUETA_DESTINO_HERRAMIENTA) as DestinoHerramienta[];

const ToolRequestForm: React.FC<ToolRequestFormProps> = ({ onSuccess }) => {
  const { user } = useUser();
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryOption | null>(null);
  const [inventoryQuery, setInventoryQuery] = useState('');
  const [inventoryOptions, setInventoryOptions] = useState<InventoryOption[]>([]);
  /** Por qué no hay lista tras buscar: nada coincide o la búsqueda no llegó. */
  const [avisoBusqueda, setAvisoBusqueda] = useState<string | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [reason, setReason] = useState('');
  // «Con base en las instalaciones/servicios asignados»: la solicitud puede colgarse de
  // una OT propia. Vacío = préstamo suelto, que sigue siendo válido.
  const [actividades, setActividades] = useState<ActividadSolicitable[]>([]);
  const [activityId, setActivityId] = useState('');
  // Propósito (Adam, 14-12-2026): toda solicitud dice si es para un proyecto, un servicio u operativo.
  const [opcionesDestino, setOpcionesDestino] = useState<DestinosHerramienta>({ proyectos: [], servicios: [] });
  const [destino, setDestino] = useState('');
  const [proyectoId, setProyectoId] = useState('');
  const [servicioClienteId, setServicioClienteId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<CampoConError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const uid = useId();
  const ids = {
    titulo: `${uid}-titulo`,
    tool: `${uid}-herramienta`,
    activity: `${uid}-actividad`,
    destino: `${uid}-destino`,
    proyecto: `${uid}-proyecto`,
    servicio: `${uid}-servicio`,
    reason: `${uid}-motivo`,
    startDate: `${uid}-inicio`,
    expectedReturnDate: `${uid}-devolucion`,
  };

  const searchInventory = useCallback(async (rawQuery: string) => {
    const query = rawQuery.trim();
    setAvisoBusqueda(null);
    if (!user?.token || query.length < 2) {
      setInventoryOptions([]);
      return;
    }

    try {
      setInventoryLoading(true);
      const params = new URLSearchParams({ q: query });
      const response = await fetch(buildApiUrl(`tool-requests/inventory/search?${params.toString()}`), {
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
      });

      if (!response.ok) {
        setInventoryOptions([]);
        setAvisoBusqueda('No se pudo buscar en el inventario. Inténtalo de nuevo.');
        return;
      }

      const payload = await response.json();
      const encontradas = Array.isArray(payload) ? payload : [];
      setInventoryOptions(encontradas);
      if (!encontradas.length) {
        setAvisoBusqueda(`No hay ninguna disponible con «${query}». Puede que esté prestada o en reparación.`);
      }
    } catch {
      setInventoryOptions([]);
      setAvisoBusqueda('Sin conexión: no se pudo buscar en el inventario.');
    } finally {
      setInventoryLoading(false);
    }
  }, [user?.token]);

  useEffect(() => {
    if (inventoryQuery.trim().length < 2) {
      setInventoryOptions([]);
      setAvisoBusqueda(null);
      return;
    }

    const timeout = setTimeout(() => {
      searchInventory(inventoryQuery);
    }, 280);

    return () => clearTimeout(timeout);
  }, [inventoryQuery, searchInventory]);

  useEffect(() => {
    if (!user?.token) return;

    const socketUrl = getSocketBaseUrl();
    const socket: Socket = createRealtimeSocket(socketUrl, { transports: ['polling', 'websocket'] });
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        if (inventoryQuery.trim().length >= 2) {
          searchInventory(inventoryQuery);
        }
      }, 300);
    };

    socket.on('entity:updated', (payload: { model?: string }) => {
      if (!payload?.model) return;
      if (['ToolInventoryItem', 'Inventory', 'Herramienta'].includes(payload.model)) {
        scheduleRefresh();
      }
    });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.disconnect();
    };
  }, [user?.token, inventoryQuery, searchInventory]);

  // Sus actividades abiertas: la API solo acepta una OT que de verdad tenga asignada.
  useEffect(() => {
    if (!user?.token) {
      setActividades([]);
      return;
    }
    let vigente = true;
    void listarMisActividadesParaHerramienta(user.token)
      .then((res) => { if (vigente) setActividades(res); })
      .catch(() => { if (vigente) setActividades([]); });
    return () => { vigente = false; };
  }, [user?.token]);

  // Proyectos y clientes de servicio que se pueden elegir en «¿Para qué es?».
  useEffect(() => {
    if (!user?.token) return;
    let vigente = true;
    void fetchDestinosHerramienta(user.token).then((res) => { if (vigente) setOpcionesDestino(res); });
    return () => { vigente = false; };
  }, [user?.token]);

  const inventoryHasPhotos = (item: InventoryOption) =>
    Boolean(item.panoramicPhotoUrl?.trim() && item.serialPhotoUrl?.trim());

  /** Marca el error en su campo y lleva el foco ahí. */
  const fail = (field: CampoConError, message: string) => {
    setError(message);
    setErrorField(field);
    focusField(ids[field]);
    return false;
  };

  const validate = () => {
    if (!selectedInventoryItem) {
      return fail('tool', 'Selecciona una herramienta del inventario');
    }
    if (!inventoryHasPhotos(selectedInventoryItem)) {
      return fail(
        'tool',
        'La herramienta seleccionada no tiene fotos en inventario. Pide a operaciones que las registre antes de solicitarla.',
      );
    }
    const proposito = propositoParaEnviar({ destino, proyectoId, servicioClienteId });
    if ('error' in proposito) {
      return fail(!destino ? 'destino' : destino === 'PROYECTO' ? 'proyecto' : 'servicio', proposito.error);
    }
    if (!reason || reason.length < 10) {
      return fail('reason', 'La razón debe tener al menos 10 caracteres');
    }
    if (!startDate) {
      return fail('startDate', 'La fecha de inicio es requerida');
    }
    if (!expectedReturnDate) {
      return fail('expectedReturnDate', 'La fecha de devolución esperada es requerida');
    }
    // Son días (`AAAA-MM-DD`): el mismo día sí vale, como en las apps y en el servidor.
    if (expectedReturnDate < startDate) {
      return fail('expectedReturnDate', 'La devolución no puede ser antes del día en que la recoges');
    }
    setError(null);
    setErrorField(null);
    return true;
  };

  /** Al corregir el campo marcado, vuelve su ayuda. */
  const clearFieldError = (field: CampoConError) => {
    if (errorField === field) {
      setError(null);
      setErrorField(null);
    }
  };

  const clearSelection = () => {
    setSelectedInventoryItem(null);
    setInventoryQuery('');
    setInventoryOptions([]);
  };

  const limpiarProposito = () => {
    setDestino('');
    setProyectoId('');
    setServicioClienteId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(null);

    if (!user) {
      setError('Usuario no autenticado');
      setErrorField(null);
      return;
    }

    if (!validate() || !selectedInventoryItem) return;
    const proposito = propositoParaEnviar({ destino, proyectoId, servicioClienteId });
    if ('error' in proposito) return;
    setLoading(true);

    try {
      const res = await fetch(buildApiUrl('tool-requests'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          usuarioId: user.id,
          inventoryItemId: selectedInventoryItem.id,
          activityId: activityId ? Number(activityId) : undefined,
          ...proposito.cuerpo,
          reason,
          // El día elegido a mediodía de México: `new Date("AAAA-MM-DD")` es medianoche UTC, que
          // aquí es la tarde anterior, y la lista mostraba un día menos.
          startDate: diaParaApi(startDate),
          expectedReturnDate: diaParaApi(expectedReturnDate),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Error al solicitar herramienta');
      }

      setSuccess('Solicitud de herramienta realizada correctamente');
      clearSelection();
      setActivityId('');
      limpiarProposito();
      setReason('');
      setStartDate('');
      setExpectedReturnDate('');

      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido');
      setErrorField(null);
    } finally {
      setLoading(false);
    }
  };

  const panoramicSrc = selectedInventoryItem?.panoramicPhotoUrl
    ? resolveAssetUrl(selectedInventoryItem.panoramicPhotoUrl)
    : '';
  const serialSrc = selectedInventoryItem?.serialPhotoUrl
    ? resolveAssetUrl(selectedInventoryItem.serialPhotoUrl)
    : '';

  const errorDe = (field: CampoConError) => (errorField === field ? error : null);
  // Errores que no son de un campo (sesión, respuesta de la API) van en el aviso del pie.
  const generalError = error && !errorField ? error : null;
  const toolReady = Boolean(selectedInventoryItem && inventoryHasPhotos(selectedInventoryItem));
  const propositoListo = 'cuerpo' in propositoParaEnviar({ destino, proyectoId, servicioClienteId });
  const periodReady =
    propositoListo && reason.length >= 10 && Boolean(startDate) && Boolean(expectedReturnDate);

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-labelledby={ids.titulo}>
      <header className={styles.head}>
        <h2 id={ids.titulo} className={styles.title}>Solicitar herramienta</h2>
        <p className={styles.lead}>
          Busca y elige una herramienta disponible, las fotos salen del catálogo y los campos con <RequiredMark /> son obligatorios.
        </p>
      </header>

      <div className={styles.sections}>
        <FormSection
          step={1}
          done={toolReady}
          title="Herramienta"
          description="Elige la pieza del inventario que vas a usar."
        >
          <div className={styles.toolSearch}>
            <Field
              label="Herramienta"
              required
              fullWidth
              error={errorDe('tool')}
              hint={
                selectedInventoryItem ? (
                  <>
                    Seleccionada: {selectedInventoryItem.toolName}
                    <br />
                    {selectedInventoryItem.model}
                    <br />
                    {selectedInventoryItem.serialNumber}
                  </>
                ) : (
                  'Escribe al menos 2 letras: nombre, modelo o serie.'
                )
              }
            >
              <Input
                id={ids.tool}
                type="text"
                autoComplete="off"
                iconStart={<SearchIcon fontSize="inherit" />}
                valid={toolReady}
                value={inventoryQuery}
                onChange={(e) => {
                  setInventoryQuery(e.target.value);
                  if (selectedInventoryItem) {
                    setSelectedInventoryItem(null);
                  }
                  clearFieldError('tool');
                }}
                placeholder="Busca por nombre, modelo o serie"
              />
            </Field>

            {inventoryLoading && (
              <p className={styles.searching} role="status">Buscando herramientas…</p>
            )}
            {!inventoryLoading && !selectedInventoryItem && avisoBusqueda && (
              <p className={styles.searching} role="status">{avisoBusqueda}</p>
            )}

            {!selectedInventoryItem && inventoryOptions.length > 0 && (
              <ul className={styles.options} aria-label="Herramientas encontradas">
                {inventoryOptions.map((option) => {
                  return (
                    <li key={option.id}>
                      <Button
                        variant="ghost"
                        fullWidth
                        className={styles.option}
                        disabled={option.yaPedida}
                        onClick={() => {
                          setSelectedInventoryItem(option);
                          setInventoryQuery(`${option.toolName} · ${option.model} · ${option.serialNumber}`);
                          setInventoryOptions([]);
                          setError(null);
                          setErrorField(null);
                        }}
                      >
                        <FotoAlmacen src={option.panoramicPhotoUrl} tipo="herramienta" size={36} />
                        <span className={styles.optionText}>
                          <span className={styles.optionName}>{option.toolName}</span>
                          <span className={styles.optionMeta}>{option.model}</span>
                          <span className={styles.optionMeta}>{option.serialNumber}</span>
                        </span>
                        {option.yaPedida ? (
                          <Badge tone="info" size="sm">Ya la pidieron</Badge>
                        ) : (
                          !inventoryHasPhotos(option) && (
                            <Badge tone="danger" size="sm">Sin fotos en inventario</Badge>
                          )
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedInventoryItem && (
            <div className={styles.selected}>
              <div className={styles.selectedHeader}>
                <div className={styles.selectedText}>
                  <p className={styles.selectedTitle}>{selectedInventoryItem.toolName}</p>
                  <p className={styles.selectedMeta}>{selectedInventoryItem.model}</p>
                  <p className={styles.selectedMeta}>Serie {selectedInventoryItem.serialNumber}</p>
                </div>
                <Button variant="tertiary" size="sm" onClick={clearSelection}>
                  Cambiar
                </Button>
              </div>

              {inventoryHasPhotos(selectedInventoryItem) ? (
                <div className={styles.photoGrid}>
                  <figure className={styles.photoCard}>
                    <div className={styles.previewBox}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={panoramicSrc}
                        alt={`Vista panorámica de ${selectedInventoryItem.toolName}`}
                        className={styles.previewImage}
                      />
                    </div>
                    <figcaption className={styles.photoTitle}>Foto panorámica (inventario)</figcaption>
                  </figure>
                  <figure className={styles.photoCard}>
                    <div className={styles.previewBox}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={serialSrc}
                        alt={`Serie de ${selectedInventoryItem.toolName}`}
                        className={styles.previewImage}
                      />
                    </div>
                    <figcaption className={styles.photoTitle}>Foto de serie / modelo (inventario)</figcaption>
                  </figure>
                </div>
              ) : (
                <Alert tone="danger">
                  Esta herramienta no tiene fotos registradas en inventario. Contacta a operaciones para completar el catálogo.
                </Alert>
              )}
            </div>
          )}
        </FormSection>

        <FormSection
          step={2}
          done={periodReady}
          title="Uso y periodo"
          description="Para qué es, por qué la necesitas y cuándo la devuelves."
          columns={2}
        >
          <Field
            label="¿Para qué es?"
            required
            fullWidth={destino === '' || destino === 'OPERATIVO'}
            error={errorDe('destino')}
            hint="Proyecto, servicio u operativo: así se sabe a qué se carga el préstamo."
          >
            <Select
              id={ids.destino}
              value={destino}
              onChange={(e) => {
                setDestino(e.target.value);
                setProyectoId('');
                setServicioClienteId('');
                setError(null);
                setErrorField(null);
              }}
            >
              <option value="">Elige para qué es</option>
              {DESTINOS.map((d) => (
                <option key={d} value={d}>
                  {ETIQUETA_DESTINO_HERRAMIENTA[d]}
                </option>
              ))}
            </Select>
          </Field>
          {destino === 'PROYECTO' && (
            <Field label="Proyecto" required error={errorDe('proyecto')}>
              <Select
                id={ids.proyecto}
                value={proyectoId}
                onChange={(e) => {
                  setProyectoId(e.target.value);
                  clearFieldError('proyecto');
                }}
              >
                <option value="">
                  {opcionesDestino.proyectos.length ? 'Elige el proyecto' : 'No hay proyectos activos'}
                </option>
                {opcionesDestino.proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {destino === 'SERVICIO' && (
            <Field label="Cliente de servicio" required error={errorDe('servicio')}>
              <Select
                id={ids.servicio}
                value={servicioClienteId}
                onChange={(e) => {
                  setServicioClienteId(e.target.value);
                  clearFieldError('servicio');
                }}
              >
                <option value="">
                  {opcionesDestino.servicios.length ? 'Elige el cliente' : 'Aún no hay clientes de servicio'}
                </option>
                {opcionesDestino.servicios.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label="Actividad"
            optional
            fullWidth
            hint="Déjala vacía si es un préstamo suelto, sin orden de trabajo."
          >
            <Select
              id={ids.activity}
              value={activityId}
              onChange={(e) => setActivityId(e.target.value)}
            >
              <option value="">Sin actividad (préstamo suelto)</option>
              {actividades.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.anNumber} — {a.titulo}
                  {a.client ? ` · ${a.client.name}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Motivo del uso"
            required
            fullWidth
            error={errorDe('reason')}
            hint="Para qué la necesitas en el periodo. Mínimo 10 caracteres."
          >
            <Textarea
              id={ids.reason}
              className={styles.reasonInput}
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                clearFieldError('reason');
              }}
              placeholder="Describe el motivo…"
            />
          </Field>
          <Field label="Inicio" required error={errorDe('startDate')} hint="Día en que la recoges.">
            <DateInput
              id={ids.startDate}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                clearFieldError('startDate');
              }}
            />
          </Field>
          <Field
            label="Devolución esperada"
            required
            error={errorDe('expectedReturnDate')}
            hint="El mismo día o después."
          >
            <DateInput
              id={ids.expectedReturnDate}
              min={startDate || undefined}
              value={expectedReturnDate}
              onChange={(e) => {
                setExpectedReturnDate(e.target.value);
                clearFieldError('expectedReturnDate');
              }}
            />
          </Field>
        </FormSection>
      </div>

      {generalError && (
        <Alert tone="danger" role="alert">
          {generalError}
        </Alert>
      )}
      {success && (
        <Alert tone="success" role="status">
          {success}
        </Alert>
      )}

      <FormFooter className={styles.footer}>
        <Button
          variant="tertiary"
          onClick={() => {
            clearSelection();
            setActivityId('');
            limpiarProposito();
            setReason('');
            setStartDate('');
            setExpectedReturnDate('');
            setError(null);
            setErrorField(null);
            setSuccess(null);
          }}
        >
          Limpiar
        </Button>
        <Button variant="primary" type="submit" loading={loading}>
          {loading ? 'Enviando…' : 'Solicitar herramienta'}
        </Button>
      </FormFooter>
    </form>
  );
};

export default ToolRequestForm;
