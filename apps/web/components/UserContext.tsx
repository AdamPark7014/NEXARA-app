"use client";
import { consumeHandoffParam } from '@/lib/cross-panel-handoff';
import { consumeFreshLoginIntent, isBrowserLoginPath } from '@/lib/tab-session';
import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { debeRenovarSesion } from '@/lib/sesion-renovar';
import { clearActivePanel } from '@/lib/panel-routing';
import { isCapacitorNative } from '@/lib/capacitor-env';
import { buildApiUrl } from '@/lib/api-base';
import { getSharedCookie, deleteSharedCookie, setSharedCookie, SHARED_COOKIE_KEYS } from '@/lib/shared-cookies';

export interface User {
	id: number;
	nombre: string;
	email: string;
	role: string;
	roleId?: number;
	orgRoleKey?: string | null;
	/** RBAC v2 — clave normalizada (super_admin, ceo, dir_admin, vendedor, …) */
	roleKey?: string | null;
	/** Overrides de menú por módulo (IAM). */
	moduleAccess?: Record<string, string> | null;
	/** Accesos por persona (`User.accesos`): «Ver precios», «También vende»… */
	accesos?: string[];
	nivelAutoridad?: number;
	roleFlags?: {
		accesoConsole?: boolean;
		accesoConsoleAdmin?: boolean;
		accesoActividades?: boolean;
		accesoEvidencias?: boolean;
		accesoViaticos?: boolean;
		accesoVehiculos?: boolean;
		accesoAsistencia?: boolean;
		accesoGps?: boolean;
		accesoGestionUsuarios?: boolean;
		accesoGestionWeb?: boolean;
		accesoGestionCvs?: boolean;
		accesoPanelVentas?: boolean;
		accesoContabilidad?: boolean;
		accesoCotizaciones?: boolean;
		accesoInventario?: boolean;
		accesoCompras?: boolean;
		accesoMantenimiento?: boolean;
		accesoDocumentos?: boolean;
		accesoAuditoria?: boolean;
		accesoBI?: boolean;
		accesoBanca?: boolean;
		accesoMultas?: boolean;
		accesoClientes?: boolean;
		accesoLunchBreaks?: boolean;
		accesoRRHH?: boolean;
		accesoCatalogo?: boolean;
	};
	department: string;
	departmentId: number;
	/**
	 * JWT de ESTA pestaña (sesión por pestaña: cada una puede ser otra cuenta). Sesiones guardadas
	 * antes del cambio traen `SESSION_COOKIE_SENTINEL` y siguen usando la cookie hasta volver a entrar.
	 */
	token: string;
	/** Caducidad de la sesión (ISO). La envía el login; sustituye a decodificar el JWT. */
	expiresAt?: string | null;
	avatarUrl?: string;
	permissions: string[];
	isSuperAdmin?: boolean;
	isPlatformOwner?: boolean;
	loginDevice?: string;
	/** Sesión sin validar token: solo UI offline (token puede estar vencido). */
	offlineDegraded?: boolean;
	/** "Recordarme": la sesión también se guarda en localStorage (sobrevive a cerrar la pestaña). */
	remember?: boolean;
}

