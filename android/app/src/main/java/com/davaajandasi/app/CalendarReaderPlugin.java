package com.davaajandasi.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONException;

@CapacitorPlugin(
    name = "CalendarReader",
    permissions = {
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR })
    }
)
public class CalendarReaderPlugin extends Plugin {

    private static boolean isLocalAccountType(String accountType) {
        if (accountType == null || accountType.trim().isEmpty()) {
            return true;
        }
        String lower = accountType.toLowerCase(Locale.ROOT);
        return lower.contains("local")
            || lower.contains("com.android.local")
            || lower.contains("vnd.sec.contact.phone");
    }

    @PluginMethod
    public void listCalendars(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) {
            call.reject("Takvim okuma izni verilmedi.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.VISIBLE,
            CalendarContract.Calendars.IS_PRIMARY
        };

        JSArray calendars = new JSArray();
        try (Cursor cursor = resolver.query(
            CalendarContract.Calendars.CONTENT_URI,
            projection,
            null,
            null,
            CalendarContract.Calendars._ID + " ASC"
        )) {
            if (cursor != null) {
                int idxId = cursor.getColumnIndexOrThrow(CalendarContract.Calendars._ID);
                int idxDisplay = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME);
                int idxName = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.NAME);
                int idxAccName = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.ACCOUNT_NAME);
                int idxAccType = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.ACCOUNT_TYPE);
                int idxVisible = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.VISIBLE);
                int idxPrimary = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.IS_PRIMARY);

                while (cursor.moveToNext()) {
                    String accType = cursor.getString(idxAccType);
                    JSObject obj = new JSObject();
                    obj.put("id", String.valueOf(cursor.getLong(idxId)));
                    obj.put("displayName", cursor.getString(idxDisplay) != null ? cursor.getString(idxDisplay) : "");
                    obj.put("name", cursor.getString(idxName) != null ? cursor.getString(idxName) : "");
                    obj.put("accountName", cursor.getString(idxAccName) != null ? cursor.getString(idxAccName) : "");
                    obj.put("accountType", accType != null ? accType : "");
                    obj.put("visible", cursor.getInt(idxVisible) == 1);
                    obj.put("isPrimary", cursor.getInt(idxPrimary) == 1);
                    obj.put("isLocal", isLocalAccountType(accType));
                    calendars.put(obj);
                }
            }
        } catch (SecurityException ex) {
            call.reject("Takvim okuma izni gerekli.", ex);
            return;
        }

        JSObject ret = new JSObject();
        ret.put("calendars", calendars);
        call.resolve(ret);
    }

    @PluginMethod
    public void listEvents(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) {
            call.reject("Takvim okuma izni verilmedi.");
            return;
        }

        long now = System.currentTimeMillis();
        Long startObj = call.getLong("startMs");
        Long endObj = call.getLong("endMs");
        long startMs = startObj != null ? startObj : (now - 30L * 86400_000L);
        long endMs = endObj != null ? endObj : (now + 365L * 86400_000L);

        List<String> calIds = new ArrayList<>();
        JSArray calIdsArr = call.getArray("calendarIds");
        if (calIdsArr != null) {
            for (int i = 0; i < calIdsArr.length(); i++) {
                try {
                    String idStr = String.valueOf(calIdsArr.get(i)).trim();
                    if (!idStr.isEmpty()) {
                        calIds.add(idStr);
                    }
                } catch (JSONException ignored) {
                }
            }
        }

        Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(builder, startMs);
        ContentUris.appendId(builder, endMs);

        String[] projection = new String[] {
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.CALENDAR_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.DESCRIPTION,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.ALL_DAY
        };

        String selection = null;
        String[] selectionArgs = null;
        if (!calIds.isEmpty()) {
            StringBuilder placeholders = new StringBuilder();
            for (int i = 0; i < calIds.size(); i++) {
                if (i > 0) placeholders.append(",");
                placeholders.append("?");
            }
            selection = CalendarContract.Instances.CALENDAR_ID + " IN (" + placeholders + ")";
            selectionArgs = calIds.toArray(new String[0]);
        }

        SimpleDateFormat utcDateFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        utcDateFmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        SimpleDateFormat localDateFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        localDateFmt.setTimeZone(TimeZone.getDefault());
        SimpleDateFormat localTimeFmt = new SimpleDateFormat("HH:mm", Locale.US);
        localTimeFmt.setTimeZone(TimeZone.getDefault());

        JSArray events = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        try (Cursor cursor = resolver.query(
            builder.build(),
            projection,
            selection,
            selectionArgs,
            CalendarContract.Instances.BEGIN + " ASC"
        )) {
            if (cursor != null) {
                int idxEventId = cursor.getColumnIndexOrThrow(CalendarContract.Instances.EVENT_ID);
                int idxCalId = cursor.getColumnIndexOrThrow(CalendarContract.Instances.CALENDAR_ID);
                int idxTitle = cursor.getColumnIndexOrThrow(CalendarContract.Instances.TITLE);
                int idxLoc = cursor.getColumnIndexOrThrow(CalendarContract.Instances.EVENT_LOCATION);
                int idxDesc = cursor.getColumnIndexOrThrow(CalendarContract.Instances.DESCRIPTION);
                int idxBegin = cursor.getColumnIndexOrThrow(CalendarContract.Instances.BEGIN);
                int idxAllDay = cursor.getColumnIndexOrThrow(CalendarContract.Instances.ALL_DAY);

                while (cursor.moveToNext()) {
                    long beginMs = cursor.getLong(idxBegin);
                    boolean allDay = cursor.getInt(idxAllDay) == 1;
                    Date beginDate = new Date(beginMs);

                    JSObject obj = new JSObject();
                    obj.put("eventId", String.valueOf(cursor.getLong(idxEventId)));
                    obj.put("calendarId", String.valueOf(cursor.getLong(idxCalId)));
                    obj.put("date", allDay ? utcDateFmt.format(beginDate) : localDateFmt.format(beginDate));
                    obj.put("time", allDay ? "" : localTimeFmt.format(beginDate));
                    obj.put("title", cursor.getString(idxTitle) != null ? cursor.getString(idxTitle) : "");
                    obj.put("location", cursor.getString(idxLoc) != null ? cursor.getString(idxLoc) : "");
                    obj.put("description", cursor.getString(idxDesc) != null ? cursor.getString(idxDesc) : "");
                    obj.put("allDay", allDay);
                    events.put(obj);
                }
            }
        } catch (SecurityException ex) {
            call.reject("Takvim okuma izni gerekli.", ex);
            return;
        }

        JSObject ret = new JSObject();
        ret.put("events", events);
        call.resolve(ret);
    }
}
