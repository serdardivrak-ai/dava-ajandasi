package com.davaajandasi.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.text.TextUtils;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Yerel köprü eklentisi: ACTION_SEND ile gelen paylaşımı alır.
 * Dosya kopyalanmaz ve okunmaz; yalnız görünen adı, türü ve kaynak uygulama okunur.
 * Paylaşım verisi cihazda, eklentinin belleğinde tutulur; ağ isteği yapılmaz.
 */
@CapacitorPlugin(name = "ShareReceiver")
public class ShareReceiverPlugin extends Plugin {

    private static final Object KILIT = new Object();
    private static Map<String, String> bekleyen = null;
    /** T4: WebView bellek sınırı için ses paylaşımı üst sınırı (10 MB). */
    private static final int MAX_BYTES = 10 * 1024 * 1024;

    private static class SesSonuc {
        final String base64;
        final String hata;
        SesSonuc(String base64, String hata) {
            this.base64 = base64;
            this.hata = hata;
        }
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        Map<String, String> veri;
        synchronized (KILIT) {
            veri = bekleyen;
            bekleyen = null; // okununca temizlenir
        }
        call.resolve(veri == null ? new JSObject() : js(veri));
    }

    /** BridgeActivity.onNewIntent bu yöntemi tüm eklentilere iletir. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return;
        }
        Activity activity = getActivity();
        Map<String, String> veri = oku(getContext(), intent, activity == null ? null : activity.getReferrer());
        synchronized (KILIT) {
            bekleyen = veri;
        }
        // Uygulama açıkken gelen paylaşım: olay, dinleyici kurulana kadar saklanır.
        notifyListeners("shareReceived", js(veri), true);
        // İşlendikten sonra işaret temizlenir.
        intent.setAction(Intent.ACTION_MAIN);
    }

    @Override
    public void load() {
        super.load();
        Activity activity = getActivity();
        if (activity == null) return;
        Intent intent = activity.getIntent();
        if (intent != null && Intent.ACTION_SEND.equals(intent.getAction())) {
            Map<String, String> veri = oku(getContext(), intent, activity.getReferrer());
            synchronized (KILIT) {
                bekleyen = veri;
            }
            intent.setAction(Intent.ACTION_MAIN);
        }
    }

    private static JSObject js(Map<String, String> veri) {
        JSObject out = new JSObject();
        for (Map.Entry<String, String> e : veri.entrySet()) {
            out.put(e.getKey(), e.getValue() == null ? "" : e.getValue());
        }
        return out;
    }

    private static Map<String, String> oku(Context ctx, Intent intent, Uri referrer) {
        Map<String, String> veri = new LinkedHashMap<>();
        String metin = intent.getStringExtra(Intent.EXTRA_TEXT);
        String konu = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        veri.put("text", metin == null ? "" : metin);
        veri.put("subject", konu == null ? "" : konu);

        String dosyaAdi = "";
        String tur = intent.getType() == null ? "" : intent.getType();
        Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri != null) {
            if (ctx != null) {
                ContentResolver cr = ctx.getContentResolver();
                dosyaAdi = dosyaAdi(cr, uri);
                if (TextUtils.isEmpty(tur) || "*/*".equals(tur)) {
                    String crTur = cr.getType(uri);
                    tur = crTur == null ? tur : crTur;
                }
            }
            if (TextUtils.isEmpty(dosyaAdi)) {
                String son = uri.getLastPathSegment();
                dosyaAdi = son == null ? "" : son;
            }
        }
        veri.put("fileName", dosyaAdi);
        veri.put("mimeType", tur == null ? "" : tur);
        if (uri != null && ctx != null && tur != null && tur.toLowerCase(Locale.ROOT).startsWith("audio/")) {
            SesSonuc ses = sesBase64Oku(ctx.getContentResolver(), uri);
            veri.put("audioBase64", ses.base64);
            // Başarıda audioHata alanı yazılmaz; hata yalnız BUYUK / OKUNAMADI olur.
            if (ses.hata != null) {
                veri.put("audioHata", ses.hata);
            }
        }

        String[] kaynak = kaynak(ctx, intent, referrer);
        veri.put("sourcePkg", kaynak[0]);
        veri.put("sourceLabel", kaynak[1]);

        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        veri.put("receivedAt", fmt.format(new Date()));
        return veri;
    }

    /** Yalnız OpenableColumns.DISPLAY_NAME sorgulanır; içerik okunmaz. */
    private static String dosyaAdi(ContentResolver cr, Uri uri) {
        Cursor c = null;
        try {
            c = cr.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (i >= 0) {
                    String ad = c.getString(i);
                    return ad == null ? "" : ad;
                }
            }
        } catch (Exception ignored) {
            // Bazı sağlayıcılar ad vermez; URI son parçası kullanılır.
        } finally {
            if (c != null) {
                c.close();
            }
        }
        return "";
    }

    /** Yalnız audio/* paylaşımında ses kaydını yerel klasöre aktarmak için okur (maks 10 MB). */
    private static SesSonuc sesBase64Oku(ContentResolver cr, Uri uri) {
        try (InputStream in = cr.openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) return new SesSonuc("", "OKUNAMADI");
            byte[] buf = new byte[16384];
            int n;
            int total = 0;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > MAX_BYTES) return new SesSonuc("", "BUYUK");
                out.write(buf, 0, n);
            }
            return new SesSonuc(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP), null);
        } catch (Exception ex) {
            return new SesSonuc("", "OKUNAMADI");
        }
    }

    private static String[] kaynak(Context ctx, Intent intent, Uri referrer) {
        String pkg = "";
        if (referrer != null && "android-app".equalsIgnoreCase(referrer.getScheme())) {
            pkg = referrer.getHost() == null ? "" : referrer.getHost();
        }
        if (TextUtils.isEmpty(pkg) && intent.getPackage() != null) {
            pkg = intent.getPackage();
        }
        if (TextUtils.isEmpty(pkg) || ctx == null) {
            return new String[]{pkg, "bilinmeyen uygulama"};
        }
        try {
            PackageManager pm = ctx.getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return new String[]{pkg, pm.getApplicationLabel(ai).toString()};
        } catch (Exception ignored) {
            return new String[]{pkg, "bilinmeyen uygulama"};
        }
    }
}
