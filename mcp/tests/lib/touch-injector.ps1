# Injects one-finger touch gestures for e2e-touch-input.mjs. Prints "ready", then reads one gesture
# per line from standard input and answers "done" or "error <code>" once the finger is up. A gesture
# that would start on a window other than this component's is not sent; the answer is then
# "error: covered by <process>".
#   <x1> <y1> <x2> <y2> <moveMs> <holdMs>
# Coordinates are physical screen pixels. The finger rests at the start point for holdMs, then
# moves to the end point over moveMs.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Touch {
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct PointerInfo {
        public uint Type, Id, FrameId, Flags;
        public IntPtr SourceDevice, Target;
        public Point Pixel, Himetric, PixelRaw, HimetricRaw;
        public uint Time, HistoryCount;
        public int InputData;
        public uint KeyStates;
        public ulong PerformanceCount;
        public int ButtonChange;
    }
    [StructLayout(LayoutKind.Sequential)] struct TouchInfo {
        public PointerInfo Pointer;
        public uint Flags, Mask;
        public Rect Contact, ContactRaw;
        public uint Orientation, Pressure;
    }

    [DllImport("user32.dll", SetLastError = true)] static extern bool InitializeTouchInjection(uint count, uint mode);
    [DllImport("user32.dll", SetLastError = true)] static extern bool InjectTouchInput(uint count, TouchInfo[] contacts);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);

    const uint InRange = 0x2, InContact = 0x4, Down = 0x10000, Update = 0x20000, Up = 0x40000;

    public static int Init() {
        SetProcessDpiAwarenessContext((IntPtr)(-4));
        return InitializeTouchInjection(1, 3) ? 0 : Marshal.GetLastWin32Error();
    }

    static void Send(int x, int y, uint flags) {
        var info = new TouchInfo();
        info.Pointer.Type = 2;
        info.Pointer.Flags = flags;
        info.Pointer.Pixel = new Point { X = x, Y = y };
        info.Mask = 7;
        info.Contact = new Rect { Left = x - 2, Top = y - 2, Right = x + 2, Bottom = y + 2 };
        info.Orientation = 90;
        info.Pressure = 32000;
        if (!InjectTouchInput(1, new[] { info })) throw new InvalidOperationException("error " + Marshal.GetLastWin32Error());
    }

    public static string Gesture(int x1, int y1, int x2, int y2, int moveMs, int holdMs) {
        const int step = 10;
        IntPtr window = WindowFromPoint(new Point { X = x1, Y = y1 });
        var name = new StringBuilder(256);
        GetClassName(window, name, name.Capacity);
        if (!name.ToString().StartsWith("foo_ui_webview2_")) {
            uint process;
            GetWindowThreadProcessId(window, out process);
            return "error: covered by " + System.Diagnostics.Process.GetProcessById((int)process).ProcessName;
        }
        try {
            Send(x1, y1, Down | InRange | InContact);
            // Windows cancels an injected contact that is not refreshed.
            for (int t = 0; t < holdMs; t += step) { Thread.Sleep(step); Send(x1, y1, Update | InRange | InContact); }
            int moves = moveMs / step;
            for (int i = 1; i <= moves; i++) {
                Thread.Sleep(step);
                Send(x1 + (x2 - x1) * i / moves, y1 + (y2 - y1) * i / moves, Update | InRange | InContact);
            }
            Send(x2, y2, Up);
            return "done";
        } catch (InvalidOperationException e) { return e.Message; }
    }
}
'@
$code = [Touch]::Init()
if ($code -ne 0) { "error $code"; exit 1 }
'ready'
while ($null -ne ($line = [Console]::In.ReadLine())) {
    $n = [int[]]($line -split ' ')
    [Touch]::Gesture($n[0], $n[1], $n[2], $n[3], $n[4], $n[5])
}