interface UserContextType {
	user: User | null;
	setUser: (user: User | null) => void;
	logout: () => void;
	isContextReady: boolean;
	/** JWT del usuario activo, o `null` si no hay sesión. Atajo de `user?.token`. */
	token: string | null;
	/** true cuando faltan ≤5 min para expiresAt */
	sessionExpiringSoon: boolean;
	/** Renueva la sesión vía POST auth/session/extend */
	extendSession: () => Promise<boolean>;
	/** Mensaje si la sesión se cerró por 401/expiración (para banner post-kick). */
	sessionEndedMessage: string | null;
	clearSessionEndedMessage: () => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

const USER_STORAGE_KEY = 'nexara_user';

const AVISO_SESION_TERMINADA =
	'Tu sesión expiró o ya no es válida y hay que iniciar sesión de nuevo.';

/**
 * Marcador que ocupa el lugar del JWT en el estado persistido.
 *
 * La sesión vive ahora en una cookie `HttpOnly` que JavaScript no puede leer,
 * pero el navegador la envía sola en cada petición. El campo `token` se conserva
 * porque cientos de sitios lo usan como bandera de "hay sesión"
 * (`if (!user?.token) return`) y para construir la cabecera `Authorization`.
 *
 * El valor no es un JWT a propósito: la API descarta cualquier `Bearer` que no
 * tenga forma de JWT y cae a la cookie (ver `common/security/session-cookie.ts`).
 * Así no hubo que tocar ~300 puntos de llamada para completar la migración.
 */
export const SESSION_COOKIE_SENTINEL = 'session-cookie';

const normalizeUser = (value: unknown): User | null => {
	if (!value || typeof value !== 'object') return null;
	const candidate = value as Partial<User> & { permissions?: unknown };
	if (!candidate.id || !candidate.email) return null;

	return {
		id: Number(candidate.id),
		nombre: candidate.nombre || '',
		email: candidate.email,
		role: candidate.role || '',
		roleId: candidate.roleId,
		orgRoleKey: candidate.orgRoleKey ?? null,
		roleKey: candidate.roleKey ?? null,
		moduleAccess: (candidate as { moduleAccess?: Record<string, string> | null }).moduleAccess ?? null,
		accesos: Array.isArray((candidate as { accesos?: unknown }).accesos)
			? ((candidate as { accesos: unknown[] }).accesos.filter((a): a is string => typeof a === 'string'))
			: [],
		nivelAutoridad: Number(candidate.nivelAutoridad || 0),
		roleFlags: candidate.roleFlags,
		department: candidate.department || '',
		departmentId: Number(candidate.departmentId || 0),
		token: candidate.token || SESSION_COOKIE_SENTINEL,
		expiresAt: candidate.expiresAt ?? null,
		avatarUrl: candidate.avatarUrl,
		permissions: Array.isArray(candidate.permissions)
			? candidate.permissions.filter((item): item is string => typeof item === 'string')
			: [],
		isSuperAdmin: Boolean(candidate.isSuperAdmin),
		isPlatformOwner: Boolean(candidate.isPlatformOwner),
		loginDevice: candidate.loginDevice,
		offlineDegraded: Boolean(candidate.offlineDegraded),
		remember: Boolean(candidate.remember),
	};
};

/**
 * Caducidad de la sesión.
 *
 * Con la cookie en `HttpOnly` ya no se puede decodificar el JWT en el cliente,
 * así que se usa el `expiresAt` que devuelve el login. Si falta (sesión anterior
 * a la migración, o token aún legible) se recurre al JWT como antes.
 *
 * Sin ninguna de las dos referencias se considera **no** caducada: la autoridad
 * real es la API, que responderá 401 si la sesión ya no vale. Asumir lo
 * contrario expulsaría a usuarios con sesión válida.
 */
const isSessionExpired = (user: Pick<User, 'token' | 'expiresAt'>): boolean => {
	if (user.expiresAt) {
		const expiresMs = Date.parse(user.expiresAt);
		if (Number.isFinite(expiresMs)) {
			// Se considera caducada con menos de 60 s de margen.
			return expiresMs < Date.now() + 60_000;
		}
	}

	const parts = (user.token || '').split('.');
	if (parts.length !== 3) return false;

	try {
		const payload = JSON.parse(atob(parts[1]));
		if (!payload.exp) return false;
		return payload.exp * 1000 < Date.now() + 60_000;
	} catch {
		return false;
	}
};

const safeGetStoredUser = (): User | null => {
	if (typeof window === 'undefined') return null;

	const parseStored = (raw: string | null) => {
		if (!raw) return null;
		try {
			return normalizeUser(JSON.parse(raw));
		} catch {
			return null;
		}
	};

	const migrateLocalToSession = (u: User): void => {
		try {
			const { offlineDegraded: _omit, ...persistable } = u;
			window.sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(persistable));
			// "Recordarme": se conserva en localStorage para nuevas pestañas / reinicios del navegador.
			if (!u.remember) window.localStorage.removeItem(USER_STORAGE_KEY);
		} catch {
			/* ignore */
		}
	};

