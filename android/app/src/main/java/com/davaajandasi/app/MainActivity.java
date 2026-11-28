package com.davaajandasi.app;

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
        super.onCreate(savedInstanceState);
    }
}
