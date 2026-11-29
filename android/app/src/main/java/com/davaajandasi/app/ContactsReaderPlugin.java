package com.davaajandasi.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentProviderOperation;
import android.content.ContentProviderResult;
import android.content.ContentResolver;
import android.content.ContentValues;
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
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(
    name = "ContactsReader",
    permissions = {
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "contactsYazma", strings = { Manifest.permission.WRITE_CONTACTS })
    }
)
public class ContactsReaderPlugin extends Plugin {

    // SAF-BLOK-BASLA — saf yöntem: Android bağımlılığı yoktur, javac ile derlenip test edilir.
    static final String BLOK_BAS = "[Dava Ajandası]";
    static final String BLOK_SON = "[/Dava Ajandası]";

    /**
     * Not alanında yalnız [Dava Ajandası] ... [/Dava Ajandası] bloğunu değiştirir.
     * Kullanıcının blok dışındaki metni birebir korunur; blok yoksa notun sonuna eklenir.
     * icerik, blok etiketlerinin içine yazılacak metindir (bkz. E1 madde 7).
     */
    public static String ajandaBlounuGuncelle(String mevcutNot, String icerik) {
        String not = mevcutNot == null ? "" : mevcutNot;
        String yeniBlok = BLOK_BAS + "\n" + (icerik == null ? "" : icerik) + "\n" + BLOK_SON;

        int bas = not.indexOf(BLOK_BAS);
        if (bas < 0) {
            return not.isEmpty() ? yeniBlok : not + (not.endsWith("\n") ? "\n" : "\n\n") + yeniBlok;
        }
        int son = not.indexOf(BLOK_SON, bas + BLOK_BAS.length());
        if (son < 0) {
            // Eşleşmeyen açılış etiketi kullanıcı metni sayılır; bozulmadan sonuna ekle.
            return not + (not.endsWith("\n") ? "\n" : "\n\n") + yeniBlok;
        }

        int bitis = son + BLOK_SON.length();
        String sonrasi = not.substring(bitis);
        // Yinelenen ajanda bloklarını kaldır; yalnızca bizim etiketlerimiz silinir.
        int ekBas = sonrasi.indexOf(BLOK_BAS);
        while (ekBas >= 0) {
            int ekSon = sonrasi.indexOf(BLOK_SON, ekBas + BLOK_BAS.length());
            if (ekSon < 0) {
                break;
            }
            sonrasi = sonrasi.substring(0, ekBas) + sonrasi.substring(ekSon + BLOK_SON.length());
            ekBas = sonrasi.indexOf(BLOK_BAS);
        }
        return not.substring(0, bas) + yeniBlok + sonrasi;
    }

    /**
     * Geri alma kararı (E1 madde 9): şimdiki not bizim yazdığımız değerle (beklenenNot)
     * birebir aynıysa eski nota döner; eski not yoksa veri satırı silinir.
     * Kullanıcı arada notu düzenlediyse "CAKISMA" → yazılmaz, düzenlemesi korunur.
     */
    public static String geriAlmaKarari(String suankiNot, String beklenenNot, String eskiNot) {
        String suan = suankiNot == null ? "" : suankiNot;
        String beklenen = beklenenNot == null ? "" : beklenenNot;
        if (!beklenen.equals(suan)) {
            return "CAKISMA";
        }
        return eskiNot == null || eskiNot.isEmpty() ? "SIL" : "YAZ";
    }
    // SAF-BLOK-BITIS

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