	// 1. Sesión de ESTA pestaña (prioridad — permite CEO + ing en paralelo)
	try {
		const sessionCandidate = parseStored(window.sessionStorage.getItem(USER_STORAGE_KEY));
		if (sessionCandidate) return sessionCandidate;
	} catch {
		// Ignore storage access errors (Safari private mode, etc.)
	}

	// 2. Cookies compartidas: solo si esta pestaña no tiene sesión propia
	//    (salto cross-subdominio). En /login no hidratar desde cookie para
	//    permitir iniciar sesión con otra cuenta en una pestaña nueva.
	const skipCookieHydration = isBrowserLoginPath();
	if (!skipCookieHydration) {
		try {
			const cookieUserStr = getSharedCookie(SHARED_COOKIE_KEYS.USER);
			const cookieUser = parseStored(cookieUserStr);
			if (cookieUser) {
				try {
					const { offlineDegraded: _omit, ...persistable } = cookieUser;
					window.sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(persistable));
				} catch {
					/* ignore */
				}
				return cookieUser;
			}
		} catch {
			// Ignore cookie read errors
		}
	}

	// 3. Fallback: localStorage legacy (app nativa / migración)
	const native = isCapacitorNative();

	try {
		const localCandidate = parseStored(window.localStorage.getItem(USER_STORAGE_KEY));
		if (!localCandidate) return null;
		if (native) return localCandidate;
		// Navegador: una sesión por pestaña — migrar legacy localStorage → session y no compartir entre tabs
		migrateLocalToSession(localCandidate);
		return localCandidate;
	} catch {
		return null;
	}
};

/**
 * Cookie ligera leída por `apps/web/middleware.ts` para protección del lado
 * del servidor: si no existe, el middleware redirige cualquier ruta de panel
 * (`/erp/...`, `/crm/...`, `/ops/...`, `/studio/...`, `/lab/...`) a `/login`
 * ANTES de renderizar — eliminando el flash de UI sin sidebar.
 *
 * No contiene secretos: solo señaliza "hay una sesión activa en este
 * navegador". El JWT real sigue en sessionStorage.
 *
 * Nota: configuramos `Secure` solo cuando estamos en HTTPS para no romper
 * el desarrollo local en `http://localhost`.
 */
const SESSION_COOKIE = 'nx_session';
const setSessionCookie = (active: boolean, maxAgeSeconds = 86400) => {
	if (typeof document === 'undefined') return;
	const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
	const isProduction = typeof window !== 'undefined' && window.location.hostname.includes('nexara.com.mx');
	const secureFlag = isHttps ? '; Secure' : '';
	// Compartir nx_session entre todos los subdominios en producción para que el
	// middleware auth-gate la vea al navegar cross-subdomain (ej. sales → core).
	const domainFlag = isProduction ? '; Domain=.nexara.com.mx' : '';
	if (active) {
		document.cookie = `${SESSION_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${domainFlag}${secureFlag}`;
	} else {
		document.cookie = `${SESSION_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${domainFlag}${secureFlag}`;
	}
};

/**
 * «Recordarme» en otro subdominio o en una pestaña sin copia guardada.
 *
 * La copia de la sesión vive en el `localStorage` de cada origen (core., ventas., …), pero la cookie
 * `HttpOnly` de la API dura los 30 días y es de todo `.nexara.com.mx`. Si esta pestaña no tiene sesión
 * y el navegador avisa que hay una (`nx_session`), se pide a la API un JWT nuevo para esa misma sesión.
 * Solo se usa si es una sesión recordada: sin «Recordarme» cada pestaña sigue siendo independiente
 * (varias cuentas a la vez en el mismo navegador).
 */
