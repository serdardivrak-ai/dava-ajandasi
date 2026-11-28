package com.davaajandasi.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Yerel köprü eklentisi: kurulu uygulamaları paket adıyla açar, etiketini okur ve yalnız https
 * adreslerini dış tarayıcıda açar. Ağ isteği yapmaz; yeni üçüncü taraf bağımlılık eklemez.
 */
@CapacitorPlugin(name = "AppLauncher")
public class AppLauncherPlugin extends Plugin {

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
}
