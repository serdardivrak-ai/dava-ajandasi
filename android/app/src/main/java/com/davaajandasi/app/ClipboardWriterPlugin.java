package com.davaajandasi.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Yerel pano köprüsü: "Esas noyu kopyala" düğmesi için metni Android panosuna yazar.
 * Capacitor WebView'da navigator.clipboard / execCommand('copy') güvenilir değildir;
 * bu eklenti MainActivity'de açıkça kayıtlı olduğu için her derlemede bulunur.
 * Ağ isteği yapmaz, yeni bağımlılık eklemez.
 */
@CapacitorPlugin(name = "ClipboardWriter")
public class ClipboardWriterPlugin extends Plugin {

    @PluginMethod
    public void copyText(final PluginCall call) {
        final String text = call.getString("string");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Kopyalanacak esas no yok.");
            return;
        }
        if (getActivity() == null) {
            call.reject("Pano hazır değil.");
            return;
        }

        // JS köprü iş parçacığından çağrıldığı için pano işlemini ana iş parçacığında yap.
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ClipboardManager manager =
                            (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                    if (manager == null) {
                        call.reject("Pano kullanılamıyor.");
                        return;
                    }
                    manager.setPrimaryClip(ClipData.newPlainText("Esas no", text));
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                } catch (Exception ex) {
                    // Beklenmeyen hata uygulamayı kapatmasın; JS tarafına iletilsin.
                    call.reject("Panoya yazılamadı.", ex);
                }
            }
        });
    }
}
