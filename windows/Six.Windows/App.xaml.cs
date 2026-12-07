using Microsoft.UI.Xaml;
using Microsoft.Windows.AppLifecycle;
using Windows.ApplicationModel.Activation;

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

    protected override void OnLaunched(Microsoft.UI.Xaml.LaunchActivatedEventArgs args)
    {
        // L'app s'est arrêtée en pleine connexion la dernière fois : six:// revient à l'app qui l'avait.
        ProtocoleSix.Rendre();

        _fenetre = new MainWindow();
        _fenetre.Activate();

        // Deuxième lancement (raccourci, menu Démarrer, ou le navigateur qui ouvre six://auth?… après la connexion) :
        // la fenêtre existante revient devant et reçoit le lien.
        _instance.Activated += (_, e) =>
        {
            var lien = e.Kind == ExtendedActivationKind.Launch && e.Data is ILaunchActivatedEventArgs l
                ? ProtocoleSix.LienDans(l.Arguments)
                : null;
            _fenetre.DispatcherQueue.TryEnqueue(() =>
            {
                if (lien is null) _fenetre.RamenerDevant();
                else _fenetre.RecevoirLien(lien);
            });
        };
    }
}
