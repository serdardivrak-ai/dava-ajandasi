package com.davaajandasi.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(
    name = "ContactsReader",
    permissions = {
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS })
    }
)
public class ContactsReaderPlugin extends Plugin {

    @PluginMethod
    public void listEmailContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Kişiler okuma izni verilmedi.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            ContactsContract.CommonDataKinds.Email.CONTACT_ID,
            ContactsContract.CommonDataKinds.Email.DISPLAY_NAME_PRIMARY,
            ContactsContract.CommonDataKinds.Email.ADDRESS
        };
        String selection = ContactsContract.CommonDataKinds.Email.ADDRESS
            + " IS NOT NULL AND "
            + ContactsContract.CommonDataKinds.Email.ADDRESS
            + " != ''";
        String sortOrder = ContactsContract.CommonDataKinds.Email.DISPLAY_NAME_PRIMARY + " COLLATE NOCASE ASC";

        JSArray contacts = new JSArray();
        Set<String> seen = new HashSet<>();
        try (Cursor cursor = resolver.query(
            ContactsContract.CommonDataKinds.Email.CONTENT_URI,
            projection,
            selection,
            null,
            sortOrder
        )) {
            if (cursor != null) {
                int idxContactId = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Email.CONTACT_ID);
                int idxName = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Email.DISPLAY_NAME_PRIMARY);
                int idxEmail = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Email.ADDRESS);

                while (cursor.moveToNext()) {
                    String rawEmail = cursor.getString(idxEmail);
                    String email = rawEmail != null ? rawEmail.trim() : "";
                    if (email.isEmpty() || !email.contains("@")) {
                        continue;
                    }
                    String rawName = cursor.getString(idxName);
                    String name = rawName != null ? rawName.trim() : "";
                    if (name.isEmpty()) {
                        name = email;
                    }
                    String dedupKey = name.toLowerCase(Locale.ROOT) + "|" + email.toLowerCase(Locale.ROOT);
                    if (!seen.add(dedupKey)) {
                        continue;
                    }

                    JSObject obj = new JSObject();
                    obj.put("id", String.valueOf(cursor.getLong(idxContactId)));
                    obj.put("name", name);
                    obj.put("email", email);
                    contacts.put(obj);
                }
            }
        } catch (SecurityException ex) {
            call.reject("Kişiler okuma izni gerekli.", ex);
            return;
        }

        JSObject ret = new JSObject();
        ret.put("contacts", contacts);
        call.resolve(ret);
    }

    @PluginMethod
    public void openEmailDraft(PluginCall call) {
        String mailtoUri = call.getString("mailtoUri", "");
        if (mailtoUri == null || !mailtoUri.toLowerCase(Locale.ROOT).startsWith("mailto:")) {
            call.reject("Geçersiz e-posta taslağı bağlantısı.");
            return;
        }
        String pkg = call.getString("pkg", "");

        Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.parse(mailtoUri));
        if (pkg != null && !pkg.trim().isEmpty()) {
            intent.setPackage(pkg.trim());
        }
        try {
            if (getActivity() != null) {
                getActivity().startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (ActivityNotFoundException ex) {
            call.reject("Cihazda e-posta uygulaması bulunamadı.", ex);
        }
    }
}
