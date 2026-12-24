'use client';
import { buildApiUrl, getSocketBaseUrl } from '@/lib/api-base';
import { resolveAssetUrl } from '@/lib/evidence-display';
import React, { useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import AddOutlined from '@mui/icons-material/AddOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import AutorenewOutlined from '@mui/icons-material/AutorenewOutlined';
import HandymanOutlined from '@mui/icons-material/HandymanOutlined';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import AutoFixHighOutlined from '@mui/icons-material/AutoFixHighOutlined';
import { useUser } from './UserContext';
import {
  Alert,
  Button,
  Card,
  CardHead,
  Checkbox,
  EmptyState,
  Field,
  FieldGrid,
  FilterChip,
  FilterChips,
  FormSection,
  Input,
  LinkButton,
  ListFooter,
  ModuleToolbar,
  SearchInput,
  Select,
  SkeletonRows,
  StatusBadge,
} from '@/components/base';
import { FotoAlmacen, claseMono } from '@/components/almacen/PiezasAlmacen';
import styles from './ToolInventoryPanel.module.css';
import { createRealtimeSocket } from '@/lib/realtime-socket';
import EtiquetasHerramientaDialog from '@/components/almacen/EtiquetasHerramientaDialog';
import { completarCodigosHerramientas } from '@/lib/almacen-api';
import { formatApiError } from '@/lib/erp-api';
import { accesoHerramientas } from '@/lib/tools-access';
import { dondeEsta, ordenDeInventario, type Poseedor } from '@/lib/herramientas-api';
import { diaEnMexico } from '@/lib/dia-pactado';
import { contar } from '@/lib/plural';
import { Desplegable, OpcionDeMenu } from '@/components/cotizaciones/desplegable';
import { Persona } from '@/components/cotizaciones/persona';
import Modal from '@/components/ui/Modal';
import { toast } from '@/components/Toast';
import { puedeBorrarDefinitivo } from '@/lib/borrado-definitivo';

interface InventoryItem {
  id: number;
  toolName: string;
  model: string;
  serialNumber: string;
  codigoInterno?: string | null;
  barcode?: string | null;
  panoramicPhotoUrl: string;
  serialPhotoUrl: string;
  status: 'AVAILABLE' | 'ASSIGNED' | 'IN_REPAIR' | 'RETIRED';
  replacements?: { id: number; serialNumber: string; status: string; createdAt: string }[];
  /** Quién la trae (préstamo, kit o apartada); lo manda la API a todo el que puede ver el inventario. */
  poseedor?: Poseedor | null;
}

const STATUS_LABEL: Record<InventoryItem['status'], string> = {
  AVAILABLE: 'Disponible',
  ASSIGNED: 'Asignada',
  IN_REPAIR: 'En reparación',
  RETIRED: 'Retirada',
};

type FiltroEstado = 'todas' | InventoryItem['status'];

type ToolInventoryPanelProps = {
  /** Búsqueda con que abre (la búsqueda rápida manda aquí el nombre de la herramienta). */
  busquedaInicial?: string;
  /** Abre ya desplegado el alta («Nueva herramienta» desde el alta de artículo). */
  abrirAlta?: boolean;
  /** Portada: solo los primeros renglones, sin buscador ni filtros, con un enlace a la lista completa. */
  onVerTodo?: () => void;
  /** Algo cambió en el inventario: las cifras de arriba se vuelven a leer. */
  onCambio?: () => void;
};

/** Cuántos renglones enseña la portada antes de «Ver todo». */
const A_LA_VISTA = 5;

const ToolInventoryPanel: React.FC<ToolInventoryPanelProps> = ({ busquedaInicial = '', abrirAlta = false, onVerTodo, onCambio }) => {
  const { user } = useUser();
  const hoy = diaEnMexico();
  const compacto = Boolean(onVerTodo);
  // Quien solo consulta ve todo sin un solo botón que la API le niegue.
  const { inventariar } = accesoHerramientas(user);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [query, setQuery] = useState(busquedaInicial);
  const [includeRetired, setIncludeRetired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [toolName, setToolName] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [panoramicPhotoUrl, setPanoramicPhotoUrl] = useState('');
  const [serialPhotoUrl, setSerialPhotoUrl] = useState('');
  const [panoramicPhotoFile, setPanoramicPhotoFile] = useState<File | null>(null);
  const [serialPhotoFile, setSerialPhotoFile] = useState<File | null>(null);
  const [panoramicPhotoPreview, setPanoramicPhotoPreview] = useState<string | null>(null);
  const [serialPhotoPreview, setSerialPhotoPreview] = useState<string | null>(null);
  const [dragOverCreate, setDragOverCreate] = useState<'panoramic' | 'serial' | null>(null);
  const [dragOverReplace, setDragOverReplace] = useState<'panoramic' | 'serial' | null>(null);
  const createPanoramicInputRef = useRef<HTMLInputElement>(null);
  const createSerialInputRef = useRef<HTMLInputElement>(null);
  const replacePanoramicInputRef = useRef<HTMLInputElement>(null);
  const replaceSerialInputRef = useRef<HTMLInputElement>(null);

  const [replacementTarget, setReplacementTarget] = useState<InventoryItem | null>(null);
  const [replacementModel, setReplacementModel] = useState('');
  const [replacementSerialNumber, setReplacementSerialNumber] = useState('');
  const [replacementRetiredReason, setReplacementRetiredReason] = useState('Equipo dañado o no funcional');
  const [replacementPanoramicPhotoUrl, setReplacementPanoramicPhotoUrl] = useState('');
  const [replacementSerialPhotoUrl, setReplacementSerialPhotoUrl] = useState('');
  const [replacementPanoramicPhotoFile, setReplacementPanoramicPhotoFile] = useState<File | null>(null);
  const [replacementSerialPhotoFile, setReplacementSerialPhotoFile] = useState<File | null>(null);
  const [replacementPanoramicPhotoPreview, setReplacementPanoramicPhotoPreview] = useState<string | null>(null);
  const [replacementSerialPhotoPreview, setReplacementSerialPhotoPreview] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [editTarget, setEditTarget] = useState<InventoryItem | null>(null);
  const [editModel, setEditModel] = useState('');
  const [editSerial, setEditSerial] = useState('');
  const [editStatus, setEditStatus] = useState<InventoryItem['status']>('AVAILABLE');
  const [editSaving, setEditSaving] = useState(false);
  // Etiquetas: las marcadas para imprimir juntas y las que están en el diálogo.
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [porEtiquetar, setPorEtiquetar] = useState<InventoryItem[] | null>(null);

  // Presentación: filtro por estado y alta plegada.
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstado>('todas');
  const [altaAbierta, setAltaAbierta] = useState(abrirAlta);
  // «Elegir para imprimir»: las casillas solo estorban cuando no se está imprimiendo.
  const [eligiendo, setEligiendo] = useState(false);
  // «Completar códigos»: confirmación ligera en línea y la llamada en curso.
  const [confirmarCodigos, setConfirmarCodigos] = useState(false);
  const [completando, setCompletando] = useState(false);

  useEffect(() => {
    return () => {
      if (panoramicPhotoPreview) URL.revokeObjectURL(panoramicPhotoPreview);
      if (serialPhotoPreview) URL.revokeObjectURL(serialPhotoPreview);
      if (replacementPanoramicPhotoPreview) URL.revokeObjectURL(replacementPanoramicPhotoPreview);
      if (replacementSerialPhotoPreview) URL.revokeObjectURL(replacementSerialPhotoPreview);
    };
  }, [panoramicPhotoPreview, serialPhotoPreview, replacementPanoramicPhotoPreview, replacementSerialPhotoPreview]);

  const setCreateFile = (type: 'panoramic' | 'serial', file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Solo se permiten imágenes');
      return;
    }

    const preview = URL.createObjectURL(file);
    if (type === 'panoramic') {
      if (panoramicPhotoPreview) URL.revokeObjectURL(panoramicPhotoPreview);
      setPanoramicPhotoFile(file);
      setPanoramicPhotoPreview(preview);
    } else {
      if (serialPhotoPreview) URL.revokeObjectURL(serialPhotoPreview);
      setSerialPhotoFile(file);
      setSerialPhotoPreview(preview);
    }

    setError(null);
  };

  const setReplacementFile = (type: 'panoramic' | 'serial', file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Solo se permiten imágenes');
      return;
    }

    const preview = URL.createObjectURL(file);
    if (type === 'panoramic') {
      if (replacementPanoramicPhotoPreview) URL.revokeObjectURL(replacementPanoramicPhotoPreview);
      setReplacementPanoramicPhotoFile(file);
      setReplacementPanoramicPhotoPreview(preview);
    } else {
      if (replacementSerialPhotoPreview) URL.revokeObjectURL(replacementSerialPhotoPreview);
      setReplacementSerialPhotoFile(file);
      setReplacementSerialPhotoPreview(preview);
    }

    setError(null);
  };

  const fetchItems = async (opts?: { background?: boolean }) => {
    if (!user?.token) return;
    if (!opts?.background) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (includeRetired) params.set('includeRetired', 'true');

      const response = await fetch(buildApiUrl(`tool-requests/inventory?${params.toString()}`), {
        headers: { Authorization: `Bearer ${user.token}` },
      });

      if (!response.ok) throw new Error('No se pudo cargar inventario');
      const payload = await response.json();
      setItems(Array.isArray(payload) ? payload : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido');
    } finally {
      if (!opts?.background) setLoading(false);
    }
  };

  useEffect(() => {
    const background = items.length > 0;
    void fetchItems(background ? { background: true } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch al cambiar filtros; background si ya hay filas
  }, [user?.token, query, includeRetired]);

  useEffect(() => {
    if (!user?.token) return;

    const socketUrl = getSocketBaseUrl();
    const socket: Socket = createRealtimeSocket(socketUrl, { transports: ['polling', 'websocket'] });
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void fetchItems({ background: true });
      }, 250);
    };

    socket.on('entity:updated', (payload: { model?: string }) => {
      if (!payload?.model) return;
      if (['ToolInventoryItem', 'ToolRequest', 'ToolKitAssignment'].includes(payload.model)) {
        scheduleRefresh();
      }
    });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.disconnect();
    };
  }, [user?.token, query, includeRetired]);

  /**
   * Archivo ZPL para una impresora Zebra. La etiqueta de todos los días ya no pasa por
   * aquí: se imprime desde el navegador (`EtiquetasHerramientaDialog`), con su código
   * de barras de verdad, en la impresora de etiquetas que tenga el equipo.
   */
  const descargarZpl = async (item: InventoryItem) => {
    if (!user?.token) return;
    try {
      const res = await fetch(buildApiUrl(`tool-requests/inventory/${item.id}/label?format=zpl`), { headers: { Authorization: `Bearer ${user.token}` } });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiqueta-${item.codigoInterno || item.serialNumber}.zpl`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar la etiqueta');
    }
  };

  /** Guarda el código de etiqueta a las que no lo tienen; avisa cuántas revisó y completó. */
  const completarCodigos = async () => {
    if (!user?.token) return;
    setCompletando(true);
    try {
      const r = await completarCodigosHerramientas(user.token);
      const errores = r.errores?.length ?? 0;
      const texto = `Códigos: ${r.revisadas} revisadas · ${r.completadas} completadas${errores ? ` · ${errores} con error` : ''}`;
      if (errores) toast.warning(texto);
      else toast.success(texto);
      setConfirmarCodigos(false);
      await fetchItems({ background: true });
    } catch (err) {
      toast.error(formatApiError(err, 'No se pudieron completar los códigos'));
    } finally {
      setCompletando(false);
    }
  };

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.token) return;

    try {
      const formData = new FormData();
      formData.append('toolName', toolName);
      formData.append('model', model);
      formData.append('serialNumber', serialNumber);
      if (panoramicPhotoUrl) formData.append('panoramicPhotoUrl', panoramicPhotoUrl);
      if (serialPhotoUrl) formData.append('serialPhotoUrl', serialPhotoUrl);
      if (panoramicPhotoFile) formData.append('panoramicPhoto', panoramicPhotoFile);
      if (serialPhotoFile) formData.append('serialPhoto', serialPhotoFile);

      const response = await fetch(buildApiUrl('tool-requests/inventory'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'No se pudo guardar la herramienta');
      }

      setToolName('');
      setModel('');
      setSerialNumber('');
      setPanoramicPhotoUrl('');
      setSerialPhotoUrl('');
      setPanoramicPhotoFile(null);
      setSerialPhotoFile(null);
      if (panoramicPhotoPreview) URL.revokeObjectURL(panoramicPhotoPreview);
      if (serialPhotoPreview) URL.revokeObjectURL(serialPhotoPreview);
      setPanoramicPhotoPreview(null);
      setSerialPhotoPreview(null);
      if (createPanoramicInputRef.current) createPanoramicInputRef.current.value = '';
      if (createSerialInputRef.current) createSerialInputRef.current.value = '';
      setAltaAbierta(false);
      toast.success(`${toolName.trim()} quedó en el inventario`);
      await fetchItems();
      onCambio?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido');
    }
  };

  const startEdit = (item: InventoryItem) => {
    setEditTarget(item);
    setEditModel(item.model);
    setEditSerial(item.serialNumber);
    setEditStatus(item.status);
    setError(null);
  };

  // Borrar para siempre: solo el nivel alto (Adam, 20-12-2026). Iván retira o reemplaza, no borra.
  const puedeBorrar = puedeBorrarDefinitivo(user);
  const [borrando, setBorrando] = useState(false);
  const borrarHerramienta = async () => {
    if (!user?.token || !editTarget || !puedeBorrar) return;
    const ok = window.confirm(
      `¿Borrar ${editTarget.toolName} (${editTarget.serialNumber}) para siempre? Se va de la base con sus asignaciones. Si solo ya no sirve, márcala «Retirada».`,
    );
    if (!ok) return;
    setBorrando(true);
    try {
      const res = await fetch(buildApiUrl(`tool-requests/inventory/${editTarget.id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (!res.ok) throw new Error(formatApiError(await res.text().catch(() => ''), `HTTP ${res.status}`));
      toast.success('Herramienta borrada');
      setEditTarget(null);
      await fetchItems();
      onCambio?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar');
    } finally {
      setBorrando(false);
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.token || !editTarget) return;
    setEditSaving(true);
    try {
      const res = await fetch(buildApiUrl(`tool-requests/inventory/${editTarget.id}`), {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: editModel.trim() || editTarget.model,
          serialNumber: editSerial.trim() || editTarget.serialNumber,
          status: editStatus,
        }),
      });
      if (!res.ok) throw new Error(formatApiError(await res.text().catch(() => ''), 'No se pudo guardar el cambio'));
      setEditTarget(null);
      await fetchItems();
      onCambio?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al editar');
    } finally {
      setEditSaving(false);
    }
  };

  const startReplacement = (item: InventoryItem) => {
    setReplacementTarget(item);
    setReplacementModel(item.model);
    setReplacementSerialNumber('');
    setReplacementRetiredReason('Equipo dañado o no funcional');
    setReplacementPanoramicPhotoUrl(item.panoramicPhotoUrl || '');
    setReplacementSerialPhotoUrl(item.serialPhotoUrl || '');
    if (replacementPanoramicPhotoPreview) URL.revokeObjectURL(replacementPanoramicPhotoPreview);
    if (replacementSerialPhotoPreview) URL.revokeObjectURL(replacementSerialPhotoPreview);
    setReplacementPanoramicPhotoFile(null);
    setReplacementSerialPhotoFile(null);
    setReplacementPanoramicPhotoPreview(null);
    setReplacementSerialPhotoPreview(null);
    if (replacePanoramicInputRef.current) replacePanoramicInputRef.current.value = '';
    if (replaceSerialInputRef.current) replaceSerialInputRef.current.value = '';
    setError(null);
  };

  const submitReplacement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.token || !replacementTarget) return;
    if (!replacementSerialNumber.trim()) {
      setError('Debes indicar el número de serie del reemplazo');
      return;
    }

    setReplacing(true);
    try {
      const formData = new FormData();
      formData.append('toolName', replacementTarget.toolName);
      formData.append('model', replacementModel.trim() || replacementTarget.model);
      formData.append('serialNumber', replacementSerialNumber.trim());
      if (replacementPanoramicPhotoUrl.trim()) formData.append('panoramicPhotoUrl', replacementPanoramicPhotoUrl.trim());
      if (replacementSerialPhotoUrl.trim()) formData.append('serialPhotoUrl', replacementSerialPhotoUrl.trim());
      if (replacementPanoramicPhotoFile) formData.append('panoramicPhoto', replacementPanoramicPhotoFile);
      if (replacementSerialPhotoFile) formData.append('serialPhoto', replacementSerialPhotoFile);
      if (replacementRetiredReason.trim()) formData.append('retiredReason', replacementRetiredReason.trim());

      const response = await fetch(buildApiUrl(`tool-requests/inventory/${replacementTarget.id}/replace`), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
        body: formData,
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'No se pudo reemplazar la herramienta');
      }

      setReplacementTarget(null);
      await fetchItems();
      onCambio?.();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido');
    } finally {
      setReplacing(false);
    }
  };

  const counts = {
    total: items.length,
    available: items.filter((i) => i.status === 'AVAILABLE').length,
    assigned: items.filter((i) => i.status === 'ASSIGNED').length,
    inRepair: items.filter((i) => i.status === 'IN_REPAIR').length,
    retired: items.filter((i) => i.status === 'RETIRED').length,
  };
  // El filtro por estado es de la vista; la búsqueda y «Ver retiradas» van a la API.
  const filas = (estadoFiltro === 'todas' ? [...items] : items.filter((i) => i.status === estadoFiltro)).sort(
    (a, b) => ordenDeInventario(a.status, a.poseedor) - ordenDeInventario(b.status, b.poseedor) || a.toolName.localeCompare(b.toolName, 'es'),
  );
  const visibles = compacto ? filas.slice(0, A_LA_VISTA) : filas;
  // Solo cuentan las que siguen a la vista: un filtro no deja etiquetas «fantasma».
  const seleccionadas = filas.filter((i) => seleccion.includes(i.id));
  const alternarFiltro = (f: FiltroEstado) => setEstadoFiltro((actual) => (actual === f ? 'todas' : f));

  /**
   * Una zona de soltar tiene que ser un botón de verdad: el `div` con
   * `onClick` que había antes no llegaba con el tabulador ni se anunciaba.
   * De paso desaparece el botón «Elegir» que vivía dentro: toda la zona lo es.
   */
  const zonaFoto = (opciones: {
    etiqueta: string;
    activa: boolean;
    inputRef: React.RefObject<HTMLInputElement | null>;
    archivo: File | null;
    preview: string | null;
    onDragOver: () => void;
    onDragLeave: () => void;
    onFile: (file: File) => void;
  }) => (
    <div className={styles.zona}>
      <button
        type="button"
        onDragOver={(e) => {
          e.preventDefault();
          opciones.onDragOver();
        }}
        onDragLeave={opciones.onDragLeave}
        onDrop={(e) => {
          e.preventDefault();
          opciones.onDragLeave();
          const file = e.dataTransfer.files?.[0];
          if (file) opciones.onFile(file);
        }}
        onClick={() => opciones.inputRef.current?.click()}
        className={`${styles.dropzone} ${opciones.activa ? styles.dropzoneActive : ''}`}
      >
        {opciones.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={opciones.preview} alt="" className={styles.previewImage} />
        ) : (
          <span className={styles.dropzoneIcono} aria-hidden="true">
            <HandymanOutlined fontSize="small" />
          </span>
        )}
        <span className={styles.dropzoneTexto}>
          <span className={styles.dropzoneLabel}>{opciones.etiqueta}</span>
          <span className={styles.dropzoneHint}>{opciones.archivo ? opciones.archivo.name : 'Arrastra una imagen o haz clic'}</span>
        </span>
      </button>
      <input
        ref={opciones.inputRef}
        type="file"
        accept="image/*"
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) opciones.onFile(file);
        }}
      />
    </div>
  );

  // Lo que alguien trae se recibe o se quita del kit; cambiarle el estado a mano lo dejaría en dos lugares.
  // Una pieza de kit en reparación sí se mueve a mano: al marcarla «Disponible» vuelve al kit de su dueño.
  const kitEnReparacion = editTarget?.poseedor?.tipo === 'KIT' && editTarget.status === 'IN_REPAIR';
  const laTraeAlguien = editTarget?.poseedor?.tipo === 'PRESTAMO' || (editTarget?.poseedor?.tipo === 'KIT' && !kitEnReparacion);
  const buscando = query.trim().length > 0;
  // Sin herramientas no hay nada que esconder: el alta se enseña sola.
  const mostrarAlta = inventariar && !compacto && (altaAbierta || (!loading && items.length === 0 && !buscando && !error));
  const cargandoLista = loading && items.length === 0;

  /** Lo que se le hace a una herramienta, en el «⋯» de su renglón. */
  const menuDe = (item: InventoryItem) => (
    <Desplegable boton={<MoreHorizRounded fontSize="small" />} etiqueta={`Más opciones de ${item.toolName}`} claseBoton={styles.mas}>
      {(cerrar) => {
        const con = (accion: () => void) => () => {
          cerrar();
          accion();
        };
        return (
          <>
            <OpcionDeMenu icono={<EditOutlined fontSize="small" />} onClick={con(() => startEdit(item))}>
              Editar
            </OpcionDeMenu>
            <OpcionDeMenu icono={<AutorenewOutlined fontSize="small" />} onClick={con(() => startReplacement(item))}>
              Reemplazar por otra
            </OpcionDeMenu>
            <OpcionDeMenu icono={<PrintOutlined fontSize="small" />} onClick={con(() => setPorEtiquetar([item]))}>
              Imprimir etiqueta
            </OpcionDeMenu>
            <OpcionDeMenu icono={<FileDownloadOutlined fontSize="small" />} onClick={con(() => void descargarZpl(item))}>
              Etiqueta para impresora Zebra
            </OpcionDeMenu>
          </>
        );
      }}
    </Desplegable>
  );

  return (
    <div className={styles.wrapper}>
      {mostrarAlta && (
        // Si el alta se abre sola (no hay herramientas) va DESPUÉS de la lista: arriba empujaba la lista 700 px al llegar la respuesta.
        <form onSubmit={createItem} className={altaAbierta ? undefined : styles.altaAutomatica}>
          <FormSection
            title="Dar de alta una herramienta"
            description="Nombre, modelo, serie y las dos fotos: así se reconoce al entregarla y al recibirla."
            actions={
              altaAbierta ? (
                <Button size="sm" variant="ghost" onClick={() => setAltaAbierta(false)}>
                  Ocultar
                </Button>
              ) : undefined
            }
          >
            <div className={styles.formCuerpo}>
              <FieldGrid columns={3}>
                <Field label="Herramienta" required>
                  <Input value={toolName} onChange={(e) => setToolName(e.target.value)} />
                </Field>
                <Field label="Modelo" required>
                  <Input value={model} onChange={(e) => setModel(e.target.value)} />
                </Field>
                <Field label="Número de serie" required hint="El que trae grabado el equipo">
                  <Input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
                </Field>
              </FieldGrid>

              <div className={styles.fieldsGrid}>
                {zonaFoto({
                  etiqueta: 'Foto del equipo completo',
                  activa: dragOverCreate === 'panoramic',
                  inputRef: createPanoramicInputRef,
                  archivo: panoramicPhotoFile,
                  preview: panoramicPhotoPreview,
                  onDragOver: () => setDragOverCreate('panoramic'),
                  onDragLeave: () => setDragOverCreate((current) => (current === 'panoramic' ? null : current)),
                  onFile: (file) => setCreateFile('panoramic', file),
                })}
                {zonaFoto({
                  etiqueta: 'Foto del número de serie',
                  activa: dragOverCreate === 'serial',
                  inputRef: createSerialInputRef,
                  archivo: serialPhotoFile,
                  preview: serialPhotoPreview,
                  onDragOver: () => setDragOverCreate('serial'),
                  onDragLeave: () => setDragOverCreate((current) => (current === 'serial' ? null : current)),
                  onFile: (file) => setCreateFile('serial', file),
                })}
              </div>

              <details className={styles.urlDetails}>
                <summary className={styles.urlSummary}>Las fotos ya están en la web</summary>
                <FieldGrid>
                  <Field label="Dirección de la foto del equipo" optional>
                    <Input value={panoramicPhotoUrl} onChange={(e) => setPanoramicPhotoUrl(e.target.value)} />
                  </Field>
                  <Field label="Dirección de la foto de la serie" optional>
                    <Input value={serialPhotoUrl} onChange={(e) => setSerialPhotoUrl(e.target.value)} />
                  </Field>
                </FieldGrid>
              </details>

              <div className={styles.formActions}>
                <Button type="submit" variant="primary" iconStart={<AddOutlined fontSize="small" />}>
                  Agregar herramienta
                </Button>
              </div>
            </div>
          </FormSection>
        </form>
      )}

      {editTarget && (
        <Modal open size="lg" title={`Editar ${editTarget.toolName}`} onClose={() => setEditTarget(null)}>
          <form onSubmit={submitEdit}>
            <div className={styles.formCuerpo}>
              <FieldGrid>
                <Field label="Modelo">
                  <Input value={editModel} onChange={(e) => setEditModel(e.target.value)} />
                </Field>
                <Field label="Número de serie">
                  <Input value={editSerial} onChange={(e) => setEditSerial(e.target.value)} />
                </Field>
                <Field
                  label="Dónde está"
                  fullWidth
                  hint={
                    laTraeAlguien
                      ? `La trae ${editTarget.poseedor?.persona.nombre}: ${editTarget.poseedor?.tipo === 'KIT' ? 'es de su kit, regrésala desde «Kits»' : 'recíbela en «Préstamos»'} y aquí cambia sola.`
                      : kitEnReparacion
                        ? `Ya reparada, elige «${STATUS_LABEL.AVAILABLE}» y vuelve al kit de ${editTarget.poseedor?.persona.nombre}.`
                      : '«Retirada» la saca del inventario activo'
                  }
                >
                  <Select disabled={laTraeAlguien} value={editStatus} onChange={(e) => setEditStatus(e.target.value as InventoryItem['status'])}>
                    {(Object.keys(STATUS_LABEL) as InventoryItem['status'][]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </FieldGrid>
              {error ? (
                <Alert tone="danger" role="alert">
                  {error}
                </Alert>
              ) : null}
              <div className={`${styles.formActions} ${styles.formActionsLinea}`}>
                {puedeBorrar ? (
                  <Button type="button" variant="danger" loading={borrando} onClick={() => void borrarHerramienta()}>
                    Borrar para siempre
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" loading={editSaving}>
                  Guardar cambios
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {replacementTarget && (
        <Modal
          open
          size="lg"
          title={`Reemplazar ${replacementTarget.toolName}`}
          description={`Se retira la serie ${replacementTarget.serialNumber} y entra una nueva en su lugar.`}
          dirty={Boolean(replacementSerialNumber || replacementPanoramicPhotoFile || replacementSerialPhotoFile)}
          onClose={() => {
            if (!replacing) setReplacementTarget(null);
          }}
        >
          <form onSubmit={submitReplacement}>
            <div className={styles.formCuerpo}>
              <FieldGrid>
                <Field label="Modelo que entra">
                  <Input value={replacementModel} onChange={(e) => setReplacementModel(e.target.value)} />
                </Field>
                <Field label="Serie que entra" required>
                  <Input value={replacementSerialNumber} onChange={(e) => setReplacementSerialNumber(e.target.value)} />
                </Field>
                <Field label="Por qué se retira la anterior" fullWidth hint="Queda en el historial de la herramienta">
                  <Input value={replacementRetiredReason} onChange={(e) => setReplacementRetiredReason(e.target.value)} />
                </Field>
              </FieldGrid>

              <div className={styles.fieldsGrid}>
                {zonaFoto({
                  etiqueta: 'Foto del equipo que entra',
                  activa: dragOverReplace === 'panoramic',
                  inputRef: replacePanoramicInputRef,
                  archivo: replacementPanoramicPhotoFile,
                  preview: replacementPanoramicPhotoPreview,
                  onDragOver: () => setDragOverReplace('panoramic'),
                  onDragLeave: () => setDragOverReplace((current) => (current === 'panoramic' ? null : current)),
                  onFile: (file) => setReplacementFile('panoramic', file),
                })}
                {zonaFoto({
                  etiqueta: 'Foto de la serie que entra',
                  activa: dragOverReplace === 'serial',
                  inputRef: replaceSerialInputRef,
                  archivo: replacementSerialPhotoFile,
                  preview: replacementSerialPhotoPreview,
                  onDragOver: () => setDragOverReplace('serial'),
                  onDragLeave: () => setDragOverReplace((current) => (current === 'serial' ? null : current)),
                  onFile: (file) => setReplacementFile('serial', file),
                })}
              </div>

              <details className={styles.urlDetails}>
                <summary className={styles.urlSummary}>Las fotos ya están en la web</summary>
                <FieldGrid>
                  <Field label="Dirección de la foto del equipo" optional>
                    <Input value={replacementPanoramicPhotoUrl} onChange={(e) => setReplacementPanoramicPhotoUrl(e.target.value)} />
                  </Field>
                  <Field label="Dirección de la foto de la serie" optional>
                    <Input value={replacementSerialPhotoUrl} onChange={(e) => setReplacementSerialPhotoUrl(e.target.value)} />
                  </Field>
                </FieldGrid>
              </details>

              {error ? (
                <Alert tone="danger" role="alert">
                  {error}
                </Alert>
              ) : null}
              <div className={`${styles.formActions} ${styles.formActionsLinea}`}>
                <Button type="button" variant="ghost" onClick={() => setReplacementTarget(null)} disabled={replacing}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" loading={replacing}>
                  Guardar reemplazo
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      <Card aria-label="Inventario de herramientas" className={styles.tarjeta}>
        <CardHead
          title="Inventario"
          subtitle={compacto ? 'Lo prestado, arriba' : 'Lo prestado, arriba. Cada una con su foto, su código y quién la trae.'}
          actions={
            compacto ? (
              <LinkButton onClick={onVerTodo}>{items.length > A_LA_VISTA ? `Ver las ${items.length}` : 'Ver el inventario'}</LinkButton>
            ) : inventariar && items.length > 0 ? (
              eligiendo ? (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEligiendo(false);
                      setSeleccion([]);
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setSeleccion(seleccionadas.length === filas.length ? [] : filas.map((f) => f.id))}>
                    {seleccionadas.length === filas.length ? 'Quitar todas' : 'Elegir todas'}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    iconStart={<PrintOutlined fontSize="small" />}
                    disabled={seleccionadas.length === 0}
                    onClick={() => setPorEtiquetar(seleccionadas)}
                  >
                    {seleccionadas.length === 0 ? 'Imprimir etiquetas' : `Imprimir ${contar(seleccionadas.length, 'etiqueta')}`}
                  </Button>
                </>
              ) : (
                <Desplegable boton={<MoreHorizRounded fontSize="small" />} etiqueta="Más opciones del inventario" claseBoton={styles.mas}>
                  {(cerrar) => (
                    <>
                      <OpcionDeMenu
                        icono={<PrintOutlined fontSize="small" />}
                        onClick={() => {
                          cerrar();
                          setEligiendo(true);
                        }}
                      >
                        Imprimir etiquetas
                      </OpcionDeMenu>
                      <OpcionDeMenu
                        icono={<AutoFixHighOutlined fontSize="small" />}
                        onClick={() => {
                          cerrar();
                          setConfirmarCodigos(true);
                        }}
                      >
                        Completar códigos
                      </OpcionDeMenu>
                    </>
                  )}
                </Desplegable>
              )
            ) : undefined
          }
        />

        {confirmarCodigos && (
          <div className={styles.aviso}>
            <Alert
              tone="info"
              title="¿Completar los códigos de etiqueta?"
              action={
                <span className={styles.avisoAcciones}>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmarCodigos(false)} disabled={completando}>
                    Cancelar
                  </Button>
                  <Button size="sm" variant="tonal" loading={completando} onClick={() => void completarCodigos()}>
                    Completar
                  </Button>
                </span>
              }
            >
              Se guarda el código a las herramientas que se dieron de alta sin él. Las que ya tienen código no cambian.
            </Alert>
          </div>
        )}

        {compacto ? null : (
          <ModuleToolbar
            search={
              <SearchInput
                autoFocus
                placeholder="Nombre, serie o código"
                aria-label="Buscar por herramienta, modelo, serie o código"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            }
            chips={
              items.length > 0 ? (
                <FilterChips ariaLabel="Estado de las herramientas">
                  <FilterChip active={estadoFiltro === 'todas'} count={counts.total} onClick={() => setEstadoFiltro('todas')}>
                    Todas
                  </FilterChip>
                  <FilterChip active={estadoFiltro === 'AVAILABLE'} count={counts.available} dot="success" onClick={() => alternarFiltro('AVAILABLE')}>
                    Disponibles
                  </FilterChip>
                  <FilterChip active={estadoFiltro === 'ASSIGNED'} count={counts.assigned} dot="info" onClick={() => alternarFiltro('ASSIGNED')}>
                    Asignadas
                  </FilterChip>
                  <FilterChip active={estadoFiltro === 'IN_REPAIR'} count={counts.inRepair} dot="warning" onClick={() => alternarFiltro('IN_REPAIR')}>
                    En reparación
                  </FilterChip>
                  {includeRetired && (
                    <FilterChip active={estadoFiltro === 'RETIRED'} count={counts.retired} dot="neutral" onClick={() => alternarFiltro('RETIRED')}>
                      Retiradas
                    </FilterChip>
                  )}
                </FilterChips>
              ) : undefined
            }
            end={
              <Checkbox
                label="Ver retiradas"
                checked={includeRetired}
                onChange={(e) => {
                  setIncludeRetired(e.target.checked);
                  if (!e.target.checked && estadoFiltro === 'RETIRED') setEstadoFiltro('todas');
                }}
              />
            }
          />
        )}

        {error && !editTarget && !replacementTarget && (
          <div className={styles.aviso}>
            <Alert
              tone="danger"
              role="alert"
              action={
                <Button size="sm" variant="secondary" onClick={() => void fetchItems()}>
                  Reintentar
                </Button>
              }
            >
              {error}
            </Alert>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className={styles.carga}>
            <SkeletonRows rows={5} label="Cargando herramientas" />
          </div>
        ) : items.length === 0 ? (
          // «No hay nada» y «el filtro no encuentra nada» no son lo mismo:
          // el primero pide dar de alta, el segundo pide cambiar la búsqueda.
          buscando ? (
            <EmptyState
              size="compact"
              tone="neutral"
              title={`Ninguna herramienta coincide con «${query.trim()}»`}
              description="Se busca por nombre, modelo, número de serie y código de la etiqueta. Prueba con una parte del texto."
              action={
                <Button size="sm" variant="secondary" onClick={() => setQuery('')}>
                  Quitar la búsqueda
                </Button>
              }
            />
          ) : includeRetired ? (
            <EmptyState
              size="compact"
              icon={<HandymanOutlined />}
              title="Todavía no hay ninguna herramienta"
              description={
                inventariar && !compacto
                  ? 'Da de alta la primera abajo: nombre, modelo, serie y las dos fotos.'
                  : 'Cuando almacén dé de alta la primera, aparece aquí.'
              }
            />
          ) : (
            <EmptyState
              size="compact"
              icon={<HandymanOutlined />}
              title="Ninguna herramienta activa"
              description={
                inventariar && !compacto
                  ? 'Puede que todas estén retiradas. Marca «Ver retiradas» para comprobarlo, o da una de alta abajo.'
                  : 'Aún no hay ninguna dada de alta, o todas están retiradas.'
              }
            />
          )
        ) : filas.length === 0 ? (
          <EmptyState
            size="compact"
            tone="neutral"
            title="Ninguna herramienta en ese estado"
            action={
              <Button size="sm" variant="secondary" onClick={() => setEstadoFiltro('todas')}>
                Ver todas
              </Button>
            }
          />
        ) : (
          <ul className={styles.lista} data-eligiendo={eligiendo ? '' : undefined}>
            {visibles.map((item) => {
              const donde = dondeEsta(item.status, item.poseedor, hoy);
              const reemplazos = item.replacements?.length ?? 0;
              const p = item.poseedor;
              return (
                <li key={item.id} className={styles.fila}>
                  {eligiendo ? (
                    <Checkbox
                      label={<span className="ui-sr-only">Imprimir la etiqueta de {item.toolName}</span>}
                      checked={seleccion.includes(item.id)}
                      onChange={(e) => setSeleccion((ids) => (e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id)))}
                    />
                  ) : null}
                  <FotoAlmacen
                    src={item.panoramicPhotoUrl}
                    tipo="herramienta"
                    size={40}
                    href={resolveAssetUrl(item.panoramicPhotoUrl) || null}
                    alt={`${item.toolName}, equipo completo`}
                  />
                  <span className={styles.celdaTexto}>
                    <span className={styles.nombre}>
                      {item.toolName} {item.model}
                    </span>
                    <span className={styles.meta}>
                      {item.codigoInterno ? <code className={claseMono}>{item.codigoInterno}</code> : null}
                      {item.codigoInterno ? ' · ' : null}
                      {item.serialPhotoUrl ? (
                        <a href={resolveAssetUrl(item.serialPhotoUrl)} target="_blank" rel="noreferrer" title="Ver la foto de la serie">
                          serie {item.serialNumber}
                        </a>
                      ) : (
                        `serie ${item.serialNumber}`
                      )}
                      {reemplazos > 0 ? ` · ${contar(reemplazos, 'reemplazo')}` : null}
                    </span>
                  </span>
                  <span className={styles.quien}>
                    {p ? (
                      <>
                        <Persona nombre={p.persona.nombre} avatarUrl={p.persona.avatarUrl} tam={28} />
                        <span>
                          {p.persona.nombre}
                          {p.para?.nombre ? <small>{p.para.nombre}</small> : null}
                        </span>
                      </>
                    ) : item.status === 'AVAILABLE' ? (
                      <span>En almacén</span>
                    ) : null}
                  </span>
                  <StatusBadge label={donde.texto} tone={donde.tono} size="sm" dot className={styles.estado} />
                  {inventariar && !compacto && !eligiendo ? menuDe(item) : null}
                </li>
              );
            })}
          </ul>
        )}

        {!compacto && filas.length > 0 && <ListFooter total={filas.length} unit={filas.length === 1 ? 'herramienta' : 'herramientas'} />}
      </Card>

      <EtiquetasHerramientaDialog herramientas={porEtiquetar} onClose={() => setPorEtiquetar(null)} />
    </div>
  );
};

export default ToolInventoryPanel;
