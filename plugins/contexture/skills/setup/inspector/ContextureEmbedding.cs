// Host-owned copy from the Contexture plugin. Refresh it with inspector.mjs embed, not by hand.
// Connects the development inspector to the whole application at once, so no layout or page names it.
// Compiled only when the build defines CONTEXTURE_INSPECTOR. A production build leaves all of it out.
#if CONTEXTURE_INSPECTOR
#nullable enable
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;

namespace Contexture.Development;

/// <summary>Adds the Contexture inspector to every full page. Call only where developers run the application.</summary>
public static class ContextureEmbedding
{
    public const string RequestPath = "/__contexture";
    private const string Script = "contexture-blade.js";

    /// <summary>
    /// Call first in the pipeline, so sign-in, error and public pages carry the inspector too. <paramref name="directory"/>
    /// is the mount folder build.mjs prints. Without a build in it the application is unchanged.
    /// <paramref name="skip"/> leaves out single requests, such as a page being saved for offline use.
    /// </summary>
    public static IApplicationBuilder UseContexture(this IApplicationBuilder app, string directory, Func<HttpContext, bool>? skip = null)
    {
        if (!Directory.Exists(directory)) return app;
        if (Builds(directory).Length > 1)
            throw new InvalidOperationException($"{directory} holds more than one inspector build. Run build.mjs --development to keep one.");
        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = new PhysicalFileProvider(Path.GetFullPath(directory)),
            RequestPath = RequestPath,
            // The script pins its map's digest, so a browser must never pair a cached script with a new map.
            OnPrepareResponse = file => file.Context.Response.Headers.CacheControl = "no-store"
        });
        return app.Use(async (context, next) =>
        {
            // A page saved before an upgrade still names the build it was served with. Answer it with an empty script.
            if (context.Request.Path.StartsWithSegments(RequestPath, out var rest) && rest.Value?.EndsWith("/" + Script, StringComparison.Ordinal) == true
                && ScriptUrl(directory) is not null)
            {
                context.Response.ContentType = "text/javascript";
                context.Response.Headers.CacheControl = "no-store";
                return;
            }
            var script = AcceptsPage(context.Request) && skip?.Invoke(context) != true ? ScriptUrl(directory) : null;
            if (script is null)
            {
                await next(context);
                return;
            }
            // The tag is added to plain text, so nothing further in may compress this page.
            context.Request.Headers.AcceptEncoding = default;
            var original = context.Response.Body;
            var page = new PageStream(context.Response, original);
            context.Response.OnStarting(() =>
            {
                if (page.IsHtml) context.Response.ContentLength = null;
                return Task.CompletedTask;
            });
            context.Response.Body = page;
            try
            {
                await next(context);
                page.Finishing = true;
                await context.Response.BodyWriter.FlushAsync(context.RequestAborted);
                if (page.IsDocument)
                    await original.WriteAsync(Encoding.ASCII.GetBytes($"<script src=\"{script}\" defer></script>"), context.RequestAborted);
            }
            finally
            {
                context.Response.Body = original;
            }
        });
    }

    private static bool AcceptsPage(HttpRequest request) =>
        (HttpMethods.IsGet(request.Method) || HttpMethods.IsPost(request.Method))
        && request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase);

    private static string? ScriptUrl(string directory)
    {
        // A page must load even while a build is being replaced.
        try
        {
            return Builds(directory) is [var build] ? $"{RequestPath}/{build.Name}/{Script}" : null;
        }
        catch (IOException)
        {
            return null;
        }
    }

    private static DirectoryInfo[] Builds(string directory) =>
        new DirectoryInfo(directory).GetDirectories().Where(version => File.Exists(Path.Combine(version.FullName, Script))).ToArray();

    /// <summary>Passes the response through unchanged and notes whether it is a whole page or only a fragment.</summary>
    private sealed class PageStream(HttpResponse response, Stream inner) : Stream
    {
        private static readonly Regex Opening = new(@"^(?:ï»¿)?(?:\s|<!--.*?-->)*<(?:!doctype\s+html|html)\b",
            RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
        private bool decided;
        private bool written;

        public bool IsDocument { get; private set; }

        /// <summary>The application is done. A response without a body is left for the server to frame.</summary>
        public bool Finishing { get; set; }

        // A download or a sandboxed file is someone's content, not a page of the application.
        public bool IsHtml =>
            response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true
            && response.Headers.ContentEncoding.Count == 0
            && !response.Headers.ContentDisposition.ToString().StartsWith("attachment", StringComparison.OrdinalIgnoreCase)
            && !response.Headers.ContentSecurityPolicy.ToString().Contains("sandbox", StringComparison.OrdinalIgnoreCase);

        private void Inspect(ReadOnlySpan<byte> bytes)
        {
            written = true;
            if (decided) return;
            var start = Encoding.Latin1.GetString(bytes[..Math.Min(bytes.Length, 4096)]);
            if (string.IsNullOrWhiteSpace(start)) return;
            decided = true;
            IsDocument = IsHtml && Opening.IsMatch(start);
        }

        public override void Write(byte[] buffer, int offset, int count)
        {
            Inspect(buffer.AsSpan(offset, count));
            inner.Write(buffer, offset, count);
        }

        public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            WriteAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
        {
            Inspect(buffer.Span);
            return inner.WriteAsync(buffer, cancellationToken);
        }

        public override void Flush() => inner.Flush();
        public override Task FlushAsync(CancellationToken cancellationToken) =>
            Finishing && !written ? Task.CompletedTask : inner.FlushAsync(cancellationToken);
        public override bool CanRead => false;
        public override bool CanSeek => false;
        public override bool CanWrite => true;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
    }
}
#endif