const restoreFromSessionCookie = async (): Promise<User | null> => {
	if (getSharedCookie(SESSION_COOKIE) !== '1') return null;
	// Que la pantalla no se quede esperando si la API tarda.
	const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined;
	try {
		const extended = await fetch(buildApiUrl('auth/session/extend'), {
			method: 'POST',
			credentials: 'include',
			cache: 'no-store',
			signal,
		});
		if (!extended.ok) return null;
		const data = await extended.json();
		const token =
			typeof data?.access_token === 'string' && data.access_token.split('.').length === 3 ? data.access_token : null;
		if (!token || data.rememberMe !== true) return null;
		const profile = await fetch(buildApiUrl('auth/profile'), {
			credentials: 'include',
			headers: { Authorization: `Bearer ${token}` },
			cache: 'no-store',
			signal,
		});
		if (!profile.ok) return null;
		return normalizeUser({
			...(await profile.json()),
			token,
			expiresAt: data.expiresAt ?? null,
			remember: data.rememberMe === true,
		});
	} catch {
		return null;
	}
};

const safePersistUser = (user: User | null) => {
	if (typeof window === 'undefined') return;

	const write = (storage: Storage) => {
		if (user) {
			const { offlineDegraded: _omit, ...persistable } = user;
			// Cada pestaña guarda SU JWT en `sessionStorage` (no se comparte entre pestañas) y lo
			// manda como `Authorization`, que la API prefiere sobre la cookie `HttpOnly`. La cookie
			// es una sola para todo el navegador: si mandara ella, entrar con otra cuenta en otra
			// pestaña cambiaba de cuenta a esta, y cerrar sesión en una cerraba las demás.
			storage.setItem(USER_STORAGE_KEY, JSON.stringify(persistable));
			return;
		}
		storage.removeItem(USER_STORAGE_KEY);
	};

	try {
		write(window.sessionStorage);
	} catch {
		// Ignore storage access errors
	}

	if (isCapacitorNative()) {
		try {
			write(window.localStorage);
		} catch {
			// Ignore storage access errors
		}
	} else if (user?.remember) {
		// "Recordarme": copia en localStorage para que una pestaña nueva recupere la sesión.
		try {
			write(window.localStorage);
		} catch {
			/* ignore */
		}
	} else {
		try {
			// Sin "Recordarme" no se deja copia; tampoco se pisa la sesión recordada de otra cuenta.
			const raw = window.localStorage.getItem(USER_STORAGE_KEY);
			const stored = raw ? (JSON.parse(raw) as Partial<User>) : null;
			if (!user || !stored?.remember || Number(stored.id) === Number(user.id)) {
				window.localStorage.removeItem(USER_STORAGE_KEY);
			}
		} catch {
			/* ignore */
		}
	}

	// Cookies compartidas: solo app nativa (en navegador cada pestaña es independiente)
	if (isCapacitorNative() && typeof document !== 'undefined') {
		if (user) {
			const { offlineDegraded: _omit, ...persistable } = user;
			setSharedCookie(SHARED_COOKIE_KEYS.USER, JSON.stringify(persistable), {
				maxAge: 86400,
				sameSite: 'Lax',
			});
			setSharedCookie(SHARED_COOKIE_KEYS.ACCESS_TOKEN, user.token, {
				maxAge: 86400,
				sameSite: 'Lax',
			});
		} else {
			deleteSharedCookie(SHARED_COOKIE_KEYS.USER);
			deleteSharedCookie(SHARED_COOKIE_KEYS.ACCESS_TOKEN);
		}
	}

	// `nx_session` es de todo el navegador: al cerrar sesión en una pestaña otras pueden seguir
	// dentro, así que en navegador no se borra (la pestaña sin sesión vuelve a /login desde AppShell).
	if (user?.token) setSessionCookie(true, user.remember ? 30 * 86400 : 86400);
	else if (isCapacitorNative()) setSessionCookie(false);
};

