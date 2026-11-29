package com.davaajandasi.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * "Kaynağı aç" düğmesi için uygulama içi güvenli görüntüleyici.
 * Yalnız https adreslerini kabul eder; harici uygulamaya geçiş yapmadığı için
 * ana ajanda ekranı arka plana atılmaz/kapanmaz. Tarayıcı ve kopyala düğmeleri
 * kullanıcıya manuel alternatif sunar.
 */
public class SourceViewerActivity extends Activity {

    public static final String EXTRA_URL = "url";

    private WebView web;
    private TextView baslik;
    private String url = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String gelen = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_URL);
        if (gelen == null || !gelen.trim().toLowerCase().startsWith("https://")) {
            finish();
            return;
        }
        url = gelen.trim();
        setTitle("Kaynak");

        int dp = Math.max(1, Math.round(getResources().getDisplayMetrics().density * 8));
        LinearLayout kok = new LinearLayout(this);
        kok.setOrientation(LinearLayout.VERTICAL);
        kok.setBackgroundColor(Color.rgb(250, 250, 250));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp, dp, dp, dp);

        Button geri = kucukButon("←");
        geri.setOnClickListener(v -> {
            if (web != null && web.canGoBack()) web.goBack();
            else finish();
        });
        bar.addView(geri);

        baslik = new TextView(this);
        baslik.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        baslik.setPadding(dp, 0, dp, 0);
        baslik.setSingleLine(true);
        baslik.setEllipsize(TextUtils.TruncateAt.END);
        baslik.setText("Kaynak yükleniyor…");
        bar.addView(baslik);

        Button yenile = kucukButon("Yenile");
        yenile.setOnClickListener(v -> { if (web != null) web.reload(); });
        bar.addView(yenile);

        Button tarayici = kucukButon("Tarayıcı");
        tarayici.setOnClickListener(v -> disTarayicidaAc());
        bar.addView(tarayici);

        Button kopyala = kucukButon("Kopyala");
        kopyala.setOnClickListener(v -> kopyala());
        bar.addView(kopyala);

        web = new WebView(this);
        web.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        WebSettings ayarlar = web.getSettings();
        ayarlar.setJavaScriptEnabled(true);
        ayarlar.setDomStorageEnabled(true);
        ayarlar.setLoadWithOverviewMode(true);
        ayarlar.setUseWideViewPort(true);
        ayarlar.setSupportZoom(true);
        ayarlar.setBuiltInZoomControls(true);
        ayarlar.setDisplayZoomControls(false);
        ayarlar.setAllowFileAccess(false);
        ayarlar.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String hedef) {
                if (hedef == null) return false;
                String k = hedef.toLowerCase();
                if (k.startsWith("https://") || k.startsWith("http://")) {
                    view.loadUrl(hedef);
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(hedef)));
                } catch (Exception ignored) {
                    Toast.makeText(SourceViewerActivity.this, "Bağlantı açılamadı.", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String hedef) {
                String b = view.getTitle();
                baslik.setText(TextUtils.isEmpty(b) ? "Kaynak" : b);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int progress) {
                if (progress < 100) baslik.setText("Yükleniyor… %" + progress);
            }
        });
        web.loadUrl(url);

        kok.addView(bar);
        kok.addView(web);
        setContentView(kok);
    }

    private Button kucukButon(String etiket) {
        Button b = new Button(this);
        b.setText(etiket);
        b.setTextSize(12f);
        b.setAllCaps(false);
        return b;
    }

    private void disTarayicidaAc() {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Tarayıcı bulunamadı.", Toast.LENGTH_SHORT).show();
        }
    }

    private void kopyala() {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Kaynak bağlantısı", url));
            Toast.makeText(this, "Bağlantı kopyalandı.", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "Kopyalanamadı.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
