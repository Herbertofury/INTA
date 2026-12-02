using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[ComVisible(true), Guid("C0FA8F40-4A46-101B-931A-00AA0047BA4F")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ITtsNotifySink
{
    [PreserveSig] int AttribChanged(UInt32 attribute);
    [PreserveSig] int AudioStart(UInt64 position);
    [PreserveSig] int AudioStop(UInt64 position);
    [PreserveSig] int Visual(UInt64 position, UInt16 ipa, UInt16 phoneme, UInt32 hints, IntPtr mouth);
}

[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public sealed class TtsNotifications : ITtsNotifySink
{
    public bool Done;
    public UInt64 StartPosition;
    public readonly List<Event> Events = new List<Event>();

    public struct Event
    {
        public UInt64 Position;
        public UInt16 Phoneme;
        public byte Height, Width, Upturn;
    }

    public int AttribChanged(UInt32 attribute) { return 0; }
    public int AudioStart(UInt64 position) { StartPosition = position; return 0; }
    public int AudioStop(UInt64 position) { Done = true; return 0; }
    public int Visual(UInt64 position, UInt16 ipa, UInt16 phoneme, UInt32 hints, IntPtr mouth)
    {
        if (mouth == IntPtr.Zero || Events.Count >= 2048) return 0;
        Events.Add(new Event {
            Position = position, Phoneme = phoneme != 0 ? phoneme : ipa,
            Height = Marshal.ReadByte(mouth, 0), Width = Marshal.ReadByte(mouth, 1),
            Upturn = Marshal.ReadByte(mouth, 2)
        });
        return 0;
    }
}

static class RenderTruVoice
{
    static readonly Guid EnumeratorClass = new Guid("D67C0280-C743-11CD-80E5-00AA003E4B50");
    static readonly Guid Enumerator = new Guid("6B837B20-4A47-101B-931A-00AA0047BA4F");
    static readonly Guid FileClass = new Guid("D4623720-E4B9-11CF-8D56-00A0C9034A7E");
    static readonly Guid AudioFile = new Guid("FD7C2320-3D6D-11B9-C000-FED6CBA3B1A9");
    static readonly Guid Attributes = new Guid("1287A280-4A47-101B-931A-00AA0047BA4F");
    static readonly Guid BufferNotify = new Guid("E4963D40-C743-11CD-80E5-00AA003E4B50");
    static readonly Guid TruVoice = new Guid("CA141FD0-AC7F-11D1-97A3-0060082730FF");

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int SelectVoice(IntPtr self, Guid mode, out IntPtr central, IntPtr destination);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int QueryVoice(IntPtr self, IntPtr modeInfo);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int SetWord(IntPtr self, UInt16 value);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int SetNumber(IntPtr self, UInt32 value);
    [UnmanagedFunctionPointer(CallingConvention.StdCall, CharSet = CharSet.Unicode)]
    delegate int SetFile(IntPtr self, [MarshalAs(UnmanagedType.LPWStr)] string path, UInt32 id);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Command(IntPtr self);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Register(IntPtr self, IntPtr sink, Guid iid, out UInt32 registration);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Synthesize(IntPtr self, UInt32 charset, UInt32 flags, SpeechData data, IntPtr sink, Guid iid);

    [StructLayout(LayoutKind.Sequential)]
    struct SpeechData { public IntPtr Buffer; public UInt32 Size; }

    static T Method<T>(IntPtr self, int slot) where T : class
    {
        IntPtr vtable = Marshal.ReadIntPtr(self);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(vtable, slot * IntPtr.Size), typeof(T));
    }

    static IntPtr Interface(IntPtr self, Guid iid)
    {
        IntPtr pointer;
        Marshal.ThrowExceptionForHR(Marshal.QueryInterface(self, ref iid, out pointer));
        return pointer;
    }

    static IntPtr Create(Guid clsid, Guid iid, out object instance)
    {
        instance = Activator.CreateInstance(Type.GetTypeFromCLSID(clsid));
        IntPtr unknown = Marshal.GetIUnknownForObject(instance);
        try { return Interface(unknown, iid); }
        finally { Marshal.Release(unknown); }
    }

    static Guid ReadGuid(IntPtr address, int offset)
    {
        byte[] bytes = new byte[16];
        Marshal.Copy(IntPtr.Add(address, offset), bytes, 0, bytes.Length);
        return new Guid(bytes);
    }

    static TtsNotifications Render(Guid mode, int speed, int pitch, string path, string text)
    {
        IntPtr enumerator = IntPtr.Zero, audio = IntPtr.Zero, central = IntPtr.Zero;
        IntPtr attributes = IntPtr.Zero, sink = IntPtr.Zero, info = IntPtr.Zero, buffer = IntPtr.Zero;
        object enumeratorInstance = null, audioInstance = null;
        UInt32 registration = 0;
        var notifications = new TtsNotifications();
        try
        {
            enumerator = Create(EnumeratorClass, Enumerator, out enumeratorInstance);
            audio = Create(FileClass, AudioFile, out audioInstance);
            Marshal.ThrowExceptionForHR(Method<SelectVoice>(enumerator, 7)(enumerator, mode, out central, audio));
            // The Windows SAPI 4 TTSMODEINFOW structure has 262 WCHARs per name.
            info = Marshal.AllocHGlobal(4096);
            Marshal.ThrowExceptionForHR(Method<QueryVoice>(central, 4)(central, info));
            if (ReadGuid(info, 0) != TruVoice || ReadGuid(info, 1064) != mode)
                throw new InvalidOperationException("The installed engine returned a different voice mode.");

            attributes = Interface(central, Attributes);
            if (speed > 0) Marshal.ThrowExceptionForHR(Method<SetNumber>(attributes, 8)(attributes, (UInt32)speed));
            if (pitch > 0) Marshal.ThrowExceptionForHR(Method<SetWord>(attributes, 4)(attributes, (UInt16)pitch));
            Marshal.ThrowExceptionForHR(Method<SetWord>(audio, 7)(audio, UInt16.MaxValue));
            Marshal.ThrowExceptionForHR(Method<SetFile>(audio, 4)(audio, path, 1));
            Marshal.ThrowExceptionForHR(Method<Command>(central, 11)(central)); // AudioReset
            sink = Marshal.GetComInterfaceForObject(notifications, typeof(ITtsNotifySink));
            Marshal.ThrowExceptionForHR(Method<Register>(central, 12)(central, sink, typeof(ITtsNotifySink).GUID, out registration));
            buffer = Marshal.StringToHGlobalUni(text);
            var data = new SpeechData { Buffer = buffer, Size = (UInt32)((text.Length + 1) * 2) };
            Marshal.ThrowExceptionForHR(Method<Synthesize>(central, 7)(central, 0, 0, data, IntPtr.Zero, BufferNotify));
            var timeout = Stopwatch.StartNew();
            while (!notifications.Done && timeout.ElapsedMilliseconds < 10000)
            {
                Application.DoEvents();
                Thread.Sleep(8);
            }
            if (!notifications.Done) throw new TimeoutException("The original speech engine did not finish.");
            Marshal.ThrowExceptionForHR(Method<Command>(audio, 6)(audio)); // Flush final WAV
            return notifications;
        }
        finally
        {
            if (registration != 0) Method<SetNumber>(central, 13)(central, registration);
            foreach (var pointer in new[] { sink, attributes, central, audio, enumerator })
                if (pointer != IntPtr.Zero) Marshal.Release(pointer);
            if (audioInstance != null) Marshal.FinalReleaseComObject(audioInstance);
            if (enumeratorInstance != null) Marshal.FinalReleaseComObject(enumeratorInstance);
            Marshal.FreeHGlobal(buffer);
            Marshal.FreeHGlobal(info);
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (IntPtr.Size != 4 || args.Length != 4) return 2;
        Console.InputEncoding = new UTF8Encoding(false, true);
        try
        {
            var mode = new Guid(args[0]);
            int speed = Int32.Parse(args[1]), pitch = Int32.Parse(args[2]);
            var text = new char[501];
            int length = Console.In.ReadBlock(text, 0, text.Length);
            if (length == 0 || length > 500 || Array.IndexOf(text, '\0', 0, length) >= 0) return 2;
            var result = Render(mode, speed, pitch, args[3], new string(text, 0, length));
            var output = new StringBuilder("{");
            output.AppendFormat("\"mode\":\"{0}\",\"startPosition\":{1},\"events\":[", mode, result.StartPosition);
            foreach (var evt in result.Events)
            {
                if (output[output.Length - 1] != '[') output.Append(',');
                output.AppendFormat("[{0},{1},{2},{3},{4}]", evt.Position, evt.Height, evt.Width, evt.Upturn, evt.Phoneme);
            }
            Console.WriteLine(output.Append("]}").ToString());
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Original TruVoice synthesis failed (0x{0:X8}).", Marshal.GetHRForException(ex));
            return 1;
        }
    }
}
