using System.Net;

namespace PacketOrbit.Core.Net;

public enum Proto { Tcp, Udp }

public enum Direction { Send, Receive }

public readonly record struct NetEvent(
    DateTimeOffset At,
    int Pid,
    string ProcessName,
    IPAddress Remote,
    int RemotePort,
    Proto Proto,
    Direction Direction,
    long Bytes);
