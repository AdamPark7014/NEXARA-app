using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Shell;
using Path = System.IO.Path;

namespace Nexara
{
    static class Programa
    {
        [STAThread]
        static int Main(string[] args)
        {
            // Instalación masiva: `/S` hace lo mismo sin ventana.
            if (args.Any(a => a.Equals("/S", StringComparison.OrdinalIgnoreCase)))
                return Instalacion.EnSilencio(string.Join(" ", args));

            var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
            app.DispatcherUnhandledException += (s, e) => Instalacion.Anotar(e.Exception.ToString());
            var asistente = new Asistente();
            var i = Array.IndexOf(args, "--capturas"); // solo para revisar el diseño: dibuja cada paso y sale
            if (i >= 0) return asistente.Capturar(args[i + 1]);
            return app.Run(asistente.Ventana);
        }
    }

    sealed class Asistente
    {
        public readonly Window Ventana;
        readonly Emblema emblema;
        readonly Opciones opciones = new Opciones();
        readonly Instalada ya = Instalacion.Actual();
        readonly Stopwatch reloj = Stopwatch.StartNew();
        readonly string[] pasos = { "Bienvenida", "Opciones", "Instalando", "Listo", "Falla" };

        string paso = "Bienvenida", programa, carpetaElegida;
        double avance, avanceVisible, abierto, fiesta = -1, antes;
        bool ocupado;

        public Asistente()
        {
            Ventana = (Window)XamlReader.Load(Recurso("Ventana.xaml"));
            PonerLetras();
            Ventana.Icon = BitmapFrame.Create(IconoPropio());
            Ventana.TaskbarItemInfo = new TaskbarItemInfo();
            emblema = new Emblema(El<Canvas>("Escena"), Lineas("emblema.txt"));
            CompositionTarget.Rendering += (s, e) => Cuadro(reloj.Elapsed.TotalSeconds);

            Al("Minimizar", () => Ventana.WindowState = WindowState.Minimized);
            Al("Cerrar", Ventana.Close);
            Al("Instalar", Empezar);
            Al("InstalarConOpciones", Empezar);
            Al("VerOpciones", () => Ir("Opciones"));
            Al("Volver", () => Ir("Bienvenida"));
            Al("Reintentar", Empezar);
            Al("FallaCerrar", Ventana.Close);
            Al("Terminar", Ventana.Close);
            Al("Abrir", () =>
            {
                Process.Start(new ProcessStartInfo(programa) { UseShellExecute = true });
                Ventana.Close();
            });
            Al("Cambiar", ElegirCarpeta);
            El<RadioButton>("SoloYo").Checked += (s, e) => PintarCarpeta();
            El<RadioButton>("Todos").Checked += (s, e) => PintarCarpeta();
            PintarCarpeta();

            Ventana.Closing += (s, e) => e.Cancel = ocupado;
            Ventana.PreviewKeyDown += (s, e) =>
            {
                if (e.Key != Key.Escape || ocupado) return;
                if (paso == "Opciones") Ir("Bienvenida"); else Ventana.Close();
            };
            Ventana.SourceInitialized += (s, e) =>
            {
                var redondas = 2; // Windows 11; en Windows 10 no hace nada
                DwmSetWindowAttribute(new WindowInteropHelper(Ventana).Handle, 33, ref redondas, 4);
            };

            if (ya != null)
            {
                var nueva = Version();
                Texto("BienvenidaTitulo", ya.Version == nueva ? "Nexara ya está en esta computadora" : "Hay una versión nueva de Nexara");
                Texto("BienvenidaTexto", ya.Version == nueva
                    ? "Puedes volver a instalarla si algo no funciona bien. Tu cuenta y tus ajustes se quedan."
                    : "Pasas de la " + ya.Version + " a la " + nueva + ". Tu cuenta y tus ajustes se quedan.");
                El<Button>("Instalar").Content = ya.Version == nueva ? "Volver a instalar" : "Actualizar";
                El<Button>("VerOpciones").Visibility = Visibility.Collapsed;
                Texto("ListoTitulo", "Nexara está al día");
                Texto("ListoTexto", "Todo sigue como lo dejaste.");
            }
            if (Environment.OSVersion.Version.Major < 10)
            {
                Texto("FallaTexto", "Nexara necesita Windows 10 o más nuevo.");
                El<Button>("Reintentar").Visibility = Visibility.Collapsed;
                Ir("Falla");
            }
        }

