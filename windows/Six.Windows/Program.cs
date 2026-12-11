using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.Windows.AppLifecycle;
using Velopack;

namespace Six.Windows;

/// <summary>
/// Point d'entrée. Une seule fenêtre de Six à la fois : relancer l'app ramène la fenêtre déjà ouverte au premier plan.
/// </summary>
public static class Program
{
    private const string CleInstance = "six-fenetre-principale";

    [STAThread]
    private static int Main()
    {
        // Installation, mise à jour, désinstallation (Velopack) : à faire avant tout le reste ; ces étapes s'arrêtent
        // d'elles-mêmes. À la désinstallation, Six ne se lance plus au démarrage de Windows.
        VelopackApp.Build()
            .OnBeforeUninstallFastCallback(_ => ReglagesOrdinateur.RetirerDuDemarrage())
            .Run();

        // Lancé depuis une app qui virtualise ses fichiers (l'app Claude…) : Six se relance hors d'elle, sinon il aurait
        // un second profil, sans la connexion ni les autorisations (HorsVirtualisation.cs).
        if (HorsVirtualisation.RelancerSiVirtualise()) return 0;

        WinRT.ComWrappersSupport.InitializeComWrappers();

        var principale = AppInstance.FindOrRegisterForKey(CleInstance);
        if (!principale.IsCurrent)
        {
            // Une fenêtre existe déjà : on lui passe la main et on s'arrête. Sur un fil à part, pour ne pas bloquer
            // le fil de l'interface pendant l'attente.
            var activation = AppInstance.GetCurrent().GetActivatedEventArgs();
            Task.Run(() => principale.RedirectActivationToAsync(activation).AsTask()).Wait();
            return 0;
        }

        Application.Start(_parametres =>
        {
            var contexte = new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread());
            SynchronizationContext.SetSynchronizationContext(contexte);
            _ = new App(principale);
        });
        return 0;
    }
}
