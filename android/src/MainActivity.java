package br.com.leduardoaraujo.marginalia;

import android.app.Activity;
import android.content.*;
import android.graphics.Insets;
import android.graphics.Rect;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = WorkerConfig.HOST;
    private static final String ORIGIN = "https://" + HOST;
    private static final int OPEN = 1, SAVE = 2;
    private final Map<String,String> headers = new HashMap<>();
    private WebView web;
    private WebMessagePort channel;
    private ValueCallback<Uri[]> files;
    private File markdown;
    private boolean exporting;
    private int battery = -1, topInset, cornerInset;
    private boolean charging;

    private final BroadcastReceiver status = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (Intent.ACTION_BATTERY_CHANGED.equals(intent.getAction())) {
                int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 0);
                battery = level >= 0 && scale > 0 ? Math.min(100, Math.round(100f * level / scale)) : -1;
                charging = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
                    == BatteryManager.BATTERY_STATUS_CHARGING;
            }
            sendStatus();
        }
    };

    private void sendStatus() {
        if (channel == null) return;
        String time = new java.text.SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date());
        channel.postMessage(new WebMessage("[" + JSONObject.quote(time) + "," + battery + "," +
            charging + "," + topInset + "," + cornerInset + "]"));
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller == null) return;
            controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        markdown = new File(getCacheDir(), "notas.md");
        exporting = state != null && state.getBoolean("exporting") && markdown.exists();
        try (InputStream in = getAssets().open("headers.json")) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            copy(in, buffer);
            JSONObject config = new JSONObject(buffer.toString("UTF-8"));
            for (Iterator<String> it = config.keys(); it.hasNext();) {
                String k = it.next();
                headers.put(k, config.getString(k));
            }
            if (!headers.containsKey("Content-Security-Policy")) throw new IOException();
        } catch (Exception e) {
            message("Não foi possível carregar as regras de leitura.");
            finish();
            return;
        }
        web = new WebView(this);
        web.setBackgroundColor(0xff103c38);
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                // Barras temporárias ficam por cima, sem repaginar o capítulo.
                Insets i = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, 0, i.right, i.bottom);
                float density = getResources().getDisplayMetrics().density;
                int corner = 0;
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null && i.top > 0) {
                    int width = getWindowManager().getCurrentWindowMetrics().getBounds().width();
                    for (Rect bounds : cutout.getBoundingRects()) {
                        if (bounds.top < i.top && bounds.right > width - i.right - 134 * density) corner = i.top;
                    }
                }
                topInset = (int)Math.ceil(i.top / density);
                cornerInset = (int)Math.ceil(corner / density);
                sendStatus();
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        immersive();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new ReaderClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (files != null) files.onReceiveValue(null);
                files = cb;
                try {
                    // Alguns gerenciadores de arquivos identificam EPUBs como ZIP ou binário.
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), OPEN);
                } catch (ActivityNotFoundException e) {
                    files.onReceiveValue(null);
                    files = null;
                    message("Seletor de arquivos indisponível.");
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::onBackPressed);
        }
        web.loadUrl(ORIGIN + "/");
    }

    private static boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority());
    }
    private static String mime(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.equals("index.html")) return "text/html";
        return null;
    }
    private WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
            new ByteArrayInputStream(new byte[0]));
    }

    private final class ReaderClient extends WebViewClient {
        // A interface e os módulos são locais. Apenas a API passa pela rede,
        // com a origem HTTPS e o cookie de sessão do próprio Worker.
        @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!trusted(uri)) return missing();
            String path = uri.getPath();
            if (path == null || path.contains("..") || path.contains("\\")) return missing();
            if (path.startsWith("/api/") && !request.isForMainFrame()) return null;
            if (!"GET".equals(request.getMethod())) return missing();
            String asset = path.equals("/") ? "index.html" : path.substring(1);
            String type = mime(asset);
            if (type == null) return missing();
            try {
                return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8",
                    200, "OK", headers, getAssets().open(asset));
            } catch (IOException e) { return missing(); }
        }
        @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!request.isForMainFrame()) return !("blob".equals(uri.getScheme()) || "about".equals(uri.getScheme()));
            return !trusted(uri) || !"/".equals(uri.getPath());
        }
        @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {
            closeChannel();
        }
        @Override public void onPageFinished(WebView w, String url) {
            if (channel != null || !trusted(Uri.parse(url)) || !"/".equals(Uri.parse(url).getPath())) return;
            WebMessagePort[] pair = w.createWebMessageChannel();
            channel = pair[0];
            channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort port, WebMessage msg) {
                    if (port == channel && !exporting) exportNotes(msg.getData());
                }
            });
            w.postWebMessage(new WebMessage("marginalia:android", new WebMessagePort[]{pair[1]}), Uri.parse(ORIGIN));
            sendStatus();
        }
    }

    private void exportNotes(String json) {
        try {
            JSONObject notes = new JSONObject(json);
            String title = notes.getString("titulo").replaceAll("[^\\p{L}\\p{N} ._()-]", "").trim();
            if (title.isEmpty()) title = "Marginália";
            String filename = title.substring(0, Math.min(80, title.length())) + " - notas.md";
            try (OutputStream out = new FileOutputStream(markdown)) {
                out.write(notes.getString("texto").getBytes(StandardCharsets.UTF_8));
            }
            exporting = true;
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("text/markdown").putExtra(Intent.EXTRA_TITLE, filename), SAVE);
        } catch (Exception e) {
            exporting = false;
            markdown.delete();
            message("Não foi possível preparar as notas.");
        }
    }
    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[16384];
        int size;
        while ((size = in.read(buffer)) != -1) out.write(buffer, 0, size);
    }
    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        if (code == OPEN && files != null) {
            Set<Uri> selected = new LinkedHashSet<>();
            if (result == RESULT_OK && intent != null) {
                if (intent.getData() != null) selected.add(intent.getData());
                ClipData clip = intent.getClipData();
                if (clip != null) for (int i = 0; i < clip.getItemCount(); i++)
                    selected.add(clip.getItemAt(i).getUri());
            }
            selected.removeIf(uri -> uri == null || !"content".equals(uri.getScheme()));
            files.onReceiveValue(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
            files = null;
        } else if (code == SAVE && exporting) {
            exporting = false;
            try {
                if (result != RESULT_OK || intent == null || intent.getData() == null) return;
                Uri uri = intent.getData();
                if (!"content".equals(uri.getScheme())) throw new IOException();
                try (InputStream in = new FileInputStream(markdown);
                     OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    copy(in, out);
                }
                message("Notas salvas.");
            } catch (Exception e) {
                message("Não foi possível salvar o Markdown.");
            } finally { markdown.delete(); }
        }
    }

    private void closeChannel() {
        if (channel != null) { channel.close(); channel = null; }
    }
    private void message(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }
    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.marginaliaAndroid?.voltar()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean("exporting", exporting);
    }
    @Override protected void onStart() {
        super.onStart();
        IntentFilter events = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
        events.addAction(Intent.ACTION_TIME_TICK);
        events.addAction(Intent.ACTION_TIME_CHANGED);
        events.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(status, events, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(status, events);
    }
    @Override protected void onStop() {
        unregisterReceiver(status);
        super.onStop();
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && web != null) immersive();
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        sendStatus();
    }
    @Override protected void onPause() {
        if (web != null) web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }
    @Override protected void onDestroy() {
        closeChannel();
        if (files != null) files.onReceiveValue(null);
        if (web != null) {
            ((ViewGroup)web.getParent()).removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
