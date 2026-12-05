using Microsoft.Data.Sqlite;

namespace PacketOrbit.Core.History;

public sealed record HistoryRow(
    DateTimeOffset At, string App, string AppName, string Exe, string Ip, string? Host, string Kind,
    string Country, string? Cc, string? City, string? Region, double? Lat, double? Lon,
    long? Asn, string? AsOrg, string Protos, string Ports, long Down, long Up)
{
    public string Id => $"{(Exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? Exe[..^4] : Exe).ToLowerInvariant()}|{Ip}";
}

public sealed record TimelineBin(DateTimeOffset Start, long Down, long Up);

public sealed class HistoryStore : IDisposable
{
    public const int BucketSeconds = 10;
    private const string Columns = "t, app, app_name, exe, ip, host, kind, country, cc, city, region, lat, lon, asn, as_org, protos, ports, down, up";
    private readonly SqliteConnection _db;
    private readonly Lock _lock = new();
    private bool _disposed;

    public HistoryStore(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        FilePath = path;
        _db = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = path, Pooling = false }.ToString());
        _db.Open();
        Init();
    }

    private HistoryStore()
    {
        _db = new SqliteConnection("Data Source=:memory:");
        _db.Open();
        Init();
    }

    public string? FilePath { get; }

    public static HistoryStore InMemory(IEnumerable<HistoryRow> rows)
    {
        var s = new HistoryStore();
        s.Insert(rows);
        return s;
    }

    public static long Bucket(DateTimeOffset t)
    {
        var u = t.ToUnixTimeSeconds();
        return u - (((u % BucketSeconds) + BucketSeconds) % BucketSeconds);
    }

    private void Init()
    {
        if (FilePath is not null && Scalar("PRAGMA auto_vacuum;") != 2)
        {
            Exec("PRAGMA auto_vacuum=INCREMENTAL;");
            Exec("VACUUM;");
        }
        Exec("PRAGMA journal_mode=WAL;");
        Exec("""
            CREATE TABLE IF NOT EXISTS flows(
              t INTEGER NOT NULL, app TEXT NOT NULL, app_name TEXT NOT NULL, exe TEXT NOT NULL, ip TEXT NOT NULL, host TEXT, kind TEXT NOT NULL,
              country TEXT NOT NULL, cc TEXT, city TEXT, region TEXT, lat REAL, lon REAL, asn INTEGER, as_org TEXT,
              protos TEXT NOT NULL, ports TEXT NOT NULL, down INTEGER NOT NULL, up INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS flows_t ON flows(t);
            PRAGMA user_version = 1;
            """);
    }

    public void Insert(IEnumerable<HistoryRow> rows)
    {
        lock (_lock)
        {
            if (_disposed) return;
            using var tx = _db.BeginTransaction();
            using var cmd = _db.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = $"INSERT INTO flows({Columns}) VALUES($t,$app,$app_name,$exe,$ip,$host,$kind,$country,$cc,$city,$region,$lat,$lon,$asn,$as_org,$protos,$ports,$down,$up)";
            var p = new Dictionary<string, SqliteParameter>();
            foreach (var name in Columns.Split(", ")) p[name] = cmd.Parameters.Add("$" + name, SqliteType.Text);
            foreach (var r in rows)
            {
                p["t"].Value = Bucket(r.At);
                p["app"].Value = r.App; p["app_name"].Value = r.AppName; p["exe"].Value = r.Exe; p["ip"].Value = r.Ip;
                p["host"].Value = (object?)r.Host ?? DBNull.Value; p["kind"].Value = r.Kind; p["country"].Value = r.Country;
                p["cc"].Value = (object?)r.Cc ?? DBNull.Value; p["city"].Value = (object?)r.City ?? DBNull.Value; p["region"].Value = (object?)r.Region ?? DBNull.Value;
                p["lat"].Value = (object?)r.Lat ?? DBNull.Value; p["lon"].Value = (object?)r.Lon ?? DBNull.Value;
                p["asn"].Value = (object?)r.Asn ?? DBNull.Value; p["as_org"].Value = (object?)r.AsOrg ?? DBNull.Value;
                p["protos"].Value = r.Protos; p["ports"].Value = r.Ports; p["down"].Value = r.Down; p["up"].Value = r.Up;
                cmd.ExecuteNonQuery();
            }
            tx.Commit();
        }
    }

    public IReadOnlyList<HistoryRow> At(DateTimeOffset t) => Query("WHERE t = $a ORDER BY down + up DESC", ("$a", Bucket(t)));

    public IReadOnlyList<HistoryRow> Range(DateTimeOffset from, DateTimeOffset to) =>
        Query("WHERE t >= $a AND t < $b ORDER BY t, down + up DESC", ("$a", from.ToUnixTimeSeconds()), ("$b", to.ToUnixTimeSeconds()));

    public IReadOnlyList<HistoryRow> Series(string id, DateTimeOffset from, DateTimeOffset to)
    {
        var i = id.LastIndexOf('|');
        if (i <= 0) return [];
        return Query("WHERE (lower(exe) = $e OR lower(exe) = $e || '.exe') AND ip = $i AND t >= $a AND t < $b ORDER BY t",
            ("$e", id[..i].ToLowerInvariant()), ("$i", id[(i + 1)..]), ("$a", from.ToUnixTimeSeconds()), ("$b", to.ToUnixTimeSeconds()));
    }

    public IReadOnlyList<HistoryRow> Totals(DateTimeOffset from, DateTimeOffset to, int limit = 5000)
    {
        lock (_lock)
        {
            if (_disposed) return [];
            using var cmd = _db.CreateCommand();
            cmd.CommandText = """
                SELECT MAX(t), app, app_name, exe, ip, host, kind, country, cc, city, region, lat, lon, asn, as_org, protos, ports, SUM(down) AS d, SUM(up) AS u
                FROM flows WHERE t >= $a AND t < $b
                GROUP BY CASE WHEN lower(exe) LIKE '%.exe' THEN substr(lower(exe), 1, length(exe) - 4) ELSE lower(exe) END, ip
                ORDER BY d + u DESC LIMIT $n
                """;
            cmd.Parameters.AddWithValue("$a", from.ToUnixTimeSeconds());
            cmd.Parameters.AddWithValue("$b", to.ToUnixTimeSeconds());
            cmd.Parameters.AddWithValue("$n", Math.Max(1, limit));
            return Read(cmd);
        }
    }

    public IReadOnlyList<TimelineBin> Timeline(DateTimeOffset from, DateTimeOffset to, int bins)
    {
        var a = from.ToUnixTimeSeconds();
        var span = Math.Max(1, to.ToUnixTimeSeconds() - a);
        var size = Math.Max(1, (long)Math.Ceiling(span / (double)Math.Max(1, bins)));
        var n = (int)Math.Ceiling(span / (double)size);
        var result = Enumerable.Range(0, n).Select(i => new TimelineBin(DateTimeOffset.FromUnixTimeSeconds(a + i * size), 0, 0)).ToArray();
        lock (_lock)
        {
            if (_disposed) return result;
            using var cmd = _db.CreateCommand();
            cmd.CommandText = "SELECT (t - $a) / $s AS b, SUM(down), SUM(up) FROM flows WHERE t >= $a AND t < $e GROUP BY b";
            cmd.Parameters.AddWithValue("$a", a);
            cmd.Parameters.AddWithValue("$s", size);
            cmd.Parameters.AddWithValue("$e", a + span);
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var b = (int)r.GetInt64(0);
                if (b >= 0 && b < n) result[b] = result[b] with { Down = r.GetInt64(1), Up = r.GetInt64(2) };
            }
        }
        return result;
    }

    public (DateTimeOffset First, DateTimeOffset Last)? Extent()
    {
        lock (_lock)
        {
            if (_disposed) return null;
            using var cmd = _db.CreateCommand();
            cmd.CommandText = "SELECT MIN(t), MAX(t) FROM flows";
            using var r = cmd.ExecuteReader();
            if (!r.Read() || r.IsDBNull(0)) return null;
            return (DateTimeOffset.FromUnixTimeSeconds(r.GetInt64(0)), DateTimeOffset.FromUnixTimeSeconds(r.GetInt64(1)));
        }
    }

    public void Purge(DateTimeOffset before)
    {
        lock (_lock)
        {
            if (_disposed) return;
            using var cmd = _db.CreateCommand();
            cmd.CommandText = "DELETE FROM flows WHERE t < $a";
            cmd.Parameters.AddWithValue("$a", before.ToUnixTimeSeconds());
            if (cmd.ExecuteNonQuery() == 0) return;
            Exec("PRAGMA incremental_vacuum;");
            if (FilePath is not null) Exec("PRAGMA wal_checkpoint(TRUNCATE);");
        }
    }

    public long Count(DateTimeOffset from, DateTimeOffset to)
    {
        lock (_lock)
        {
            if (_disposed) return 0;
            using var cmd = _db.CreateCommand();
            cmd.CommandText = "SELECT COUNT(*) FROM flows WHERE t >= $a AND t < $b";
            cmd.Parameters.AddWithValue("$a", from.ToUnixTimeSeconds());
            cmd.Parameters.AddWithValue("$b", to.ToUnixTimeSeconds());
            return (long)cmd.ExecuteScalar()!;
        }
    }

    public void Clear()
    {
        lock (_lock)
        {
            if (_disposed) return;
            Exec("DELETE FROM flows;");
            Exec("VACUUM;");
        }
    }

    public long SizeBytes()
    {
        if (FilePath is null) return 0;
        lock (_lock)
        {
            if (_disposed) return 0;
            return (Scalar("PRAGMA page_count;") - Scalar("PRAGMA freelist_count;")) * Scalar("PRAGMA page_size;");
        }
    }

    public void Dispose()
    {
        lock (_lock)
        {
            if (_disposed) return;
            _disposed = true;
            _db.Dispose();
        }
    }

    private IReadOnlyList<HistoryRow> Query(string where, params (string Name, object Value)[] args)
    {
        lock (_lock)
        {
            if (_disposed) return [];
            using var cmd = _db.CreateCommand();
            cmd.CommandText = $"SELECT {Columns} FROM flows {where}";
            foreach (var (n, v) in args) cmd.Parameters.AddWithValue(n, v);
            return Read(cmd);
        }
    }

    private static List<HistoryRow> Read(SqliteCommand cmd)
    {
        {
            using var r = cmd.ExecuteReader();
            var list = new List<HistoryRow>();
            while (r.Read())
            {
                list.Add(new HistoryRow(
                    DateTimeOffset.FromUnixTimeSeconds(r.GetInt64(0)), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4),
                    Str(r, 5), r.GetString(6), r.GetString(7), Str(r, 8), Str(r, 9), Str(r, 10),
                    r.IsDBNull(11) ? null : r.GetDouble(11), r.IsDBNull(12) ? null : r.GetDouble(12),
                    r.IsDBNull(13) ? null : r.GetInt64(13), Str(r, 14), r.GetString(15), r.GetString(16), r.GetInt64(17), r.GetInt64(18)));
            }
            return list;
        }
    }

    private static string? Str(SqliteDataReader r, int i) => r.IsDBNull(i) ? null : r.GetString(i);

    private long Scalar(string sql)
    {
        using var cmd = _db.CreateCommand();
        cmd.CommandText = sql;
        return Convert.ToInt64(cmd.ExecuteScalar(), System.Globalization.CultureInfo.InvariantCulture);
    }

    private void Exec(string sql)
    {
        using var cmd = _db.CreateCommand();
        cmd.CommandText = sql;
        cmd.ExecuteNonQuery();
    }
}