        // ─── Pasos ───────────────────────────────────────────────────────────
        void Ir(string a)
        {
            var atras = Array.IndexOf(pasos, a) < Array.IndexOf(pasos, paso);
            paso = a;
            foreach (var p in pasos) El<Grid>(p).Visibility = p == a ? Visibility.Visible : Visibility.Collapsed;
            var grupo = El<Grid>(a);
            if (SystemParameters.ClientAreaAnimation)
            {
                var suave = new CubicEase { EasingMode = EasingMode.EaseOut };
                var mover = new TranslateTransform();
                grupo.RenderTransform = mover;
                mover.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(atras ? -26 : 26, 0, TimeSpan.FromMilliseconds(420)) { EasingFunction = suave });
                grupo.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(320)) { EasingFunction = suave });
            }
            var foco = a == "Opciones" ? "InstalarConOpciones" : a == "Listo" ? "Abrir" : a == "Falla" ? "Reintentar" : a == "Bienvenida" ? "Instalar" : null;
            foreach (var b in new[] { "Instalar", "InstalarConOpciones", "Abrir", "Reintentar" }) El<Button>(b).IsDefault = b == foco;
        }

        async void Empezar()
        {
            if (ocupado) return;
            opciones.ParaTodos = ya?.ParaTodos ?? El<RadioButton>("Todos").IsChecked == true;
            opciones.AccesoEscritorio = El<CheckBox>("Escritorio").IsChecked == true;
            opciones.AlEncender = El<CheckBox>("AlEncender").IsChecked == true;
            opciones.Carpeta = carpetaElegida ?? "";
            Texto("AvisoOpciones", "");
            var desde = paso;
            Ocupar(true);
            avance = avanceVisible = 0;
            fiesta = -1;
            Ir("Instalando");
            try
            {
                programa = await Instalacion.Instalar(opciones, ya, p => avance = p);
                // Que se alcance a ver el emblema completo.
                while (avanceVisible < .995) await System.Threading.Tasks.Task.Delay(30);
                fiesta = 0;
                Ir("Listo");
                Ventana.TaskbarItemInfo.ProgressState = TaskbarItemProgressState.None;
                if (!Ventana.IsActive) Avisar();
            }
            catch (PermisoNegado)
            {
                Texto("AvisoOpciones", "Sin el permiso de Windows no se puede instalar para todos.");
                Ventana.TaskbarItemInfo.ProgressState = TaskbarItemProgressState.None;
                if (ya == null) Ir("Opciones");
                else Fallar("Windows necesita tu permiso para actualizar Nexara. Vuelve a intentar y elige «Sí».");
            }
            catch (NoSePudo e) { Fallar(e.Message); }
            catch (Exception e)
            {
                Instalacion.Anotar(desde + ": " + e);
                Fallar("Algo inesperado detuvo la instalación. Vuelve a intentar.");
            }
            finally { Ocupar(false); }
        }

        void Fallar(string porque)
        {
            Texto("FallaTexto", porque);
            Ventana.TaskbarItemInfo.ProgressState = TaskbarItemProgressState.Error;
            Ir("Falla");
        }

        void Ocupar(bool si)
        {
            ocupado = si;
            El<Button>("Cerrar").IsEnabled = !si;
            if (si) Ventana.TaskbarItemInfo.ProgressState = TaskbarItemProgressState.Normal;
        }

        void ElegirCarpeta()
        {
            using (var d = new System.Windows.Forms.FolderBrowserDialog { Description = "¿Dónde quieres instalar Nexara?" })
                if (d.ShowDialog() == System.Windows.Forms.DialogResult.OK) carpetaElegida = Instalacion.CarpetaCompleta(d.SelectedPath);
            PintarCarpeta();
        }

        void PintarCarpeta()
        {
            var c = carpetaElegida ?? Instalacion.CarpetaDeSiempre(El<RadioButton>("Todos").IsChecked == true);
            Texto("Carpeta", c);
            El<TextBlock>("Carpeta").ToolTip = c;
        }

        // ─── Cada cuadro ─────────────────────────────────────────────────────
        void Cuadro(double t)
        {
            var dt = Math.Min(.1, t - antes);
            antes = t;
            // El número persigue al avance real sin brincos.
            avanceVisible = Math.Min(avance, avanceVisible + Math.Max(.05, (avance - avanceVisible) * 3.2) * dt);
            var meta = paso == "Instalando" ? 1 : 0;
            abierto = Math.Max(0, Math.Min(1, abierto + (meta > abierto ? 1.5 : -1.5) * dt));
            if (fiesta >= 0) fiesta += dt;
            Pintar(t);
        }

        void Pintar(double t)
        {
            emblema.Pintar(t, abierto, avanceVisible, fiesta);
            if (paso != "Instalando") return;
            Texto("Numero", Math.Floor(avanceVisible * 100 + .5).ToString("0"));
            El<Border>("Avance").Width = Math.Max(5, El<Border>("Via").ActualWidth * avanceVisible);
            Texto("Paso", avanceVisible < .3 ? "Preparando los archivos" : avanceVisible < .9 ? "Poniendo cada pieza en su lugar" : "Últimos detalles");
            Ventana.TaskbarItemInfo.ProgressValue = avanceVisible;
        }

        // ─── Capturas del diseño ─────────────────────────────────────────────
        public int Capturar(string carpeta)
        {
            Directory.CreateDirectory(carpeta);
            Ventana.WindowStartupLocation = WindowStartupLocation.Manual;
            Ventana.Left = Ventana.Top = 0;
            Ventana.Show();
            var casos = new List<Tuple<string, string, double, double>> {
                Tuple.Create("1-bienvenida", "Bienvenida", 0.0, -1.0), Tuple.Create("2-opciones", "Opciones", 0.0, -1.0),
                Tuple.Create("3-instalando-12", "Instalando", .12, -1.0), Tuple.Create("4-instalando-58", "Instalando", .58, -1.0),
                Tuple.Create("5-listo", "Listo", 1.0, .35), Tuple.Create("6-falla", "Falla", .4, -1.0),
            };
            Texto("FallaTexto", "El disco C: no tiene espacio suficiente. Libera al menos 1\u00a0GB y vuelve a intentar.");
            foreach (var c in casos)
            {
                Ir(c.Item2);
                Esperar(700);
                avance = avanceVisible = c.Item3;
                abierto = c.Item2 == "Instalando" ? 1 : 0;
                fiesta = c.Item4;
                Pintar(2.4);
                Ventana.UpdateLayout();
                var raiz = El<Grid>("Raiz");
                var foto = new RenderTargetBitmap((int)raiz.ActualWidth * 2, (int)raiz.ActualHeight * 2, 192, 192, PixelFormats.Pbgra32);
                foto.Render(raiz);
                var png = new PngBitmapEncoder();
                png.Frames.Add(BitmapFrame.Create(foto));
                using (var f = File.Create(Path.Combine(carpeta, c.Item1 + ".png"))) png.Save(f);
            }
            return 0;
        }

        static void Esperar(int ms)
        {
            var marco = new System.Windows.Threading.DispatcherFrame();
            var fin = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
            fin.Tick += (s, e) => { fin.Stop(); marco.Continue = false; };
            fin.Start();
            System.Windows.Threading.Dispatcher.PushFrame(marco);
        }

        // ─── Utilería ────────────────────────────────────────────────────────
        T El<T>(string nombre) where T : class => (T)Ventana.FindName(nombre);
        void Texto(string nombre, string valor) { var t = El<TextBlock>(nombre); if (t.Text != valor) t.Text = valor; }
        void Al(string boton, Action hacer) => El<Button>(boton).Click += (s, e) => hacer();
        static string Version() => Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        static Stream Recurso(string nombre) => Assembly.GetExecutingAssembly().GetManifestResourceStream(nombre);
        static IEnumerable<string> Lineas(string nombre)
        {
            using (var r = new StreamReader(Recurso(nombre)))
                return r.ReadToEnd().Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
        }

        /// <summary>WPF solo lee letras desde un archivo: se dejan en la carpeta temporal.</summary>
        void PonerLetras()
        {
            var respaldo = new FontFamily("Segoe UI");
            Ventana.Resources["Texto"] = Ventana.Resources["Display"] = respaldo;
            try
            {
                var carpeta = Path.Combine(Path.GetTempPath(), "nexara-letras");
                Directory.CreateDirectory(carpeta);
                foreach (var n in new[] { "texto-400.ttf", "texto-600.ttf", "titulo-600.ttf" })
                {
                    var ruta = Path.Combine(carpeta, n);
                    if (File.Exists(ruta)) continue;
                    using (var de = Recurso(n)) using (var a = File.Create(ruta)) de.CopyTo(a);
                }
                var origen = new Uri("file:///" + carpeta.Replace('\\', '/') + "/");
                Ventana.Resources["Texto"] = new FontFamily(origen, "./#Nexara Texto, Segoe UI");
                Ventana.Resources["Display"] = new FontFamily(origen, "./#Nexara Titulo, Segoe UI");
            }
            catch (Exception e) { Instalacion.Anotar("letras: " + e.Message); }
        }

        static Stream IconoPropio()
        {
            var s = new MemoryStream();
            using (var i = System.Drawing.Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location))
            using (var b = i.ToBitmap()) b.Save(s, System.Drawing.Imaging.ImageFormat.Png);
            s.Position = 0;
            return s;
        }

        void Avisar()
        {
            var f = new FLASHWINFO { cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO)), hwnd = new WindowInteropHelper(Ventana).Handle, dwFlags = 2 | 12, uCount = 3 };
            FlashWindowEx(ref f);
        }

        [StructLayout(LayoutKind.Sequential)]
        struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags, uCount, dwTimeout; }
        [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO f);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int cual, ref int valor, int tam);
    }
}
