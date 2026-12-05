using System.Globalization;
using PacketOrbit.Core.Bridge;
using PacketOrbit.Core.History;
using PacketOrbit.Core.Update;
using PacketOrbit.Core.Win;

namespace PacketOrbit.Core.App;

public sealed class HostServices
{
    public Func<IReadOnlyList<FlowDto>> CurrentFlows { get; init; } = () => [];
    public Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;
    public TimeZoneInfo Zone { get; init; } = TimeZoneInfo.Local;
    public Func<int, ProcessDescription>? Describe { get; init; }
    public Action<string>? Reveal { get; init; }
    public Func<string, string, byte[], string?>? SaveFile { get; init; }
    public Func<Task<byte[]?>>? CapturePng { get; init; }
    public Func<string?>? PickHistoryFile { get; init; }
    public HistoryStore? History { get; init; }
    public Func<string?> CloudNote { get; init; } = () => null;
    public CultureInfo UiCulture { get; init; } = CultureInfo.CurrentUICulture;
    public Func<CancellationToken, Task<UpdateResult>>? CheckUpdate { get; init; }
    public long MaxImportBytes { get; init; } = 512L * 1024 * 1024;
    public long MaxExportRows { get; init; } = 1_000_000;
}
