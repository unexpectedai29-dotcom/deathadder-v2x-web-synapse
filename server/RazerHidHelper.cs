using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

/// <summary>
/// Persistent stdin/stdout JSON-line Win32 HID feature-report bridge (plus optional
/// standalone --http and --probe modes when Node.js is not installed) for
/// Razer DeathAdder V2 X HyperSpeed (VID 0x1532, PID 0x009C).
/// Opens only MI_00 (FeatureReportByteLength == 91) with desiredAccess=0 so
/// no elevation or admin rights are required on Windows 10/11.
/// </summary>
public class RazerHidHelper
{
    private const int RAZER_VID = 0x1532;
    private const int V2X_PID = 0x009C;
    private const int DEFAULT_PORT = 41932;
    private const int MAX_HEADER_BYTES = 16384;
    private const int MAX_BODY_BYTES = 65536;
    private const string GITHUB_PAGES_ORIGIN = "https://unexpectedai29-dotcom.github.io";
    private const string GITHUB_PAGES_APP_URL = "https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/?bridge=1";

    [StructLayout(LayoutKind.Sequential)]
    public struct SP_DEVICE_INTERFACE_DATA
    {
        public int cbSize;
        public Guid InterfaceClassGuid;
        public int Flags;
        public IntPtr Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HIDD_ATTRIBUTES
    {
        public int Size;
        public ushort VendorID;
        public ushort ProductID;
        public ushort VersionNumber;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HIDP_CAPS
    {
        public ushort Usage;
        public ushort UsagePage;
        public ushort InputReportByteLength;
        public ushort OutputReportByteLength;
        public ushort FeatureReportByteLength;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)]
        public ushort[] Reserved;
        public ushort NumberLinkCollectionNodes;
        public ushort NumberInputButtonCaps;
        public ushort NumberInputValueCaps;
        public ushort NumberInputDataIndices;
        public ushort NumberOutputButtonCaps;
        public ushort NumberOutputValueCaps;
        public ushort NumberOutputDataIndices;
        public ushort NumberFeatureButtonCaps;
        public ushort NumberFeatureValueCaps;
        public ushort NumberFeatureDataIndices;
    }

    [DllImport("hid.dll")]
    private static extern void HidD_GetHidGuid(out Guid hidGuid);

    [DllImport("hid.dll")]
    private static extern bool HidD_GetAttributes(IntPtr h, ref HIDD_ATTRIBUTES attr);

    [DllImport("hid.dll", SetLastError = true)]
    private static extern bool HidD_SetFeature(IntPtr h, byte[] reportBuffer, int length);

    [DllImport("hid.dll", SetLastError = true)]
    private static extern bool HidD_GetFeature(IntPtr h, byte[] reportBuffer, int length);

    [DllImport("hid.dll")]
    private static extern bool HidD_GetPreparsedData(IntPtr h, out IntPtr p);

    [DllImport("hid.dll")]
    private static extern bool HidD_FreePreparsedData(IntPtr p);

    [DllImport("hid.dll")]
    private static extern int HidP_GetCaps(IntPtr p, out HIDP_CAPS caps);

    [DllImport("hid.dll", CharSet = CharSet.Unicode)]
    private static extern bool HidD_GetProductString(IntPtr h, StringBuilder buf, int len);

