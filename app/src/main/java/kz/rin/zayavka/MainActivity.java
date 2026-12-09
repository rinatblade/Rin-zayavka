package kz.rin.zayavka;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Environment;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;

public class MainActivity extends Activity {

    private WebView web;
    private SpeechRecognizer recognizer;
    private static final int REQ_MIC = 77;

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript(code, null);
            }
        });
    }

    private String q(String s) {
        return org.json.JSONObject.quote(s == null ? "" : s);
    }

    private void startListening() {
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("window.__voice && window.__voice('error','unavailable')");
            return;
        }
        stopListening();
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { js("window.__voice && window.__voice('ready','')"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float rmsdB) { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { js("window.__voice && window.__voice('end','')"); }
            @Override public void onError(int error) { js("window.__voice && window.__voice('error','" + error + "')"); }
            @Override public void onResults(Bundle results) {
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String t = (list != null && !list.isEmpty()) ? list.get(0) : "";
                js("window.__voice && window.__voice('final'," + q(t) + ")");
            }
            @Override public void onPartialResults(Bundle partial) {
                ArrayList<String> list = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String t = (list != null && !list.isEmpty()) ? list.get(0) : "";
                js("window.__voice && window.__voice('partial'," + q(t) + ")");
            }
            @Override public void onEvent(int eventType, Bundle params) { }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU");
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ru-RU");
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        recognizer.startListening(i);
    }

    private void stopListening() {
        if (recognizer != null) {
            try { recognizer.cancel(); } catch (Exception ignored) { }
            try { recognizer.destroy(); } catch (Exception ignored) { }
            recognizer = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startListening();
            } else {
                js("window.__voice && window.__voice('error','denied')");
            }
        }
    }

    @Override
    protected void onDestroy() {
        stopListening();
        super.onDestroy();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0E0F12"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setTextZoom(100);

        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient());
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.__back && window.__back()) ? '1' : '0'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (value == null || !value.contains("1")) {
                    finish();
                }
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.__flush && window.__flush()", null);
    }

    private File writePng(File dir, String name, String base64) throws Exception {
        byte[] data = Base64.decode(base64, Base64.DEFAULT);
        File f = new File(dir, name);
        FileOutputStream out = new FileOutputStream(f);
        try {
            out.write(data);
        } finally {
            out.close();
        }
        return f;
    }

    private ArrayList<String> parse(String json) throws Exception {
        JSONArray arr = new JSONArray(json);
        ArrayList<String> list = new ArrayList<String>();
        for (int i = 0; i < arr.length(); i++) {
            list.add(arr.getString(i));
        }
        return list;
    }

    private void doShare(String json, String text, String target) {
        try {
            ArrayList<String> images = parse(json);
            if (images.isEmpty()) return;

            File dir = new File(getCacheDir(), "shared");
            if (!dir.exists()) dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) {
                for (File o : old) o.delete();
            }

            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            ArrayList<Uri> uris = new ArrayList<Uri>();
            for (int i = 0; i < images.size(); i++) {
                File f = writePng(dir, "zayavka_" + stamp + "_" + (i + 1) + ".png", images.get(i));
                uris.add(FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", f));
            }

            Intent intent;
            if (uris.size() == 1) {
                intent = new Intent(Intent.ACTION_SEND);
                intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
            } else {
                intent = new Intent(Intent.ACTION_SEND_MULTIPLE);
                intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            }
            intent.setType("image/png");
            if (text != null && text.length() > 0) {
                intent.putExtra(Intent.EXTRA_TEXT, text);
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            String[] packages = null;
            if ("whatsapp".equals(target)) {
                packages = new String[]{"com.whatsapp", "com.whatsapp.w4b"};
            } else if ("telegram".equals(target)) {
                packages = new String[]{"org.telegram.messenger", "org.telegram.messenger.web"};
            }

            if (packages != null) {
                for (String p : packages) {
                    try {
                        Intent direct = new Intent(intent);
                        direct.setPackage(p);
                        startActivity(direct);
                        return;
                    } catch (ActivityNotFoundException e) {
                        // пробуем следующий пакет
                    }
                }
                Toast.makeText(this, "Приложение не найдено, выберите вручную", Toast.LENGTH_SHORT).show();
            }
            startActivity(Intent.createChooser(intent, "Поделиться заявкой"));
        } catch (Exception e) {
            Toast.makeText(this, "Не удалось поделиться: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private String doSave(String json) {
        try {
            ArrayList<String> images = parse(json);
            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            int saved = 0;
            String where = "";
            for (int i = 0; i < images.size(); i++) {
                String name = "zayavka_" + stamp + "_" + (i + 1) + ".png";
                byte[] data = Base64.decode(images.get(i), Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Rin-zayavka");
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) continue;
                    OutputStream out = getContentResolver().openOutputStream(uri);
                    if (out == null) continue;
                    try {
                        out.write(data);
                    } finally {
                        out.close();
                    }
                    where = "Pictures/Rin-zayavka";
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                    if (dir == null) dir = getFilesDir();
                    if (!dir.exists()) dir.mkdirs();
                    File f = writePng(dir, name, images.get(i));
                    where = f.getParent();
                }
                saved++;
            }
            if (saved == 0) return "";
            return where;
        } catch (Exception e) {
            return "";
        }
    }

    public class Bridge {

        @JavascriptInterface
        public void toast(final String message) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void setBars(final String color) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        int c = Color.parseColor(color);
                        Window w = getWindow();
                        w.setStatusBarColor(c);
                        w.setNavigationBarColor(c);
                        web.setBackgroundColor(c);
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void share(final String json, final String text, final String target) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    doShare(json, text, target);
                }
            });
        }

        @JavascriptInterface
        public String save(final String json) {
            return doSave(json);
        }

        @JavascriptInterface
        public void voiceStart() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startListening();
                }
            });
        }

        @JavascriptInterface
        public void voiceStop() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    stopListening();
                }
            });
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    finish();
                }
            });
        }
    }
}
