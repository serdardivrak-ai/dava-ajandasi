package com.davaajandasi.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.graphics.PixelFormat;
import android.graphics.Paint;
import android.graphics.Matrix;
import android.net.Uri;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Yerel köprü eklentisi: kurulu uygulamaları paket adıyla açar, etiketini okur, https adreslerini
 * uygulama içi görüntüleyicide (openSource) veya gerektiğinde dış tarayıcıda (openUrl) açar.
 * Ağ isteği yapmaz; yeni üçüncü taraf bağımlılık eklemez.
 */
@CapacitorPlugin(name = "AppLauncher")
public class AppLauncherPlugin extends Plugin {

    private static final int IKON_BOYUTU = 96;
    private final Map<String, IconBilgi> ikonCache = new HashMap<>();

    private static class IconBilgi {
        final String icon;
        final String color;
        IconBilgi(String icon, String color) {
            this.icon = icon;
            this.color = color;
        }
    }

    private static String cleanPkg(PluginCall call) {
        String pkg = call.getString("pkg", "");
        return pkg == null ? "" : pkg.trim();
    }

    @PluginMethod
    public void isInstalled(PluginCall call) {
        String pkg = cleanPkg(call);
        if (pkg.isEmpty()) {
            call.reject("Paket adı eksik.");
            return;
        }
        JSObject ret = new JSObject();
        try {
            getContext().getPackageManager().getPackageInfo(pkg, 0);
            ret.put("installed", true);
        } catch (PackageManager.NameNotFoundException ex) {
            ret.put("installed", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void label(PluginCall call) {
        String pkg = cleanPkg(call);
        if (pkg.isEmpty()) {
            call.reject("Paket adı eksik.");
            return;
        }
        try {
            PackageManager pm = getContext().getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            JSObject ret = new JSObject();
            ret.put("label", String.valueOf(pm.getApplicationLabel(info)));
            call.resolve(ret);
        } catch (PackageManager.NameNotFoundException ex) {
            call.reject("Uygulama kurulu değil.");
        }
    }

    @PluginMethod
    public void launch(PluginCall call) {
        String pkg = cleanPkg(call);
        if (pkg.isEmpty()) {
            call.reject("Paket adı eksik.");
            return;
        }
        PackageManager pm = getContext().getPackageManager();
        Intent intent = pm.getLaunchIntentForPackage(pkg);
        if (intent == null) {
            call.reject("Uygulama kurulu değil veya açılamıyor.");
            return;
        }
        try {
            getActivity().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (ActivityNotFoundException ex) {
            call.reject("Uygulama açılamadı.", ex);
        }
    }

    /** Uygulama içi güvenli görüntüleyicide https bağlantısı açar; ana ekran kapanmaz. */
    @PluginMethod
    public void openSource(PluginCall call) {
        String url = call.getString("url", "");
        String clean = url == null ? "" : url.trim();
        Uri uri = clean.isEmpty() ? null : Uri.parse(clean);
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getHost().isEmpty()) {
            call.reject("Yalnız https:// adresleri açılabilir.");
            return;
        }
        try {
            Intent intent = new Intent(getActivity(), SourceViewerActivity.class);
            intent.putExtra(SourceViewerActivity.EXTRA_URL, clean);
            getActivity().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("yerel", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Bağlantı uygulama içinde açılamadı.", ex);
        }
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        String clean = url == null ? "" : url.trim();
        Uri uri = clean.isEmpty() ? null : Uri.parse(clean);
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getHost().isEmpty()) {
            call.reject("Yalnız https:// adresleri açılabilir.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            getActivity().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (ActivityNotFoundException ex) {
            call.reject("Bağlantıyı açacak uygulama bulunamadı.", ex);
        }
    }

    /**
     * Uygulama ikonu: 96x96 PNG data URI döner; aynı bitmapten şeffaf olmayan piksellerin
     * ortalama rengi ile birlikte {icon, color} üretir. Uygulama açıkken bellekte önbellekler.
     */
    @PluginMethod
    public void icon(PluginCall call) {
        String pkg = cleanPkg(call);
        if (pkg.isEmpty()) {
            call.reject("Paket adı eksik.");
            return;
        }
        IconBilgi cache = ikonCache.get(pkg);
        if (cache != null) {
            JSObject ret = new JSObject();
            ret.put("icon", cache.icon);
            ret.put("color", cache.color);
            call.resolve(ret);
            return;
        }
        try {
            PackageManager pm = getContext().getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            Bitmap bmp = uygulamaBitmap(pm, info, IKON_BOYUTU);
            if (bmp == null) {
                call.reject("Uygulama ikonu okunamadı.");
                return;
            }
            byte[] png = bitmapPng(bmp);
            if (png == null) {
                call.reject("İkon PNG sıkıştırılamadı.");
                return;
            }
            String icon = "data:image/png;base64," + Base64.encodeToString(png, Base64.DEFAULT);
            String color = ortalamaRenk(bmp);
            ikonCache.put(pkg, new IconBilgi(icon, color));
            JSObject ret = new JSObject();
            ret.put("icon", icon);
            ret.put("color", color);
            call.resolve(ret);
        } catch (PackageManager.NameNotFoundException ex) {
            call.reject("Uygulama kurulu değil.");
        }
    }

    private Bitmap uygulamaBitmap(PackageManager pm, ApplicationInfo info, int boyut) {
        try {
            Drawable d = pm.getApplicationIcon(info);
            if (d == null) {
                return null;
            }
            int dw = Math.max(1, d.getIntrinsicWidth());
            int dh = Math.max(1, d.getIntrinsicHeight());
            float scale = Math.min((float) boyut / dw, (float) boyut / dh);
            int w = (int) Math.max(1, dw * scale);
            int h = (int) Math.max(1, dh * scale);
            Bitmap src = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(src);
            d.setBounds(0, 0, w, h);
            d.draw(cv);
            Bitmap out = Bitmap.createBitmap(boyut, boyut, Bitmap.Config.ARGB_8888);
            Canvas oc = new Canvas(out);
            Paint paint = new Paint();
            Matrix m = new Matrix();
            m.setScale(boyut / (float) w, boyut / (float) h);
            m.postTranslate((boyut - w) / 2f, (boyut - h) / 2f);
            oc.drawBitmap(src, m, paint);
            return out;
        } catch (Exception ex) {
            return null;
        }
    }

    private byte[] bitmapPng(Bitmap bmp) {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, bos);
            return bos.toByteArray();
        } catch (Exception ex) {
            return null;
        }
    }

    private String ortalamaRenk(Bitmap bmp) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        int[] px = new int[w * h];
        bmp.getPixels(px, 0, w, 0, 0, w, h);
        int r = 0;
        int g = 0;
        int b = 0;
        long n = 0;
        for (int i = 0; i < px.length; i++) {
            int p = px[i];
            int a = (p >>> 24) & 0xFF;
            if (a < 40) {
                continue;
            }
            r += (p >>> 16) & 0xFF;
            g += (p >>> 8) & 0xFF;
            b += p & 0xFF;
            n++;
        }
        int ar = n > 0 ? (int) Math.round((double) r / n) : 0;
        int ag = n > 0 ? (int) Math.round((double) g / n) : 0;
        int ab = n > 0 ? (int) Math.round((double) b / n) : 0;
        return String.format("#%02X%02X%02X", ar, ag, ab);
    }
}