    [DllImport("setupapi.dll", SetLastError = true)]
    private static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr hw, int flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    private static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr d, ref Guid g, int i, ref SP_DEVICE_INTERFACE_DATA data);

    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref SP_DEVICE_INTERFACE_DATA data, IntPtr detail, int sz, out int req, IntPtr dinfo);

    [DllImport("setupapi.dll")]
    private static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateFile(string fn, uint acc, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr h);

    private class HidEndpoint
    {
        public int VendorId;
        public int ProductId;
        public int UsagePage;
        public int Usage;
        public int FeatureLen;
        public int InputLen;
        public int OutputLen;
        public string ProductName;
        public string Path;
    }

    private static readonly object _hidLock = new object();
    private static IntPtr _cachedHandle = new IntPtr(-1);
    private static string _cachedPath = null;

    private static List<HidEndpoint> EnumerateRazerEndpoints(int targetVid, int targetPid)
    {
        var list = new List<HidEndpoint>();
        Guid g;
        HidD_GetHidGuid(out g);
        IntPtr set = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
        if (set == new IntPtr(-1)) return list;

        try
        {
            var ifd = new SP_DEVICE_INTERFACE_DATA();
            ifd.cbSize = Marshal.SizeOf(ifd);
            for (int i = 0; SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref ifd); i++)
            {
                int req = 0;
                SetupDiGetDeviceInterfaceDetail(set, ref ifd, IntPtr.Zero, 0, out req, IntPtr.Zero);
                if (req <= 0) continue;
                IntPtr buf = Marshal.AllocHGlobal(req);
                try
                {
                    Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                    if (!SetupDiGetDeviceInterfaceDetail(set, ref ifd, buf, req, out req, IntPtr.Zero))
                        continue;

                    string devPath = Marshal.PtrToStringUni(IntPtr.Add(buf, 4));
                    if (devPath == null || devPath.IndexOf("vid_" + targetVid.ToString("x4"), StringComparison.OrdinalIgnoreCase) < 0)
                        continue;

                    IntPtr h = CreateFile(devPath, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
                    if (h == new IntPtr(-1)) continue;
                    try
                    {
                        var attr = new HIDD_ATTRIBUTES();
                        attr.Size = Marshal.SizeOf(attr);
                        if (!HidD_GetAttributes(h, ref attr)) continue;
                        if (attr.VendorID != targetVid || (targetPid != 0 && attr.ProductID != targetPid)) continue;

                        var caps = new HIDP_CAPS();
                        IntPtr pp;
                        if (HidD_GetPreparsedData(h, out pp))
                        {
                            HidP_GetCaps(pp, out caps);
                            HidD_FreePreparsedData(pp);
                        }

                        var sb = new StringBuilder(256);
                        HidD_GetProductString(h, sb, 256);

                        list.Add(new HidEndpoint
                        {
                            VendorId = attr.VendorID,
                            ProductId = attr.ProductID,
                            UsagePage = caps.UsagePage,
                            Usage = caps.Usage,
                            FeatureLen = caps.FeatureReportByteLength,
                            InputLen = caps.InputReportByteLength,
                            OutputLen = caps.OutputReportByteLength,
                            ProductName = sb.ToString(),
                            Path = devPath
                        });
                    }
                    finally
                    {
                        CloseHandle(h);
                    }
                }
                finally
                {
                    Marshal.FreeHGlobal(buf);
                }
            }
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(set);
        }
        return list;
    }

    private static string EscapeJson(string s)
    {
        if (s == null) return "";
        return s
            .Replace("\\", "\\\\")
            .Replace("\"", "\\\"")
            .Replace("\r", "")
            .Replace("\n", "")
            .Replace("\t", "\\t");
    }

    private static string SerializeEndpoint(HidEndpoint e)
    {
        var sb = new StringBuilder();
        sb.Append("{")
          .Append("\"vendorId\":").Append(e.VendorId)
          .Append(",\"productId\":").Append(e.ProductId)
          .Append(",\"usagePage\":").Append(e.UsagePage)
          .Append(",\"usage\":").Append(e.Usage)
          .Append(",\"featureReportByteLength\":").Append(e.FeatureLen)
          .Append(",\"inputReportByteLength\":").Append(e.InputLen)
          .Append(",\"outputReportByteLength\":").Append(e.OutputLen)
          .Append(",\"productName\":\"").Append(EscapeJson(e.ProductName)).Append("\"")
          .Append(",\"path\":\"").Append(EscapeJson(e.Path)).Append("\"")
          .Append("}");
        return sb.ToString();
    }

    private static string SerializeEndpointArray(List<HidEndpoint> eps)
    {
        var sb = new StringBuilder("[");
        for (int i = 0; i < eps.Count; i++)
        {
            if (i > 0) sb.Append(",");
            sb.Append(SerializeEndpoint(eps[i]));
        }
        sb.Append("]");
        return sb.ToString();
    }

    private static string ParseStringField(string json, string fieldName)
    {
        var m = Regex.Match(json, "\"" + fieldName + "\"\\s*:\\s*\"([^\"]*)\"");
        return m.Success ? m.Groups[1].Value : "";
    }

    private static bool TryParseIntField(string json, string fieldName, int fallback, out int value)
    {
        var m = Regex.Match(json, "\"" + fieldName + "\"\\s*:\\s*([^,}\\s]+)");
        if (!m.Success)
        {
            value = fallback;
            return true;
        }
        return int.TryParse(m.Groups[1].Value, out value);
    }

    private static byte[] ParseExactHex90(string json, string fieldName)
    {
        string hex = ParseStringField(json, fieldName);
        if (hex.Length != 180 || !Regex.IsMatch(hex, "^[0-9a-fA-F]{180}$"))
        {
            return null;
        }
        byte[] bytes = new byte[90];
        for (int i = 0; i < 90; i++)
        {
            bytes[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16);
        }
        return bytes;
    }

    private static IntPtr EnsureFeatureHandle(out string error)
    {
        error = null;
        if (_cachedHandle != new IntPtr(-1)) return _cachedHandle;
        var endpoints = EnumerateRazerEndpoints(RAZER_VID, V2X_PID);
        foreach (var ep in endpoints)
        {
            if (ep.FeatureLen == 91)
            {
                IntPtr h = CreateFile(ep.Path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
                if (h != new IntPtr(-1))
                {
                    _cachedHandle = h;
                    _cachedPath = ep.Path;
                    return h;
                }
                error = "CreateFile failed Win32=" + Marshal.GetLastWin32Error();
                return new IntPtr(-1);
            }
        }
        error = "No Razer DeathAdder V2 X HyperSpeed (1532:009C) with FeatureLen=91 found";
        return new IntPtr(-1);
    }

    private static void ResetCachedHandle()
    {
        if (_cachedHandle != new IntPtr(-1))
        {
            CloseHandle(_cachedHandle);
            _cachedHandle = new IntPtr(-1);
            _cachedPath = null;
        }
    }

    private static bool TrySendFeature(int reportId, byte[] payload, out string error)
    {
        lock (_hidLock)
        {
            IntPtr h = EnsureFeatureHandle(out error);
            if (h == new IntPtr(-1)) return false;
            byte[] pkt = new byte[91];
            pkt[0] = (byte)reportId;
            Buffer.BlockCopy(payload, 0, pkt, 1, 90);
            bool ok = HidD_SetFeature(h, pkt, 91);
            if (!ok)
            {
                int winErr = Marshal.GetLastWin32Error();
                ResetCachedHandle();
                error = "HidD_SetFeature failed Win32=" + winErr;
                return false;
            }
            error = null;
            return true;
        }
    }

    private static bool TryReceiveFeature(int reportId, out string payloadHex, out string error)
    {
        payloadHex = null;
        lock (_hidLock)
        {
            IntPtr h = EnsureFeatureHandle(out error);
            if (h == new IntPtr(-1)) return false;
            byte[] resp = new byte[91];
            resp[0] = (byte)reportId;
            bool ok = HidD_GetFeature(h, resp, 91);
            if (!ok)
            {
                int winErr = Marshal.GetLastWin32Error();
                ResetCachedHandle();
                error = "HidD_GetFeature failed Win32=" + winErr;
                return false;
            }
            var hex = new StringBuilder(180);
            for (int i = 1; i < 91; i++) hex.Append(resp[i].ToString("X2"));
            payloadHex = hex.ToString();
            error = null;
            return true;
        }
    }

    private static void RunStdioLoop()
    {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;
        try
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;
                int reqId;
                TryParseIntField(line, "id", 0, out reqId);
                string action = ParseStringField(line, "action");

                try
                {
                    if (action == "list")
                    {
                        List<HidEndpoint> eps;
                        lock (_hidLock)
                        {
                            eps = EnumerateRazerEndpoints(RAZER_VID, V2X_PID);
                        }
                        Console.WriteLine(
                            "{\"id\":" + reqId + ",\"ok\":true,\"endpoints\":" + SerializeEndpointArray(eps) + "}"
                        );
                    }
                    else if (action == "send")
                    {
                        int reportId;
                        if (!TryParseIntField(line, "reportId", 0, out reportId) || reportId < 0 || reportId > 255)
                        {
                            Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"reportId must be an integer between 0 and 255\"}");
                            continue;
                        }
                        byte[] payload = ParseExactHex90(line, "payloadHex");
                        if (payload == null)
                        {
                            Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"payloadHex must be 90 bytes\"}");
                            continue;
                        }
                        string err;
                        if (!TrySendFeature(reportId, payload, out err))
                        {
                            Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}");
                            continue;
                        }
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true}");
                    }
                    else if (action == "receive")
                    {
                        int reportId;
                        if (!TryParseIntField(line, "reportId", 0, out reportId) || reportId < 0 || reportId > 255)
                        {
                            Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"reportId must be an integer between 0 and 255\"}");
                            continue;
                        }
                        string payloadHex;
                        string err;
                        if (!TryReceiveFeature(reportId, out payloadHex, out err))
                        {
                            Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}");
                            continue;
                        }
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true,\"payloadHex\":\"" + payloadHex + "\"}");
                    }
                    else if (action == "reset")
                    {
                        lock (_hidLock)
                        {
                            ResetCachedHandle();
                        }
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true}");
                    }
                    else
                    {
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"Unknown action\"}");
                    }
                }
                catch (Exception ex)
                {
                    lock (_hidLock)
                    {
                        ResetCachedHandle();
                    }
                    Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(ex.Message) + "\"}");
                }
                Console.Out.Flush();
            }
        }
        finally
        {
            lock (_hidLock)
            {
                ResetCachedHandle();
            }
        }
    }

    private static bool TryParseOrigin(string origin, out Uri parsedUri, out string normalizedOrigin)
    {
        parsedUri = null;
        normalizedOrigin = null;
        if (string.IsNullOrEmpty(origin)) return false;
        if (origin.EndsWith("/", StringComparison.Ordinal) ||
            origin.IndexOf('?') >= 0 ||
            origin.IndexOf('#') >= 0 ||
            origin.IndexOf('@') >= 0)
        {
            return false;
        }
        Uri uri;
        if (!Uri.TryCreate(origin, UriKind.Absolute, out uri)) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        if (uri.AbsolutePath != "/" || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)) return false;
        string scheme = uri.Scheme.ToLowerInvariant();
        if (scheme != "http" && scheme != "https") return false;
        parsedUri = uri;
        normalizedOrigin = scheme + "://" + uri.Host.ToLowerInvariant() + (uri.IsDefaultPort ? "" : ":" + uri.Port);
        return true;
    }

    private static HashSet<string> BuildExtraAllowedOrigins()
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string raw = Environment.GetEnvironmentVariable("BRIDGE_ALLOWED_ORIGINS");
        if (string.IsNullOrEmpty(raw)) return set;
        foreach (string item in raw.Split(','))
        {
            string trimmed = item.Trim();
            if (trimmed.Length == 0) continue;
            Uri parsed;
            string normalized;
            if (TryParseOrigin(trimmed, out parsed, out normalized))
            {
                set.Add(normalized);
            }
        }
        return set;
    }

    private static bool IsAllowedOrigin(string origin, HashSet<string> extraAllowed)
    {
        Uri uri;
        string normalized;
        if (!TryParseOrigin(origin, out uri, out normalized)) return false;
        string dnsHost = uri.DnsSafeHost;
        IPAddress ip;
        if (string.Equals(dnsHost, "127.0.0.1", StringComparison.Ordinal) ||
            string.Equals(dnsHost, "localhost", StringComparison.OrdinalIgnoreCase) ||
            (IPAddress.TryParse(dnsHost, out ip) && ip.Equals(IPAddress.IPv6Loopback)))
        {
            return true;
        }
        if (uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(normalized, GITHUB_PAGES_ORIGIN, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
            if (extraAllowed.Contains(normalized))
            {
                return true;
            }
        }
        return false;
    }

    private static void AppendCorsHeaders(StringBuilder hdr, string origin, bool preflight)
    {
        if (preflight)
        {
            hdr.Append("Vary: Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network\r\n");
        }
        else
        {
            hdr.Append("Vary: Origin\r\n");
        }
        if (!string.IsNullOrEmpty(origin))
        {
            hdr.Append("Access-Control-Allow-Origin: ").Append(origin).Append("\r\n");
            hdr.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            hdr.Append("Access-Control-Allow-Headers: Content-Type\r\n");
            hdr.Append("Access-Control-Allow-Private-Network: true\r\n");
            if (preflight)
            {
                hdr.Append("Access-Control-Max-Age: 600\r\n");
            }
        }
    }

    private static string StatusReason(int statusCode)
    {
        switch (statusCode)
        {
            case 200: return "OK";
            case 204: return "No Content";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 413: return "Payload Too Large";
            case 500: return "Internal Server Error";
            case 502: return "Bad Gateway";
            default: return "OK";
        }
    }

    private static void WriteHttpResponse(
        NetworkStream stream,
        int statusCode,
        string contentType,
        byte[] bodyBytes,
        string allowedOrigin,
        bool preflight
    )
    {
        var hdr = new StringBuilder();
        hdr.Append("HTTP/1.1 ").Append(statusCode).Append(' ').Append(StatusReason(statusCode)).Append("\r\n");
        hdr.Append("Cache-Control: no-store\r\n");
        hdr.Append("Connection: close\r\n");
        AppendCorsHeaders(hdr, allowedOrigin, preflight);
        if (contentType != null)
        {
            hdr.Append("Content-Type: ").Append(contentType).Append("\r\n");
        }
        int len = bodyBytes != null ? bodyBytes.Length : 0;
        hdr.Append("Content-Length: ").Append(len).Append("\r\n\r\n");
        byte[] headerBytes = Encoding.ASCII.GetBytes(hdr.ToString());
        stream.Write(headerBytes, 0, headerBytes.Length);
        if (len > 0)
        {
            stream.Write(bodyBytes, 0, len);
        }
        stream.Flush();
    }

    private static void WriteJsonResponse(NetworkStream stream, int statusCode, string json, string allowedOrigin)
    {
        WriteHttpResponse(
            stream,
            statusCode,
            "application/json; charset=utf-8",
            Encoding.UTF8.GetBytes(json),
            allowedOrigin,
            false
        );
    }

    private static string GetMimeType(string filePath)
    {
        string ext = Path.GetExtension(filePath).ToLowerInvariant();
        switch (ext)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "application/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".svg": return "image/svg+xml";
            case ".json": return "application/json; charset=utf-8";
            case ".png": return "image/png";
            case ".ico": return "image/x-icon";
            case ".zip": return "application/zip";
            case ".txt": return "text/plain; charset=utf-8";
            case ".woff2": return "font/woff2";
            default: return "application/octet-stream";
        }
    }

    private static string BuildStandaloneBridgeHtml(int port)
    {
        return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\" />"
            + "<title>Synapse Web — Windows HID Bridge</title>"
            + "<style>body{background:#101010;color:#f3f3f3;font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;line-height:1.5}a{color:#44d62c;font-weight:600}code{background:#1e1e1e;padding:2px 6px;border-radius:4px}</style>"
            + "</head><body><h1>Windows HID Bridge Running</h1>"
            + "<p>Listening at <code>http://127.0.0.1:" + port + "/api/hid/status</code> (built-in .NET fallback).</p>"
            + "<p><a href=\"" + GITHUB_PAGES_APP_URL + "\">Open Synapse Web (GitHub Pages) &rarr;</a></p>"
            + "</body></html>";
    }

    private static bool TryReadChunkedBody(
        NetworkStream stream,
        byte[] initialBytes,
        int initialOffset,
        out string bodyText,
        out int errorStatus,
        out string errorMessage
    )
    {
        bodyText = "";
        errorStatus = 400;
        errorMessage = "Malformed chunked request body";

        int bufPos = initialOffset;
        int bufLen = initialBytes.Length;
        byte[] readBuf = new byte[4096];

        Func<int> readByte = () =>
        {
            if (bufPos < bufLen) return initialBytes[bufPos++];
            int n = stream.Read(readBuf, 0, readBuf.Length);
            if (n <= 0) return -1;
            initialBytes = readBuf;
            bufPos = 1;
            bufLen = n;
            return readBuf[0];
        };

        Func<string> readLineCrlf = () =>
        {
            var sb = new StringBuilder();
            while (sb.Length < 128)
            {
                int b = readByte();
                if (b < 0) return null;
                if (b == 13)
                {
                    int lf = readByte();
                    if (lf == 10) return sb.ToString();
                    return null;
                }
                sb.Append((char)b);
            }
            return null;
        };

        using (var bodyStream = new MemoryStream())
        {
            while (true)
            {
                string sizeLine = readLineCrlf();
                if (sizeLine == null) return false;
                int semi = sizeLine.IndexOf(';');
                string hexPart = (semi >= 0 ? sizeLine.Substring(0, semi) : sizeLine).Trim();
                int chunkSize;
                try
                {
                    chunkSize = Convert.ToInt32(hexPart, 16);
                }
                catch
                {
                    return false;
                }
                if (chunkSize < 0) return false;
                if (chunkSize == 0)
                {
                    while (true)
                    {
                        string trailer = readLineCrlf();
                        if (trailer == null) return false;
                        if (trailer.Length == 0) break;
                    }
                    break;
                }
                if (bodyStream.Length + chunkSize > MAX_BODY_BYTES)
                {
                    errorStatus = 413;
                    errorMessage = "Request body too large";
                    return false;
                }
                for (int i = 0; i < chunkSize; i++)
                {
                    int b = readByte();
                    if (b < 0) return false;
                    bodyStream.WriteByte((byte)b);
                }
                string crlf = readLineCrlf();
                if (crlf == null || crlf.Length != 0) return false;
            }
            bodyText = Encoding.UTF8.GetString(bodyStream.ToArray());
            return true;
        }
    }

    private static bool TryReadHttpRequest(
        NetworkStream stream,
        out string method,
        out string urlPath,
        out Dictionary<string, string> headers,
        out string bodyText,
        out int errorStatus,
        out string errorMessage
    )
    {
        method = null;
        urlPath = "/";
        headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        bodyText = "";
        errorStatus = 400;
        errorMessage = "Malformed HTTP request";

        var buffer = new byte[4096];
        using (var ms = new MemoryStream())
        {
            int headerEnd = -1;
            while (headerEnd < 0)
            {
                int read = stream.Read(buffer, 0, buffer.Length);
                if (read <= 0) return false;
                ms.Write(buffer, 0, read);
                if (ms.Length > MAX_HEADER_BYTES)
                {
                    errorStatus = 400;
                    errorMessage = "HTTP headers too large";
                    return false;
                }
                byte[] current = ms.GetBuffer();
                int len = (int)ms.Length;
                for (int i = 0; i <= len - 4; i++)
                {
                    if (current[i] == 13 && current[i + 1] == 10 && current[i + 2] == 13 && current[i + 3] == 10)
                    {
                        headerEnd = i;
                        break;
                    }
                }
            }

            byte[] all = ms.ToArray();
            string headerText = Encoding.ASCII.GetString(all, 0, headerEnd);
            string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length == 0) return false;

            string[] parts = lines[0].Split(' ');
            if (parts.Length < 2) return false;
            method = parts[0].Trim().ToUpperInvariant();
            string rawTarget = parts[1].Trim();
            int qIdx = rawTarget.IndexOf('?');
            urlPath = qIdx >= 0 ? rawTarget.Substring(0, qIdx) : rawTarget;

            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon <= 0) continue;
                string name = lines[i].Substring(0, colon).Trim();
                string val = lines[i].Substring(colon + 1).Trim();
                headers[name] = val;
            }

            string te;
            if (headers.TryGetValue("Transfer-Encoding", out te) && te.IndexOf("chunked", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return TryReadChunkedBody(stream, all, headerEnd + 4, out bodyText, out errorStatus, out errorMessage);
            }

            int contentLength = 0;
            string clHeader;
            if (headers.TryGetValue("Content-Length", out clHeader))
            {
                if (!int.TryParse(clHeader, out contentLength) || contentLength < 0)
                {
                    errorStatus = 400;
                    errorMessage = "Invalid Content-Length";
                    return false;
                }
                if (contentLength > MAX_BODY_BYTES)
                {
                    errorStatus = 413;
                    errorMessage = "Request body too large";
                    return false;
                }
            }

            if (contentLength > 0)
            {
                int bodyStart = headerEnd + 4;
                int already = all.Length - bodyStart;
                byte[] bodyBytes = new byte[contentLength];
                int copied = Math.Min(already, contentLength);
                if (copied > 0)
                {
                    Buffer.BlockCopy(all, bodyStart, bodyBytes, 0, copied);
                }
                int offset = copied;
                while (offset < contentLength)
                {
                    int r = stream.Read(bodyBytes, offset, contentLength - offset);
                    if (r <= 0)
                    {
                        errorStatus = 400;
                        errorMessage = "Unexpected EOF while reading request body";
                        return false;
                    }
                    offset += r;
                }
                bodyText = Encoding.UTF8.GetString(bodyBytes);
            }
        }
        return true;
    }

    private static void HandleHttpClient(TcpClient client, int port, bool serveDist, string distDir, HashSet<string> extraAllowed)
    {
        try
        {
            using (client)
            {
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 5000;
                using (NetworkStream stream = client.GetStream())
                {
                    string method;
                    string urlPath;
                    Dictionary<string, string> headers;
                    string bodyText;
                    int reqErrStatus;
                    string reqErrMessage;
                    if (!TryReadHttpRequest(stream, out method, out urlPath, out headers, out bodyText, out reqErrStatus, out reqErrMessage))
                    {
                        WriteJsonResponse(stream, reqErrStatus, "{\"ok\":false,\"error\":\"" + EscapeJson(reqErrMessage) + "\"}", null);
                        return;
                    }

                    string origin;
                    headers.TryGetValue("Origin", out origin);
                    bool hasOrigin = !string.IsNullOrEmpty(origin);
                    bool originAllowed = hasOrigin && IsAllowedOrigin(origin, extraAllowed);
                    string corsOrigin = originAllowed ? origin : null;

                    if (method == "OPTIONS")
                    {
                        if (hasOrigin && !originAllowed)
                        {
                            WriteJsonResponse(stream, 403, "{\"ok\":false,\"error\":\"Origin not allowed\"}", null);
                            return;
                        }
                        WriteHttpResponse(stream, 204, null, null, corsOrigin, true);
                        return;
                    }

                    if (urlPath.StartsWith("/api/", StringComparison.Ordinal))
                    {
                        string fetchSite;
                        headers.TryGetValue("Sec-Fetch-Site", out fetchSite);
                        if ((hasOrigin && !originAllowed) || (method == "POST" && !hasOrigin && string.Equals(fetchSite, "cross-site", StringComparison.OrdinalIgnoreCase)))
                        {
                            WriteJsonResponse(stream, 403, "{\"ok\":false,\"error\":\"Origin not allowed\"}", null);
                            return;
                        }
                    }

                    if (method == "GET" && urlPath == "/api/hid/status")
                    {
                        List<HidEndpoint> eps;
                        lock (_hidLock)
                        {
                            eps = EnumerateRazerEndpoints(RAZER_VID, V2X_PID);
                        }
                        HidEndpoint active = null;
                        foreach (var ep in eps)
                        {
                            if (ep.FeatureLen == 91)
                            {
                                active = ep;
                                break;
                            }
                        }
                        string json = "{\"ok\":true,\"platform\":\"win32\",\"bridgeVersion\":\"1.0.0\",\"deviceConnected\":"
                            + (active != null ? "true" : "false")
                            + ",\"activeEndpoint\":" + (active != null ? SerializeEndpoint(active) : "null")
                            + ",\"endpoints\":" + SerializeEndpointArray(eps) + "}";
                        WriteJsonResponse(stream, 200, json, corsOrigin);
                        return;
                    }

                    if (method == "POST" && urlPath == "/api/hid/send")
                    {
                        int reportId;
                        if (!TryParseIntField(bodyText, "reportId", 0, out reportId) || reportId < 0 || reportId > 255)
                        {
                            WriteJsonResponse(stream, 400, "{\"ok\":false,\"error\":\"reportId must be an integer between 0 and 255\"}", corsOrigin);
                            return;
                        }
                        byte[] payload = ParseExactHex90(bodyText, "payloadHex");
                        if (payload == null)
                        {
                            WriteJsonResponse(stream, 400, "{\"ok\":false,\"error\":\"payloadHex must be 180 hex characters (90 bytes)\"}", corsOrigin);
                            return;
                        }
                        string err;
                        if (!TrySendFeature(reportId, payload, out err))
                        {
                            WriteJsonResponse(stream, 502, "{\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}", corsOrigin);
                            return;
                        }
                        WriteJsonResponse(stream, 200, "{\"ok\":true}", corsOrigin);
                        return;
                    }

                    if (method == "POST" && urlPath == "/api/hid/receive")
                    {
                        int reportId;
                        if (!TryParseIntField(bodyText, "reportId", 0, out reportId) || reportId < 0 || reportId > 255)
                        {
                            WriteJsonResponse(stream, 400, "{\"ok\":false,\"error\":\"reportId must be an integer between 0 and 255\"}", corsOrigin);
                            return;
                        }
                        string payloadHex;
                        string err;
                        if (!TryReceiveFeature(reportId, out payloadHex, out err))
                        {
                            WriteJsonResponse(stream, 502, "{\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}", corsOrigin);
                            return;
                        }
                        WriteJsonResponse(stream, 200, "{\"ok\":true,\"payloadHex\":\"" + payloadHex + "\"}", corsOrigin);
                        return;
                    }

                    if (method == "POST" && urlPath == "/api/hid/reset")
                    {
                        lock (_hidLock)
                        {
                            ResetCachedHandle();
                        }
                        WriteJsonResponse(stream, 200, "{\"ok\":true}", corsOrigin);
                        return;
                    }

                    if (method == "GET" && serveDist && !string.IsNullOrEmpty(distDir) && Directory.Exists(distDir))
                    {
                        string decoded;
                        try
                        {
                            decoded = Uri.UnescapeDataString(urlPath == "/" ? "/index.html" : urlPath);
                        }
                        catch
                        {
                            WriteJsonResponse(stream, 400, "{\"ok\":false,\"error\":\"Malformed URL path\"}", corsOrigin);
                            return;
                        }
                        string rel = decoded.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                        string distFull = Path.GetFullPath(distDir);
                        if (!distFull.EndsWith(Path.DirectorySeparatorChar.ToString()))
                        {
                            distFull += Path.DirectorySeparatorChar;
                        }
                        string candidate = Path.GetFullPath(Path.Combine(distFull, rel));
                        if (candidate.StartsWith(distFull, StringComparison.OrdinalIgnoreCase) && File.Exists(candidate))
                        {
                            WriteHttpResponse(stream, 200, GetMimeType(candidate), File.ReadAllBytes(candidate), null, false);
                            return;
                        }
                        if (!urlPath.StartsWith("/downloads/", StringComparison.OrdinalIgnoreCase) && !urlPath.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
                        {
                            string indexFile = Path.Combine(distFull, "index.html");
                            if (File.Exists(indexFile))
                            {
                                WriteHttpResponse(stream, 200, "text/html; charset=utf-8", File.ReadAllBytes(indexFile), null, false);
                                return;
                            }
                        }
                        WriteHttpResponse(stream, 404, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Not found"), null, false);
                        return;
                    }

                    if (method == "GET" && (urlPath == "/" || urlPath == "/index.html"))
                    {
                        WriteHttpResponse(stream, 200, "text/html; charset=utf-8", Encoding.UTF8.GetBytes(BuildStandaloneBridgeHtml(port)), null, false);
                        return;
                    }

                    WriteJsonResponse(stream, 404, "{\"ok\":false,\"error\":\"Unknown route\"}", corsOrigin);
                }
            }
        }
        catch
        {
            // Ignore per-connection socket teardown errors
        }
    }

    private static int RunHttpServer(int requestedPort, bool serveDist)
    {
        HashSet<string> extraAllowed = BuildExtraAllowedOrigins();
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string distDir = Path.GetFullPath(Path.Combine(baseDir, "..", "..", "dist"));
        if (!Directory.Exists(distDir))
        {
            distDir = Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "dist"));
        }

        TcpListener listener = new TcpListener(IPAddress.Loopback, requestedPort);
        try
        {
            listener.Start();
        }
        catch (SocketException ex)
        {
            Console.Error.WriteLine("[HID Bridge] Failed to listen on 127.0.0.1:" + requestedPort + ": " + ex.Message);
            return 1;
        }

        int boundPort = ((IPEndPoint)listener.LocalEndpoint).Port;
        bool stopping = false;
        Action shutdown = () =>
        {
            if (stopping) return;
            stopping = true;
            try { listener.Stop(); } catch { }
            lock (_hidLock) { ResetCachedHandle(); }
        };

        Console.CancelKeyPress += (sender, e) =>
        {
            e.Cancel = true;
            shutdown();
        };
        AppDomain.CurrentDomain.ProcessExit += (sender, e) => shutdown();

        Console.WriteLine("[HID Bridge] Listening at http://127.0.0.1:" + boundPort + " (.NET native fallback)");
        if (serveDist && Directory.Exists(distDir))
        {
            Console.WriteLine("[HID Bridge] Open http://127.0.0.1:" + boundPort + " in your browser");
        }
        else
        {
            Console.WriteLine("[HID Bridge] Open " + GITHUB_PAGES_APP_URL + " or click Retry Bridge");
        }
        Console.Out.Flush();

        try
        {
            while (!stopping)
            {
                TcpClient client = listener.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(_ => HandleHttpClient(client, boundPort, serveDist, distDir, extraAllowed));
            }
        }
        catch (SocketException)
        {
            if (!stopping) throw;
        }
        catch (ObjectDisposedException)
        {
            // Listener stopped cleanly during shutdown
        }
        finally
        {
            shutdown();
        }
        return 0;
    }

    private static int RunProbe(int port, int waitMs)
    {
        DateTime deadline = DateTime.UtcNow.AddMilliseconds(Math.Max(0, waitMs));
        do
        {
            try
            {
                using (var client = new TcpClient())
                {
                    IAsyncResult ar = client.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (ar.AsyncWaitHandle.WaitOne(500))
                    {
                        client.EndConnect(ar);
                        client.ReceiveTimeout = 800;
                        client.SendTimeout = 800;
                        using (NetworkStream stream = client.GetStream())
                        {
                            byte[] req = Encoding.ASCII.GetBytes(
                                "GET /api/hid/status HTTP/1.1\r\nHost: 127.0.0.1:" + port + "\r\nConnection: close\r\n\r\n"
                            );
                            stream.Write(req, 0, req.Length);
                            stream.Flush();
                            var respBuf = new byte[1024];
                            int read = stream.Read(respBuf, 0, respBuf.Length);
                            if (read > 0)
                            {
                                string head = Encoding.ASCII.GetString(respBuf, 0, read);
                                if (head.StartsWith("HTTP/1.1 200", StringComparison.Ordinal) || head.StartsWith("HTTP/1.0 200", StringComparison.Ordinal))
                                {
                                    return 0;
                                }
                            }
                        }
                    }
                }
            }
            catch
            {
                // Keep retrying until deadline
            }
            if (DateTime.UtcNow >= deadline) break;
            Thread.Sleep(200);
        } while (true);

        return 1;
    }

    private static int ParseArgPort(string[] args, int fallback)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i] == "--port" || args[i] == "--probe")
            {
                int parsed;
                if (int.TryParse(args[i + 1], out parsed) && parsed >= 0 && parsed <= 65535)
                {
                    return parsed;
                }
            }
        }
        string envPort = Environment.GetEnvironmentVariable("BRIDGE_PORT") ?? Environment.GetEnvironmentVariable("PORT");
        int envParsed;
        if (!string.IsNullOrEmpty(envPort) && int.TryParse(envPort, out envParsed) && envParsed >= 0 && envParsed <= 65535)
        {
            return envParsed;
        }
        return fallback;
    }

    private static int ParseArgInt(string[] args, string flag, int fallback)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i] == flag)
            {
                int parsed;
                if (int.TryParse(args[i + 1], out parsed)) return parsed;
            }
        }
        return fallback;
    }

    public static int Main(string[] args)
    {
        bool httpMode = false;
        bool probeMode = false;
        bool serveDist = false;

        foreach (string arg in args)
        {
            if (arg == "--http") httpMode = true;
            else if (arg == "--probe") probeMode = true;
            else if (arg == "--serve-dist") serveDist = true;
        }

        if (probeMode)
        {
            int port = ParseArgPort(args, DEFAULT_PORT);
            int waitMs = ParseArgInt(args, "--wait-ms", 0);
            return RunProbe(port, waitMs);
        }

        if (httpMode)
        {
            int port = ParseArgPort(args, DEFAULT_PORT);
            return RunHttpServer(port, serveDist);
        }

        RunStdioLoop();
        return 0;
    }
}
