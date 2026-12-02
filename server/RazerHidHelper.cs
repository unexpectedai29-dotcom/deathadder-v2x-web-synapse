using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

/// <summary>
/// Persistent stdin/stdout JSON-line Win32 HID feature-report bridge for
/// Razer DeathAdder V2 X HyperSpeed (VID 0x1532, PID 0x009C).
/// Opens only MI_00 (FeatureReportByteLength == 91) with desiredAccess=0 so
/// no elevation or admin rights are required on Windows 10/11.
/// </summary>
public class RazerHidHelper
{
    private const int RAZER_VID = 0x1532;
    private const int V2X_PID = 0x009C;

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
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
    }

    private static byte[] ParseHexArray(string json, string fieldName)
    {
        var m = Regex.Match(json, "\"" + fieldName + "\"\\s*:\\s*\"([0-9a-fA-F]+)\"");
        if (!m.Success) return null;
        string hex = m.Groups[1].Value;
        byte[] bytes = new byte[hex.Length / 2];
        for (int i = 0; i < bytes.Length; i++)
        {
            bytes[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16);
        }
        return bytes;
    }

    private static int ParseIntField(string json, string fieldName, int fallback)
    {
        var m = Regex.Match(json, "\"" + fieldName + "\"\\s*:\\s*(\\d+)");
        if (!m.Success) return fallback;
        int val;
        return int.TryParse(m.Groups[1].Value, out val) ? val : fallback;
    }

    private static string ParseStringField(string json, string fieldName)
    {
        var m = Regex.Match(json, "\"" + fieldName + "\"\\s*:\\s*\"([^\"]+)\"");
        return m.Success ? m.Groups[1].Value : "";
    }

    private static IntPtr _cachedHandle = new IntPtr(-1);
    private static string _cachedPath = null;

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

    public static void Main(string[] args)
    {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;
        string line;
        while ((line = Console.ReadLine()) != null)
        {
            line = line.Trim();
            if (line.Length == 0) continue;
            int reqId = ParseIntField(line, "id", 0);
            string action = ParseStringField(line, "action");

            try
            {
                if (action == "list")
                {
                    var eps = EnumerateRazerEndpoints(RAZER_VID, V2X_PID);
                    var sb = new StringBuilder();
                    sb.Append("{\"id\":").Append(reqId).Append(",\"ok\":true,\"endpoints\":[");
                    for (int i = 0; i < eps.Count; i++)
                    {
                        var e = eps[i];
                        if (i > 0) sb.Append(",");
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
                    }
                    sb.Append("]}");
                    Console.WriteLine(sb.ToString());
                }
                else if (action == "send")
                {
                    int reportId = ParseIntField(line, "reportId", 0);
                    byte[] payload = ParseHexArray(line, "payloadHex");
                    if (payload == null || payload.Length != 90)
                    {
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"payloadHex must be 90 bytes\"}");
                        continue;
                    }
                    string err;
                    IntPtr h = EnsureFeatureHandle(out err);
                    if (h == new IntPtr(-1))
                    {
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}");
                        continue;
                    }
                    byte[] pkt = new byte[91];
                    pkt[0] = (byte)reportId;
                    Buffer.BlockCopy(payload, 0, pkt, 1, 90);
                    bool ok = HidD_SetFeature(h, pkt, 91);
                    if (!ok)
                    {
                        int winErr = Marshal.GetLastWin32Error();
                        ResetCachedHandle();
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"HidD_SetFeature failed Win32=" + winErr + "\"}");
                        continue;
                    }
                    Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true}");
                }
                else if (action == "receive")
                {
                    int reportId = ParseIntField(line, "reportId", 0);
                    string err;
                    IntPtr h = EnsureFeatureHandle(out err);
                    if (h == new IntPtr(-1))
                    {
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}");
                        continue;
                    }
                    byte[] resp = new byte[91];
                    resp[0] = (byte)reportId;
                    bool ok = HidD_GetFeature(h, resp, 91);
                    if (!ok)
                    {
                        int winErr = Marshal.GetLastWin32Error();
                        ResetCachedHandle();
                        Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"HidD_GetFeature failed Win32=" + winErr + "\"}");
                        continue;
                    }
                    var hex = new StringBuilder(180);
                    for (int i = 1; i < 91; i++) hex.Append(resp[i].ToString("X2"));
                    Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true,\"payloadHex\":\"" + hex.ToString() + "\"}");
                }
                else if (action == "reset")
                {
                    ResetCachedHandle();
                    Console.WriteLine("{\"id\":" + reqId + ",\"ok\":true}");
                }
                else
                {
                    Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"Unknown action\"}");
                }
            }
            catch (Exception ex)
            {
                ResetCachedHandle();
                Console.WriteLine("{\"id\":" + reqId + ",\"ok\":false,\"error\":\"" + EscapeJson(ex.Message) + "\"}");
            }
            Console.Out.Flush();
        }
    }
}
