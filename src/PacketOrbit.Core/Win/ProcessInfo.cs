using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace PacketOrbit.Core.Win;

public enum SignatureStatus { Signed, Unsigned, Untrusted }

public sealed record SignatureInfo(SignatureStatus Status, string? Signer);

public sealed record ProcessDescription(int Pid, string? Path, SignatureInfo? Signature);

public interface IProcessInspector
{
    string? PathOf(int pid);
    SignatureInfo Signature(string path);
}

public sealed class ProcessInfoService(IProcessInspector inspector)
{
    private readonly ConcurrentDictionary<string, SignatureInfo> _signatures = new(StringComparer.OrdinalIgnoreCase);

    public ProcessDescription Describe(int pid)
    {
        var path = inspector.PathOf(pid);
        if (path is null) return new ProcessDescription(pid, null, null);
        return new ProcessDescription(pid, path, _signatures.GetOrAdd(path, inspector.Signature));
    }
}

public sealed class WindowsProcessInspector : IProcessInspector
{
    private const uint ProcessQueryLimitedInformation = 0x1000;
    private const int TrustENoSignature = unchecked((int)0x800B0100);
    private const int TrustESubjectFormUnknown = unchecked((int)0x800B0003);
    private const int TrustEProviderUnknown = unchecked((int)0x800B0001);
    private static readonly Guid GenericVerifyV2 = new("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");

    public string? PathOf(int pid)
    {
        if (!OperatingSystem.IsWindows() || pid <= 4) return null;
        var h = OpenProcess(ProcessQueryLimitedInformation, false, (uint)pid);
        if (h == IntPtr.Zero) return null;
        try
        {
            var sb = new StringBuilder(1024);
            var size = (uint)sb.Capacity;
            return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString(0, (int)size) : null;
        }
        finally { CloseHandle(h); }
    }

    public SignatureInfo Signature(string path)
    {
        if (!OperatingSystem.IsWindows() || !File.Exists(path)) return new SignatureInfo(SignatureStatus.Untrusted, null);
        try
        {
            var embedded = VerifyFile(path);
            if (embedded.Status != SignatureStatus.Unsigned) return embedded;
            return VerifyCatalog(path) ?? embedded;
        }
        catch (Exception)
        {
            return new SignatureInfo(SignatureStatus.Untrusted, null);
        }
    }

    private static SignatureInfo VerifyFile(string path)
    {
        var pathPtr = Marshal.StringToCoTaskMemUni(path);
        var info = new WintrustFileInfo { cbStruct = (uint)Marshal.SizeOf<WintrustFileInfo>(), pcwszFilePath = pathPtr };
        var infoPtr = Marshal.AllocCoTaskMem(Marshal.SizeOf<WintrustFileInfo>());
        try
        {
            Marshal.StructureToPtr(info, infoPtr, false);
            return Verify(1, infoPtr);
        }
        finally
        {
            Marshal.FreeCoTaskMem(infoPtr);
            Marshal.FreeCoTaskMem(pathPtr);
        }
    }