    // E1 madde 6: rehber arama ve Not alanına ajanda bloğu yazma.
    // Eşleşen kişiler için ham kişi kimliği, hesap bilgisi, görünen ad ve mevcut not döndürülür.
    // Google hesabındaki ham kişiler (com.google) varsa yalnızca onlar tercih edilir.
    @PluginMethod
    public void findContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Kişiler okuma izni verilmedi.");
            return;
        }
        String arama = call.getString("name", "");
        if (arama == null || arama.trim().isEmpty()) {
            call.reject("Aranacak kişi adı boş olamaz.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = new String[] {
            ContactsContract.Contacts._ID,
            ContactsContract.Contacts.DISPLAY_NAME_PRIMARY
        };
        String selection = ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " LIKE ?";
        String[] args = new String[] { "%" + arama.trim() + "%" };
        String sortOrder = ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " COLLATE NOCASE ASC";

        JSArray contacts = new JSArray();
        try (Cursor cursor = resolver.query(
            ContactsContract.Contacts.CONTENT_URI, projection, selection, args, sortOrder
        )) {
            if (cursor != null) {
                int idxContactId = cursor.getColumnIndexOrThrow(ContactsContract.Contacts._ID);
                int idxName = cursor.getColumnIndexOrThrow(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY);
                while (cursor.moveToNext()) {
                    String contactId = String.valueOf(cursor.getLong(idxContactId));
                    String ad = cursor.getString(idxName);
                    contacts.put(rawKayitlar(resolver, contactId, ad == null ? "" : ad));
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

    private JSArray rawKayitlar(ContentResolver resolver, String contactId, String ad) {
        String[] projection = new String[] {
            ContactsContract.RawContacts._ID,
            ContactsContract.RawContacts.ACCOUNT_TYPE,
            ContactsContract.RawContacts.ACCOUNT_NAME
        };
        String selection = ContactsContract.RawContacts.CONTACT_ID + " = ?";
        String[] args = new String[] { contactId };

        ArrayList<JSObject> google = new ArrayList<>();
        ArrayList<JSObject> diger = new ArrayList<>();
        try (Cursor cursor = resolver.query(
            ContactsContract.RawContacts.CONTENT_URI, projection, selection, args,
            ContactsContract.RawContacts._ID + " ASC"
        )) {
            if (cursor != null) {
                int idxRawId = cursor.getColumnIndexOrThrow(ContactsContract.RawContacts._ID);
                int idxTur = cursor.getColumnIndexOrThrow(ContactsContract.RawContacts.ACCOUNT_TYPE);
                int idxHesap = cursor.getColumnIndexOrThrow(ContactsContract.RawContacts.ACCOUNT_NAME);
                while (cursor.moveToNext()) {
                    String rawId = String.valueOf(cursor.getLong(idxRawId));
                    String tur = cursor.getString(idxTur);
                    String hesap = cursor.getString(idxHesap);
                    tur = tur == null ? "" : tur;
                    hesap = hesap == null ? "" : hesap;

                    JSObject o = new JSObject();
                    o.put("contactId", contactId);
                    o.put("rawContactId", rawId);
                    o.put("accountType", tur);
                    o.put("accountName", hesap);
                    o.put("displayName", ad);
                    o.put("not", rawNot(resolver, rawId));
                    o.put("telefonlar", rawTelefonlar(resolver, rawId));
                    o.put("epostalar", rawEpostalar(resolver, rawId));
                    if ("com.google".equals(tur)) {
                        google.add(o);
                    } else {
                        diger.add(o);
                    }
                }
            }
        }

        JSArray sonuc = new JSArray();
        for (JSObject o : google) {
            sonuc.put(o);
        }
        if (google.isEmpty()) {
            for (JSObject o : diger) {
                sonuc.put(o);
            }
        }
        return sonuc;
    }

    private JSArray rawTelefonlar(ContentResolver resolver, String rawContactId) {
        JSArray sonuc = new JSArray();
        String[] projection = new String[] { ContactsContract.CommonDataKinds.Phone.NUMBER };
        String selection = ContactsContract.CommonDataKinds.Phone.RAW_CONTACT_ID + " = ?";
        try (Cursor cursor = resolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI, projection, selection,
            new String[] { rawContactId }, null
        )) {
            if (cursor != null) {
                int idx = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Phone.NUMBER);
                Set<String> gorulen = new HashSet<>();
                while (cursor.moveToNext()) {
                    String tel = cursor.getString(idx);
                    if (tel != null && !tel.trim().isEmpty() && gorulen.add(tel.trim())) {
                        sonuc.put(tel.trim());
                    }
                }
            }
        } catch (SecurityException ex) {
            // İzin yoksa iletişim bilgisi eklenmez; uygulama çalışmaya devam eder.
        }
        return sonuc;
    }

    private JSArray rawEpostalar(ContentResolver resolver, String rawContactId) {
        JSArray sonuc = new JSArray();
        String[] projection = new String[] { ContactsContract.CommonDataKinds.Email.ADDRESS };
        String selection = ContactsContract.CommonDataKinds.Email.RAW_CONTACT_ID + " = ?";
        try (Cursor cursor = resolver.query(
            ContactsContract.CommonDataKinds.Email.CONTENT_URI, projection, selection,
            new String[] { rawContactId }, null
        )) {
            if (cursor != null) {
                int idx = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Email.ADDRESS);
                Set<String> gorulen = new HashSet<>();
                while (cursor.moveToNext()) {
                    String ep = cursor.getString(idx);
                    if (ep != null && ep.contains("@") && gorulen.add(ep.trim())) {
                        sonuc.put(ep.trim());
                    }
                }
            }
        } catch (SecurityException ex) {
            // İzin yoksa iletişim bilgisi eklenmez; uygulama çalışmaya devam eder.
        }
        return sonuc;
    }

    private String rawNot(ContentResolver resolver, String rawContactId) {
        String[] projection = new String[] { ContactsContract.Data.DATA1 };
        String selection = ContactsContract.Data.RAW_CONTACT_ID + " = ? AND "
            + ContactsContract.Data.MIMETYPE + " = ?";
        String[] args = new String[] { rawContactId, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE };
        try (Cursor cursor = resolver.query(
            ContactsContract.Data.CONTENT_URI, projection, selection, args, null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                String deger = cursor.getString(cursor.getColumnIndexOrThrow(ContactsContract.Data.DATA1));
                return deger == null ? "" : deger;
            }
        }
        return "";
    }

    // Geri al için işlem öncesindeki not değeri "oncekiNot" alanında döndürülür (E1 madde 9).
    @PluginMethod
    public void upsertAjandaBlock(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED
            || getPermissionState("contactsYazma") != PermissionState.GRANTED) {
            call.reject("Kişiler okuma/yazma izni verilmedi.");
            return;
        }
        String rawId = call.getString("rawContactId", "");
        if (rawId == null || rawId.trim().isEmpty()) {
            call.reject("Kişi kimliği boş olamaz.");
            return;
        }
        String rawContactId = rawId.trim();
        String icerik = call.getString("block", "");

        ContentResolver resolver = getContext().getContentResolver();
        try {
            String oncekiNot = rawNot(resolver, rawContactId);
            String yeniNot = ajandaBlounuGuncelle(oncekiNot, icerik);

            String selection = ContactsContract.Data.RAW_CONTACT_ID + " = ? AND "
                + ContactsContract.Data.MIMETYPE + " = ?";
            String[] args = new String[] { rawContactId, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE };
            ContentValues degerler = new ContentValues();
            degerler.put(ContactsContract.Data.DATA1, yeniNot);
            int guncellenen = resolver.update(ContactsContract.Data.CONTENT_URI, degerler, selection, args);
            if (guncellenen == 0) {
                degerler.put(ContactsContract.Data.RAW_CONTACT_ID, rawContactId);
                degerler.put(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE);
                resolver.insert(ContactsContract.Data.CONTENT_URI, degerler);
            }

            JSObject ret = new JSObject();
            ret.put("oncekiNot", oncekiNot);
            ret.put("yeniNot", yeniNot);
            call.resolve(ret);
        } catch (SecurityException ex) {
            call.reject("Rehbere yazma izni gerekli.", ex);
        }
    }

    // E1 madde 9: "Son işlemi geri al" — notu eski hâline birebir yazar.
    @PluginMethod
    public void restoreNote(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED
            || getPermissionState("contactsYazma") != PermissionState.GRANTED) {
            call.reject("Kişiler okuma/yazma izni verilmedi.");
            return;
        }
        String rawId = call.getString("rawContactId", "");
        if (rawId == null || rawId.trim().isEmpty()) {
            call.reject("Kişi kimliği boş olamaz.");
            return;
        }
        String rawContactId = rawId.trim();
        String note = call.getString("note", "");
        String beklenenNot = call.getString("beklenenNot", "");
        note = note == null ? "" : note;
        beklenenNot = beklenenNot == null ? "" : beklenenNot;

        ContentResolver resolver = getContext().getContentResolver();
        try {
            String suankiNot = rawNot(resolver, rawContactId);
            String karar = geriAlmaKarari(suankiNot, beklenenNot, note);
            if ("CAKISMA".equals(karar)) {
                call.reject("Kişinin notu sonradan değişmiş; geri alma yapılmadı.");
                return;
            }

            String selection = ContactsContract.Data.RAW_CONTACT_ID + " = ? AND "
                + ContactsContract.Data.MIMETYPE + " = ?";
            String[] args = new String[] { rawContactId, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE };
            if ("SIL".equals(karar)) {
                // Önceden not yoktu: boş satır bırakmadan not veri satırını kaldır.
                resolver.delete(ContactsContract.Data.CONTENT_URI, selection, args);
            } else {
                ContentValues degerler = new ContentValues();
                degerler.put(ContactsContract.Data.DATA1, note);
                int guncellenen = resolver.update(ContactsContract.Data.CONTENT_URI, degerler, selection, args);
                if (guncellenen == 0) {
                    degerler.put(ContactsContract.Data.RAW_CONTACT_ID, rawContactId);
                    degerler.put(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE);
                    resolver.insert(ContactsContract.Data.CONTENT_URI, degerler);
                }
            }

            JSObject ret = new JSObject();
            ret.put("geriYazilan", note);
            call.resolve(ret);
        } catch (SecurityException ex) {
            call.reject("Rehbere yazma izni gerekli.", ex);
        }
    }

    // Yeni kişi yalnızca kullanıcı tek tek onayladığında oluşturulur (onay=true).
    @PluginMethod
    public void createContact(PluginCall call) {
        if (getPermissionState("contactsYazma") != PermissionState.GRANTED) {
            call.reject("Kişiler yazma izni verilmedi.");
            return;
        }
        if (!call.getBoolean("onay", false)) {
            call.reject("Yeni kişi oluşturmak için kullanıcı onayı gerekli.");
            return;
        }
        String accountName = call.getString("accountName", "");
        String ad = call.getString("name", "");
        if (accountName == null || accountName.trim().isEmpty()) {
            call.reject("Google hesabı adı boş olamaz.");
            return;
        }
        if (ad == null || ad.trim().isEmpty()) {
            call.reject("Kişi adı boş olamaz.");
            return;
        }

        String icerik = call.getString("block", "");
        String yeniNot = ajandaBlounuGuncelle("", icerik);
        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        int rawIndex = ops.size();
        ops.add(ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
            .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, "com.google")
            .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, accountName.trim())
            .build());
        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, rawIndex)
            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, ad.trim())
            .build());

        JSArray phones = call.getArray("phones");
        if (phones != null) {
            for (int i = 0; i < phones.length(); i++) {
                String tel = phones.optString(i, "").trim();
                if (!tel.isEmpty()) {
                    ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                        .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, rawIndex)
                        .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
                        .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, tel)
                        .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE)
                        .build());
                }
            }
        }
        JSArray emails = call.getArray("emails");
        if (emails != null) {
            for (int i = 0; i < emails.length(); i++) {
                String eposta = emails.optString(i, "").trim();
                if (!eposta.isEmpty()) {
                    ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                        .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, rawIndex)
                        .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE)
                        .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, eposta)
                        .withValue(ContactsContract.CommonDataKinds.Email.TYPE, ContactsContract.CommonDataKinds.Email.TYPE_WORK)
                        .build());
                }
            }
        }
        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, rawIndex)
            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE)
            .withValue(ContactsContract.Data.DATA1, yeniNot)
            .build());

        try {
            ContentProviderResult[] sonuclar = getContext().getContentResolver().applyBatch(
                ContactsContract.AUTHORITY, ops
            );
            String rawContactId = sonuclar.length > 0 && sonuclar[0].uri != null
                ? sonuclar[0].uri.getLastPathSegment() : "";
            JSObject ret = new JSObject();
            ret.put("rawContactId", rawContactId);
            ret.put("oncekiNot", "");
            ret.put("yeniNot", yeniNot);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Yeni kişi oluşturulamadı.", ex);
        }
    }

    // PAKET S — Faz 1: sesli nottan çıkarılan iletişim bilgisini ham kişiye ekler.
    // Var olan satırlar silinmez/değiştirmez; yalnızca eksik olan eklenir. Adres yalnız boşsa yazılır.
    @PluginMethod
    public void addContactInfo(PluginCall call) {
        if (getPermissionState("contactsYazma") != PermissionState.GRANTED) {
            call.reject("Kişiler yazma izni verilmedi.");
            return;
        }
        String rawHam = call.getString("rawContactId", "");
        if (rawHam == null || rawHam.trim().isEmpty()) {
            call.reject("Ham kişi kimliği (rawContactId) gerekli.");
            return;
        }
        String rawId = rawHam.trim();
        String telRaw = call.getString("phone", "");
        String epRaw = call.getString("email", "");
        String adRaw = call.getString("address", "");
        String tel = telRaw == null ? "" : telRaw.trim();
        String ep = epRaw == null ? "" : epRaw.trim();
        String adres = adRaw == null ? "" : adRaw.trim();
        if (tel.isEmpty() && ep.isEmpty() && adres.isEmpty()) {
            JSObject bos = new JSObject();
            bos.put("eklendi", false);
            bos.put("dataId", "");
            call.resolve(bos);
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        boolean telVar = false, epVar = false, adresVar = false;
        Cursor c = resolver.query(
            ContactsContract.Data.CONTENT_URI,
            new String[] { ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1 },
            ContactsContract.Data.RAW_CONTACT_ID + "=?",
            new String[] { rawId },
            null
        );
        if (c != null) {
            try {
                while (c.moveToNext()) {
                    String mime = c.getString(0);
                    String deger = c.getString(1) == null ? "" : c.getString(1).trim();
                    if (ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE.equals(mime) && deger.equals(tel)) {
                        telVar = true;
                    } else if (ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE.equals(mime) && deger.equalsIgnoreCase(ep)) {
                        epVar = true;
                    } else if (ContactsContract.CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE.equals(mime) && !deger.isEmpty()) {
                        adresVar = true;
                    }
                }
            } finally {
                c.close();
            }
        }

        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        if (!tel.isEmpty() && !telVar) {
            ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                .withValue(ContactsContract.Data.RAW_CONTACT_ID, rawId)
                .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
                .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, tel)
                .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE)
                .build());
        }
        if (!ep.isEmpty() && !epVar) {
            ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                .withValue(ContactsContract.Data.RAW_CONTACT_ID, rawId)
                .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE)
                .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, ep)
                .withValue(ContactsContract.CommonDataKinds.Email.TYPE, ContactsContract.CommonDataKinds.Email.TYPE_WORK)
                .build());
        }
        if (!adres.isEmpty() && !adresVar) {
            ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                .withValue(ContactsContract.Data.RAW_CONTACT_ID, rawId)
                .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE)
                .withValue(ContactsContract.CommonDataKinds.StructuredPostal.FORMATTED_ADDRESS, adres)
                .withValue(ContactsContract.CommonDataKinds.StructuredPostal.TYPE, ContactsContract.CommonDataKinds.StructuredPostal.TYPE_OTHER)
                .build());
        }
        if (ops.isEmpty()) {
            JSObject yok = new JSObject();
            yok.put("eklendi", false);
            yok.put("dataId", "");
            call.resolve(yok);
            return;
        }
        try {
            ContentProviderResult[] sonuclar = resolver.applyBatch(ContactsContract.AUTHORITY, ops);
            JSObject ret = new JSObject();
            ret.put("eklendi", true);
            ret.put("dataId", sonuclar.length > 0 && sonuclar[0].uri != null
                ? sonuclar[0].uri.getLastPathSegment() : "");
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("İletişim bilgisi eklenemedi.", ex);
        }
    }

    // PAKET S — Faz 1: geri almada yalnızca eklenen dataId satırını kaldırır.
    @PluginMethod
    public void removeContactInfo(PluginCall call) {
        if (getPermissionState("contactsYazma") != PermissionState.GRANTED) {
            call.reject("Kişiler yazma izni verilmedi.");
            return;
        }
        String rawHam = call.getString("rawContactId", "");
        String dataHam = call.getString("dataId", "");
        if (rawHam == null || rawHam.trim().isEmpty() || dataHam == null || dataHam.trim().isEmpty()) {
            call.reject("Geri almak için rawContactId ve dataId gerekli.");
            return;
        }
        int silinen = getContext().getContentResolver().delete(
            ContactsContract.Data.CONTENT_URI,
            ContactsContract.Data._ID + "=? AND " + ContactsContract.Data.RAW_CONTACT_ID + "=?",
            new String[] { dataHam.trim(), rawHam.trim() }
        );
        JSObject ret = new JSObject();
        ret.put("silindi", silinen > 0);
        call.resolve(ret);
    }
}
