using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace Nexara
{
    sealed class Opciones
    {
        public bool ParaTodos, AccesoEscritorio = true, AlEncender;
        /// <summary>Carpeta elegida; vacía para la de siempre.</summary>
        public string Carpeta = "";
    }

    sealed class NoSePudo : Exception
    {
        public NoSePudo(string mensaje) : base(mensaje) { }
    }

    /// <summary>Windows preguntó por el permiso de administrador y la persona dijo que no.</summary>
    sealed class PermisoNegado : Exception { }

    sealed class Instalada
    {
        public string Version, Programa;
        public bool ParaTodos;
    }

    /// <summary>
    /// El trabajo real lo hace el paquete NSIS de electron-builder, el mismo que usan las actualizaciones: aquí se saca
    /// a una carpeta temporal, se corre en silencio y se mide su avance por lo que lleva escrito en disco.
    /// </summary>
    static class Instalacion
    {
        // Lo que escribe el paquete de principio a fin. Si crece mucho, probar-instalador.ps1 enseña el dato real.
        const double EscrituraEsperada = 900e6;
        const long EspacioNecesario = 900L * 1024 * 1024;
        static readonly string Bitacora = Path.Combine(Path.GetTempPath(), "nexara-instalador.log");

        public static string CarpetaDeSiempre(bool paraTodos) => Path.Combine(
            paraTodos ? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)
                      : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"), "Nexara");

        /// <summary>La carpeta que elige la persona siempre termina en «Nexara», para no regar archivos en la suya.</summary>
        public static string CarpetaCompleta(string elegida)
        {
            var limpia = elegida.TrimEnd('\\');
            return string.Equals(Path.GetFileName(limpia), "Nexara", StringComparison.OrdinalIgnoreCase) ? limpia : limpia + "\\Nexara";
        }

        public static Instalada Actual()
        {
            foreach (var paraTodos in new[] { false, true })
                using (var raiz = RegistryKey.OpenBaseKey(paraTodos ? RegistryHive.LocalMachine : RegistryHive.CurrentUser, RegistryView.Registry64))
                using (var lista = raiz.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall"))
                    foreach (var nombre in lista?.GetSubKeyNames() ?? new string[0])
                        using (var k = lista.OpenSubKey(nombre))
                        {
                            if ((k?.GetValue("Publisher") as string) != "NEXARA" || !((k.GetValue("DisplayName") as string) ?? "").StartsWith("Nexara")) continue;
                            // El ícono de la lista es un .ico suelto; el programa está en su misma carpeta.
                            var icono = ((k.GetValue("DisplayIcon") as string) ?? "").Split(',')[0].Trim('"');
                            var programa = icono == "" ? "" : Path.Combine(Path.GetDirectoryName(icono), "Nexara.exe");
                            if (File.Exists(programa)) return new Instalada { Version = k.GetValue("DisplayVersion") as string, Programa = programa, ParaTodos = paraTodos };
                        }
            return null;
        }

        public static string Argumentos(Opciones o, Instalada ya)
        {
            var a = "/S " + (o.ParaTodos ? "/allusers" : "/currentuser");
            if (!o.AccesoEscritorio) a += " --no-desktop-shortcut";
            // `/D` va al final y sin comillas: así lo lee NSIS. Al actualizar, el paquete ya sabe dónde está.
            if (ya == null && o.Carpeta != "") a += " /D=" + o.Carpeta;
            return a;
        }

        public static Task<string> Instalar(Opciones o, Instalada ya, Action<double> avance) => Task.Run(() =>
        {
            var temporal = Path.Combine(Path.GetTempPath(), "Nexara-" + Guid.NewGuid().ToString("N"));
            try
            {
                var destino = ya?.Programa ?? (o.Carpeta != "" ? o.Carpeta : CarpetaDeSiempre(o.ParaTodos));
                foreach (var disco in new[] { Path.GetPathRoot(destino), Path.GetPathRoot(temporal) }.Distinct())
                    if (disco.Length == 3 && new DriveInfo(disco).AvailableFreeSpace < EspacioNecesario)
                        throw new NoSePudo("El disco " + disco.Substring(0, 2) + " no tiene espacio suficiente. Libera al menos 1\u00a0GB y vuelve a intentar.");

                Directory.CreateDirectory(temporal);
                var paquete = Path.Combine(temporal, "Nexara-paquete.exe");
                Sacar(paquete, p => avance(p * .08));
                var codigo = Correr(paquete, Argumentos(o, ya), o.ParaTodos, p => avance(.08 + p * .92));
                var lista = Actual();
                Anotar("código " + codigo + ", instalada: " + (lista?.Programa ?? "no"));
                if (codigo != 0 || lista == null)
                    throw new NoSePudo("Windows no dejó terminar la instalación. Si Nexara está abierta, ciérrala y vuelve a intentar.");
                if (ya == null) AbrirAlEncender(lista.Programa, o.AlEncender);
                return lista.Programa;
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                Anotar(e.ToString());
                throw new NoSePudo("No se pudo escribir en el disco. Revisa el espacio libre y los permisos de la carpeta.");
            }
            finally
            {
                try { Directory.Delete(temporal, true); } catch (Exception e) { Anotar("temporal: " + e.Message); }
            }
        });

        public static int EnSilencio(string argumentos)
        {
            var temporal = Path.Combine(Path.GetTempPath(), "Nexara-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temporal);
            try
            {
                var paquete = Path.Combine(temporal, "Nexara-paquete.exe");
                Sacar(paquete, _ => { });
                using (var p = Process.Start(new ProcessStartInfo(paquete, argumentos) { UseShellExecute = false }))
                {
                    p.WaitForExit();
                    return p.ExitCode;
                }
            }
            finally
            {
                try { Directory.Delete(temporal, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
        }

        static void Sacar(string destino, Action<double> avance)
        {
            using (var origen = Assembly.GetExecutingAssembly().GetManifestResourceStream("paquete.exe"))
            using (var archivo = File.Create(destino))
            {
                if (origen == null) throw new NoSePudo("Este instalador está incompleto. Vuelve a descargarlo.");
                var trozo = new byte[1 << 20];
                int n;
                while ((n = origen.Read(trozo, 0, trozo.Length)) > 0)
                {
                    archivo.Write(trozo, 0, n);
                    avance((double)origen.Position / origen.Length);
                }
            }
        }

        static int Correr(string paquete, string argumentos, bool comoAdministrador, Action<double> avance)
        {
            Anotar("paquete " + argumentos);
            var pedido = new ProcessStartInfo(paquete, argumentos) { UseShellExecute = comoAdministrador };
            if (comoAdministrador) pedido.Verb = "runas";
            Process p;
            try { p = Process.Start(pedido); }
            catch (Win32Exception e) when (e.NativeErrorCode == 1223) { throw new PermisoNegado(); }
            using (p)
            {
                var reloj = Stopwatch.StartNew();
                ulong escrito = 0;
                double visto = 0;
                while (!p.WaitForExit(120))
                {
                    IO_COUNTERS c;
                    // Si Windows no deja leer el contador, avanza con el tiempo y se frena antes del final.
                    var segundos = reloj.Elapsed.TotalSeconds;
                    var va = 1 - Math.Exp(-segundos / 25);
                    if (GetProcessIoCounters(p.Handle, out c))
                    {
                        // Al principio Windows revisa el paquete sin escribir nada: ese tramo avanza despacio con el tiempo.
                        escrito = c.WriteTransferCount;
                        var revision = .3 * (1 - Math.Exp(-segundos / 9));
                        va = revision + (1 - revision) * Math.Min(1, escrito / EscrituraEsperada);
                    }
                    avance(visto = Math.Max(visto, Math.Min(.97, va)));
                }
                Anotar("escrito " + escrito + " en " + reloj.Elapsed.TotalSeconds.ToString("0.0") + " s");
                avance(1);
                return p.ExitCode;
            }
        }

        /// <summary>Lo mismo que hace la app en su menú: por eso comparten el nombre «Nexara».</summary>
        static void AbrirAlEncender(string programa, bool si)
        {
            using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
            {
                if (si) k.SetValue("Nexara", "\"" + programa + "\" --oculto");
                else k.DeleteValue("Nexara", false);
            }
        }

        public static void Anotar(string que)
        {
            try { File.AppendAllText(Bitacora, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + que + Environment.NewLine); }
            catch (IOException) { } catch (UnauthorizedAccessException) { }
        }

        [StructLayout(LayoutKind.Sequential)]
        struct IO_COUNTERS { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
        [DllImport("kernel32.dll")] static extern bool GetProcessIoCounters(IntPtr proceso, out IO_COUNTERS c);
    }
}
