using Microsoft.UI.Xaml;
using Microsoft.Windows.AppLifecycle;

namespace Six.Windows;

public partial class App : Application
{
    private readonly AppInstance _instance;
    private MainWindow? _fenetre;

    public App(AppInstance instance)
    {
        _instance = instance;
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        _fenetre = new MainWindow();
        _fenetre.Activate();

        // Deuxième lancement (raccourci, menu Démarrer) : la fenêtre existante revient devant.
        _instance.Activated += (_, _) => _fenetre.DispatcherQueue.TryEnqueue(_fenetre.RamenerDevant);
    }
}
