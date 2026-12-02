package com.davaajandasi.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CalendarReaderPlugin.class);
        registerPlugin(ContactsReaderPlugin.class);
        registerPlugin(DocumentFolderPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(AppLauncherPlugin.class);
        registerPlugin(ClipboardWriterPlugin.class);
        registerPlugin(ShareReceiverPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        setIntent(intent);
        super.onNewIntent(intent); // eklentilere iletir; ShareReceiver olayı yayınlar
    }
}
