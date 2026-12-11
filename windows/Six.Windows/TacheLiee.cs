using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Six.Windows;

/// <summary>
/// Programmes lancés par Six (moteur de dictée…) liés à Six par un « job » Windows : ils s'arrêtent avec Six, même si
/// Six est tué ou plante (sans ça, chaque moteur orphelin gardait environ 1 Go de mémoire).
/// </summary>
internal static class TacheLiee
{
    private static readonly nint Job = Creer();

    private static nint Creer()
    {
        var job = CreateJobObject(0, null);
        if (job == 0) return 0;
        var infos = new JobObjectExtendedLimitInformation
        {
            BasicLimitInformation = new JobObjectBasicLimitInformation { LimitFlags = 0x2000 /* KILL_ON_JOB_CLOSE */ },
        };
        var taille = Marshal.SizeOf<JobObjectExtendedLimitInformation>();
        var p = Marshal.AllocHGlobal(taille);
        try
        {
            Marshal.StructureToPtr(infos, p, false);
            if (!SetInformationJobObject(job, 9 /* ExtendedLimitInformation */, p, (uint)taille))
            {
                CloseHandle(job);
                return 0;
            }
        }
        finally
        {
            Marshal.FreeHGlobal(p);
        }
        return job; // jamais fermé : Windows le ferme à la sortie de Six, ce qui arrête les programmes liés
    }

    /// <summary>Lie le programme à Six (sans effet si Windows refuse : il reste arrêté à la fermeture normale).</summary>
    public static void Lier(Process? p)
    {
        if (p is null || Job == 0) return;
        try
        {
            AssignProcessToJobObject(Job, p.Handle);
        }
        catch (InvalidOperationException)
        {
            /* déjà terminé */
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobObjectBasicLimitInformation
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public nuint MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public nuint Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobObjectExtendedLimitInformation
    {
        public JobObjectBasicLimitInformation BasicLimitInformation;
        public IoCounters IoInfo;
        public nuint ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern nint CreateJobObject(nint attributs, string? nom);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(nint job, int classe, nint infos, uint taille);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(nint job, nint processus);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(nint h);
}
