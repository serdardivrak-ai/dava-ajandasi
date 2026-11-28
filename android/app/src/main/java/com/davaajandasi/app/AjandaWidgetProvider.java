package com.davaajandasi.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class AjandaWidgetProvider extends AppWidgetProvider {

    private static final int[] ROW_IDS = new int[] {
        R.id.widget_row_0,
        R.id.widget_row_1,
        R.id.widget_row_2,
        R.id.widget_row_3,
        R.id.widget_row_4,
        R.id.widget_row_5,
        R.id.widget_row_6,
        R.id.widget_row_7
    };

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) {
            return;
        }
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, AjandaWidgetProvider.class));
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, mgr, id);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    private static String formatRow(JSONObject obj) {
        if (obj == null) {
            return "";
        }
        String line = obj.optString("line", "").trim();
        if (!line.isEmpty()) {
            return line;
        }
        String date = obj.optString("dateLabel", obj.optString("date", "")).trim();
        String time = obj.optString("time", "").trim();
        String court = obj.optString("court", "").trim();
        String no = obj.optString("no", "").trim();
        StringBuilder sb = new StringBuilder();
        if (!date.isEmpty()) {
            sb.append(date);
        }
        if (!time.isEmpty()) {
            sb.append(sb.length() > 0 ? " " : "").append(time);
        }
        if (!court.isEmpty()) {
            sb.append(sb.length() > 0 ? " · " : "").append(court);
        }
        if (!no.isEmpty()) {
            sb.append(sb.length() > 0 ? " · " : "").append(no);
        }
        return sb.toString();
    }

    static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_ajanda);

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            context,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pi);

        SharedPreferences prefs = context.getSharedPreferences(WidgetBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(WidgetBridgePlugin.KEY_SUMMARY, "");

        JSONArray rows = new JSONArray();
        if (raw != null && !raw.trim().isEmpty()) {
            try {
                String trimmed = raw.trim();
                if (trimmed.startsWith("[")) {
                    rows = new JSONArray(trimmed);
                } else {
                    JSONObject root = new JSONObject(trimmed);
                    JSONArray arr = root.optJSONArray("items");
                    if (arr != null) {
                        rows = arr;
                    }
                }
            } catch (Exception ignored) {
            }
        }

        int shown = 0;
        for (int i = 0; i < ROW_IDS.length; i++) {
            String text = "";
            if (i < rows.length()) {
                JSONObject rowObj = rows.optJSONObject(i);
                text = formatRow(rowObj);
            }
            if (!text.isEmpty()) {
                views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                views.setTextViewText(ROW_IDS[i], text);
                shown++;
            } else {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        }

        if (shown == 0) {
            views.setTextViewText(R.id.widget_title, "Dava Ajandası");
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        } else {
            views.setTextViewText(R.id.widget_title, "Dava Ajandası (" + shown + ")");
            views.setViewVisibility(R.id.widget_empty, View.GONE);
        }

        mgr.updateAppWidget(appWidgetId, views);
    }
}