export const UserProvider = ({ children }: { children: ReactNode }) => {
	const [user, setUser] = useState<User | null>(null);
	const [isContextReady, setIsContextReady] = useState(false);
	const [sessionEndedMessage, setSessionEndedMessage] = useState<string | null>(null);
	const [sessionExpiringSoon, setSessionExpiringSoon] = useState(false);

	const kickSession = (reason: string) => {
		setSessionEndedMessage(reason);
		safePersistUser(null);
		setUser(null);
	};

	// Una sola renovación en vuelo: focus + visibilitychange + intervalo pedían 2-3 a la vez (429 en el servidor).
	const extendEnVueloRef = useRef<Promise<boolean> | null>(null);
	const extendSession = (): Promise<boolean> => {
		if (extendEnVueloRef.current) return extendEnVueloRef.current;
		const p = extendSessionAhora().finally(() => {
			extendEnVueloRef.current = null;
		});
		extendEnVueloRef.current = p;
		return p;
	};
	const extendSessionAhora = async (): Promise<boolean> => {
		if (!user?.token || user.offlineDegraded) return false;
		try {
			const response = await fetch(buildApiUrl('auth/session/extend'), {
				method: 'POST',
				credentials: 'include',
				headers: { Authorization: `Bearer ${user.token}` },
				cache: 'no-store',
			});
			if (response.status === 401 || response.status === 403) {
				kickSession(AVISO_SESION_TERMINADA);
				return false;
			}
			if (!response.ok) return false;
			const data = await response.json();
			if (!data?.expiresAt) return false;
			// El JWT renovado reemplaza al de la pestaña: con la sesión por pestaña ya no basta la cookie.
			const renovado =
				typeof data.access_token === 'string' && data.access_token.split('.').length === 3
					? data.access_token
					: null;
			setUser((prev) => {
				if (!prev || prev.token !== user.token) return prev;
				return { ...prev, expiresAt: data.expiresAt, ...(renovado ? { token: renovado } : {}) };
			});
			setSessionExpiringSoon(false);
			return true;
		} catch {
			return false;
		}
	};

	useEffect(() => {
		let cancelled = false;

		const syncProfile = async (storedUser: User) => {
			try {
				const response = await fetch(buildApiUrl('auth/profile'), {
					credentials: 'include',
					headers: { Authorization: `Bearer ${storedUser.token}` },
					cache: 'no-store',
				});

				if (cancelled) return;

				if (response.status === 401 || response.status === 403) {
					kickSession(AVISO_SESION_TERMINADA);
					return;
				}

				if (!response.ok) return;

				const profile = await response.json();
				if (cancelled) return;

				// El perfil trae a la persona, no a la sesión: «Recordarme» y la caducidad se
				// conservan de la sesión guardada. Sin esto, la primera recarga dejaba la sesión
				// como no recordada, `safePersistUser` borraba su copia de localStorage y al
				// cerrar el navegador había que volver a entrar.
				const normalizedProfile = normalizeUser({
					...profile,
					token: storedUser.token,
					loginDevice: storedUser.loginDevice,
					remember: storedUser.remember,
					expiresAt: storedUser.expiresAt ?? null,
				});

				if (normalizedProfile) {
					setUser((prev) => {
						if (!prev) return normalizedProfile;
						if (prev.token !== storedUser.token) return prev;
						return normalizedProfile;
					});
				}
			} catch {
				// Keep local session user if profile sync fails transiently.
			}
		};

		// ?fresh=1 en /login: vaciar sesión de esta pestaña antes de hidratar
		const freshLogin = consumeFreshLoginIntent();

		// `?_nxt=` (sesión en la URL) ya no da entrada: con un enlace armado, cualquiera metía a otra
		// persona en SU cuenta (y el token quedaba en historial y Referer). Entre subdominios la sesión
		// se recupera con la cookie HttpOnly (`restoreFromSessionCookie`). Solo se borra de la URL.
		consumeHandoffParam();

		const storedUser = safeGetStoredUser();
		const online = typeof navigator !== "undefined" && navigator.onLine;
		if (storedUser) {
			if (isSessionExpired(storedUser)) {
				if (!online) {
					setUser({ ...storedUser, offlineDegraded: true });
				} else {
					kickSession(AVISO_SESION_TERMINADA);
				}
			} else {
				setUser(storedUser);
				if (online) {
					void syncProfile(storedUser);
				}
			}
		} else if (online && !freshLogin && !isCapacitorNative()) {
			// Sin copia en esta pestaña: intentar la sesión de la cookie antes de declarar «sin sesión»,
			// o el AppShell mandaría al login a alguien con «Recordarme» vigente.
			void restoreFromSessionCookie().then((restored) => {
				if (cancelled) return;
				if (restored) setUser(restored);
				setIsContextReady(true);
			});
			return () => {
				cancelled = true;
			};
		}
		setIsContextReady(true);

		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const onOnline = () => {
			setUser((prev) => {
				if (!prev?.offlineDegraded) return prev;
				if (isSessionExpired(prev)) {
					kickSession(AVISO_SESION_TERMINADA);
					return null;
				}
				const { offlineDegraded: _o, ...rest } = prev;
				return rest;
			});
		};
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, []);

	useEffect(() => {
		safePersistUser(user);
	}, [user]);

	// Aviso de sesión por expirar (banner en AppShell).
	useEffect(() => {
		if (!user?.expiresAt) {
			setSessionExpiringSoon(false);
			return;
		}
		const tick = () => {
			const expiresMs = Date.parse(user.expiresAt!);
			if (!Number.isFinite(expiresMs)) {
				setSessionExpiringSoon(false);
				return;
			}
			const msLeft = expiresMs - Date.now();
			setSessionExpiringSoon(msLeft > 0 && msLeft <= 5 * 60_000);
			if (msLeft <= 0) {
				kickSession(AVISO_SESION_TERMINADA);
			}
		};
		tick();
		const id = window.setInterval(tick, 15_000);
		return () => window.clearInterval(id);
	}, [user?.expiresAt, user?.token]);

	// Sliding session: al volver a la pestaña (visibilitychange) y cada 15 min, pero solo si al JWT le
	// faltan menos de 2 h. Antes renovaba en cada focus y visibilitychange (Programa Velocidad, 18-11-2026).
	useEffect(() => {
		if (!user?.token || user.offlineDegraded) return;

		const tal = () => {
			if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
			if (!debeRenovarSesion(user?.expiresAt)) return;
			void extendSession();
		};

		const intervalId = window.setInterval(tal, 15 * 60_000);
		document.addEventListener('visibilitychange', tal);

		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener('visibilitychange', tal);
		};
	}, [user?.token, user?.offlineDegraded, user?.expiresAt]);



	const logout = () => {
		const tokenPestana = user?.token;
		// La caché local de respuestas es del navegador entero: se borra para que la siguiente cuenta
		// no vea nada de la anterior.
		void import('@/lib/offline-api-cache').then((m) => m.borrarCacheApi()).catch(() => undefined);
		clearActivePanel();
		setSessionEndedMessage(null);
		setUser(null);
		// Cerrar sesión global (cookies legacy / otras pestañas sin sesión propia)
		if (typeof document !== 'undefined' && !isCapacitorNative()) {
			deleteSharedCookie(SHARED_COOKIE_KEYS.USER);
			deleteSharedCookie(SHARED_COOKIE_KEYS.ACCESS_TOKEN);
		}
		// La cookie de sesión es `HttpOnly`: solo el servidor puede borrarla.
		// Sin esta llamada la sesión seguiría viva pese al logout en la UI.
		// Con el JWT de esta pestaña la API solo borra la cookie si es de esta misma sesión, así
		// otra pestaña con otra cuenta no se queda sin imágenes ni realtime.
		void fetch(buildApiUrl('auth/logout'), {
			method: 'POST',
			credentials: 'include',
			...(tokenPestana ? { headers: { Authorization: `Bearer ${tokenPestana}` } } : {}),
		}).catch(() => {
			/* el logout local no debe fallar por un error de red */
		});
	};

	return (
		<UserContext.Provider
			value={{
				user,
				setUser,
				logout,
				isContextReady,
				token: user?.token ?? null,
				sessionExpiringSoon,
				extendSession,
				sessionEndedMessage,
				clearSessionEndedMessage: () => setSessionEndedMessage(null),
			}}
		>
			{children}
		</UserContext.Provider>
	);
};

export const useUser = () => {
	const ctx = useContext(UserContext);
	if (!ctx) throw new Error('useUser must be used within UserProvider');
	return ctx;
};
