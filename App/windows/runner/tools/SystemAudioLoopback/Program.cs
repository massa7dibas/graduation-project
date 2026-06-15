using NAudio.Wave;

if (args.Length == 0 || string.IsNullOrWhiteSpace(args[0]))
{
    return 1;
}

var outputPath = args[0];
var outputDirectory = Path.GetDirectoryName(outputPath);
if (!string.IsNullOrWhiteSpace(outputDirectory))
{
    Directory.CreateDirectory(outputDirectory);
}

Exception? failure = null;
var stopped = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);

using var capture = new WasapiLoopbackCapture();
using var writer = new WaveFileWriter(outputPath, capture.WaveFormat);

capture.DataAvailable += (_, eventArgs) =>
{
    try
    {
        writer.Write(eventArgs.Buffer, 0, eventArgs.BytesRecorded);
        writer.Flush();
    }
    catch (Exception ex)
    {
        failure ??= ex;
        try
        {
            capture.StopRecording();
        }
        catch
        {
        }
    }
};

capture.RecordingStopped += (_, eventArgs) =>
{
    failure ??= eventArgs.Exception;
    stopped.TrySetResult(failure is null ? 0 : 1);
};

capture.StartRecording();

_ = Task.Run(async () =>
{
    while (true)
    {
        var line = await Console.In.ReadLineAsync();
        if (line == null)
        {
            break;
        }

        var command = line.Trim();
        if (command.Equals("q", StringComparison.OrdinalIgnoreCase) ||
            command.Equals("stop", StringComparison.OrdinalIgnoreCase))
        {
            break;
        }
    }

    try
    {
        capture.StopRecording();
    }
    catch
    {
    }
});

return await stopped.Task;
