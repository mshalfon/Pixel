package app.airdrums;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Map;

/** Shows the bundled web page and gives it the camera. */
public class MainActivity extends Activity {
    // Browsers allow the camera only on https pages. Android reserves this host for
    // files inside an app: requests to it are answered below and never reach a network.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ASK_CAMERA = 1, PICK_VIDEO = 2;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "css", "text/css", "js", "text/javascript", "mjs", "text/javascript",
            "wasm", "application/wasm", "wav", "audio/wav", "woff2", "font/woff2");

    private WebView web;
    private PermissionRequest cameraRequest;
    private ValueCallback<Uri[]> videoRequest;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.stage));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // remembers the sliders
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setTextZoom(100);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Requests());
        setContentView(web);
        if (android.os.Build.VERSION.SDK_INT >= 30) { // keep clear of the notch and system bars
            ((android.view.View) web.getParent()).setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets i = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!HOST.equals(uri.getHost()) || uri.getPath() == null) return null;
            String path = uri.getPath().substring(1);
            String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
            try {
                return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, getAssets().open("web/" + path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(),
                        new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate(); // Android stopped the page, for example for lack of memory: open it again
            return true;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost()); // stay on the bundled page
        }
    }

    private class Requests extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (!Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                request.deny();
            } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                allowCamera(request);
            } else {
                cameraRequest = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, ASK_CAMERA);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (videoRequest != null) videoRequest.onReceiveValue(null);
            videoRequest = result;
            try {
                startActivityForResult(params.createIntent(), PICK_VIDEO);
            } catch (ActivityNotFoundException e) {
                videoRequest = null;
                return false;
            }
            return true;
        }
    }

    private static void allowCamera(PermissionRequest request) {
        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != ASK_CAMERA || cameraRequest == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allowCamera(cameraRequest);
        else cameraRequest.deny();
        cameraRequest = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK_VIDEO || videoRequest == null) return;
        videoRequest.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        videoRequest = null;
    }

    @Override
    protected void onStart() {
        super.onStart();
        web.onResume();
    }

    @Override
    protected void onStop() { // out of sight: let go of the camera
        web.evaluateJavascript("{const b=document.getElementById('stop');if(b&&!b.hidden)b.click()}", null);
        web.onPause();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