    private static SignatureInfo? VerifyCatalog(string path)
    {
        if (!CryptCATAdminAcquireContext2(out var admin, IntPtr.Zero, "SHA256", IntPtr.Zero, 0)) return null;
        var catInfo = IntPtr.Zero;
        try
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            uint size = 0;
            CryptCATAdminCalcHashFromFileHandle2(admin, fs.SafeFileHandle.DangerousGetHandle(), ref size, null, 0);
            if (size == 0) return null;
            var hash = new byte[size];
            if (!CryptCATAdminCalcHashFromFileHandle2(admin, fs.SafeFileHandle.DangerousGetHandle(), ref size, hash, 0)) return null;
            var prev = IntPtr.Zero;
            catInfo = CryptCATAdminEnumCatalogFromHash(admin, hash, size, 0, ref prev);
            if (catInfo == IntPtr.Zero) return null;
            var ci = new CatalogInfo { cbStruct = (uint)Marshal.SizeOf<CatalogInfo>() };
            if (!CryptCATCatalogInfoFromContext(catInfo, ref ci, 0)) return null;
            var catPtr = Marshal.StringToCoTaskMemUni(ci.wszCatalogFile);
            var tagPtr = Marshal.StringToCoTaskMemUni(Convert.ToHexString(hash));
            var memberPtr = Marshal.StringToCoTaskMemUni(path);
            var hashPtr = Marshal.AllocCoTaskMem(hash.Length);
            Marshal.Copy(hash, 0, hashPtr, hash.Length);
            var wci = new WintrustCatalogInfo
            {
                cbStruct = (uint)Marshal.SizeOf<WintrustCatalogInfo>(),
                pcwszCatalogFilePath = catPtr,
                pcwszMemberTag = tagPtr,
                pcwszMemberFilePath = memberPtr,
                pbCalculatedFileHash = hashPtr,
                cbCalculatedFileHash = size,
                hCatAdmin = admin,
            };
            var wciPtr = Marshal.AllocCoTaskMem(Marshal.SizeOf<WintrustCatalogInfo>());
            try
            {
                Marshal.StructureToPtr(wci, wciPtr, false);
                return Verify(2, wciPtr);
            }
            finally
            {
                Marshal.FreeCoTaskMem(wciPtr);
                Marshal.FreeCoTaskMem(hashPtr);
                Marshal.FreeCoTaskMem(memberPtr);
                Marshal.FreeCoTaskMem(tagPtr);
                Marshal.FreeCoTaskMem(catPtr);
            }
        }
        finally
        {
            if (catInfo != IntPtr.Zero) CryptCATAdminReleaseCatalogContext(admin, catInfo, 0);
            CryptCATAdminReleaseContext(admin, 0);
        }
    }

    private static SignatureInfo Verify(uint unionChoice, IntPtr union)
    {
        var data = new WintrustData
        {
            cbStruct = (uint)Marshal.SizeOf<WintrustData>(),
            dwUIChoice = 2,
            fdwRevocationChecks = 0,
            dwUnionChoice = unionChoice,
            pUnion = union,
            dwStateAction = 1,
            dwProvFlags = 0x1000 | 0x10,
        };
        var action = GenericVerifyV2;
        var result = WinVerifyTrust(new IntPtr(-1), ref action, ref data);
        try
        {
            if (result is TrustENoSignature or TrustESubjectFormUnknown or TrustEProviderUnknown) return new SignatureInfo(SignatureStatus.Unsigned, null);
            var signer = SignerName(data.hWVTStateData);
            return new SignatureInfo(result == 0 ? SignatureStatus.Signed : SignatureStatus.Untrusted, signer);
        }
        finally
        {
            data.dwStateAction = 2;
            WinVerifyTrust(new IntPtr(-1), ref action, ref data);
        }
    }

    private static string? SignerName(IntPtr state)
    {
        if (state == IntPtr.Zero) return null;
        var prov = WTHelperProvDataFromStateData(state);
        if (prov == IntPtr.Zero) return null;
        var sgnr = WTHelperGetProvSignerFromChain(prov, 0, false, 0);
        if (sgnr == IntPtr.Zero) return null;
        var cert = WTHelperGetProvCertFromChain(sgnr, 0);
        if (cert == IntPtr.Zero) return null;
        var ctx = Marshal.ReadIntPtr(cert, IntPtr.Size);
        if (ctx == IntPtr.Zero) return null;
        using var x = new X509Certificate2(ctx);
        var org = x.SubjectName.EnumerateRelativeDistinguishedNames()
            .Where(r => r.GetSingleElementType().Value == "2.5.4.10")
            .Select(r => r.GetSingleElementValue())
            .FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
        var name = org ?? x.GetNameInfo(X509NameType.SimpleName, false);
        return string.IsNullOrWhiteSpace(name) ? null : name;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WintrustFileInfo
    {
        public uint cbStruct;
        public IntPtr pcwszFilePath;
        public IntPtr hFile;
        public IntPtr pgKnownSubject;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WintrustCatalogInfo
    {
        public uint cbStruct;
        public uint dwCatalogVersion;
        public IntPtr pcwszCatalogFilePath;
        public IntPtr pcwszMemberTag;
        public IntPtr pcwszMemberFilePath;
        public IntPtr hMemberFile;
        public IntPtr pbCalculatedFileHash;
        public uint cbCalculatedFileHash;
        public IntPtr pcCatalogContext;
        public IntPtr hCatAdmin;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WintrustData
    {
        public uint cbStruct;
        public IntPtr pPolicyCallbackData;
        public IntPtr pSIPClientData;
        public uint dwUIChoice;
        public uint fdwRevocationChecks;
        public uint dwUnionChoice;
        public IntPtr pUnion;
        public uint dwStateAction;
        public IntPtr hWVTStateData;
        public IntPtr pwszURLReference;
        public uint dwProvFlags;
        public uint dwUIContext;
        public IntPtr pSignatureSettings;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CatalogInfo
    {
        public uint cbStruct;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string wszCatalogFile;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr h);

    [DllImport("wintrust.dll", CharSet = CharSet.Unicode)]
    private static extern int WinVerifyTrust(IntPtr hwnd, ref Guid action, ref WintrustData data);

    [DllImport("wintrust.dll")]
    private static extern IntPtr WTHelperProvDataFromStateData(IntPtr state);

    [DllImport("wintrust.dll")]
    private static extern IntPtr WTHelperGetProvSignerFromChain(IntPtr prov, uint signerIdx, bool counterSigner, uint counterSignerIdx);

    [DllImport("wintrust.dll")]
    private static extern IntPtr WTHelperGetProvCertFromChain(IntPtr sgnr, uint certIdx);

    [DllImport("wintrust.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptCATAdminAcquireContext2(out IntPtr admin, IntPtr subsystem, string hashAlgorithm, IntPtr strongHashPolicy, uint flags);

    [DllImport("wintrust.dll", SetLastError = true)]
    private static extern bool CryptCATAdminCalcHashFromFileHandle2(IntPtr admin, IntPtr file, ref uint size, byte[]? hash, uint flags);

    [DllImport("wintrust.dll", SetLastError = true)]
    private static extern IntPtr CryptCATAdminEnumCatalogFromHash(IntPtr admin, byte[] hash, uint size, uint flags, ref IntPtr prev);

    [DllImport("wintrust.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptCATCatalogInfoFromContext(IntPtr catInfo, ref CatalogInfo info, uint flags);

    [DllImport("wintrust.dll")]
    private static extern bool CryptCATAdminReleaseCatalogContext(IntPtr admin, IntPtr catInfo, uint flags);

    [DllImport("wintrust.dll")]
    private static extern bool CryptCATAdminReleaseContext(IntPtr admin, uint flags);
}
